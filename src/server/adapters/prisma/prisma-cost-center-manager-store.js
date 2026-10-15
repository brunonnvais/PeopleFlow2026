// Porta do registro de gestores por centro de custo (b1, P-89) sobre Prisma/MySQL. A chave comparável (sem maiúsculas
// nem espaços nas pontas) é calculada aqui e gravada em cost_center_key; o texto digitado fica em cost_center.
import { Prisma } from '@prisma/client';
import { ConcurrencyError } from '../../core/shared/errors.js';
import { caseInsensitiveKey, normalizeText } from '../../core/shared/values.js';

const keyOf = (costCenter) => caseInsensitiveKey(String(normalizeText(costCenter)));
const toEntry = (row) => ({ costCenter: row.costCenter, userId: row.userId, version: row.version });

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaCostCenterManagerStore({ db }) {
  return Object.freeze({
    async find(costCenter) {
      const row = await db().costCenterManager.findUnique({ where: { costCenterKey: keyOf(costCenter) } });
      return row ? toEntry(row) : null;
    },

    async list() {
      return (await db().costCenterManager.findMany({ orderBy: { costCenterKey: 'asc' } })).map(toEntry);
    },

    /** Grava (ou troca) o gestor; `expectedVersion` 0 = ainda não existe. */
    async save(entry, expectedVersion) {
      const costCenterKey = keyOf(entry.costCenter);
      if (expectedVersion === 0) {
        try {
          await db().costCenterManager.create({
            data: { costCenterKey, costCenter: entry.costCenter, userId: entry.userId, version: entry.version },
          });
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConcurrencyError();
          throw error;
        }

        return;
      }

      const { count } = await db().costCenterManager.updateMany({
        where: { costCenterKey, version: expectedVersion },
        data: { costCenter: entry.costCenter, userId: entry.userId, version: entry.version },
      });
      if (count === 0) throw new ConcurrencyError();
    },

    async remove(costCenter, expectedVersion) {
      const { count } = await db().costCenterManager.deleteMany({ where: { costCenterKey: keyOf(costCenter), version: expectedVersion } });
      if (count === 0) throw new ConcurrencyError();
    },
  });
}
