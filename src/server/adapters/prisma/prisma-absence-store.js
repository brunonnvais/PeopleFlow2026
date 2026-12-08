// Onda 2 / B3-B4 — Ausências aprovadas, anexos (em espera e ligados) e saldos de férias sobre Prisma/MySQL.
// Sem nome do arquivo do anexo nem texto livre (o anexo pode ser atestado: ON2-9).

const toAbsence = (row) => ({
  id: row.id,
  collaboratorId: row.collaboratorId,
  typeId: row.typeId,
  from: row.fromDate,
  to: row.toDate,
  days: row.days,
  status: row.status,
  usesBalance: row.usesBalance,
  attachmentId: row.attachmentId,
  requestId: row.requestId,
  requestedBy: row.requestedBy,
  approvedAt: row.approvedAt.toISOString(),
});

const toAttachment = (row, withBytes) => ({
  id: row.id,
  mediaType: row.mediaType,
  extension: row.extension,
  size: row.size,
  sha256: row.sha256,
  uploadedBy: row.uploadedBy,
  uploadedAt: row.uploadedAt.toISOString(),
  absenceId: row.absenceId,
  ...(withBytes ? { bytes: new Uint8Array(row.content) } : {}),
});

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaAbsenceStore({ db }) {
  return Object.freeze({
    async insertAbsence(record) {
      await db().absence.create({
        data: {
          id: record.id,
          collaboratorId: record.collaboratorId,
          typeId: record.typeId,
          fromDate: record.from,
          toDate: record.to,
          days: record.days,
          status: record.status,
          usesBalance: record.usesBalance,
          attachmentId: record.attachmentId,
          requestId: record.requestId,
          requestedBy: record.requestedBy,
          approvedAt: new Date(record.approvedAt),
        },
      });
    },

    async getAbsence(id) {
      const row = await db().absence.findUnique({ where: { id } });
      return row ? toAbsence(row) : null;
    },

    async listAbsences({ collaboratorId = null } = {}) {
      const rows = await db().absence.findMany({
        where: collaboratorId === null ? {} : { collaboratorId },
        orderBy: [{ fromDate: 'asc' }, { id: 'asc' }],
      });
      return rows.map(toAbsence);
    },

    async stageAttachment(file) {
      await db().absenceAttachment.create({
        data: {
          id: file.id,
          mediaType: file.mediaType,
          extension: file.extension,
          size: file.size,
          sha256: file.sha256,
          content: Buffer.from(file.bytes),
          uploadedBy: file.uploadedBy,
          uploadedAt: new Date(file.uploadedAt),
          absenceId: null,
        },
      });
    },

    async getAttachment(id) {
      const row = await db().absenceAttachment.findUnique({ where: { id } });
      return row ? toAttachment(row, true) : null;
    },

    async linkAttachment(id, absenceId) {
      const { count } = await db().absenceAttachment.updateMany({ where: { id, absenceId: null }, data: { absenceId } });
      if (count !== 1) throw new Error('Anexo inexistente ou já usado.');
    },

    async getBalance(collaboratorId) {
      const row = await db().vacationBalance.findUnique({ where: { collaboratorId } });
      return row
        ? {
            collaboratorId: row.collaboratorId,
            days: row.days,
            referenceDate: row.referenceDate,
            loadId: row.loadId,
            loadedAt: row.loadedAt.toISOString(),
          }
        : null;
    },

    async saveBalance(balance) {
      const data = {
        days: balance.days,
        referenceDate: balance.referenceDate,
        loadId: balance.loadId,
        loadedAt: new Date(balance.loadedAt),
      };
      await db().vacationBalance.upsert({
        where: { collaboratorId: balance.collaboratorId },
        create: { collaboratorId: balance.collaboratorId, ...data },
        update: data,
      });
    },
  });
}
