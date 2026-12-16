// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Leituras e justificativas do RHiD em memória (testes rápidos), mesmo contrato do Prisma. B2b.
import { transactional } from './memory-transaction.js';

const iso = (value) => (value === null || value === undefined ? null : new Date(value).toISOString());

export function createMemoryRhidStore() {
  const runs = new Map();
  const justifications = new Map();

  return Object.freeze({
    ...transactional([runs, justifications]),

    async saveRun(run) {
      runs.set(run.id, structuredClone({ ...run, startedAt: iso(run.startedAt), finishedAt: iso(run.finishedAt) }));
    },

    async getRun(id) {
      return runs.has(id) ? structuredClone(runs.get(id)) : null;
    },

    /** NSI-12: as últimas leituras, da mais recente para a mais antiga. */
    async listRuns({ limit = 20 } = {}) {
      return [...runs.values()]
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
        .slice(0, limit)
        .map((run) => structuredClone(run));
    },

    /** Inclui as novas e atualiza as que mudaram (situação, fim, excluída); devolve quantas entraram ou mudaram. */
    async saveJustifications(list, { runId, seenAt }) {
      let saved = 0;
      for (const item of list) {
        const current = justifications.get(item.justificationId);
        const same = current && ['personId', 'typeId', 'start', 'end', 'approval', 'excluded'].every((key) => current[key] === item[key]);
        if (same) continue;
        justifications.set(item.justificationId, {
          ...item,
          firstSeenAt: current?.firstSeenAt ?? iso(seenAt),
          updatedAt: iso(seenAt),
          runId,
        });
        saved += 1;
      }

      return saved;
    },

    async listJustifications() {
      return [...justifications.values()].sort((a, b) => a.justificationId.localeCompare(b.justificationId)).map((item) => ({ ...item }));
    },
  });
}
