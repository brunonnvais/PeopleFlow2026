// AK-4 (Bruno, 26/11) — Pontos, eventos de acesso e leituras do P2P sobre Prisma/MySQL. event_id é a chave primária: o
// mesmo evento lido de novo não duplica (createMany com skipDuplicates) e o já gravado nunca é alterado por uma releitura.
// Datas devolvidas em ISO.

const iso = (value) => (value === null || value === undefined ? null : new Date(value).toISOString());

const toEvent = (row) => ({
  eventId: row.eventId,
  kind: row.kind,
  occurredAt: iso(row.occurredAt),
  p2pPersonId: row.p2pPersonId,
  externalEmployeeId: row.externalEmployeeId,
  unitId: row.unitId,
  local: row.local,
  accessPointId: row.accessPointId,
  direction: row.direction,
  result: row.result,
  passage: row.passage,
  collaboratorId: row.collaboratorId,
  linkStatus: row.linkStatus,
  readRunId: row.readRunId,
  receivedAt: iso(row.receivedAt),
});

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaP2pStore({ db }) {
  return Object.freeze({
    async saveAccessPoints(list, syncedAt) {
      for (const point of list) {
        const data = {
          unitId: point.unitId,
          code: point.code,
          name: point.name,
          direction: point.direction,
          passage: point.passage,
          syncedAt: new Date(syncedAt),
        };
        await db().p2pAccessPoint.upsert({
          where: { accessPointId: point.accessPointId },
          create: { accessPointId: point.accessPointId, ...data },
          update: data,
        });
      }
    },

    async listAccessPoints() {
      const rows = await db().p2pAccessPoint.findMany({ orderBy: { accessPointId: 'asc' } });
      return rows.map(({ syncedAt, ...rest }) => ({ ...rest, syncedAt: iso(syncedAt) }));
    },

    async insertEvents(list, { readRunId, receivedAt }) {
      if (list.length === 0) return 0;
      const result = await db().p2pAccessEvent.createMany({
        data: list.map((item) => ({
          eventId: item.eventId,
          kind: item.kind,
          occurredAt: new Date(item.occurredAt),
          p2pPersonId: item.p2pPersonId,
          externalEmployeeId: item.externalEmployeeId,
          unitId: item.unitId,
          local: item.local,
          accessPointId: item.accessPointId,
          direction: item.direction,
          result: item.result,
          passage: item.passage,
          readRunId,
          receivedAt: new Date(receivedAt),
        })),
        skipDuplicates: true,
      });
      return result.count;
    },

    /** Onda 3 / O3-3: filtros opcionais — instantes [from, to] e só os ainda sem ligação. */
    async listEvents({ from = null, to = null, unlinkedOnly = false } = {}) {
      const occurredAt = {
        ...(from === null ? {} : { gte: new Date(from) }),
        ...(to === null ? {} : { lte: new Date(to) }),
      };
      const rows = await db().p2pAccessEvent.findMany({
        where: {
          ...(Object.keys(occurredAt).length > 0 ? { occurredAt } : {}),
          ...(unlinkedOnly ? { linkStatus: { not: 'linked' } } : {}),
        },
        orderBy: [{ occurredAt: 'asc' }, { eventId: 'asc' }],
      });
      return rows.map(toEvent);
    },

    /** Onda 3 / O3-3 (AK-5): grava a ligação (colaborador e situação), agrupada por resultado. O evento em si nunca muda. */
    async setLinks(list) {
      const groups = new Map();
      for (const { eventId, collaboratorId, linkStatus } of list) {
        const key = `${collaboratorId ?? ''}|${linkStatus}`;
        const group = groups.get(key) ?? { collaboratorId: collaboratorId ?? null, linkStatus, ids: [] };
        group.ids.push(eventId);
        groups.set(key, group);
      }

      for (const group of groups.values()) {
        for (let start = 0; start < group.ids.length; start += 500) {
          await db().p2pAccessEvent.updateMany({
            where: { eventId: { in: group.ids.slice(start, start + 500) } },
            data: { collaboratorId: group.collaboratorId, linkStatus: group.linkStatus },
          });
        }
      }
    },

    /** Onda 3 / O3-3: as leituras mais recentes primeiro. */
    async listRuns({ limit = 20 } = {}) {
      const rows = await db().p2pReadRun.findMany({ orderBy: { startedAt: 'desc' }, take: limit });
      return rows.map((row) => ({
        ...row,
        windowFrom: iso(row.windowFrom),
        windowTo: iso(row.windowTo),
        startedAt: iso(row.startedAt),
        finishedAt: iso(row.finishedAt),
      }));
    },

    async saveRun(run) {
      const data = {
        source: run.source,
        trigger: run.trigger,
        windowFrom: new Date(run.windowFrom),
        windowTo: new Date(run.windowTo),
        startedAt: new Date(run.startedAt),
        finishedAt: run.finishedAt ? new Date(run.finishedAt) : null,
        status: run.status,
        counts: run.counts,
        errors: run.errors,
        message: run.message ?? null,
      };
      await db().p2pReadRun.upsert({ where: { id: run.id }, create: { id: run.id, ...data }, update: data });
    },

    async getRun(id) {
      const row = await db().p2pReadRun.findUnique({ where: { id } });
      if (!row) return null;
      return {
        ...row,
        windowFrom: iso(row.windowFrom),
        windowTo: iso(row.windowTo),
        startedAt: iso(row.startedAt),
        finishedAt: iso(row.finishedAt),
      };
    },
  });
}
