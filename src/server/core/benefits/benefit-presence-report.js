// Onda 2 / B7 (08 [AAV]; D5, D41) — Relatório de VA, refeição e VT × presença: só a ESTRUTURA.
//
// - Conta, por colaborador e mês, os dias da linha do tempo do ponto (B5): dias com marcação, dias de trabalho, faltas, dias
//   de ausência aprovada, feriados, dias emendados e dias sem arquivo de ponto. A conta é a mesma do ponto (timeline-reader).
// - A regra D5 (quando paga VA, refeição × presença, VT × presença, exceções) está em aberto: cada benefício tem um parâmetro
//   "Benefícios — dias que dão direito a …" SEM valor. Sem valor, o relatório só conta os dias e não mostra a coluna daquele
//   benefício. As duas opções do parâmetro são [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (Ivonilda descreve a regra, o DP revisa).
// - O calendário (43) e o efeito dos dias emendados (44) entram pela linha do tempo, como pede a v2.4 (08, [DEF 14/10]).
// - A comparação com a cobrança do fornecedor (R-06, P-119) NÃO está aqui: depende de receber a cobrança.
// - Quem vê: "Relatório de benefícios × presença × ver" (todos os colaboradores ativos e afastados); exportar: "× exportar".
//   Só leitura: nada é gravado, então não passa pelo portão D10.
import { ValidationError } from '../shared/errors.js';
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { ExportTooLargeError, defineGrid, parseGridQuery, projectRow } from '../grid/grid.js';
import { countMatching, pageOf } from '../grid/in-memory.js';
import { gridPage } from '../absences/absence-grids.js';
import { OCCURRENCE, addDays, localDateTime } from '../time-clock/timeline.js';
import { EXEMPT_SHORT_LABEL, isTimeClockExempt } from '../collaborators/collaborator.js';
import { BENEFIT_DAY_BASIS, BENEFIT_DAY_BASIS_OPTIONS } from '../parameters/parameter-definitions.js';

export const BENEFIT_REPORT_MODULE = 'benefit-presence';
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/** Coluna de cada benefício (parâmetro → chave e rótulo da coluna). */
const BENEFIT_COLUMNS = Object.freeze(
  Object.keys(BENEFIT_DAY_BASIS).map((parameter, index) =>
    Object.freeze({ parameter, key: ['va', 'refeicao', 'vt'][index], label: `Dias de ${BENEFIT_DAY_BASIS[parameter]}` }),
  ),
);
const [WITH_PUNCH, WORKED_NO_ABSENCE] = BENEFIT_DAY_BASIS_OPTIONS;

const COUNT_COLUMNS = Object.freeze([
  { key: 'marcacao', label: 'Dias com marcação', field: 'daysWithPunch' },
  { key: 'trabalho', label: 'Dias de trabalho', field: 'workdays' },
  { key: 'faltas', label: 'Faltas', field: 'absent' },
  { key: 'ausencias', label: 'Dias de ausência', field: 'absenceDays' },
  { key: 'feriados', label: 'Feriados', field: 'holidays' },
  { key: 'emendas', label: 'Dias emendados', field: 'bridgeDays' },
  { key: 'semarquivo', label: 'Dias sem arquivo de ponto', field: 'uncovered' },
]);

/** Grid do relatório: as colunas de benefício só entram quando o parâmetro tem valor. */
export function benefitReportGrid(activeBenefits) {
  return defineGrid({
    id: 'beneficios-x-presenca',
    columns: [
      { key: 'colaborador', label: 'Colaborador', type: 'text', field: 'collaborator', filter: true, searchable: true, principal: true },
      { key: 'centrocusto', label: 'Centro de custo', type: 'text', field: 'costCenter', filter: true, searchable: true, secondary: true },
      // ponto (Bruno, 11/12): "Dispensado" para quem é dispensado de registro de ponto (nunca tem falta)
      { key: 'ponto', label: 'Registro de ponto', type: 'text', field: 'punchControl', filter: true },
      ...COUNT_COLUMNS.map((column) => ({ ...column, type: 'number' })),
      ...BENEFIT_COLUMNS.filter((column) => activeBenefits.has(column.key)).map((column) => ({
        key: column.key,
        label: column.label,
        type: 'number',
        field: column.key,
      })),
    ],
    defaultSort: { key: 'colaborador', direction: 'asc' },
  });
}

/** Mês "aaaa-mm" → primeiro e último dia. */
export function monthPeriod(month) {
  if (typeof month !== 'string' || !MONTH.test(month)) return null;
  const from = `${month}-01`;
  const next =
    Number(month.slice(5, 7)) === 12
      ? `${Number(month.slice(0, 4)) + 1}-01-01`
      : `${month.slice(0, 5)}${String(Number(month.slice(5, 7)) + 1).padStart(2, '0')}-01`;
  return { from, to: addDays(next, -1) };
}

/**
 * Contagem de um colaborador a partir dos dias da linha do tempo. `bases`: chave do benefício → opção do parâmetro (só os
 * que têm valor). "Dias de trabalho sem falta nem ausência" precisa dos dias de trabalho do ponto (ON2-12): sem eles, null.
 */
export function countDays(days, bases) {
  const isWorkday = (day) => day.workday === true;
  const excused = (day) => day.absence !== null || day.holidays.length > 0 || (day.bridge !== null && !day.bridge.generatesAbsence);
  const isAbsent = (day) => day.occurrences.some((item) => item.kind === OCCURRENCE.absent);
  const knowsWorkdays = days.every((day) => day.workday !== null);
  const counts = {
    daysWithPunch: days.filter((day) => day.punches.length > 0).length,
    workdays: knowsWorkdays ? days.filter(isWorkday).length : null,
    absent: days.filter(isAbsent).length,
    absenceDays: days.filter((day) => day.absence !== null).length,
    holidays: days.filter((day) => day.holidays.length > 0).length,
    bridgeDays: days.filter((day) => day.bridge !== null).length,
    uncovered: days.filter((day) => !day.covered).length,
  };
  for (const [key, basis] of bases) {
    if (basis === WITH_PUNCH) counts[key] = counts.daysWithPunch;
    else if (basis === WORKED_NO_ABSENCE)
      counts[key] = knowsWorkdays ? days.filter((day) => isWorkday(day) && !excused(day) && !isAbsent(day)).length : null;
  }

  return counts;
}

/**
 * @param {{ reader: { timelinesFor: Function, today: () => string }, collaborators: { list: () => Promise<object[]> },
 *   parameterValue: (key: string) => Promise<unknown>, authorizer: object, clock?: () => Date }} deps
 */
export function createBenefitPresenceReport({ reader, collaborators, parameterValue, authorizer, clock = () => new Date() }) {
  /** Mês pedido; sem mês, o mês anterior ao de hoje (Brasília). */
  function periodOf(month) {
    const today = localDateTime(clock()).date;
    const chosen = month ?? addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7);
    const period = monthPeriod(chosen);
    if (!period) throw new ValidationError('invalid-month', 'Escolha o mês (aaaa-mm).', { field: 'mes' });
    return { month: chosen, ...period };
  }

  async function bases() {
    const map = new Map();
    for (const column of BENEFIT_COLUMNS) {
      const value = await parameterValue(column.parameter);
      if (BENEFIT_DAY_BASIS_OPTIONS.includes(value)) map.set(column.key, value);
    }

    return map;
  }

  async function rowsOf(month) {
    const period = periodOf(month);
    const people = (await collaborators.list()).filter((item) => item.status !== 'terminated');
    const [{ ctx, timelines }, active] = await Promise.all([reader.timelinesFor(people, period.from, period.to), bases()]);
    const rows = people.map((person) => ({
      id: person.id,
      collaborator: person.name,
      costCenter: person.costCenter ?? null,
      punchControl: isTimeClockExempt(person) ? EXEMPT_SHORT_LABEL : null,
      ...countDays(timelines.get(person.id), active),
    }));
    const pending = BENEFIT_COLUMNS.filter((column) => !active.has(column.key)).map((column) => BENEFIT_DAY_BASIS[column.parameter]);
    return {
      ...period,
      active,
      rows,
      regras: {
        beneficios: Object.fromEntries(BENEFIT_COLUMNS.map((column) => [column.key, active.get(column.key) ?? null])),
        diasDeTrabalho: ctx.policy.absenceRuleOn,
        nota:
          pending.length === 0
            ? null
            : `Ainda sem a regra de ${new Intl.ListFormat('pt-BR', { type: 'conjunction' }).format(pending)}: o relatório mostra só a contagem de dias${ctx.policy.absenceRuleOn ? '' : ' (sem os dias de trabalho do ponto)'}.`,
      },
    };
  }

  return Object.freeze({
    async grid(identity, entries, month = null) {
      await authorizer.ensure(identity, BENEFIT_REPORT_MODULE, 'view');
      const { rows, active, ...rest } = await rowsOf(month);
      const grid = benefitReportGrid(new Set(active.keys()));
      return {
        ...gridPage(grid, rows, entries),
        month: rest.month,
        from: rest.from,
        to: rest.to,
        regras: rest.regras,
        canExport: await authorizer.can(identity, BENEFIT_REPORT_MODULE, 'export'),
      };
    },

    async exportCsv(identity, entries, month = null, { now = clock() } = {}) {
      await authorizer.ensure(identity, BENEFIT_REPORT_MODULE, 'export');
      const { rows, active } = await rowsOf(month);
      const grid = benefitReportGrid(new Set(active.keys()));
      const columns = grid.columns;
      const query = parseGridQuery(entries, columns, { defaultSort: grid.defaultSort, paged: false });
      const total = countMatching(rows, query);
      if (total > CSV_MAX_ROWS) throw new ExportTooLargeError(total, CSV_MAX_ROWS);
      const selected = pageOf(rows, { ...query, fields: columns.map((column) => column.field), offset: 0, limit: total });
      return {
        fileName: csvFileName(grid.id, now),
        total,
        async *chunks() {
          yield csvHeader(columns);
          yield selected.map((row) => csvRow(projectRow(row, columns), columns)).join('');
        },
      };
    },
  });
}
