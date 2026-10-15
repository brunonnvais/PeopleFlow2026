// Porta do cadastro de colaboradores (F39) sobre Prisma/MySQL. Chave funcional única por índice; concorrência otimista.
import { ConcurrencyError, ValidationError } from '../../core/shared/errors.js';
import { isUniqueViolation } from './prisma-context.js';
import { createGridSql } from './prisma-grid-sql.js';

// F38: campos do núcleo → colunas do banco (lista permitida da consulta de grid).
const gridSql = createGridSql({
  table: 'collaborators',
  columns: {
    cpf: 'cpf',
    companyCode: 'company_code',
    name: 'name',
    registration: 'registration',
    admissionDate: 'admission_date',
    jobFunction: 'job_function',
    employmentType: 'employment_type',
    costCenter: 'cost_center',
    department: 'department',
    shift: 'shift',
    unit: 'unit',
    status: 'status',
  },
});
const isoDate = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : value);

const duplicate = () => new ValidationError('duplicate-key', 'Já existe colaborador com a mesma chave.', { field: 'chave' });

const toRecord = (row) => ({
  id: row.id,
  cpf: row.cpf,
  companyCode: row.companyCode,
  name: row.name,
  registration: row.registration,
  admissionDate: row.admissionDate.toISOString().slice(0, 10),
  jobFunction: row.jobFunction,
  employmentType: row.employmentType,
  costCenter: row.costCenter,
  department: row.department,
  shift: row.shift,
  unit: row.unit,
  status: row.status,
  version: row.version,
});

const toData = (record, key) => ({
  functionalKey: key,
  cpf: record.cpf ?? null,
  companyCode: record.companyCode ?? null,
  name: record.name ?? null,
  registration: record.registration,
  admissionDate: new Date(`${record.admissionDate}T00:00:00.000Z`),
  jobFunction: record.jobFunction,
  employmentType: record.employmentType,
  costCenter: record.costCenter ?? null,
  department: record.department ?? null,
  shift: record.shift ?? null,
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
      return (await db().collaborator.findMany({ orderBy: [{ name: { sort: 'asc', nulls: 'last' } }, { registration: 'asc' }] })).map(
        toRecord,
      );
    },

    /** F38: página da listagem (só o id e os campos pedidos) e total, com busca, filtros e ordem do grid. */
    async queryPage(query) {
      const [[{ total }], rows] = [await db().$queryRaw(gridSql.count(query)), await db().$queryRaw(gridSql.page(query))];
      return {
        total: Number(total),
        rows: rows.map((row) => ({ ...row, ...('admissionDate' in row ? { admissionDate: isoDate(row.admissionDate) } : {}) })),
      };
    },

    /** F38: total que atende à busca e aos filtros (a exportação confere o limite antes de gerar). */
    async countMatching(query) {
      const [{ total }] = await db().$queryRaw(gridSql.count(query));
      return Number(total);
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
