// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Cópia dos centros de custo e registro das sincronizações em memória (1.1-A; T-07).
// Mesma suíte de contrato do repositório Prisma (tests/contracts/cost-center-store-contracts.js).
import { transactional } from './memory-transaction.js';

export function createMemoryCostCenterStore() {
  const centers = new Map();
  const runs = new Map();
  const copy = (value) => structuredClone(value);

  return Object.freeze({
    ...transactional([centers, runs]),
    async list() {
      return [...centers.values()].sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0)).map(copy);
    },
    async latestSourceUpdate() {
      let latest = null;
      for (const record of centers.values()) {
        if (record.sourceUpdatedAt && (latest === null || record.sourceUpdatedAt > latest)) latest = record.sourceUpdatedAt;
      }
      return latest;
    },
    async upsert(record) {
      centers.set(record.code, copy(record));
    },
    async saveRun(run) {
      runs.set(run.id, copy(run));
    },
    /** Mais recentes primeiro. */
    async listRuns() {
      return [...runs.values()].sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0)).map(copy);
    },
    /** Última execução concluída (com ou sem item recusado) daquele tipo, ou null. */
    async lastSuccessfulRun(mode) {
      return (await this.listRuns()).find((run) => run.mode === mode && run.status !== 'failed') ?? null;
    },
  });
}
