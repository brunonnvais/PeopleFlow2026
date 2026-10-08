// Porta de valores de parâmetro (F36) sobre Prisma/MySQL. Concorrência otimista: versão 0 = ainda não gravado.
import { ConcurrencyError } from '../../core/shared/errors.js';
import { isUniqueViolation } from './prisma-context.js';

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaParameterStore({ db }) {
  return Object.freeze({
    async get(key) {
      const row = await db().parameterValue.findUnique({ where: { key } });
      return row ? { key: row.key, value: row.value, active: row.active, version: row.version } : null;
    },

    async save({ key, value, active, version }, expectedVersion) {
      if (expectedVersion === 0) {
        try {
          await db().parameterValue.create({ data: { key, value, active, version } });
          return;
        } catch (error) {
          throw isUniqueViolation(error) ? new ConcurrencyError() : error;
        }
      }

      const { count } = await db().parameterValue.updateMany({
        where: { key, version: expectedVersion },
        data: { value, active, version },
      });
      if (count === 0) {
        throw new ConcurrencyError();
      }
    },
  });
}
