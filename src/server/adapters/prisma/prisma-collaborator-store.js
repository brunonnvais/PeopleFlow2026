// Porta do cadastro de colaboradores (F39) sobre Prisma/MySQL. Chave funcional única por índice; concorrência otimista.
import { ConcurrencyError, ValidationError } from '../../core/shared/errors.js';
import { isUniqueViolation } from './prisma-context.js';
import { createGridSql } from './prisma-grid-sql.js';

// F38: campos do núcleo → colunas do banco (lista permitida da consulta de grid). 1.1-B (46): a lista lê a visão
// collaborators_list, que traz o nome do regime (a etiqueta do RH ou CLT) para filtrar e ordenar no banco.
const gridSql = createGridSql({
  table: 'collaborators_list',
  columns: {
    cpf: 'cpf',
    companyCode: 'company_code',
    name: 'name',
    registration: 'registration',
    admissionDate: 'admission_date',
    jobFunction: 'job_function',
    levelLabel: 'level_label', // W-6: visão collaborators_list ("Sem nível" quando vazio)
    employmentType: 'regime_name',
    costCenter: 'cost_center',
    department: 'department',
    shift: 'shift',
    unit: 'unit',
    status: 'status',
  },
});
const isoDate = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : value);

const duplicate = () => new ValidationError('duplicate-key', 'Já existe colaborador com a mesma chave.', { field: 'chave' });

// 1.1-B (46): nome do regime pela etiqueta (NULL = CLT). As etiquetas nunca são excluídas (só inativadas).
const regimeNameOf = (row, names) => (row.regimeTagId ? (names.get(row.regimeTagId) ?? '(etiqueta não encontrada)') : 'CLT');

const toRecord = (row, names) => ({
  id: row.id,
  cpf: row.cpf,
  companyCode: row.companyCode,
  name: row.name,
  registration: row.registration,
  admissionDate: row.admissionDate.toISOString().slice(0, 10),
  jobFunction: row.jobFunction,
  level: row.level ?? null, // 1.1-C2
  employmentType: regimeNameOf(row, names),
  regimeTagId: row.regimeTagId ?? null,
  costCenter: row.costCenter,
  department: row.department,
  shift: row.shift,
  unit: row.unit,
  provider: row.provider ?? null, // 1.1-F2
  status: row.status,
  salary: row.salary === null || row.salary === undefined ? null : Number(row.salary), // 1.1-A6 (Decimal → número)
  timeClockExempt: row.timeClockExempt === true, // ponto (Bruno, 11/12)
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
  level: record.level ?? null,
  regimeTagId: record.regimeTagId ?? null,
  costCenter: record.costCenter ?? null,
  department: record.department ?? null,
  shift: record.shift ?? null,
  unit: record.unit,
  provider: record.provider ?? null, // 1.1-F2
  status: record.status,
  salary: record.salary ?? null,
  timeClockExempt: record.timeClockExempt === true,
  version: record.version,
});

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaCollaboratorStore({ db }) {
  /** Nomes das etiquetas de regime das linhas (uma consulta só). */
  async function regimeNames(rows) {
    const ids = [...new Set(rows.map((row) => row.regimeTagId).filter(Boolean))];
    if (ids.length === 0) return new Map();
    const tags = await db().hrRecord.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    return new Map(tags.map((tag) => [tag.id, tag.name]));
  }

  const withRegime = async (rows) => {
    const names = await regimeNames(rows);
    return rows.map((row) => toRecord(row, names));
  };

  return Object.freeze({
    async findById(id) {
      const row = await db().collaborator.findUnique({ where: { id } });
      return row ? (await withRegime([row]))[0] : null;
    },

    async findByKey(key) {
      const row = await db().collaborator.findUnique({ where: { functionalKey: key } });
      return row ? (await withRegime([row]))[0] : null;
    },

    async list() {
      return withRegime(await db().collaborator.findMany({ orderBy: [{ name: { sort: 'asc', nulls: 'last' } }, { registration: 'asc' }] }));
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
