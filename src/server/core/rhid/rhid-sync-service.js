// NSI-12 (05; D28 = Control iD/RHiD) — Leitura agendada e "Ler agora" do RHiD, no padrão da leitura do P2P (O3-3).
//
// - Origem: a API como documentada (docs/planos, CIDINT-4490) ou o simulador (dados fictícios, fora de produção). Sem origem,
//   desligada (o padrão em todos os ambientes).
// - Dado real (origem "api") só com o tratamento "Registro de ponto (RHiD)" confirmado pelo encarregado no registro LGPD
//   (P-151): sem isso, nenhuma chamada à API é feita — nem a agendada, nem o "Ler agora".
// - Janela (datas de São Paulo, AAAA-MM-DD): do fim da última leitura bem-sucedida menos 1 dia (justificativa lançada com
//   atraso) até hoje; na primeira, os últimos PF_RHID_DIAS_INICIAIS dias. As marcações são incrementais pelo NSR de cada
//   equipamento (a janela só limita o pedido); a mesma marcação nunca entra duas vezes (REP + NSR, igual ao arquivo).
//   [ASSUNÇÃO TÉCNICA TEMPORÁRIA] a folga de 1 dia e o fuso (pergunta 5 do CIDINT-4490 à Control iD).
// - [DECISÃO TÉCNICA] As marcações lidas da API são cópia somente leitura do RHiD (o RHiD é o dono, como o ERP no F03): não
//   passam pela fila de aprovação, ao contrário do ARQUIVO enviado à mão (ON2-7). Cada leitura fica no registro
//   (rhid_read_runs: janela, quantidades, passos com erro — nunca a senha nem o corpo da resposta).
// - Uma leitura por vez.
import { DomainError, ValidationError } from '../shared/errors.js';
import { RHID_RUN_STATUS, readRhid } from './rhid-reader.js';

export const RHID_READING_MODULE = 'rhid-reading';
/** Origem que exige o tratamento "Registro de ponto (RHiD)" confirmado no registro LGPD (P-151). */
export const RHID_LGPD_ORIGIN = 'rhid-api';
const DAY_MS = 86_400_000;
const RUNS_SHOWN = 20;
const OVERLAP_DAYS = 1;

export class RhidReadRunningError extends DomainError {
  constructor() {
    super('rhid-running', 'Já há uma leitura do RHiD em andamento. Aguarde e veja o registro.');
  }
}

const saoPauloDay = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(date);
const addDays = (day, days) => new Date(Date.parse(`${day}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/**
 * @param {{ source: object|null, sourceKind: 'simulador'|'api'|null, store: object, punches: object,
 *   companies: () => Promise<object[]>, collaborators: () => Promise<object[]>,
 *   lgpdReadiness: (options: { origin: string }) => Promise<{ ready: boolean, missing: string[] }>,
 *   authorizer: object, initialDays?: number, clock?: () => Date, newId?: () => string, sleep?: Function,
 *   logger?: { error: Function, info?: Function } }} deps
 */
export function createRhidSyncService({
  source,
  sourceKind,
  store,
  punches,
  companies,
  collaborators,
  lgpdReadiness,
  authorizer,
  initialDays = 7,
  clock = () => new Date(),
  newId = undefined,
  sleep = undefined,
  logger = { error() {} },
}) {
  let running = false;

  /** Dado real só com o tratamento confirmado (P-151). O simulador é fictício: não depende do registro. */
  async function lgpdState() {
    if (sourceKind !== 'api') return { required: false, ready: true, missing: [] };
    const readiness = await lgpdReadiness({ origin: RHID_LGPD_ORIGIN });
    return { required: true, ready: readiness.ready, missing: readiness.missing };
  }

  async function readWindow(now) {
    const to = saoPauloDay(now);
    const earliest = addDays(to, -(initialDays - 1));
    const lastOk = (await store.listRuns({ limit: RUNS_SHOWN })).find((run) => run.status === RHID_RUN_STATUS.ok);
    if (!lastOk) return { from: earliest, to };
    const from = addDays(lastOk.windowTo, -OVERLAP_DAYS);
    return { from: from > earliest ? (from > to ? to : from) : earliest, to };
  }

  async function runOnce() {
    if (running) throw new RhidReadRunningError();
    running = true;
    try {
      const { from, to } = await readWindow(clock());
      return await readRhid({
        source,
        punches,
        store,
        companies,
        collaborators,
        from,
        to,
        allowRealData: async () => (await lgpdState()).ready,
        clock,
        ...(newId ? { newId } : {}),
        ...(sleep ? { sleep } : {}),
      });
    } catch (error) {
      // readRhid já registra as falhas da origem; aqui só o inesperado (ex.: o banco fora do ar antes de começar)
      logger.error('RHiD: falha inesperada na leitura.', { error });
      throw error;
    } finally {
      running = false;
    }
  }

  const iso = (value) => (value === null || value === undefined ? null : new Date(value).toISOString());
  const presentRun = (run) => {
    const errors = (run.events ?? []).filter((event) => event.status === 'erro');
    return {
      id: run.id,
      source: run.source,
      windowFrom: run.windowFrom,
      windowTo: run.windowTo,
      startedAt: iso(run.startedAt),
      finishedAt: iso(run.finishedAt),
      status: run.status,
      counts: run.counts,
      failures: errors.length,
      message: errors.length > 0 ? errors[errors.length - 1].message : null,
    };
  };

  return Object.freeze({
    /** Situação da leitura: origem, registro LGPD (P-151) e as últimas leituras. */
    async status(identity) {
      await authorizer.ensure(identity, RHID_READING_MODULE, 'view');
      const [lgpd, runs] = await Promise.all([lgpdState(), store.listRuns({ limit: RUNS_SHOWN })]);
      return {
        configured: source !== null,
        source: sourceKind,
        lgpd,
        canRun: source !== null && lgpd.ready && (await authorizer.can(identity, RHID_READING_MODULE, 'create')),
        runs: runs.map(presentRun),
      };
    },

    /** "Ler agora". */
    async run(identity) {
      await authorizer.ensure(identity, RHID_READING_MODULE, 'create');
      if (source === null) {
        throw new ValidationError('rhid-off', 'A leitura do RHiD está desligada neste ambiente (sem origem configurada).');
      }

      if (!(await lgpdState()).ready) {
        throw new ValidationError(
          'rhid-lgpd-pending',
          'A leitura de marcações reais do RHiD espera a aprovação do tratamento "Registro de ponto" pelo encarregado (Segurança › LGPD).',
        );
      }

      return presentRun(await runOnce());
    },

    /** Leitura agendada: sem origem, ou sem o registro LGPD com dado real, não faz nada (não chama a API). */
    async runScheduled() {
      if (source === null || running) return null;
      if (!(await lgpdState()).ready) return null;
      return presentRun(await runOnce());
    },
  });
}
