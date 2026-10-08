// Porta do cadastro de colaboradores (F39) sobre Prisma/MySQL. Chave funcional única por índice; concorrência otimista.
import { ConcurrencyError, ValidationError } from '../../core/shared/errors.js';
import { isUniqueViolation } from './prisma-context.js';

const duplicate = () => new ValidationError('duplicate-key', 'Já existe colaborador com a mesma chave.', { field: 'chave' });

const toRecord = (row) => ({
  id: row.id,
  registration: row.registration,
  admissionDate: row.admissionDate.toISOString().slice(0, 10),
  jobFunction: row.jobFunction,
  employmentType: row.employmentType,
  unit: row.unit,
  status: row.status,
  version: row.version,
});

const toData = (record, key) => ({
  functionalKey: key,
  registration: record.registration,
  admissionDate: new Date(`${record.admissionDate}T00:00:00.000Z`),
  jobFunction: record.jobFunction,
  employmentType: record.employmentType,
  unit: record.unit,
  status: record.status,
  version: record.version,
});

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaCollaboratorStore({ db }) {
  return Object.freeze({
    async findById(id) {
      const row = await db().collaborator.findUnique({ where: { id } });
      return row ? toRecord(row) : null;
    },

    async findByKey(key) {
      const row = await db().collaborator.findUnique({ where: { functionalKey: key } });
      return row ? toRecord(row) : null;
    },

    async list() {
      return (await db().collaborator.findMany({ orderBy: { registration: 'asc' } })).map(toRecord);
    },

    async insert(record, key) {
      try {
        await db().collaborator.create({ data: { id: record.id, ...toData(record, key) } });
      } catch (error) {
        throw isUniqueViolation(error, 'functional_key') ? duplicate() : error;
      }
    },

    async update(record, key, expectedVersion) {
      try {
        const { count } = await db().collaborator.updateMany({
          where: { id: record.id, version: expectedVersion },
          data: toData(record, key),
        });
        if (count === 0) {
          throw new ConcurrencyError();
        }
      } catch (error) {
        throw isUniqueViolation(error, 'functional_key') ? duplicate() : error;
      }
    },
  });
}
