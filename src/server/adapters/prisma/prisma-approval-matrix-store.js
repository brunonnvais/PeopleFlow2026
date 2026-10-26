// 1.1-C4 parte 4 — Matriz de aprovadores sobre Prisma/MySQL. process + scope_key não repetem (índice único: a corrida entre
// duas linhas iguais vira ConcurrencyError); o resto (centro de custo, Local, Atividade, sequência) em data. Versão otimista.
import { Prisma } from '@prisma/client';
import { ConcurrencyError } from '../../core/shared/errors.js';

const toRow = (row) => ({ ...row.data, id: row.id, process: row.process, scopeKey: row.scopeKey, version: row.version });
const dataOf = ({ id: _id, process: _process, scopeKey: _scopeKey, version: _version, ...data }) => data;

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaApprovalMatrixStore({ db }) {
  return Object.freeze({
    async list() {
      return (await db().approvalMatrixRow.findMany({ orderBy: [{ process: 'asc' }, { scopeKey: 'asc' }] })).map(toRow);
    },

    async find(process, scopeKey) {
      const row = await db().approvalMatrixRow.findUnique({ where: { process_scopeKey: { process, scopeKey } } });
      return row ? toRow(row) : null;
    },

    async save(row, expectedVersion) {
      if (expectedVersion === 0) {
        try {
          await db().approvalMatrixRow.create({
            data: { id: row.id, process: row.process, scopeKey: row.scopeKey, version: row.version, data: dataOf(row) },
          });
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConcurrencyError();
          throw error;
        }

        return;
      }

      const { count } = await db().approvalMatrixRow.updateMany({
        where: { process: row.process, scopeKey: row.scopeKey, version: expectedVersion },
        data: { version: row.version, data: dataOf(row) },
      });
      if (count === 0) throw new ConcurrencyError();
    },

    async remove(process, scopeKey, expectedVersion) {
      const { count } = await db().approvalMatrixRow.deleteMany({ where: { process, scopeKey, version: expectedVersion } });
      if (count === 0) throw new ConcurrencyError();
    },
  });
}
