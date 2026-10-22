// 1.1-A — Porta da cópia dos centros de custo e do registro das sincronizações sobre Prisma/MySQL. Datas em ISO (UTC).
// Nada é excluído aqui: a cópia só recebe inclusão e atualização (o inativo fica com status INATIVO).

const iso = (date) => (date ? date.toISOString() : null);
const toRecord = (row) => ({
  code: row.code,
  companyCode: row.companyCode,
  companyName: row.companyName,
  branchCode: row.branchCode,
  branchName: row.branchName,
  branchCnpj: row.branchCnpj,
  locationCode: row.locationCode,
  locationName: row.locationName,
  activityCode: row.activityCode,
  activityName: row.activityName,
  status: row.status,
  sourceUpdatedAt: iso(row.sourceUpdatedAt),
  syncedAt: iso(row.syncedAt),
  absentFromSource: row.absentFromSource,
});
const toRun = (row) => ({
  id: row.id,
  mode: row.mode,
  trigger: row.trigger,
  actorUserId: row.actorUserId,
  startedAt: iso(row.startedAt),
  finishedAt: iso(row.finishedAt),
  status: row.status,
  counts: row.counts,
  errors: row.errors,
  message: row.message,
});

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaCostCenterStore({ db }) {
  return Object.freeze({
    async list() {
      return (await db().costCenter.findMany({ orderBy: { code: 'asc' } })).map(toRecord);
    },

    async latestSourceUpdate() {
      const { _max: max } = await db().costCenter.aggregate({ _max: { sourceUpdatedAt: true } });
      return iso(max.sourceUpdatedAt);
    },

    async upsert(record) {
      const data = {
        companyCode: record.companyCode,
        companyName: record.companyName,
        branchCode: record.branchCode,
        branchName: record.branchName,
        branchCnpj: record.branchCnpj,
        locationCode: record.locationCode,
        locationName: record.locationName,
        activityCode: record.activityCode,
        activityName: record.activityName,
        status: record.status,
        sourceUpdatedAt: record.sourceUpdatedAt ? new Date(record.sourceUpdatedAt) : null, // 1.1-B2: pode não ter
        syncedAt: new Date(record.syncedAt),
        absentFromSource: record.absentFromSource === true,
      };
      await db().costCenter.upsert({ where: { code: record.code }, create: { code: record.code, ...data }, update: data });
    },

    async saveRun(run) {
      await db().costCenterSyncRun.create({
        data: {
          id: run.id,
          mode: run.mode,
          trigger: run.trigger,
          actorUserId: run.actorUserId,
          startedAt: new Date(run.startedAt),
          finishedAt: run.finishedAt ? new Date(run.finishedAt) : null,
          status: run.status,
          counts: run.counts,
          errors: run.errors,
          message: run.message,
        },
      });
    },

    /** Mais recentes primeiro (desempate pelo id, estável). */
    async listRuns() {
      return (await db().costCenterSyncRun.findMany({ orderBy: [{ startedAt: 'desc' }, { id: 'asc' }] })).map(toRun);
    },

    async lastSuccessfulRun(mode) {
      const row = await db().costCenterSyncRun.findFirst({
        where: { mode, status: { not: 'failed' } },
        orderBy: [{ startedAt: 'desc' }, { id: 'asc' }],
      });
      return row ? toRun(row) : null;
    },
  });
}
