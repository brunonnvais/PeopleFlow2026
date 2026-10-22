// 1.1-A (03; v2.4 E2, E2.1, E2.2; 7.1) — Sincronização da cópia dos centros de custo com a origem (Vértice ou simulador).
// - "alterados": pede à origem o que mudou desde a maior "última alteração" já guardada (checkpoint; reaplicar é inócuo).
// - "completa" (conciliação diária): pede tudo; quem não veio fica marcado como ausente na origem — nunca é excluído.
// - Nada é excluído: o inativo fica guardado com status INATIVO (a tela mostra só os ativos, R-05).
// - Uma sincronização por vez. Se a origem cair, a execução fica registrada como falha e nada muda (a próxima tenta de novo
//   a partir da mesma data). Item inválido não entra e vira falha no registro, com o código e o motivo.
// - A cópia é do ERP (E2): NÃO passa pela fila de aprovação (D10) — [DECISÃO TÉCNICA] A-1. Cada centro de custo que muda vai
//   para a trilha (F37) na mesma transação, com antes e depois; cada execução fica no registro de sincronização (7.1).
import { randomUUID } from 'node:crypto';
import { DomainError } from '../shared/errors.js';
import { COST_CENTER_STATUS, SourceUnavailableError, parseCostCenter, sameContent, snapshotOf } from './cost-center-contract.js';

export const SYNC_MODES = Object.freeze({ incremental: 'incremental', full: 'full' });
/** scheduled = de hora em hora; startup = ao subir o servidor (QA da A: aparecia como "Agendada"); manual = "Sincronizar agora". */
export const SYNC_TRIGGERS = Object.freeze({ scheduled: 'scheduled', startup: 'startup', manual: 'manual' });
export const SYNC_STATUS = Object.freeze({ ok: 'ok', partial: 'partial', failed: 'failed' });
export const COST_CENTER_ENTITY = 'cost-center';
const DAY_MS = 86_400_000;
const MAX_PAGES = 10_000;

/** Já há uma sincronização em andamento. */
export class SyncRunningError extends DomainError {
  constructor() {
    super('sync-running', 'Já há uma sincronização dos centros de custo em andamento. Aguarde e veja o registro.');
  }
}

/** 1.1-B2 (D26): centro sem data de alteração (só na lista completa) conta como o mais antigo nas comparações. */
const stamp = (record) => record.sourceUpdatedAt ?? '';

const emptyCounts = () => ({ received: 0, inserted: 0, updated: 0, unchanged: 0, inactivated: 0, invalid: 0, absent: 0 });

/**
 * @param {{ source: { list(input: object): Promise<{ items: object[], total: number }> }|null,
 *           store: object, audit: { record(entry: object): Promise<object> }, transaction?: Function,
 *           clock?: () => Date, newId?: () => string, logger?: object, systemActor?: string,
 *           pageSize?: number, maxErrors?: number, fullEveryMs?: number }} deps
 *   source null = sem origem configurada (a sincronização fica desligada).
 */
export function createCostCenterSync({
  source,
  store,
  audit,
  transaction = (work) => work(),
  clock = () => new Date(),
  newId = randomUUID,
  logger = { info() {}, error() {} },
  systemActor = 'sistema-centros-de-custo',
  pageSize = 500,
  maxErrors = 20,
  fullEveryMs = DAY_MS,
}) {
  // O autor vai para audit_entries.actor_user_id (até 36 caracteres, como um id de usuário): erro de programação, não de dado.
  if (typeof systemActor !== 'string' || systemActor === '' || systemActor.length > 36) {
    throw new TypeError('Autor da sincronização na trilha: até 36 caracteres.');
  }

  let running = false;

  /** Lê todas as páginas da origem; repetido ou fora de ordem: fica a versão com a maior "última alteração". */
  async function fetchAll(since, counts, errors) {
    const latest = new Map();
    for (let page = 1; page <= MAX_PAGES; page++) {
      const { items, total } = await source.list({ since, page, pageSize });
      const list = Array.isArray(items) ? items : [];
      counts.received += list.length;
      for (const item of list) {
        const parsed = parseCostCenter(item);
        if (!parsed.ok) {
          counts.invalid++;
          if (errors.length < maxErrors) errors.push({ code: parsed.code, reason: parsed.reason });
          continue;
        }

        const seen = latest.get(parsed.record.code);
        if (!seen || stamp(seen) <= stamp(parsed.record)) latest.set(parsed.record.code, parsed.record);
      }

      if (list.length === 0 || page * pageSize >= Number(total ?? 0)) break;
    }

    return latest;
  }

  /** Aplica na cópia (e na trilha) numa transação só. */
  async function apply(received, { mode, runId, now, actorLabel }, counts) {
    const syncedAt = now.toISOString();
    const correlationId = `sincronizacao-${runId}`;
    const context = { actorLogin: actorLabel, origin: 'cost-center-sync' };
    await transaction(async () => {
      const stored = new Map((await store.list()).map((record) => [record.code, record]));
      for (const record of received.values()) {
        const before = stored.get(record.code);
        if (!before) {
          await store.upsert({ ...record, syncedAt, absentFromSource: false });
          counts.inserted++;
          await audit.record({
            actorUserId: systemActor,
            operation: 'create',
            entityType: COST_CENTER_ENTITY,
            entityId: record.code,
            after: snapshotOf(record),
            correlationId,
            context,
          });
          continue;
        }

        // Versão mais antiga que a guardada (chegou fora de ordem): não volta atrás.
        // revisão: item SEM data (lista completa) não é "mais antigo" — compara o conteúdo (uma inativação não pode sumir)
        if (record.sourceUpdatedAt && stamp(record) < stamp(before)) {
          counts.unchanged++;
          if (before.absentFromSource) await store.upsert({ ...before, syncedAt, absentFromSource: false });
          continue;
        }

        if (sameContent(before, record)) {
          counts.unchanged++;
          if (before.absentFromSource || before.sourceUpdatedAt !== record.sourceUpdatedAt) {
            await store.upsert({ ...record, syncedAt, absentFromSource: false });
          }

          continue;
        }

        await store.upsert({ ...record, syncedAt, absentFromSource: false });
        counts.updated++;
        if (before.status === COST_CENTER_STATUS.active && record.status === COST_CENTER_STATUS.inactive) counts.inactivated++;
        await audit.record({
          actorUserId: systemActor,
          operation: 'update',
          entityType: COST_CENTER_ENTITY,
          entityId: record.code,
          before: snapshotOf(before),
          after: snapshotOf(record),
          correlationId,
          context,
        });
      }

      if (mode === SYNC_MODES.full) {
        for (const record of stored.values()) {
          if (received.has(record.code)) continue;
          counts.absent++;
          if (!record.absentFromSource) await store.upsert({ ...record, absentFromSource: true });
        }
      }
    });
  }

  async function run({ mode, trigger, actorUserId = null, actorLogin = null }) {
    if (!source) throw new TypeError('Sincronização sem origem configurada.');
    if (running) throw new SyncRunningError();
    running = true;
    const runId = newId();
    const started = clock();
    const counts = emptyCounts();
    const errors = [];
    let status = SYNC_STATUS.ok;
    let message = null;
    try {
      const since = mode === SYNC_MODES.incremental ? await store.latestSourceUpdate() : null;
      const received = await fetchAll(since, counts, errors);
      const actorLabel =
        trigger === SYNC_TRIGGERS.manual
          ? `sincronização com a origem (disparada por ${actorLogin ?? 'usuário'})`
          : trigger === SYNC_TRIGGERS.startup
            ? 'sincronização com a origem (na inicialização do servidor)'
            : 'sincronização com a origem (agendada)';
      await apply(received, { mode, runId, now: started, actorLabel }, counts);
      if (counts.invalid > 0) {
        status = SYNC_STATUS.partial;
        message = `${counts.invalid} item(ns) recusado(s) pelo contrato; veja as falhas.`;
      } else if (counts.absent > 0) {
        message = `${counts.absent} centro(s) de custo da cópia não veio(vieram) na conciliação: marcado(s) como ausente(s), nada excluído.`;
      }
    } catch (error) {
      status = SYNC_STATUS.failed;
      // Mensagem da origem é nossa (SourceUnavailableError); erro técnico qualquer: texto genérico, detalhe só no log.
      message = error instanceof SourceUnavailableError ? error.message : 'Falha técnica na sincronização; nada foi alterado.';
      if (!(error instanceof SourceUnavailableError)) logger.error('Centros de custo: falha na sincronização.', { error, runId });
    } finally {
      running = false;
    }

    const finished = clock();
    const result = Object.freeze({
      id: runId,
      mode,
      trigger,
      actorUserId,
      startedAt: started.toISOString(),
      finishedAt: finished.toISOString(),
      status,
      counts: Object.freeze(counts),
      errors: Object.freeze(errors),
      message,
    });
    await store.saveRun(result);
    logger.info('Centros de custo: sincronização.', { runId, mode, trigger, status, ...counts });
    return result;
  }

  return Object.freeze({
    /** Há origem configurada? */
    get enabled() {
      return source !== null;
    },

    get running() {
      return running;
    },

    /** Execução pedida por uma pessoa (o serviço confere a permissão antes). */
    runManual({ mode, actorUserId, actorLogin }) {
      return run({ mode, trigger: SYNC_TRIGGERS.manual, actorUserId, actorLogin });
    },

    /**
     * Execução da agenda (de hora em hora): completa se a última completa bem-sucedida tem 24 h ou mais (ou nunca houve);
     * senão, só os alterados. Sem origem ou com outra em andamento: não faz nada (null). `startup`: a execução da subida do
     * servidor (mesma regra; registrada como "Na inicialização").
     */
    async runScheduled({ startup = false } = {}) {
      if (!source || running) return null;
      const lastFull = await store.lastSuccessfulRun(SYNC_MODES.full);
      const due = !lastFull || clock().getTime() - new Date(lastFull.startedAt).getTime() >= fullEveryMs;
      return run({
        mode: due ? SYNC_MODES.full : SYNC_MODES.incremental,
        trigger: startup ? SYNC_TRIGGERS.startup : SYNC_TRIGGERS.scheduled,
      });
    },
  });
}
