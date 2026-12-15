// Organograma provisório (Tadeu, 26/11) sobre Prisma/MySQL: uma linha só ("atual"), com concorrência otimista pela versão.
import { ConcurrencyError } from '../../core/shared/errors.js';

const ID = 'atual';

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaProvisionalOrgChartStore({ db }) {
  return Object.freeze({
    async get() {
      const row = await db().provisionalOrgChart.findUnique({ where: { id: ID } });
      return row
        ? { document: row.document ?? null, source: row.source, appliedAt: row.appliedAt?.toISOString() ?? null, version: row.version }
        : null;
    },

    async save(record, expectedVersion) {
      const data = {
        document: record.document ?? undefined,
        source: record.source,
        appliedAt: record.appliedAt ? new Date(record.appliedAt) : null,
        version: record.version,
      };
      if (expectedVersion === 0) {
        try {
          await db().provisionalOrgChart.create({ data: { id: ID, ...data } });
        } catch (error) {
          if (error?.code === 'P2002') throw new ConcurrencyError({ cause: error });
          throw error;
        }

        return;
      }

      const { count } = await db().provisionalOrgChart.updateMany({ where: { id: ID, version: expectedVersion }, data });
      if (count !== 1) throw new ConcurrencyError();
    },
  });
}
