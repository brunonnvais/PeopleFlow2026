// Onda 3 / O3-3 (06, 07; D27; AK-1 a AK-6, Bruno 26/11) — Leitura dos eventos de acesso do P2P e ligação com o cadastro.
//
// - Origem: a API como entregue (AK-1) ou o simulador (dados fictícios, fora de produção). Sem origem, desligada.
// - Dado real (origem "api") só com o tratamento "Eventos de acesso (P2P)" do registro LGPD confirmado pelo encarregado na
//   tela (AK-6): sem isso, nenhuma chamada à API é feita — nem a agendada, nem o "Ler agora".
// - Janela: da última leitura bem-sucedida (com 24 h de folga para o evento gravado atrasado no P2P; o event_id repetido não
//   entra de novo) até agora; na primeira, os últimos PF_P2P_DIAS_INICIAIS dias. [ASSUNÇÃO TÉCNICA TEMPORÁRIA] a folga.
// - Depois de gravar, liga ao cadastro os eventos ainda sem ligação (AK-5, p2p-linking.js). A ligação automática é derivada
//   (não é alteração de cadastro): não passa pela fila nem pela trilha. [DECISÃO TÉCNICA] A ligação à mão (pendências do RH)
//   é outro caso de uso, que passa pela aprovação.
// - Uma leitura por vez. Cada leitura fica no registro (janela, quantidades, falhas com event_id e motivo, nunca a chave).
import { randomUUID } from 'node:crypto';
import { DomainError, ValidationError } from '../shared/errors.js';
import { P2P_LINK_STATUS, parseAccessPoint } from '../p2p/p2p-contract.js';
import { readAccessEvents } from '../p2p/p2p-reader.js';
import { ACCESS_POINT_REGISTER } from './access-points.js';
import { P2P_MANUAL_LINK_REGISTER, linkEvents, manualLinksOf, pointsByP2pCode } from './p2p-linking.js';

export const P2P_READING_MODULE = 'p2p-reading';
/** Origem que exige o tratamento P2P confirmado no registro LGPD (AK-6). */
export const P2P_LGPD_ORIGIN = 'p2p-api';
export const P2P_TRIGGERS = Object.freeze({ manual: 'manual', scheduled: 'scheduled' });
export const P2P_RUN_STATUS = Object.freeze({ ok: 'ok', failed: 'failed' });
const HOUR_MS = 3_600_000;
const OVERLAP_MS = 24 * HOUR_MS;
const MAX_STORED_FAILURES = 50;
const RUNS_SHOWN = 20;

export class P2pReadRunningError extends DomainError {
  constructor() {
    super('p2p-running', 'Já há uma leitura do P2P em andamento. Aguarde e veja o registro.');
  }
}

/**
 * @param {{ source: object|null, sourceKind: 'simulador'|'api'|null, store: object,
 *   collaborators: { list: () => Promise<object[]> }, hrRecords: { list: (register: string) => Promise<object[]> },
 *   lgpdReadiness: (options: { origin: string }) => Promise<{ ready: boolean, missing: string[] }>,
 *   authorizer: object, initialDays?: number, clock?: () => Date, newId?: () => string, sleep?: Function,
 *   logger?: { error: Function } }} deps
 */
export function createP2pSyncService({
  source,
  sourceKind,
  store,
  collaborators,
  hrRecords,
  lgpdReadiness,
  authorizer,
  initialDays = 7,
  clock = () => new Date(),
  newId = randomUUID,
  sleep = undefined,
  logger = { error() {} },
}) {
  let running = false;

  /** Dado real só com o tratamento confirmado (AK-6). O simulador é fictício: não depende do registro. */
  async function lgpdState() {
    if (sourceKind !== 'api') return { required: false, ready: true, missing: [] };
    const readiness = await lgpdReadiness({ origin: P2P_LGPD_ORIGIN });
    return { required: true, ready: readiness.ready, missing: readiness.missing };
  }

  async function windowStart(now) {
    const lastOk = (await store.listRuns({ limit: RUNS_SHOWN })).find((run) => run.status === P2P_RUN_STATUS.ok);
    if (!lastOk) return new Date(now.getTime() - initialDays * 24 * HOUR_MS);
    return new Date(Math.max(new Date(lastOk.windowTo).getTime() - OVERLAP_MS, now.getTime() - initialDays * 24 * HOUR_MS));
  }

  /** Liga ao cadastro os eventos ainda sem ligação. Devolve as quantidades por situação das mudanças. */
  async function relink() {
    const [pending, people, records, manual] = await Promise.all([
      store.listEvents({ unlinkedOnly: true }),
      collaborators.list(),
      hrRecords.list(ACCESS_POINT_REGISTER),
      hrRecords.list(P2P_MANUAL_LINK_REGISTER),
    ]);
    const changes = linkEvents(pending, { people, points: pointsByP2pCode(records), manual: manualLinksOf(manual) });
    if (changes.length > 0) await store.setLinks(changes);
    const count = (status) => changes.filter((item) => item.linkStatus === status).length;
    return {
      linked: count(P2P_LINK_STATUS.linked),
      ambiguous: count(P2P_LINK_STATUS.ambiguous),
      notFound: count(P2P_LINK_STATUS.notFound),
    };
  }

  async function runOnce(trigger) {
    if (running) throw new P2pReadRunningError();
    running = true;
    const startedAt = clock();
    const run = {
      id: newId(),
      source: sourceKind,
      trigger,
      windowFrom: await windowStart(startedAt),
      windowTo: startedAt,
      startedAt,
      finishedAt: null,
      status: 'running',
      counts: {},
      errors: [],
      message: null,
    };
    try {
      await store.saveRun(run);
      const points = (await source.accessPoints()).map(parseAccessPoint);
      const validPoints = points.filter((item) => item.ok).map((item) => item.record);
      await store.saveAccessPoints(validPoints, startedAt);
      const read = await readAccessEvents(source, { from: run.windowFrom, to: run.windowTo, ...(sleep ? { sleep } : {}) });
      const inserted = await store.insertEvents(read.events, { readRunId: run.id, receivedAt: startedAt });
      const links = await relink();
      Object.assign(run, {
        status: P2P_RUN_STATUS.ok,
        counts: { ...read.counts, points: validPoints.length, inserted, ...links },
        errors: read.failures.slice(0, MAX_STORED_FAILURES),
      });
    } catch (error) {
      // a mensagem da origem já vem sem a chave (adaptador); o resto vira texto genérico
      Object.assign(run, {
        status: P2P_RUN_STATUS.failed,
        message: error instanceof DomainError ? String(error.message).slice(0, 500) : 'Falha inesperada na leitura (ver o log).',
      });
      if (!(error instanceof DomainError)) logger.error('P2P: falha inesperada na leitura.', { error });
    } finally {
      run.finishedAt = clock();
      await store.saveRun(run).catch((error) => logger.error('P2P: falha ao gravar o registro da leitura.', { error }));
      running = false;
    }

    return run;
  }

  const presentRun = (run) => ({
    id: run.id,
    trigger: run.trigger,
    source: run.source,
    windowFrom: run.windowFrom,
    windowTo: run.windowTo,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    status: run.status,
    counts: run.counts,
    failures: Array.isArray(run.errors) ? run.errors.length : 0,
    message: run.message ?? null,
  });

  return Object.freeze({
    relink,

    /** Situação da leitura: origem, registro LGPD (AK-6), últimas leituras e eventos por situação da ligação. */
    async status(identity) {
      await authorizer.ensure(identity, P2P_READING_MODULE, 'view');
      const [lgpd, runs, events] = await Promise.all([lgpdState(), store.listRuns({ limit: RUNS_SHOWN }), store.listEvents()]);
      const links = Object.fromEntries(Object.values(P2P_LINK_STATUS).map((status) => [status, 0]));
      for (const event of events) links[event.linkStatus] = (links[event.linkStatus] ?? 0) + 1;
      return {
        configured: source !== null,
        source: sourceKind,
        lgpd,
        canRun: source !== null && lgpd.ready && (await authorizer.can(identity, P2P_READING_MODULE, 'create')),
        runs: runs.map(presentRun),
        events: events.length,
        links,
      };
    },

    /** "Ler agora". */
    async run(identity) {
      await authorizer.ensure(identity, P2P_READING_MODULE, 'create');
      if (source === null) {
        throw new ValidationError('p2p-off', 'A leitura do P2P está desligada neste ambiente (sem origem configurada).');
      }

      const lgpd = await lgpdState();
      if (!lgpd.ready) {
        throw new ValidationError(
          'p2p-lgpd-pending',
          'A leitura de eventos reais do P2P espera a aprovação do tratamento pelo encarregado (Segurança › LGPD).',
        );
      }

      return presentRun(await runOnce(P2P_TRIGGERS.manual));
    },

    /** Leitura agendada: sem origem, ou sem o registro LGPD com dado real, não faz nada (não chama a API). */
    async runScheduled() {
      if (source === null || running) return null;
      if (!(await lgpdState()).ready) return null;
      return presentRun(await runOnce(P2P_TRIGGERS.scheduled));
    },
  });
}
