// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Eventos de acesso do P2P em memória (testes rápidos), mesmo contrato do adaptador Prisma.
// AK-4 (Bruno, 26/11). Datas devolvidas em ISO (como o adaptador Prisma).
import { transactional } from './memory-transaction.js';

const iso = (value) => (value === null || value === undefined ? null : new Date(value).toISOString());

export function createMemoryP2pStore() {
  const points = new Map();
  const events = new Map();
  const runs = new Map();

  return Object.freeze({
    ...transactional([points, events, runs]),

    /** Inclui ou atualiza os pontos (mesmo access_point_id). */
    async saveAccessPoints(list, syncedAt) {
      for (const point of list) points.set(point.accessPointId, { ...point, syncedAt: iso(syncedAt) });
    },

    async listAccessPoints() {
      return [...points.values()].sort((a, b) => a.accessPointId.localeCompare(b.accessPointId)).map((point) => ({ ...point }));
    },

    /** Grava só os eventos ainda não gravados (event_id); devolve quantos entraram. Evento já gravado nunca é alterado. */
    async insertEvents(list, { readRunId, receivedAt }) {
      let inserted = 0;
      for (const item of list) {
        if (events.has(item.eventId)) continue;
        events.set(item.eventId, {
          ...item,
          occurredAt: iso(item.occurredAt),
          collaboratorId: null,
          linkStatus: 'pending',
          readRunId,
          receivedAt: iso(receivedAt),
        });
        inserted += 1;
      }

      return inserted;
    },

    /**
     * Eventos em ordem de horário. Onda 3 / O3-3: filtros opcionais — instantes [from, to] e só os ainda sem ligação.
     * @param {{ from?: string|Date, to?: string|Date, unlinkedOnly?: boolean }} [filters]
     */
    async listEvents({ from = null, to = null, unlinkedOnly = false } = {}) {
      const start = from === null ? null : iso(from);
      const end = to === null ? null : iso(to);
      return [...events.values()]
        .filter((item) => (start === null || item.occurredAt >= start) && (end === null || item.occurredAt <= end))
        .filter((item) => !unlinkedOnly || item.linkStatus !== 'linked')
        .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.eventId.localeCompare(b.eventId))
        .map((item) => ({ ...item }));
    },

    /** Onda 3 / O3-3 (AK-5): grava a ligação com o cadastro. Só colaborador e situação mudam; o evento em si, nunca. */
    async setLinks(list) {
      for (const { eventId, collaboratorId, linkStatus } of list) {
        const current = events.get(eventId);
        if (current) events.set(eventId, { ...current, collaboratorId: collaboratorId ?? null, linkStatus });
      }
    },

    /** Onda 3 / O3-3: as leituras mais recentes primeiro (início), até `limit`. */
    async listRuns({ limit = 20 } = {}) {
      return [...runs.values()]
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
        .slice(0, limit)
        .map((run) => structuredClone(run));
    },

    async saveRun(run) {
      runs.set(
        run.id,
        structuredClone({
          ...run,
          windowFrom: iso(run.windowFrom),
          windowTo: iso(run.windowTo),
          startedAt: iso(run.startedAt),
          finishedAt: iso(run.finishedAt),
        }),
      );
    },

    async getRun(id) {
      return runs.has(id) ? structuredClone(runs.get(id)) : null;
    },
  });
}
