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

    async listEvents() {
      return [...events.values()]
        .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.eventId.localeCompare(b.eventId))
        .map((item) => ({ ...item }));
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
