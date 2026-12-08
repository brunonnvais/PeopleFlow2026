// A pessoa gestora de cada centro de custo (1.2.10) sobre Prisma/MySQL: a ficha (collaborator_id) ou só o nome provisório
// (provisional_name) — o CHECK do banco garante que é um ou outro. Chave comparável calculada aqui, como no registro de
// gestores (b1).
import { Prisma } from '@prisma/client';
import { ConcurrencyError } from '../../core/shared/errors.js';
import { caseInsensitiveKey, normalizeText } from '../../core/shared/values.js';

const keyOf = (costCenter) => caseInsensitiveKey(String(normalizeText(costCenter)));
const toEntry = (row) => ({
  costCenter: row.costCenter,
  collaboratorId: row.collaboratorId ?? null,
  provisionalName: row.provisionalName ?? null,
  version: row.version,
});

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaCostCenterManagerPersonStore({ db }) {
  const dataOf = (entry) => ({
    costCenter: entry.costCenter,
    collaboratorId: entry.collaboratorId ?? null,
    provisionalName: entry.provisionalName ?? null,
    version: entry.version,
  });

  return Object.freeze({
    async find(costCenter) {
      const row = await db().costCenterManagerPerson.findUnique({ where: { costCenterKey: keyOf(costCenter) } });
      return row ? toEntry(row) : null;
    },

    async list() {
      return (await db().costCenterManagerPerson.findMany({ orderBy: { costCenterKey: 'asc' } })).map(toEntry);
    },

    /** Grava (ou troca) a pessoa; `expectedVersion` 0 = ainda não existe. */
    async save(entry, expectedVersion) {
      const costCenterKey = keyOf(entry.costCenter);
      if (expectedVersion === 0) {
        try {
          await db().costCenterManagerPerson.create({ data: { costCenterKey, ...dataOf(entry) } });
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConcurrencyError();
          throw error;
        }

        return;
      }

      const { count } = await db().costCenterManagerPerson.updateMany({
        where: { costCenterKey, version: expectedVersion },
        data: dataOf(entry),
      });
      if (count === 0) throw new ConcurrencyError();
    },

    async remove(costCenter, expectedVersion) {
      const { count } = await db().costCenterManagerPerson.deleteMany({
        where: { costCenterKey: keyOf(costCenter), version: expectedVersion },
      });
      if (count === 0) throw new ConcurrencyError();
    },
  });
}
