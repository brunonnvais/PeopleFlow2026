// Onda 2 / B2b — Leituras (trilha) e justificativas do RHiD sobre Prisma/MySQL. Sem colunas de nome, foto ou biometria.

const toJustification = (row) => ({
  justificationId: row.id,
  personId: row.personId,
  typeId: row.typeId,
  start: row.startText,
  end: row.endText,
  approval: row.approval,
  excluded: row.excluded,
  firstSeenAt: row.firstSeenAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  runId: row.runId,
});

const toRun = (row) => ({
  id: row.id,
  source: row.source,
  windowFrom: row.windowFrom,
  windowTo: row.windowTo,
  startedAt: row.startedAt.toISOString(),
  finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
  status: row.status,
  counts: row.counts,
  events: row.events,
});

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaRhidStore({ db }) {
  return Object.freeze({
    async saveRun(run) {
      const data = {
        source: run.source,
        windowFrom: run.windowFrom,
        windowTo: run.windowTo,
        startedAt: new Date(run.startedAt),
        finishedAt: run.finishedAt ? new Date(run.finishedAt) : null,
        status: run.status,
        counts: run.counts,
        events: run.events,
      };
      await db().rhidReadRun.upsert({ where: { id: run.id }, create: { id: run.id, ...data }, update: data });
    },

    async getRun(id) {
      const row = await db().rhidReadRun.findUnique({ where: { id } });
      return row ? toRun(row) : null;
    },

    /** NSI-12: as últimas leituras, da mais recente para a mais antiga. */
    async listRuns({ limit = 20 } = {}) {
      const rows = await db().rhidReadRun.findMany({ orderBy: [{ startedAt: 'desc' }, { id: 'desc' }], take: limit });
      return rows.map(toRun);
    },

    async saveJustifications(list, { runId, seenAt }) {
      let saved = 0;
      for (const item of list) {
        const current = await db().rhidJustification.findUnique({ where: { id: item.justificationId } });
        const fields = {
          personId: item.personId,
          typeId: item.typeId,
          startText: item.start,
          endText: item.end,
          approval: item.approval,
          excluded: item.excluded,
        };
        if (current && Object.entries(fields).every(([key, value]) => current[key] === value)) continue;
        if (current)
          await db().rhidJustification.update({
            where: { id: item.justificationId },
            data: { ...fields, updatedAt: new Date(seenAt), runId },
          });
        else {
          await db().rhidJustification.create({
            data: { id: item.justificationId, ...fields, firstSeenAt: new Date(seenAt), updatedAt: new Date(seenAt), runId },
          });
        }

        saved += 1;
      }

      return saved;
    },

    async listJustifications() {
      const rows = await db().rhidJustification.findMany({ orderBy: { id: 'asc' } });
      return rows.map(toJustification);
    },
  });
}
