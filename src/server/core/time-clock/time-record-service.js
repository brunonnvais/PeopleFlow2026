// Onda 2 / B5 (05) — Ponto do colaborador: linha do tempo (marcações importadas + ausências aprovadas + feriados e dias
// emendados), as ocorrências (falta no D+1, atraso, marcações ímpares) e as justificativas, que vão à Central.
//
// - Quem vê: "Ponto e ocorrências × ver" (todos) ou "… da minha equipe × ver" (os centros de custo de que é gestor). O escopo
//   vem da identidade (P4), nunca do navegador.
// - Justificar: "… × criar". Motivo do cadastro do RH "Motivos de justificativa do ponto" (sem texto livre). Vira pedido na
//   Central com etapa do DP; quem pede não aprova (D51). AM-12 [PROPOSTA — BRUNO DECIDE]: a v2.4 §9.1 diz "Gestor direto
//   justifica → RH valida"; a troca DP → RH está pronta atrás de PF_PONTO_JUSTIFICATIVA_RH=sim (desligada por padrão). [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] ON2-13 (quem justifica, quem aprova,
//   a lista de motivos). Falta por doença vira pedido de ausência com atestado (B3), não justificativa.
// - A ocorrência é recalculada na aprovação: se não existir mais (ex.: o arquivo do dia chegou depois), o pedido é recusado.
// - Só arquivo fictício até o registro LGPD do ponto (P-151): o que está gravado em time_punches.
import { randomUUID } from 'node:crypto';
import { applyChange } from '../shared/apply-change.js';
import { NotFoundError, ValidationError } from '../shared/errors.js';
import { caseInsensitiveKey } from '../shared/values.js';
import { defineGrid } from '../grid/grid.js';
import { gridPage } from '../absences/absence-grids.js';
import { OCCURRENCE, OCCURRENCE_LABELS, addDays, checkPeriod, isIsoDate } from './timeline.js';
import { createTimelineReader } from './timeline-reader.js';
import { isTimeClockExempt } from '../collaborators/collaborator.js';

export const TIME_RECORDS_MODULE = 'time-records';
export const TIME_RECORDS_TEAM_MODULE = 'time-records-team';
export const JUSTIFICATION_ENTITY = 'time-justification';
export const JUSTIFICATION_REASON_REGISTER = 'justification-reasons';
export const OCCURRENCE_SITUATION = Object.freeze({
  open: 'Sem justificativa',
  pending: 'Justificativa na fila',
  justified: 'Justificada',
});
/** Período padrão das ocorrências: os últimos 31 dias até ontem (D+1). */
export const DEFAULT_OCCURRENCE_DAYS = 31;
const ID = /^[A-Za-z0-9-]{1,64}$/;
const br = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export const OCCURRENCE_GRID = defineGrid({
  id: 'ocorrencias-do-ponto',
  columns: [
    { key: 'colaborador', label: 'Colaborador', type: 'text', field: 'collaborator', filter: true, searchable: true, principal: true },
    { key: 'centrocusto', label: 'Centro de custo', type: 'text', field: 'costCenter', filter: true, searchable: true, secondary: true },
    { key: 'data', label: 'Dia', type: 'date', field: 'date', filter: true, nowrap: true },
    {
      key: 'ocorrencia',
      label: 'Ocorrência',
      type: 'list',
      field: 'kindLabel',
      filter: true,
      options: Object.entries(OCCURRENCE_LABELS).map(([value, label]) => ({ value, stored: label, label })),
    },
    {
      key: 'situacao',
      label: 'Situação',
      type: 'list',
      field: 'situation',
      filter: true,
      options: [
        { value: 'aberta', stored: OCCURRENCE_SITUATION.open, label: OCCURRENCE_SITUATION.open, tone: 'pendente' },
        { value: 'fila', stored: OCCURRENCE_SITUATION.pending, label: OCCURRENCE_SITUATION.pending, tone: 'aguardando' },
        { value: 'justificada', stored: OCCURRENCE_SITUATION.justified, label: OCCURRENCE_SITUATION.justified, tone: 'aprovada' },
      ],
    },
  ],
  defaultSort: { key: 'data', direction: 'desc' },
});

/**
 * @param {{ store: object, absenceStore: object, hrRecords: { list: (register: string) => Promise<object[]> },
 *   collaborators: { findById: Function, list: () => Promise<object[]> }, costCenters: () => Promise<object[]>,
 *   bridge: { listCampaigns: Function, listForms: Function }, teamCostCenters: (userId: string) => Promise<string[]>,
 *   pendingRequests: () => Promise<object[]>, policy: () => Promise<object>, authorizer: object, gate: object, audit: object,
 *   transaction?: Function, clock?: () => Date, newId?: () => string, validator?: 'dp' | 'hr' }} deps
 *   validator: quem valida a justificativa na Central (AM-12; padrão 'dp', como hoje).
 */
export function createTimeRecordService({
  store,
  absenceStore,
  hrRecords,
  collaborators,
  costCenters,
  bridge,
  teamCostCenters,
  pendingRequests,
  policy,
  authorizer,
  gate,
  audit,
  transaction,
  clock = () => new Date(),
  newId = randomUUID,
  validator = 'dp',
}) {
  if (validator !== 'dp' && validator !== 'hr') throw new Error('Ponto: o validador da justificativa é dp ou hr.');
  async function scopeOf(identity, action) {
    if (await authorizer.can(identity, TIME_RECORDS_MODULE, action)) return null;
    await authorizer.ensure(identity, TIME_RECORDS_TEAM_MODULE, action);
    return new Set((await teamCostCenters(identity.userId)).map((code) => caseInsensitiveKey(code)));
  }

  const inScope = (scope, collaborator) =>
    scope === null || (Boolean(collaborator?.costCenter) && scope.has(caseInsensitiveKey(collaborator.costCenter)));

  async function collaboratorInScope(scope, collaboratorId) {
    const collaborator =
      typeof collaboratorId === 'string' && ID.test(collaboratorId) ? await collaborators.findById(collaboratorId) : null;
    if (!collaborator || !inScope(scope, collaborator)) throw new NotFoundError();
    return collaborator;
  }

  const reader = createTimelineReader({ store, absenceStore, hrRecords, costCenters, bridge, policy, clock });
  const { context, timelineOf, instantsOf, today } = reader;

  const pendingKey = (request) => {
    const input = request.replay?.args?.input ?? {};
    return `${input.collaboratorId}|${input.date}|${input.kind}`;
  };

  function readJustification(raw) {
    const text = (value) => (typeof value === 'string' ? value.trim() : '');
    const input = {
      collaboratorId: text(raw?.collaboratorId),
      date: text(raw?.date),
      kind: text(raw?.kind),
      reasonId: text(raw?.reasonId),
    };
    if (!isIsoDate(input.date)) throw new ValidationError('invalid-date', 'Informe o dia da ocorrência.', { field: 'data' });
    if (!Object.hasOwn(OCCURRENCE_LABELS, input.kind)) {
      throw new ValidationError('invalid-occurrence', 'Escolha a ocorrência.', { field: 'ocorrencia' });
    }

    return input;
  }

  function presentPolicy(current) {
    return {
      faltas: current.absenceRuleOn,
      atrasos: current.lateRuleOn,
      nota:
        current.absenceRuleOn && current.lateRuleOn
          ? null
          : [current.absenceRuleOn ? null : 'faltas', current.lateRuleOn ? null : 'atrasos (sem a tolerância por marcação ou por dia)']
              .filter(Boolean)
              .join(' e '),
    };
  }

  const service = Object.freeze({
    /** Quem valida a justificativa na Central (texto de tela): DP, ou RH com a AM-12 ligada. */
    validatorLabel: validator === 'hr' ? 'RH' : 'DP',

    /** Colaboradores que a pessoa alcança (ativos e afastados), para escolher a linha do tempo. */
    async people(identity) {
      const scope = await scopeOf(identity, 'view');
      return (await collaborators.list())
        .filter((item) => item.status !== 'terminated' && inScope(scope, item))
        .map((item) => ({ id: item.id, name: item.name, costCenter: item.costCenter ?? null }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    },

    /** Linha do tempo de um colaborador no período (até 62 dias). */
    async timeline(identity, collaboratorId, from, to) {
      const scope = await scopeOf(identity, 'view');
      const collaborator = await collaboratorInScope(scope, collaboratorId);
      const period = checkPeriod(from, to);
      if (!period.ok) throw new ValidationError('invalid-period', period.message, { field: 'periodo' });
      const ctx = await context();
      const [punches, absences, justifications, pending] = await Promise.all([
        store.listPunches({ collaboratorId: collaborator.id, ...instantsOf(from, to) }),
        absenceStore.listAbsences({ collaboratorId: collaborator.id }),
        store.listJustifications({ collaboratorId: collaborator.id }),
        pendingRequests(),
      ]);
      const days = await timelineOf(ctx, collaborator, from, to, punches, absences, justifications);
      const queued = new Set(pending.map(pendingKey));
      return {
        collaborator: {
          id: collaborator.id,
          name: collaborator.name,
          costCenter: collaborator.costCenter ?? null,
          exempt: isTimeClockExempt(collaborator), // ponto (Bruno, 11/12): "Dispensado"
        },
        regras: presentPolicy(ctx.policy),
        days: days.map((day) => ({
          ...day,
          occurrences: day.occurrences.map((item) => ({
            ...item,
            situation: item.justified
              ? OCCURRENCE_SITUATION.justified
              : queued.has(`${collaborator.id}|${day.date}|${item.kind}`)
                ? OCCURRENCE_SITUATION.pending
                : OCCURRENCE_SITUATION.open,
          })),
        })),
      };
    },

    /** Ocorrências de todos os colaboradores do escopo no período (padrão: 31 dias até ontem). */
    async occurrences(identity, { from = null, to = null } = {}) {
      const scope = await scopeOf(identity, 'view');
      const end = to ?? addDays(today(), -1);
      const start = from ?? addDays(end, -(DEFAULT_OCCURRENCE_DAYS - 1));
      const period = checkPeriod(start, end);
      if (!period.ok) throw new ValidationError('invalid-period', period.message, { field: 'periodo' });
      const people = (await collaborators.list()).filter((item) => item.status !== 'terminated' && inScope(scope, item));
      const { ctx, timelines } = await reader.timelinesFor(people, start, end);
      const queued = new Set((await pendingRequests()).map(pendingKey));
      const rows = [];
      for (const person of people) {
        for (const day of timelines.get(person.id)) {
          for (const item of day.occurrences) {
            const key = `${person.id}|${day.date}|${item.kind}`;
            rows.push({
              id: key,
              collaboratorId: person.id,
              collaborator: person.name,
              costCenter: person.costCenter ?? null,
              date: day.date,
              kind: item.kind,
              kindLabel: item.label,
              situation: item.justified
                ? OCCURRENCE_SITUATION.justified
                : queued.has(key)
                  ? OCCURRENCE_SITUATION.pending
                  : OCCURRENCE_SITUATION.open,
            });
          }
        }
      }

      return { from: start, to: end, regras: presentPolicy(ctx.policy), rows };
    },

    /** As ocorrências no grid padrão (F38). */
    async grid(identity, entries, period = {}) {
      const { from, to, regras, rows } = await service.occurrences(identity, period);
      return { ...gridPage(OCCURRENCE_GRID, rows, entries), from, to, regras };
    },

    /** Motivos ativos para justificar (cadastro do RH). */
    async reasons(identity) {
      await scopeOf(identity, 'create');
      return (await hrRecords.list(JUSTIFICATION_REASON_REGISTER))
        .filter((record) => record.active === true)
        .map((record) => ({ id: record.id, name: record.name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    },

    /**
     * Justificativa: sem `approval` vira pedido na Central (etapa do DP; do RH com a AM-12 ligada); com `approval` (o executor) confere de novo e grava.
     */
    async justify(identity, raw, correlationId, { approval = null, id = null } = {}) {
      const scope = await scopeOf(identity, 'create');
      const input = readJustification(raw);
      const collaborator = await collaboratorInScope(scope, input.collaboratorId);
      const reason = (await hrRecords.list(JUSTIFICATION_REASON_REGISTER)).find(
        (record) => record.id === input.reasonId && record.active === true,
      );
      if (!reason) throw new ValidationError('invalid-reason', 'Escolha um motivo ativo.', { field: 'motivo' });
      const ctx = await context();
      const [punches, absences, justifications] = await Promise.all([
        store.listPunches({ collaboratorId: collaborator.id, ...instantsOf(input.date, input.date) }),
        absenceStore.listAbsences({ collaboratorId: collaborator.id }),
        store.listJustifications({ collaboratorId: collaborator.id }),
      ]);
      const [day] = await timelineOf(ctx, collaborator, input.date, input.date, punches, absences, justifications);
      const occurrence = day.occurrences.find((item) => item.kind === input.kind);
      if (!occurrence) {
        throw new ValidationError('occurrence-not-found', 'Esta ocorrência não existe mais neste dia.', { field: 'ocorrencia' });
      }

      if (occurrence.justified) throw new ValidationError('already-justified', 'Esta ocorrência já foi justificada.');
      const justificationId = id ?? newId();
      const after = {
        colaborador: collaborator.name,
        centroCusto: collaborator.costCenter ?? '—',
        dia: br(input.date),
        ocorrencia: OCCURRENCE_LABELS[input.kind],
        marcacoes: day.punches.length === 0 ? 'Nenhuma' : day.punches.map((punch) => punch.time).join(', '),
        motivo: reason.name,
      };
      return applyChange(
        { gate, audit, transaction },
        {
          actorUserId: identity.userId,
          actorLogin: identity.login,
          module: TIME_RECORDS_MODULE,
          operation: 'create',
          entityType: JUSTIFICATION_ENTITY,
          entityId: justificationId,
          correlationId,
          approval,
          proposal: {
            label: `Justificativa (${after.ocorrencia}): ${collaborator.name}, ${after.dia}`,
            lockKey: `time-justification:${collaborator.id}|${input.date}|${input.kind}`,
            before: null,
            after,
            routing: { steps: [{ kind: validator }] },
            replay: { action: 'justify', args: { id: justificationId, input } },
          },
        },
        async () => {
          const record = {
            id: justificationId,
            collaboratorId: collaborator.id,
            date: input.date,
            kind: input.kind,
            reasonId: reason.id,
            requestId: approval?.requestId ?? null,
            requestedBy: identity.userId,
            approvedAt: clock(),
          };
          await store.insertJustification(record);
          return { before: null, after, result: record };
        },
      );
    },
  });
  return service;
}

/** Executor da fila: refaz a justificativa aprovada como quem pediu, com o mesmo id. */
export const timeJustificationExecutor = (service) => (request, approval) => {
  if (request.replay.action !== 'justify') throw new Error(`Ponto: ação desconhecida na fila (${request.replay.action}).`);
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { id, input } = request.replay.args;
  return service.justify(identity, input, request.correlationId, { approval, id });
};

export { OCCURRENCE };
