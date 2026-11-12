// b7 — Registro LGPD (D56; C9; P-103 a P-106). Ver: "LGPD × ver". Registrar: "LGPD × editar" (o TI registra o que o
// encarregado decidiu). Toda alteração passa pela fila (D10/D51) e só vale quando aprovada por quem tem "LGPD × aprovar"
// (a confirmação do encarregado, P-103); a linha fica "confirmada", com quem aprovou e quando. Guardado como parâmetros
// ("lgpd.*") no mesmo repositório da parametrização (F36): valor, versão e histórico pela trilha.
import { applyChange } from '../shared/apply-change.js';
import { ConcurrencyError, NotFoundError, ValidationError } from '../shared/errors.js';
import { normalizeText } from '../shared/values.js';
import {
  LEGAL_BASES,
  LGPD_SETTINGS_DEFAULTS,
  LGPD_TREATMENTS,
  MAX_RETENTION_TEXT,
  RETENTION_LIMITS,
  salaryDataText,
} from './lgpd-catalog.js';

const MODULE = 'lgpd';
const SETTINGS_KEY = 'lgpd.settings';
const treatmentKey = (key) => `lgpd.treatment.${key}`;
const BASE_CODES = new Set(LEGAL_BASES.map((base) => base.code));

/**
 * @param {{ store: { get(key: string): Promise<object|null>, save(record: object, expectedVersion: number): Promise<void> },
 *           authorizer: object, gate: object, audit: object, transaction?: Function, clock?: () => Date,
 *           approvals?: { pendingFor(lockKey: string): Promise<object|null> } }} deps
 *   approvals: para mostrar o pedido pendente de cada linha (QA do b7); sem ele, nenhuma pendência é mostrada.
 *   dataPolicy: configuração do ambiente em execução ({ environment, scrambleRealData, maskSalary }) para o texto do item
 *   "Remuneração" (1.1-ajustes-visualizacao); sem ela, o texto neutro.
 */
export function createLgpdService({
  store,
  authorizer,
  gate,
  audit,
  transaction,
  clock = () => new Date(),
  approvals = null,
  dataPolicy = {},
}) {
  const salaryData = salaryDataText(dataPolicy);
  /** Pedido pendente de uma linha do registro (quem pediu e quando), ou null. */
  async function pendingOf(lockKey) {
    const request = approvals ? await approvals.pendingFor(lockKey) : null;
    return request ? { requestId: request.id, requestedAt: request.requestedAt, requestedByLogin: request.requestedByLogin } : null;
  }

  async function treatment(definition) {
    const stored = await store.get(treatmentKey(definition.key));
    const value = stored?.value ?? {};
    return {
      ...definition,
      ...(definition.key === 'salary' ? { data: salaryData } : {}),
      legalBases: value.legalBases ?? [],
      retention: value.retention ?? null,
      confirmedBy: value.confirmedBy ?? null,
      confirmedAt: value.confirmedAt ?? null,
      version: stored?.version ?? 0,
      pending: await pendingOf(treatmentKey(definition.key)),
    };
  }

  async function settings() {
    const stored = await store.get(SETTINGS_KEY);
    const value = stored?.value ?? {};
    return {
      ...LGPD_SETTINGS_DEFAULTS,
      importRetentionDays: value.importRetentionDays ?? LGPD_SETTINGS_DEFAULTS.importRetentionDays,
      retentionConfirmedBy: value.confirmedBy ?? null,
      retentionConfirmedAt: value.confirmedAt ?? null,
      version: stored?.version ?? 0,
      pending: await pendingOf(SETTINGS_KEY),
    };
  }

  /**
   * Registro completo para dados reais? Base legal confirmada em todo tratamento que vale para a origem (a retenção segue
   * provisória, P-104). 1.1-F2 (AA-15): "Carga inicial por IA" só conta quando a origem é o relatório convertido por IA.
   * @param {{ origin?: string }} [options] origem do envio; sem ela, os tratamentos gerais (os que valem para toda origem)
   */
  async function readiness({ origin = null } = {}) {
    const applicable = LGPD_TREATMENTS.filter((definition) => !definition.onlyForOrigins || definition.onlyForOrigins.includes(origin));
    const treatments = await Promise.all(applicable.map(treatment));
    const missing = treatments
      .filter((item) => item.legalBases.length === 0 || !item.confirmedAt)
      .map((item) => `base legal confirmada de "${item.label}"`);
    const current = await settings();
    return { ready: missing.length === 0, missing, retentionProvisional: !current.retentionConfirmedAt };
  }

  function requireTreatment(key) {
    const definition = LGPD_TREATMENTS.find((item) => item.key === key);
    if (!definition) throw new NotFoundError();
    return definition;
  }

  function validateBases(legalBases) {
    if (!Array.isArray(legalBases) || legalBases.length === 0 || legalBases.some((code) => !BASE_CODES.has(code))) {
      throw new ValidationError('invalid-legal-basis', 'Escolha ao menos uma base legal do art. 7º.', { field: 'basesLegais' });
    }

    return LEGAL_BASES.map((base) => base.code).filter((code) => legalBases.includes(code)); // ordem do artigo, sem repetir
  }

  function validateRetention(retention) {
    if (retention === undefined || retention === null) return null;
    const text = normalizeText(String(retention));
    if (text.length > MAX_RETENTION_TEXT) {
      throw new ValidationError('too-long', `A retenção pode ter no máximo ${MAX_RETENTION_TEXT} caracteres.`, { field: 'retencao' });
    }

    return text === '' ? null : text;
  }

  const write = (identity, change, persist) =>
    applyChange(
      { gate, audit, transaction },
      { actorUserId: identity.userId, actorLogin: identity.login, module: MODULE, entityType: 'lgpd-record', ...change },
      persist,
    );

  return Object.freeze({
    readiness,

    /** Dias de retenção das linhas lidas das prévias e cargas (limpeza diária). */
    async importRetentionDays() {
      return (await settings()).importRetentionDays;
    },

    async view(identity) {
      await authorizer.ensure(identity, MODULE, 'view');
      const [treatments, current, ready, aiLoad] = await Promise.all([
        Promise.all(LGPD_TREATMENTS.map(treatment)),
        settings(),
        readiness(),
        readiness({ origin: 'alterdata-ai-conversion' }), // 1.1-F2: a carga por IA, à parte
      ]);
      return {
        settings: current,
        treatments,
        legalBases: LEGAL_BASES,
        readiness: ready,
        aiLoadReadiness: aiLoad,
        canEdit: await authorizer.can(identity, MODULE, 'edit'),
      };
    },

    /** Base legal e retenção de um tratamento (vira pedido; aprovado = confirmado pelo encarregado). */
    async updateTreatment(identity, key, { legalBases, retention }, expectedVersion, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const definition = requireTreatment(key);
      const before = await treatment(definition);
      if (before.version !== expectedVersion) throw new ConcurrencyError();
      const next = { legalBases: validateBases(legalBases), retention: validateRetention(retention) };
      const snapshot = (item) => ({ treatment: definition.label, legalBases: item.legalBases, retention: item.retention });
      const unchanged = JSON.stringify(next.legalBases) === JSON.stringify(before.legalBases) && next.retention === before.retention;
      if (unchanged && before.confirmedAt) return { unchanged: true, record: before };
      return write(
        identity,
        {
          operation: 'update',
          entityId: treatmentKey(key),
          correlationId,
          approval,
          proposal: {
            label: `LGPD: base legal de "${definition.label}"`,
            lockKey: treatmentKey(key),
            before: before.version === 0 ? null : snapshot(before),
            after: snapshot(next),
            routing: { steps: [{ kind: 'lgpd' }] },
            replay: { action: 'treatment', args: { key, legalBases, retention, expectedVersion } },
          },
        },
        async () => {
          const value = { ...next, confirmedBy: approval?.approvedBy ?? null, confirmedAt: approval ? clock().toISOString() : null };
          await store.save({ key: treatmentKey(key), value, active: true, version: before.version + 1 }, before.version);
          return { before: before.version === 0 ? null : snapshot(before), after: snapshot(next), result: { unchanged: false } };
        },
      );
    },

    /** Retenção das linhas das prévias e cargas, em dias (P-104 provisório). */
    async updateRetention(identity, { importRetentionDays }, expectedVersion, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const before = await settings();
      if (before.version !== expectedVersion) throw new ConcurrencyError();
      const days = Number(importRetentionDays);
      if (!Number.isInteger(days) || days < RETENTION_LIMITS.min || days > RETENTION_LIMITS.max) {
        throw new ValidationError(
          'invalid-retention',
          `Informe a retenção em dias (de ${RETENTION_LIMITS.min} a ${RETENTION_LIMITS.max}).`,
          {
            field: 'retencaoDias',
          },
        );
      }

      if (days === before.importRetentionDays && before.retentionConfirmedAt) return { unchanged: true };
      return write(
        identity,
        {
          operation: 'update',
          entityId: SETTINGS_KEY,
          correlationId,
          approval,
          proposal: {
            label: 'LGPD: retenção dos relatórios da checagem eSocial',
            lockKey: SETTINGS_KEY,
            before: { importRetentionDays: before.importRetentionDays },
            after: { importRetentionDays: days },
            routing: { steps: [{ kind: 'lgpd' }] },
            replay: { action: 'retention', args: { importRetentionDays: days, expectedVersion } },
          },
        },
        async () => {
          const value = {
            importRetentionDays: days,
            confirmedBy: approval?.approvedBy ?? null,
            confirmedAt: approval ? clock().toISOString() : null,
          };
          await store.save({ key: SETTINGS_KEY, value, active: true, version: before.version + 1 }, before.version);
          return {
            before: { importRetentionDays: before.importRetentionDays },
            after: { importRetentionDays: days },
            result: { unchanged: false },
          };
        },
      );
    },
  });
}

/** Executor da fila (b1): reaplica a alteração aprovada como quem pediu. */
export const lgpdExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { action, args } = request.replay;
  if (action === 'treatment') {
    return service.updateTreatment(identity, args.key, args, args.expectedVersion, request.correlationId, { approval });
  }

  if (action === 'retention') return service.updateRetention(identity, args, args.expectedVersion, request.correlationId, { approval });
  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};
