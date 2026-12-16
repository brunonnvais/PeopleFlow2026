// Onda 3 / O3-3 — Presença física pelo P2P (06) e "presentes agora" (07). Só leitura: nada é gravado aqui (sem portão D10).
//
// PRESENTES AGORA (07 [DEF]: "painel em tempo real de quem está presente, também para emergências e evacuações"):
// - Eventos de hoje (Brasília) liberados ("granted"), de todos os vínculos e dos visitantes (convites). O sentido vem do
//   evento; se vier "desconhecido", do ponto no P2P; se continuar desconhecido, o evento não muda o estado.
// - Presente = a última passagem do dia é uma entrada. "No site" × "no posto" vem do ponto de acesso do cadastro do RH (O3-1)
//   pelo código no P2P; sem o ponto cadastrado, "—".
// - Registro incompleto (06 [DEF], regra em aberto, ON3-3): parâmetro "Presença — horas até considerar uma entrada sem
//   saída". Sem valor, quem entrou e não saiu segue presente no dia. Com valor, passado o tempo, sai da contagem e aparece
//   como "Entrada sem saída".
// - Visitante: só "Visitante" (o P2P não manda nome; nada de dado pessoal). Evento sem ligação com o cadastro: só a matrícula.
// - Quem vê: "Presentes agora × ver" (todos, por ser também para emergência); exportar: "× exportar".
//
// PRESENÇA × PONTO (06 [DEF]: CLT — presença e alerta de ponto; não substitui o ponto oficial):
// - Só CLT (PJ e terceiros: presença e acesso, sem indicador de jornada). Por pessoa e dia: primeira entrada e última saída no
//   P2P × primeira e última marcação do ponto (B5, mesma linha do tempo).
// - Situação: "Confere"; "Horário diferente" (só com a tolerância preenchida, ON3-3); "Passagem sem marcação"; "Marcação
//   sem passagem" (ex.: quem trabalha fora das unidades com barreira); "Dispensado" (dispensado de registro de ponto, Bruno,
//   11/12: nunca "sem marcação"); "Sem arquivo de ponto" (dia sem arquivo importado:
//   não dá para concluir).
// - JUSTIFICATIVA (NSI-12; v2.4 §9.1 [DEF]: "Justificativa de ponto (P2P × ponto): Gestor direto justifica → RH valida"; 06:
//   "justificativa do gestor direto"): "Presença × ponto da minha equipe × criar". Só o GESTOR DIRETO (os centros de custo de
//   que a pessoa é gestora, nível 1 da hierarquia; os níveis abaixo veem, mas não justificam). Só para "Horário diferente",
//   "Passagem sem marcação" e "Marcação sem passagem". Motivo do cadastro do RH "Motivos de justificativa do ponto" (o mesmo da
//   B5, sem texto livre). Vira pedido na Central com etapa do RH; quem pede não aprova (D51). Gravada em time_justifications
//   com o tipo "presenca" (não mexe nas ocorrências do ponto). Na aprovação, a situação do dia é conferida de novo.
//   Só registra no PeopleFlow: o ajuste da marcação continua no sistema de ponto.
// - ALERTA ANTECIPADO (NSI-13; 06 [DEF] "alerta antecipado de ponto"; D1 "P2P como alerta antecipado"): o dia de HOJE entra
//   na comparação. Com a leitura do RHiD ligada (NSI-12), as marcações de hoje chegam durante o dia; sem ela, hoje aparece "Sem
//   arquivo de ponto". [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (AO-7): hoje é só alerta — a situação pode mudar até o fim do dia, e a
//   justificativa só abre a partir do dia seguinte ("Dia em andamento").
// - Quem vê: "Presença × ponto × ver" (todos os CLT) ou "Presença × ponto da minha equipe × ver" (a hierarquia abaixo, a
//   mesma regra do painel do gestor). Exportar: "× exportar".
import { randomUUID } from 'node:crypto';
import { applyChange } from '../shared/apply-change.js';
import { NotFoundError, ValidationError } from '../shared/errors.js';
import { caseInsensitiveKey } from '../shared/values.js';
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { ExportTooLargeError, defineGrid, parseGridQuery, projectRow } from '../grid/grid.js';
import { countMatching, pageOf } from '../grid/in-memory.js';
import { gridPage } from '../absences/absence-grids.js';
import { CLT, EXEMPT_SHORT_LABEL, isTimeClockExempt } from '../collaborators/collaborator.js';
import { addDays, checkPeriod, isIsoDate, localDateTime } from '../time-clock/timeline.js';
import { JUSTIFICATION_REASON_REGISTER } from '../time-clock/time-record-service.js';
import { PRESENCE_HOURS_WITHOUT_EXIT, PRESENCE_PUNCH_TOLERANCE } from '../parameters/parameter-definitions.js';
import { hierarchyBelow } from '../manager-panel/manager-panel-service.js';
import { ACCESS_POINT_REGISTER } from './access-points.js';
import { pointsByP2pCode } from './p2p-linking.js';

export const PRESENCE_NOW_MODULE = 'presence-now';
export const PRESENCE_CHECK_MODULE = 'presence-check';
export const PRESENCE_CHECK_TEAM_MODULE = 'presence-check-team';
export const DEFAULT_CHECK_DAYS = 7;
/** Tipo gravado em time_justifications para a justificativa de presença × ponto (as do ponto usam o tipo da ocorrência). */
export const PRESENCE_JUSTIFICATION_KIND = 'presenca';
export const PRESENCE_JUSTIFICATION_ENTITY = 'presence-justification';
export const PRESENCE_JUSTIFICATION = Object.freeze({
  open: 'Sem justificativa',
  pending: 'Justificativa na fila',
  justified: 'Justificada',
  inProgress: 'Dia em andamento', // NSI-13: hoje é só alerta; justifica a partir de amanhã (AO-7)
});
const ID = /^[A-Za-z0-9-]{1,64}$/;
const brDate = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export const PRESENCE_KIND = Object.freeze({ collaborator: 'Colaborador', unlinked: 'Sem ligação com o cadastro', visitor: 'Visitante' });
export const PRESENCE_STATE = Object.freeze({ present: 'Presente', noExit: 'Entrada sem saída' });
export const CHECK_SITUATION = Object.freeze({
  ok: 'Confere',
  time: 'Horário diferente',
  noPunch: 'Passagem sem marcação',
  noPassage: 'Marcação sem passagem',
  noFile: 'Sem arquivo de ponto',
  exempt: EXEMPT_SHORT_LABEL, // ponto (Bruno, 11/12): dispensado de registro de ponto, nunca "sem marcação"
});
const LEVEL_SHORT = Object.freeze({ site: 'No site', posto: 'No posto' });

/** Coluna de lista: { valor na URL e na resposta: texto guardado }; tom por valor. */
const listColumn = (key, label, field, values, tones = {}) => ({
  key,
  label,
  type: 'list',
  field,
  filter: true,
  options: Object.entries(values).map(([value, stored]) => ({
    value,
    stored,
    label: stored,
    ...(tones[value] ? { tone: tones[value] } : {}),
  })),
});
const KIND_VALUES = { colaborador: PRESENCE_KIND.collaborator, 'sem-ligacao': PRESENCE_KIND.unlinked, visitante: PRESENCE_KIND.visitor };
const STATE_VALUES = { presente: PRESENCE_STATE.present, 'sem-saida': PRESENCE_STATE.noExit };
const SITUATION_VALUES = {
  confere: CHECK_SITUATION.ok,
  horario: CHECK_SITUATION.time,
  'sem-marcacao': CHECK_SITUATION.noPunch,
  'sem-passagem': CHECK_SITUATION.noPassage,
  'sem-arquivo': CHECK_SITUATION.noFile,
  dispensado: CHECK_SITUATION.exempt,
};

export const PRESENCE_NOW_GRID = defineGrid({
  id: 'presentes-agora',
  columns: [
    { key: 'pessoa', label: 'Pessoa', type: 'text', field: 'person', filter: true, searchable: true, principal: true },
    { key: 'matricula', label: 'Matrícula', type: 'text', field: 'registration', filter: true, searchable: true, secondary: true },
    listColumn('tipo', 'Tipo', 'kind', KIND_VALUES),
    { key: 'vinculo', label: 'Vínculo', type: 'text', field: 'regime', filter: true },
    { key: 'centrocusto', label: 'Centro de custo', type: 'text', field: 'costCenter', filter: true, searchable: true },
    { key: 'unidade', label: 'Unidade', type: 'text', field: 'unit', filter: true },
    { key: 'ponto', label: 'Última passagem', type: 'text', field: 'point', filter: true },
    { key: 'nivel', label: 'Onde', type: 'text', field: 'level', filter: true },
    { key: 'desde', label: 'Desde', type: 'text', field: 'since', nowrap: true },
    listColumn('situacao', 'Situação', 'state', STATE_VALUES, { presente: 'aprovada', 'sem-saida': 'pendente' }),
  ],
  defaultSort: { key: 'pessoa', direction: 'asc' },
});

export const PRESENCE_CHECK_GRID = defineGrid({
  id: 'presenca-x-ponto',
  columns: [
    { key: 'colaborador', label: 'Colaborador', type: 'text', field: 'collaborator', filter: true, searchable: true, principal: true },
    { key: 'centrocusto', label: 'Centro de custo', type: 'text', field: 'costCenter', filter: true, searchable: true, secondary: true },
    { key: 'data', label: 'Dia', type: 'date', field: 'date', filter: true, nowrap: true },
    { key: 'entrada', label: 'Entrada (P2P)', type: 'text', field: 'firstEntry', nowrap: true },
    { key: 'saida', label: 'Saída (P2P)', type: 'text', field: 'lastExit', nowrap: true },
    { key: 'marcacao1', label: 'Primeira marcação', type: 'text', field: 'firstPunch', nowrap: true },
    { key: 'marcacao2', label: 'Última marcação', type: 'text', field: 'lastPunch', nowrap: true },
    { key: 'diferenca', label: 'Diferença (min)', type: 'number', field: 'difference' },
    listColumn('situacao', 'Situação', 'situation', SITUATION_VALUES, {
      confere: 'aprovada',
      horario: 'pendente',
      'sem-marcacao': 'pendente',
      'sem-passagem': 'aguardando',
    }),
    // NSI-12: só nos dias que pedem justificativa; "Sem justificativa" só onde quem vê pode justificar (gestor direto)
    listColumn(
      'justificativa',
      'Justificativa',
      'justification',
      {
        aberta: PRESENCE_JUSTIFICATION.open,
        fila: PRESENCE_JUSTIFICATION.pending,
        justificada: PRESENCE_JUSTIFICATION.justified,
        'em-andamento': PRESENCE_JUSTIFICATION.inProgress,
      },
      { aberta: 'pendente', fila: 'aguardando', justificada: 'aprovada' },
    ),
  ],
  defaultSort: { key: 'data', direction: 'desc' },
});

/** Situações do dia que o gestor direto justifica. */
const JUSTIFIABLE = new Set([CHECK_SITUATION.time, CHECK_SITUATION.noPunch, CHECK_SITUATION.noPassage]);

const minutesOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Sentido efetivo de um evento: o dele, ou o do ponto no P2P. */
function directionOf(event, p2pPoints) {
  if (event.direction === 'entry' || event.direction === 'exit') return event.direction;
  const point = p2pPoints.get(event.accessPointId ?? '');
  return point?.direction === 'entry' || point?.direction === 'exit' ? point.direction : null;
}

/** Chave da pessoa num evento: colaborador ligado, visitante, ou a matrícula/identificador do P2P. */
function personKey(event) {
  if (event.collaboratorId) return `c:${event.collaboratorId}`;
  if (event.kind === 'invite') return `v:${event.p2pPersonId ?? event.eventId}`;
  if (event.externalEmployeeId) return `m:${event.externalEmployeeId}`;
  return `p:${event.p2pPersonId ?? event.eventId}`;
}

/**
 * Quem está presente agora a partir dos eventos do dia.
 * @param {object[]} events eventos de hoje (qualquer ordem)
 * @param {{ now: Date, people: Map<string, object>, points: Map<string, object>, p2pPoints: Map<string, object>,
 *   hoursWithoutExit: number|null }} context
 */
export function presentNow(events, { now, people, points, p2pPoints, hoursWithoutExit }) {
  const last = new Map();
  const ordered = events
    .filter((event) => event.result === 'granted')
    .map((event) => ({ event, direction: directionOf(event, p2pPoints) }))
    .filter((item) => item.direction !== null)
    .sort((a, b) => a.event.occurredAt.localeCompare(b.event.occurredAt) || a.event.eventId.localeCompare(b.event.eventId));
  for (const item of ordered) last.set(personKey(item.event), item);

  const rows = [];
  for (const [key, { event, direction }] of last) {
    if (direction !== 'entry') continue;
    const person = event.collaboratorId ? (people.get(event.collaboratorId) ?? null) : null;
    const point = points.get(event.accessPointId ?? '') ?? null;
    const p2pPoint = p2pPoints.get(event.accessPointId ?? '') ?? null;
    const hours = (now.getTime() - new Date(event.occurredAt).getTime()) / 3_600_000;
    const kind = person ? PRESENCE_KIND.collaborator : event.kind === 'invite' ? PRESENCE_KIND.visitor : PRESENCE_KIND.unlinked;
    rows.push({
      id: key,
      person: person?.name ?? (kind === PRESENCE_KIND.visitor ? 'Visitante' : 'Sem ligação com o cadastro'),
      registration: kind === PRESENCE_KIND.visitor ? null : (event.externalEmployeeId ?? null),
      kind,
      regime: person ? person.employmentType || CLT : null,
      costCenter: person?.costCenter ?? null,
      unit: point?.unitLabel ?? event.local ?? null,
      point: point?.name ?? p2pPoint?.name ?? event.accessPointId ?? null,
      level: point ? (LEVEL_SHORT[point.level] ?? null) : null,
      levelKey: point?.level ?? null,
      since: localDateTime(event.occurredAt).time,
      state: hoursWithoutExit !== null && hours > hoursWithoutExit ? PRESENCE_STATE.noExit : PRESENCE_STATE.present,
    });
  }

  return rows;
}

/**
 * Presença × ponto de um CLT num dia.
 * @param {{ entries: string[], exits: string[] }} passages horários (hh:mm) do P2P
 * @param {{ punches: { time: string }[], covered: boolean }} day dia da linha do tempo do ponto (B5)
 */
export function checkDay(passages, day, tolerance, { exempt = false } = {}) {
  const entries = [...passages.entries].sort();
  const exits = [...passages.exits].sort();
  const punches = day.punches.map((item) => item.time).sort();
  const firstEntry = entries[0] ?? null;
  const firstPunch = punches[0] ?? null;
  const difference = firstEntry && firstPunch ? Math.abs(minutesOf(firstEntry) - minutesOf(firstPunch)) : null;
  let situation;
  // ponto (Bruno, 11/12): dispensado de registro de ponto não tem alerta de ponto; aparece como "Dispensado"
  if (exempt) situation = CHECK_SITUATION.exempt;
  else if (entries.length + exits.length > 0 && punches.length > 0) {
    situation = tolerance !== null && difference !== null && difference > tolerance ? CHECK_SITUATION.time : CHECK_SITUATION.ok;
  } else if (punches.length > 0) situation = CHECK_SITUATION.noPassage;
  else situation = day.covered ? CHECK_SITUATION.noPunch : CHECK_SITUATION.noFile;
  return {
    firstEntry,
    lastExit: exits.at(-1) ?? null,
    firstPunch,
    lastPunch: punches.length > 1 ? punches.at(-1) : null,
    difference,
    situation,
  };
}

/**
 * @param {{ p2pStore: object, reader: { timelinesFor: Function }, collaborators: { list: () => Promise<object[]> },
 *   hrRecords: { list: (register: string) => Promise<object[]> }, managers: () => Promise<object[]>,
 *   users: () => Promise<object[]>, parameterValue: (key: string) => Promise<unknown>, authorizer: object,
 *   audit: { record: Function }, clock?: () => Date, justifications?: { listJustifications: Function,
 *   insertJustification: Function }, pendingRequests?: () => Promise<object[]>, gate?: object, transaction?: Function,
 *   newId?: () => string }} deps
 *   justifications, pendingRequests, gate, transaction: a justificativa do gestor direto (NSI-12); sem eles, só leitura.
 */
export function createPresenceService({
  p2pStore,
  reader,
  collaborators,
  hrRecords,
  managers,
  users,
  parameterValue,
  authorizer,
  audit,
  clock = () => new Date(),
  justifications = { listJustifications: async () => [], insertJustification: null },
  pendingRequests = async () => [],
  gate = null,
  transaction = undefined,
  newId = randomUUID,
}) {
  const numberParameter = async (key) => {
    const value = await parameterValue(key);
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  };

  async function nowRows() {
    const now = clock();
    const today = localDateTime(now).date;
    const [events, people, records, p2pPoints, hoursWithoutExit] = await Promise.all([
      p2pStore.listEvents({ from: `${today}T00:00:00.000-03:00`, to: now.toISOString() }),
      collaborators.list(),
      hrRecords.list(ACCESS_POINT_REGISTER),
      p2pStore.listAccessPoints(),
      numberParameter(PRESENCE_HOURS_WITHOUT_EXIT),
    ]);
    const rows = presentNow(events, {
      now,
      people: new Map(people.map((person) => [person.id, person])),
      points: pointsByP2pCode(records),
      p2pPoints: new Map(p2pPoints.map((point) => [point.accessPointId, point])),
      hoursWithoutExit,
    });
    const present = rows.filter((row) => row.state === PRESENCE_STATE.present);
    const units = new Map();
    for (const row of present) units.set(row.unit ?? '—', (units.get(row.unit ?? '—') ?? 0) + 1);
    return {
      rows,
      at: localDateTime(now),
      totals: {
        present: present.length,
        site: present.filter((row) => row.levelKey === 'site').length,
        posto: present.filter((row) => row.levelKey === 'posto').length,
        visitors: present.filter((row) => row.kind === PRESENCE_KIND.visitor).length,
        unlinked: present.filter((row) => row.kind === PRESENCE_KIND.unlinked).length,
        noExit: rows.length - present.length,
        units: [...units.entries()].map(([unit, count]) => ({ unit, count })).sort((a, b) => a.unit.localeCompare(b.unit, 'pt-BR')),
      },
      regras: {
        horasSemSaida: hoursWithoutExit,
        nota:
          hoursWithoutExit === null ? 'Ainda sem a regra para entrada sem saída: quem entrou hoje e não saiu aparece como presente.' : null,
      },
    };
  }

  /** null = todos os CLT; senão, os centros de custo da hierarquia abaixo de quem vê. */
  async function checkScope(identity, action) {
    if (await authorizer.can(identity, PRESENCE_CHECK_MODULE, action)) return null;
    await authorizer.ensure(identity, PRESENCE_CHECK_TEAM_MODULE, action);
    const [allManagers, allUsers, people] = await Promise.all([managers(), users(), collaborators.list()]);
    return new Set(hierarchyBelow(identity.userId, { managers: allManagers, users: allUsers, people }).keys());
  }

  function periodOf({ from = null, to = null }) {
    const today = localDateTime(clock()).date;
    const end = to ?? addDays(today, -1);
    const start = from ?? addDays(end, -(DEFAULT_CHECK_DAYS - 1));
    const period = checkPeriod(start, end);
    if (!period.ok) throw new ValidationError('invalid-period', period.message, { field: 'periodo' });
    return { from: start, to: end };
  }

  /** Centros de custo de que a pessoa é gestora direta (nível 1 da hierarquia). */
  async function directScope(identity) {
    const [allManagers, allUsers, people] = await Promise.all([managers(), users(), collaborators.list()]);
    const below = hierarchyBelow(identity.userId, { managers: allManagers, users: allUsers, people });
    return new Set([...below].filter(([, entry]) => entry.depth === 1).map(([key]) => key));
  }

  /** null = quem vê não justifica (vê a situação de todas); senão, os centros de custo que justifica. */
  async function justifyScope(identity) {
    if (!(await authorizer.can(identity, PRESENCE_CHECK_TEAM_MODULE, 'create'))) return null;
    return directScope(identity);
  }

  /** O dia de um colaborador da equipe DIRETA de quem pede (fora dela, ou sem passagem nem marcação = não existe). */
  async function directRow(identity, raw) {
    await authorizer.ensure(identity, PRESENCE_CHECK_TEAM_MODULE, 'create');
    const text = (value) => (typeof value === 'string' ? value.trim() : '');
    const input = { collaboratorId: text(raw?.collaboratorId), date: text(raw?.date), reasonId: text(raw?.reasonId) };
    if (!isIsoDate(input.date)) throw new ValidationError('invalid-date', 'Informe o dia.', { field: 'dia' });
    if (!ID.test(input.collaboratorId)) throw new NotFoundError();
    const direct = await directScope(identity);
    const period = { from: input.date, to: input.date };
    const [row] = (await checkRows(direct, period, { justifiable: direct, onlyId: input.collaboratorId })).rows;
    if (!row) throw new NotFoundError();
    return { input, row };
  }

  const pendingKey = (request) => {
    const input = request.replay?.args?.input ?? {};
    return `${input.collaboratorId}|${input.date}`;
  };

  async function checkRows(scope, period, { justifiable = null, onlyId = null } = {}) {
    const people = (await collaborators.list()).filter(
      (person) =>
        person.status !== 'terminated' &&
        (onlyId === null || person.id === onlyId) &&
        (person.employmentType || CLT) === CLT &&
        (scope === null || (Boolean(person.costCenter) && scope.has(caseInsensitiveKey(person.costCenter)))),
    );
    const ids = new Set(people.map((person) => person.id));
    const [{ timelines }, events, p2pPoints, tolerance, stored, pending] = await Promise.all([
      reader.timelinesFor(people, period.from, period.to),
      p2pStore.listEvents({ from: `${addDays(period.from, -1)}T00:00:00.000Z`, to: `${addDays(period.to, 1)}T23:59:59.999Z` }),
      p2pStore.listAccessPoints(),
      numberParameter(PRESENCE_PUNCH_TOLERANCE),
      justifications.listJustifications(onlyId === null ? {} : { collaboratorId: onlyId }),
      pendingRequests(),
    ]);
    const done = new Set(
      stored.filter((item) => item.kind === PRESENCE_JUSTIFICATION_KIND).map((item) => `${item.collaboratorId}|${item.date}`),
    );
    const queued = new Set(pending.map(pendingKey));
    const pointMap = new Map(p2pPoints.map((point) => [point.accessPointId, point]));
    const passages = new Map();
    for (const event of events) {
      if (!ids.has(event.collaboratorId) || event.result !== 'granted') continue;
      const direction = directionOf(event, pointMap);
      if (direction === null) continue;
      const local = localDateTime(event.occurredAt);
      if (local.date < period.from || local.date > period.to) continue;
      const key = `${event.collaboratorId}|${local.date}`;
      const entry = passages.get(key) ?? { entries: [], exits: [] };
      (direction === 'entry' ? entry.entries : entry.exits).push(local.time);
      passages.set(key, entry);
    }

    const today = localDateTime(clock()).date;
    const rows = [];
    for (const person of people) {
      for (const day of timelines.get(person.id) ?? []) {
        const key = `${person.id}|${day.date}`;
        const dayPassages = passages.get(key) ?? { entries: [], exits: [] };
        if (dayPassages.entries.length + dayPassages.exits.length === 0 && day.punches.length === 0) continue;
        const checked = checkDay(dayPassages, day, tolerance, { exempt: isTimeClockExempt(person) });
        const canJustifyRow =
          justifiable === null || (Boolean(person.costCenter) && justifiable.has(caseInsensitiveKey(person.costCenter)));
        rows.push({
          id: key,
          collaboratorId: person.id,
          collaborator: person.name,
          costCenter: person.costCenter ?? null,
          date: day.date,
          ...checked,
          punches: day.punches.map((item) => item.time),
          justification: !JUSTIFIABLE.has(checked.situation)
            ? null
            : day.date >= today && !done.has(key) && !queued.has(key)
              ? PRESENCE_JUSTIFICATION.inProgress
              : done.has(key)
                ? PRESENCE_JUSTIFICATION.justified
                : queued.has(key)
                  ? PRESENCE_JUSTIFICATION.pending
                  : canJustifyRow
                    ? PRESENCE_JUSTIFICATION.open
                    : null,
        });
      }
    }

    return {
      rows,
      regras: {
        tolerancia: tolerance,
        nota:
          tolerance === null ? 'Ainda sem a tolerância entre a entrada no P2P e a marcação: a diferença de horário não é apontada.' : null,
      },
    };
  }

  async function csvOf(grid, rows, entries, now) {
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
  }

  return Object.freeze({
    async now(identity, entries) {
      await authorizer.ensure(identity, PRESENCE_NOW_MODULE, 'view');
      const { rows, ...rest } = await nowRows();
      return {
        ...gridPage(PRESENCE_NOW_GRID, rows, entries),
        ...rest,
        canExport: await authorizer.can(identity, PRESENCE_NOW_MODULE, 'export'),
      };
    },

    // Permissão própria (presence-now:export; nenhum grupo recebe por padrão) e registro na auditoria de quem exportou e quando —
    // só a lista e a quantidade de linhas, nunca nomes nem filtros digitados. Sem o registro, sem arquivo.
    async exportNow(identity, entries, correlationId) {
      await authorizer.ensure(identity, PRESENCE_NOW_MODULE, 'export');
      const exported = await csvOf(PRESENCE_NOW_GRID, (await nowRows()).rows, entries, clock());
      await audit.record({
        actorUserId: identity.userId,
        operation: 'export',
        entityType: 'presence-export',
        entityId: PRESENCE_NOW_GRID.id,
        after: { lista: PRESENCE_NOW_GRID.id, linhas: exported.total },
        correlationId,
      });
      return exported;
    },

    async check(identity, entries, range = {}) {
      const scope = await checkScope(identity, 'view');
      const period = periodOf(range);
      const justifiable = await justifyScope(identity);
      const { rows, regras } = await checkRows(scope, period, { justifiable });
      const canExport =
        (await authorizer.can(identity, PRESENCE_CHECK_MODULE, 'export')) ||
        (scope !== null && (await authorizer.can(identity, PRESENCE_CHECK_TEAM_MODULE, 'export')));
      return {
        ...gridPage(PRESENCE_CHECK_GRID, rows, entries),
        ...period,
        today: localDateTime(clock()).date, // NSI-13: alerta antecipado
        regras,
        canExport,
        canJustify: justifiable !== null && justifiable.size > 0,
      };
    },

    /** O dia a justificar (tela do gestor direto). */
    async day(identity, raw) {
      const { row } = await directRow(identity, raw);
      return projectRow(row, PRESENCE_CHECK_GRID.columns);
    },

    /** Motivos ativos para justificar (o mesmo cadastro do RH da B5). */
    async reasons(identity) {
      await authorizer.ensure(identity, PRESENCE_CHECK_TEAM_MODULE, 'create');
      return (await hrRecords.list(JUSTIFICATION_REASON_REGISTER))
        .filter((record) => record.active === true)
        .map((record) => ({ id: record.id, name: record.name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    },

    /**
     * NSI-12 — justificativa do gestor direto para a diferença entre P2P e ponto de um dia. Sem `approval` vira pedido na
     * Central (etapa do RH, v2.4 §9.1); com `approval` (o executor) confere de novo e grava.
     */
    async justify(identity, raw, correlationId, { approval = null, id = null } = {}) {
      const { input, row } = await directRow(identity, raw);
      const reason = (await hrRecords.list(JUSTIFICATION_REASON_REGISTER)).find(
        (record) => record.id === input.reasonId && record.active === true,
      );
      if (!reason) throw new ValidationError('invalid-reason', 'Escolha um motivo ativo.', { field: 'motivo' });
      if (!JUSTIFIABLE.has(row.situation)) {
        throw new ValidationError('nothing-to-justify', 'Neste dia não há diferença entre a presença e o ponto para justificar.', {
          field: 'dia',
        });
      }

      if (row.justification === PRESENCE_JUSTIFICATION.inProgress) {
        throw new ValidationError('day-in-progress', 'O dia ainda não terminou: a justificativa abre a partir de amanhã.', {
          field: 'dia',
        });
      }

      if (row.justification === PRESENCE_JUSTIFICATION.justified) {
        throw new ValidationError('already-justified', 'Este dia já foi justificado.');
      }

      const justificationId = id ?? newId();
      const after = {
        colaborador: row.collaborator,
        centroCusto: row.costCenter ?? '—',
        dia: brDate(input.date),
        situacao: row.situation,
        passagens:
          [row.firstEntry && `entrada ${row.firstEntry}`, row.lastExit && `saída ${row.lastExit}`].filter(Boolean).join(', ') || 'Nenhuma',
        marcacoes: row.punches.length === 0 ? 'Nenhuma' : row.punches.join(', '),
        motivo: reason.name,
      };
      return applyChange(
        { gate, audit, transaction },
        {
          actorUserId: identity.userId,
          actorLogin: identity.login,
          module: PRESENCE_CHECK_TEAM_MODULE,
          operation: 'create',
          entityType: PRESENCE_JUSTIFICATION_ENTITY,
          entityId: justificationId,
          correlationId,
          approval,
          proposal: {
            label: `Justificativa de presença × ponto (${row.situation}): ${row.collaborator}, ${after.dia}`,
            lockKey: `presence-justification:${input.collaboratorId}|${input.date}`,
            before: null,
            after,
            routing: { steps: [{ kind: 'hr' }] },
            replay: { action: 'justify', args: { id: justificationId, input } },
          },
        },
        async () => {
          const record = {
            id: justificationId,
            collaboratorId: input.collaboratorId,
            date: input.date,
            kind: PRESENCE_JUSTIFICATION_KIND,
            reasonId: reason.id,
            requestId: approval?.requestId ?? null,
            requestedBy: identity.userId,
            approvedAt: clock(),
          };
          await justifications.insertJustification(record);
          return { before: null, after, result: record };
        },
      );
    },

    async exportCheck(identity, entries, range = {}) {
      const scope = await checkScope(identity, 'export');
      const { rows } = await checkRows(scope, periodOf(range));
      return csvOf(PRESENCE_CHECK_GRID, rows, entries, clock());
    },
  });
}

/** Executor da fila: refaz a justificativa de presença × ponto aprovada como quem pediu, com o mesmo id. */
export const presenceJustificationExecutor = (service) => (request, approval) => {
  if (request.replay.action !== 'justify') throw new Error(`Presença × ponto: ação desconhecida na fila (${request.replay.action}).`);
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { id, input } = request.replay.args;
  return service.justify(identity, input, request.correlationId, { approval, id });
};
