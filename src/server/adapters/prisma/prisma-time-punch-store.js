// Onda 2 / B2 — Marcações do ponto sobre Prisma/MySQL. A chave da marcação (sha256 de REP + NSR, ou REP + CPF + horário) é
// a chave primária: duas importações ao mesmo tempo nunca gravam a mesma marcação duas vezes (createMany com skipDuplicates
// ignora a repetida) e nada já gravado é alterado, exceto completar o REP/NSR de uma marcação do AEJ pelo AFD (completeRep).
import { AEJ_UNKNOWN_REP_PREFIX } from '../../core/time-clock/aej-reader.js';

const toFile = (row) => ({
  id: row.id,
  fingerprint: row.fingerprint,
  kind: row.kind,
  origin: row.origin,
  companyCode: row.companyCode,
  content: row.content,
  stagedBy: row.stagedBy,
  stagedAt: row.stagedAt.toISOString(),
  status: row.status,
  importedAt: row.importedAt ? row.importedAt.toISOString() : null,
  totals: row.totals ?? null,
});

const toPunch = (row) => ({
  key: row.key,
  sourceKind: row.sourceKind,
  repNumber: row.repNumber,
  nsr: row.nsr,
  occurredAt: row.occurredAt.toISOString(),
  cpf: row.cpf,
  companyCode: row.companyCode,
  collaboratorId: row.collaboratorId,
  linkStatus: row.linkStatus,
  markKind: row.markKind,
  markSource: row.markSource,
  collector: row.collector,
  online: row.online,
  fileId: row.fileId,
  importedAt: row.importedAt.toISOString(),
});

const KEY_CHUNK = 1_000;
/** Filtro por dia (aaaa-mm-dd, inclusivo) nas tabelas do AEJ. */
const dateRange = (from, to) => {
  const date = { ...(from === null ? {} : { gte: from }), ...(to === null ? {} : { lte: to }) };
  return Object.keys(date).length === 0 ? {} : { date };
};

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaTimePunchStore({ db }) {
  return Object.freeze({
    async stageFile(file) {
      await db().timePunchFile.create({
        data: {
          id: file.id,
          fingerprint: file.fingerprint,
          kind: file.kind,
          origin: file.origin,
          companyCode: file.companyCode,
          content: file.content,
          stagedBy: file.stagedBy,
          stagedAt: new Date(file.stagedAt),
          status: file.status,
        },
      });
    },

    async getFile(id) {
      const row = await db().timePunchFile.findUnique({ where: { id } });
      return row ? toFile(row) : null;
    },

    async findImportedByFingerprint(fingerprint) {
      const row = await db().timePunchFile.findFirst({
        where: { fingerprint, status: 'imported' },
        orderBy: { importedAt: 'asc' },
        select: { id: true, importedAt: true },
      });
      return row ? { id: row.id, importedAt: row.importedAt.toISOString() } : null;
    },

    async finishFile(id, { totals, importedAt }) {
      await db().timePunchFile.update({ where: { id }, data: { status: 'imported', totals, importedAt: new Date(importedAt) } });
    },

    async existingKeys(keys) {
      const found = new Set();
      for (let start = 0; start < keys.length; start += KEY_CHUNK) {
        const rows = await db().timePunch.findMany({ where: { key: { in: keys.slice(start, start + KEY_CHUNK) } }, select: { key: true } });
        for (const row of rows) found.add(row.key);
      }

      return found;
    },

    async insertPunches(records, { fileId, importedAt }) {
      let inserted = 0;
      for (let start = 0; start < records.length; start += KEY_CHUNK) {
        const { count } = await db().timePunch.createMany({
          skipDuplicates: true,
          data: records.slice(start, start + KEY_CHUNK).map((record) => ({
            key: record.key,
            sourceKind: record.sourceKind,
            repNumber: record.repNumber,
            nsr: record.nsr,
            occurredAt: new Date(record.occurredAt),
            cpf: record.cpf,
            companyCode: record.companyCode,
            collaboratorId: record.collaboratorId,
            linkStatus: record.linkStatus,
            markKind: record.markKind,
            markSource: record.markSource,
            collector: record.collector,
            online: record.online,
            fileId,
            importedAt: new Date(importedAt),
          })),
        });
        inserted += count;
      }

      return inserted;
    },

    async maxNsr(repNumber) {
      const { _max } = await db().timePunch.aggregate({ where: { repNumber, sourceKind: 'afd' }, _max: { nsr: true } });
      return _max.nsr ?? 0;
    },

    async listPunches({ collaboratorId = null, fromInstant = null, toInstant = null } = {}) {
      const occurredAt = {
        ...(fromInstant === null ? {} : { gte: new Date(fromInstant) }),
        ...(toInstant === null ? {} : { lte: new Date(toInstant) }),
      };
      const rows = await db().timePunch.findMany({
        where: {
          ...(collaboratorId === null ? {} : { collaboratorId }),
          ...(Object.keys(occurredAt).length === 0 ? {} : { occurredAt }),
        },
        orderBy: [{ occurredAt: 'asc' }, { key: 'asc' }],
      });
      return rows.map(toPunch);
    },

    async coverage(companyCode) {
      const { _min, _max } = await db().timePunch.aggregate({
        where: { companyCode },
        _min: { occurredAt: true },
        _max: { occurredAt: true },
      });
      return _min.occurredAt ? { from: _min.occurredAt.toISOString(), to: _max.occurredAt.toISOString() } : null;
    },

    /** AFD depois do AEJ (Bruno, 11/12): completa REP e NSR da marcação do AEJ de REP só com o código do arquivo. */
    async completeRep(completions) {
      let changed = 0;
      for (const { key, repNumber, nsr } of completions) {
        const { count } = await db().timePunch.updateMany({
          where: { key, repNumber: { startsWith: AEJ_UNKNOWN_REP_PREFIX } },
          data: { repNumber, nsr },
        });
        changed += count;
      }

      return changed;
    },

    /** P-150: horários do dia (AEJ 04) — só os de chave nova; devolve quantos entraram. */
    async insertJournalDays(records, { fileId, importedAt }) {
      let inserted = 0;
      for (let start = 0; start < records.length; start += KEY_CHUNK) {
        const { count } = await db().timeJournalDay.createMany({
          skipDuplicates: true,
          data: records.slice(start, start + KEY_CHUNK).map((record) => ({
            key: record.key,
            companyCode: record.companyCode,
            cpf: record.cpf,
            collaboratorId: record.collaboratorId,
            date: record.date,
            scheduleCode: record.scheduleCode,
            durationMinutes: record.durationMinutes,
            pairs: record.pairs,
            fileId,
            importedAt: new Date(importedAt),
          })),
        });
        inserted += count;
      }

      return inserted;
    },

    /** P-150: registros 07 do AEJ — só os de chave nova; devolve quantos entraram. */
    async insertAejAbsences(records, { fileId, importedAt }) {
      let inserted = 0;
      for (let start = 0; start < records.length; start += KEY_CHUNK) {
        const { count } = await db().timeAejAbsence.createMany({
          skipDuplicates: true,
          data: records.slice(start, start + KEY_CHUNK).map((record) => ({
            key: record.key,
            companyCode: record.companyCode,
            cpf: record.cpf,
            collaboratorId: record.collaboratorId,
            date: record.date,
            code: record.code,
            minutes: record.minutes,
            bankMove: record.bankMove,
            fileId,
            importedAt: new Date(importedAt),
          })),
        });
        inserted += count;
      }

      return inserted;
    },

    async listJournalDays({ collaboratorId = null, from = null, to = null } = {}) {
      const rows = await db().timeJournalDay.findMany({
        where: { ...(collaboratorId === null ? {} : { collaboratorId }), ...dateRange(from, to) },
        orderBy: [{ date: 'asc' }, { key: 'asc' }],
      });
      return rows.map((row) => ({
        collaboratorId: row.collaboratorId,
        date: row.date,
        scheduleCode: row.scheduleCode,
        durationMinutes: row.durationMinutes,
        pairs: row.pairs,
      }));
    },

    async listAejAbsences({ collaboratorId = null, from = null, to = null } = {}) {
      const rows = await db().timeAejAbsence.findMany({
        where: { ...(collaboratorId === null ? {} : { collaboratorId }), ...dateRange(from, to) },
        orderBy: [{ date: 'asc' }, { key: 'asc' }],
      });
      return rows.map((row) => ({
        collaboratorId: row.collaboratorId,
        date: row.date,
        code: row.code,
        minutes: row.minutes,
        bankMove: row.bankMove,
      }));
    },

    async insertJustification(record) {
      await db().timeJustification.create({
        data: {
          id: record.id,
          collaboratorId: record.collaboratorId,
          date: record.date,
          kind: record.kind,
          reasonId: record.reasonId,
          requestId: record.requestId,
          requestedBy: record.requestedBy,
          approvedAt: new Date(record.approvedAt),
        },
      });
    },

    async listJustifications({ collaboratorId = null } = {}) {
      const rows = await db().timeJustification.findMany({
        where: collaboratorId === null ? {} : { collaboratorId },
        orderBy: [{ date: 'asc' }, { kind: 'asc' }],
      });
      return rows.map((row) => ({
        id: row.id,
        collaboratorId: row.collaboratorId,
        date: row.date,
        kind: row.kind,
        reasonId: row.reasonId,
        requestId: row.requestId,
        requestedBy: row.requestedBy,
        approvedAt: row.approvedAt.toISOString(),
      }));
    },
  });
}
