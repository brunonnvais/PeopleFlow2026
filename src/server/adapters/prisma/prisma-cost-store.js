// ADAPTADOR 1.2-esocial-custo — Repositório do custo de pessoal (cost_imports, cost_rows, cost_rubrics, cost_rubric_overrides).
// Só guarda o que o núcleo entrega (valores mascarados ou já cifrados); nada de XML. Leitura das linhas só das importações
// vigentes (pendente ou aprovada).
import { ConcurrencyError } from '../../core/shared/errors.js';
import { isUniqueViolation } from './prisma-context.js';

const CURRENT = ['pending', 'approved'];
const importOf = (row) =>
  row && {
    id: row.id,
    source: row.source,
    competence: row.competence,
    status: row.status,
    packages: row.packages,
    summary: row.summary,
    totals: row.totals,
    masked: row.masked,
    importedBy: row.importedBy,
    importedByLogin: row.importedByLogin,
    importedAt: row.importedAt.toISOString(),
    approvalRequestId: row.approvalRequestId,
    approvedByLogin: row.approvedByLogin,
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    version: row.version,
  };

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaCostStore({ db }) {
  return Object.freeze({
    async listImports({ source = 'esocial' } = {}) {
      return (await db().costImport.findMany({ where: { source }, orderBy: [{ competence: 'desc' }, { importedAt: 'desc' }] })).map(
        importOf,
      );
    },

    async getImport(id) {
      return importOf(await db().costImport.findUnique({ where: { id: String(id) } }));
    },

    async currentImports(competence, { source = 'esocial' } = {}) {
      return (await db().costImport.findMany({ where: { competence, source, status: { in: CURRENT } } })).map(importOf);
    },

    async createImport(record, rows) {
      await db().costImport.create({
        data: { ...record, importedAt: new Date(record.importedAt), approvedAt: record.approvedAt ? new Date(record.approvedAt) : null },
      });
      for (let start = 0; start < rows.length; start += 1000) {
        await db().costRow.createMany({ data: rows.slice(start, start + 1000).map((row) => ({ ...row, importId: record.id })) });
      }
    },

    async updateImport(id, patch, expectedVersion) {
      const data = { ...patch, version: expectedVersion + 1 };
      if (patch.approvedAt) data.approvedAt = new Date(patch.approvedAt);
      const { count } = await db().costImport.updateMany({ where: { id, version: expectedVersion }, data });
      if (count !== 1) throw new ConcurrencyError();
    },

    /**
     * Linhas das importações vigentes (filtros no banco). approvedOnly: só competências aprovadas.
     * @param {{ from?: string, to?: string, companyCode?: string, department?: string, costCenter?: string, jobFunction?: string,
     *           approvedOnly?: boolean }} filter
     */
    async listRows({ from, to, companyCode, department, costCenter, jobFunction, approvedOnly = false }) {
      const where = {
        costImport: { source: 'esocial', status: approvedOnly ? 'approved' : { in: CURRENT } },
        ...(from || to ? { competence: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
        ...(companyCode ? { companyCode } : {}),
        ...(department ? { department } : {}),
        ...(costCenter ? { costCenter } : {}),
        ...(jobFunction ? { jobFunction } : {}),
      };
      return db().costRow.findMany({
        where,
        include: { costImport: { select: { status: true, approvedByLogin: true, approvedAt: true, masked: true } } },
        orderBy: [{ competence: 'desc' }, { name: 'asc' }, { registration: 'asc' }],
      });
    },

    async rowsOfImport(importId) {
      return db().costRow.findMany({
        where: { importId },
        select: { cpf: true, registration: true, esocialRegistration: true, inRegistry: true, name: true },
      });
    },

    async rubricTable() {
      return new Map(
        (await db().costRubric.findMany()).map((row) => [
          row.key,
          {
            code: row.code,
            table: row.rubricTable,
            description: row.description,
            nature: row.nature,
            type: row.type,
            cpIncidence: row.cpIncidence,
            fgtsIncidence: row.fgtsIncidence,
            source: row.source,
          },
        ]),
      );
    },

    async upsertRubrics(list, now) {
      for (const rubric of list) {
        const data = {
          employer: rubric.employer,
          code: rubric.code,
          rubricTable: rubric.table ?? null,
          description: rubric.description ? String(rubric.description).slice(0, 100) : null,
          nature: rubric.nature ?? null,
          type: rubric.type ?? null,
          cpIncidence: rubric.cpIncidence ?? null,
          fgtsIncidence: rubric.fgtsIncidence ?? null,
          source: rubric.source,
          updatedAt: now,
        };
        await db().costRubric.upsert({ where: { key: rubric.key }, create: { key: rubric.key, ...data }, update: data });
      }
    },

    async overrides() {
      return new Map(
        (await db().costRubricOverride.findMany()).map((row) => [row.key, { costClass: row.costClass, version: row.version }]),
      );
    },

    async saveOverride(key, costClass, expectedVersion) {
      if (expectedVersion === 0) {
        try {
          await db().costRubricOverride.create({ data: { key, costClass, version: 1 } });
          return;
        } catch (error) {
          throw isUniqueViolation(error) ? new ConcurrencyError() : error;
        }
      }

      const { count } = await db().costRubricOverride.updateMany({
        where: { key, version: expectedVersion },
        data: { costClass, version: expectedVersion + 1 },
      });
      if (count !== 1) throw new ConcurrencyError();
    },
  });
}
