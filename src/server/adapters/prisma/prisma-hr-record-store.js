// 1.1-B — Itens dos cadastros do RH sobre Prisma/MySQL. Concorrência otimista pela versão; a chave única do cadastro
// (register + unique_key) é garantida pelo índice: corrida entre dois iguais vira ConcurrencyError (falha segura).
import { Prisma } from '@prisma/client';
import { ConcurrencyError } from '../../core/shared/errors.js';

const toRecord = (row) => ({
  id: row.id,
  register: row.register,
  name: row.name,
  uniqueKey: row.uniqueKey,
  active: row.active,
  data: row.data,
  version: row.version,
});

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaHrRecordStore({ db }) {
  return Object.freeze({
    async list(register) {
      const rows = await db().hrRecord.findMany({ where: { register } });
      return rows.map(toRecord).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR') || (a.id < b.id ? -1 : 1));
    },

    async get(id) {
      const row = await db().hrRecord.findUnique({ where: { id } });
      return row ? toRecord(row) : null;
    },

    async findByKey(register, uniqueKey) {
      const row = await db().hrRecord.findUnique({ where: { register_uniqueKey: { register, uniqueKey } } });
      return row ? toRecord(row) : null;
    },

    async save(record, expectedVersion) {
      const data = {
        name: record.name,
        uniqueKey: record.uniqueKey,
        active: record.active,
        data: record.data,
        version: record.version,
      };
      try {
        if (expectedVersion === 0) {
          await db().hrRecord.create({ data: { id: record.id, register: record.register, ...data } });
          return;
        }

        const { count } = await db().hrRecord.updateMany({ where: { id: record.id, version: expectedVersion }, data });
        if (count === 0) throw new ConcurrencyError();
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConcurrencyError();
        throw error;
      }
    },
  });
}
