// Onda 2 / B4 (04 [DEF]: "Férias só com saldo; limite parametrizável de dias acumulados; alerta dos dias pendentes de gozo.
// Saldos iniciais vêm de planilha do DP, pelo importador (40).") — Saldos de férias.
//
// - Carga: planilha CSV ou Excel com prévia linha a linha (CPF + empresa → colaborador, D55), tudo ou nada, e UM pedido na
//   fila com etapa do DP (40: "gravação só depois da conferência do DP"; quem envia não aprova, D51). Recarregar substitui o
//   saldo de referência; a mesma planilha de novo não muda nada.
// - [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] o layout da planilha da Meire ainda não chegou: colunas CPF, Empresa, Saldo (dias) e Data
//   de referência, em dias inteiros (ON2-10). Os nomes aceitam variações (como no DE → PARA).
// - Saldo disponível = saldo de referência − dias das ausências aprovadas que usam o saldo e começam na data de referência ou
//   depois − dias dos pedidos desse tipo ainda na fila (reservados). Sem saldo carregado: null (o pedido de férias é recusado).
// - Alerta (dias pendentes de gozo): só com o limite do catálogo de parâmetros (ON2-5). Sem valor, a tela diz "sem limite
//   definido" e nenhum alerta é calculado.
import { randomUUID } from 'node:crypto';
import { applyChange } from '../shared/apply-change.js';
import { ValidationError } from '../shared/errors.js';
import { caseInsensitiveKey, isValidCpf, normalizeText } from '../shared/values.js';
import { safeFileName } from '../import/input-contract.js';
import { accumulationStatus } from './absence-engine.js';
import { BALANCE_GRID, BALANCE_STATUS, gridPage } from './absence-grids.js';

export const BALANCE_MODULE = 'vacation-balances';
export const BALANCE_ENTITY = 'vacation-balance';
export const MAX_BALANCE_ROWS = 5000;
const MAX_BALANCE_DAYS = 365;

/** [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] ON2-10: o layout da planilha do DP. */
export const BALANCE_COLUMNS = Object.freeze([
  Object.freeze({ key: 'cpf', header: 'CPF', aliases: ['cpf do colaborador'] }),
  Object.freeze({ key: 'company', header: 'Empresa', aliases: ['codigo da empresa', 'cod empresa'] }),
  Object.freeze({ key: 'days', header: 'Saldo (dias)', aliases: ['saldo', 'saldo de ferias', 'dias'] }),
  Object.freeze({ key: 'referenceDate', header: 'Data de referência', aliases: ['data de referencia', 'referencia', 'data'] }),
]);

const headerKey = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const maskCpf = (cpf) => `***.${cpf.slice(3, 6)}.***-${cpf.slice(9)}`;
const br = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** dd/mm/aaaa ou aaaa-mm-dd → aaaa-mm-dd (data real), ou null. */
function isoOf(value) {
  const text = String(value ?? '').trim();
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text) ?? /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const [y, m, d] = text.includes('/') ? [match[3], match[2], match[1]] : [match[1], match[2], match[3]];
  const iso = `${y}-${m}-${d}`;
  const date = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso ? null : iso;
}

/**
 * @param {{ store: object, collaborators: { list: () => Promise<object[]> }, pendingRequests: () => Promise<object[]>,
 *   limitDays: () => Promise<number|null>, teamCostCenters: (userId: string) => Promise<string[]>,
 *   authorizer: object, gate: object, audit: object, transaction?: Function, clock?: () => Date, newId?: () => string }} deps
 *   pendingRequests: os pedidos de ausência na fila (para reservar o saldo). limitDays: o parâmetro ON2-5 (null sem valor).
 */
export function createVacationBalanceService({
  store,
  collaborators,
  pendingRequests,
  limitDays,
  teamCostCenters,
  authorizer,
  gate,
  audit,
  transaction,
  clock = () => new Date(),
  newId = randomUUID,
}) {
  async function availableFor(collaboratorId, { ignoreId = null } = {}) {
    const balance = await store.getBalance(collaboratorId);
    if (!balance) return null;
    const used = (await store.listAbsences({ collaboratorId }))
      .filter((item) => item.status === 'approved' && item.usesBalance && item.from >= balance.referenceDate && item.id !== ignoreId)
      .reduce((total, item) => total + item.days, 0);
    const reserved = (await pendingRequests())
      .filter((request) => {
        const args = request.replay?.args;
        return (
          args?.input?.collaboratorId === collaboratorId &&
          args.usesBalance === true &&
          args.id !== ignoreId &&
          args.input.from >= balance.referenceDate
        );
      })
      .reduce((total, request) => total + (request.replay.args.days ?? 0), 0);
    return balance.days - used - reserved;
  }

  async function preview(identity, table) {
    await authorizer.ensure(identity, BALANCE_MODULE, 'create');
    const positions = BALANCE_COLUMNS.map((column) => {
      const wanted = [column.header, ...column.aliases].map(headerKey);
      return table.header.findIndex((name) => wanted.includes(headerKey(name)));
    });
    const missing = BALANCE_COLUMNS.filter((_, index) => positions[index] < 0).map((column) => column.header);
    if (missing.length > 0) {
      throw new ValidationError('missing-columns', `Faltam colunas na planilha: ${missing.join(', ')}.`, {
        field: 'arquivo',
        columns: missing,
      });
    }

    if (table.records.length === 0)
      throw new ValidationError('no-data-rows', 'A planilha não tem linhas (só o cabeçalho).', { field: 'arquivo' });
    if (table.records.length > MAX_BALANCE_ROWS) {
      throw new ValidationError('too-many-rows', `A planilha tem mais de ${MAX_BALANCE_ROWS} linhas.`, { field: 'arquivo' });
    }

    const people = await collaborators.list();
    const byKey = new Map(people.map((item) => [`${item.cpf}|${caseInsensitiveKey(item.companyCode ?? '')}`, item]));
    const rows = [];
    for (const { line, values } of table.records) {
      const value = (key) => String(values[positions[BALANCE_COLUMNS.findIndex((column) => column.key === key)]] ?? '').trim();
      const cpf = value('cpf').replace(/\D/g, '').padStart(11, '0');
      const company = normalizeText(value('company'));
      const errors = [];
      if (!isValidCpf(cpf)) errors.push('CPF inválido');
      if (company === '') errors.push('empresa vazia');
      const daysText = value('days').replace(',', '.');
      const days = /^\d{1,3}$/.test(daysText) ? Number(daysText) : null;
      if (days === null || days > MAX_BALANCE_DAYS) errors.push(`saldo precisa ser um número inteiro de dias, de 0 a ${MAX_BALANCE_DAYS}`);
      const referenceDate = isoOf(value('referenceDate'));
      if (!referenceDate) errors.push('data de referência inválida (dd/mm/aaaa)');
      const collaborator = errors.length === 0 ? (byKey.get(`${cpf}|${caseInsensitiveKey(company)}`) ?? null) : null;
      if (errors.length === 0 && !collaborator) errors.push('nenhum colaborador com este CPF nesta empresa (D55)');
      const current = collaborator ? await store.getBalance(collaborator.id) : null;
      const status =
        errors.length > 0
          ? 'erro'
          : !current
            ? 'nova'
            : current.days === days && current.referenceDate === referenceDate
              ? 'igual'
              : 'alterada';
      rows.push({
        line,
        collaboratorId: collaborator?.id ?? null,
        colaborador: collaborator?.name ?? null,
        cpf: isValidCpf(cpf) ? maskCpf(cpf) : '(inválido)', // só mascarado na tela (como na prévia do ponto, ON2-6)
        empresa: company,
        dias: days,
        dataReferencia: referenceDate,
        anterior: current ? `${current.days} dias em ${br(current.referenceDate)}` : null,
        status,
        error: errors.length > 0 ? `${errors.join('; ')}.` : null,
      });
    }

    const seen = new Map();
    for (const row of rows.filter((item) => item.collaboratorId))
      seen.set(row.collaboratorId, [...(seen.get(row.collaboratorId) ?? []), row.line]);
    for (const row of rows) {
      const lines = row.collaboratorId ? seen.get(row.collaboratorId) : null;
      if (lines && lines.length > 1) {
        row.status = 'erro';
        row.error = `Colaborador repetido na planilha (linhas ${lines.join(', ')}).`;
      }
    }

    const count = (status) => rows.filter((row) => row.status === status).length;
    return {
      rows,
      totals: { linhas: rows.length, novas: count('nova'), alteradas: count('alterada'), iguais: count('igual'), erros: count('erro') },
    };
  }

  return Object.freeze({
    availableFor,

    preview,

    /** Um pedido com todas as linhas novas ou alteradas; tudo ou nada. */
    async submitLoad(identity, table, fileName, correlationId) {
      const result = await preview(identity, table);
      if (result.totals.erros > 0) {
        throw new ValidationError(
          'batch-has-errors',
          'A planilha tem linhas com erro: corrija e envie de novo. Com erro, nada é enviado.',
          {
            field: 'arquivo',
          },
        );
      }

      const changed = result.rows.filter((row) => row.status === 'nova' || row.status === 'alterada');
      if (changed.length === 0) {
        throw new ValidationError('nothing-to-change', 'Nada novo: todos os saldos da planilha já estão carregados, iguais.', {
          field: 'arquivo',
        });
      }

      const loadId = newId();
      const name = safeFileName(fileName) || 'planilha';
      const rows = changed.map((row) => ({ collaboratorId: row.collaboratorId, days: row.dias, referenceDate: row.dataReferencia }));
      return applyChange(
        { gate, audit, transaction },
        {
          actorUserId: identity.userId,
          actorLogin: identity.login,
          module: BALANCE_MODULE,
          operation: 'import',
          entityType: BALANCE_ENTITY,
          entityId: `carga:${loadId}`,
          correlationId,
          proposal: {
            label: `Saldos de férias: planilha ${name} (${changed.length} colaboradores)`,
            lockKey: 'vacation-balances:carga',
            before: null,
            after: {
              arquivo: name,
              novas: result.totals.novas,
              alteradas: result.totals.alteradas,
              iguais: result.totals.iguais,
              itens: changed.map((row) => ({
                colaborador: row.colaborador,
                antes: row.anterior,
                depois: `${row.dias} dias em ${br(row.dataReferencia)}`,
              })),
            },
            routing: { steps: [{ kind: 'dp' }] },
            replay: { action: 'load', args: { loadId, rows } },
          },
        },
        () => {
          throw new TypeError('A carga de saldos só é gravada pelo executor da fila.');
        },
      );
    },

    /** Executor: grava cada saldo aprovado (o colaborador precisa continuar existindo). */
    async applyLoad(identity, { loadId, rows }, correlationId, { approval }) {
      const people = new Set((await collaborators.list()).map((item) => item.id));
      const missing = rows.filter((row) => !people.has(row.collaboratorId)).length;
      if (missing > 0)
        throw new ValidationError('collaborator-gone', `${missing} colaborador(es) da planilha não existem mais. Envie de novo.`);
      return applyChange(
        { gate, audit, transaction },
        {
          actorUserId: identity.userId,
          actorLogin: identity.login,
          module: BALANCE_MODULE,
          operation: 'import',
          entityType: BALANCE_ENTITY,
          entityId: `carga:${loadId}`,
          correlationId,
          approval,
          proposal: { label: 'Saldos de férias', lockKey: 'vacation-balances:carga', before: null, after: { linhas: rows.length } },
        },
        async () => {
          for (const row of rows) {
            await store.saveBalance({
              collaboratorId: row.collaboratorId,
              days: row.days,
              referenceDate: row.referenceDate,
              loadId,
              loadedAt: clock(),
            });
          }

          return { before: null, after: { linhas: rows.length }, result: { id: loadId, rows: rows.length } };
        },
      );
    },

    /** Saldos com o disponível e o alerta: todos ("Saldos de férias × ver") ou a equipe ("Férias e ausências da minha equipe × ver"). */
    async list(identity) {
      let scope = null;
      if (!(await authorizer.can(identity, BALANCE_MODULE, 'view'))) {
        await authorizer.ensure(identity, 'absences-team', 'view');
        scope = new Set((await teamCostCenters(identity.userId)).map((code) => caseInsensitiveKey(code)));
      }

      const limit = await limitDays();
      const people = (await collaborators.list()).filter(
        (item) => item.status !== 'terminated' && (!scope || (item.costCenter && scope.has(caseInsensitiveKey(item.costCenter)))),
      );
      const rows = [];
      for (const person of people) {
        const balance = await store.getBalance(person.id);
        const available = balance ? await availableFor(person.id) : null;
        const alert = available === null || limit === null ? null : accumulationStatus(available, { limitDays: limit });
        rows.push({
          id: person.id,
          collaboratorId: person.id,
          collaborator: person.name,
          costCenter: person.costCenter ?? null,
          balanceStatus: balance ? BALANCE_STATUS.loaded : BALANCE_STATUS.missing,
          referenceDays: balance?.days ?? null,
          referenceDate: balance?.referenceDate ?? null,
          available,
          alert: alert ? (alert.overLimit ? `Passa do limite em ${alert.excessDays} dias` : 'Dentro do limite') : null,
        });
      }

      return {
        limit,
        // ON2-5: o código da pergunta fica só na documentação
        limitNote:
          limit === null
            ? 'Sem limite definido: o alerta de dias acumulados aparece quando o limite for definido.'
            : `Limite: ${limit} dias.`,
        rows: rows.sort((a, b) => a.collaborator.localeCompare(b.collaborator, 'pt-BR')),
      };
    },

    /** Os saldos no grid padrão (F38), com a nota do limite (ON2-5). */
    async grid(identity, entries) {
      const { limit, limitNote, rows } = await this.list(identity);
      return { ...gridPage(BALANCE_GRID, rows, entries), limit, limitNote };
    },
  });
}

/** Executor da fila (carga de saldos aprovada pelo DP). */
export const vacationBalanceExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  if (request.replay.action !== 'load') throw new TypeError(`Ação desconhecida na fila: ${request.replay.action}`);
  return service.applyLoad(identity, request.replay.args, request.correlationId, { approval });
};
