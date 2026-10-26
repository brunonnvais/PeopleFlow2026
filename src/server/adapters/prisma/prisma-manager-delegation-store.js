// 1.1-C4 parte 3 — Procurações de gestor sobre Prisma/MySQL. Colunas para as consultas (gestor, procurador, datas); o resto
// (logins, encerramento antecipado, pedido aprovado) em data. Versão otimista.
import { Prisma } from '@prisma/client';
import { ConcurrencyError } from '../../core/shared/errors.js';

const toRecord = (row) => ({
  ...row.data,
  id: row.id,
  managerUserId: row.managerUserId,
  delegateUserId: row.delegateUserId,
  startDate: row.startDate,
  endDate: row.endDate,
  cancelled: row.cancelled,
  version: row.version,
});
const columnsOf = ({ id: _id, managerUserId, delegateUserId, startDate, endDate, cancelled, version, ...data }) => ({
  managerUserId,
  delegateUserId,
  startDate,
  endDate,
  cancelled,
  version,
  data,
});

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaManagerDelegationStore({ db }) {
  return Object.freeze({
    async insert(record) {
      try {
        await db().managerDelegation.create({ data: { id: record.id, ...columnsOf(record) } });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConcurrencyError();
        throw error;
      }
    },

    async get(id) {
      const row = await db().managerDelegation.findUnique({ where: { id } });
      return row ? toRecord(row) : null;
    },

    async list() {
      return (await db().managerDelegation.findMany({ orderBy: [{ startDate: 'asc' }, { id: 'asc' }] })).map(toRecord);
    },

    async update(record, expectedVersion) {
      const { count } = await db().managerDelegation.updateMany({
        where: { id: record.id, version: expectedVersion },
        data: columnsOf(record),
      });
      if (count === 0) throw new ConcurrencyError();
    },
  });
}
