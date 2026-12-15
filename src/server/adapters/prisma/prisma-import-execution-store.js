// Porta das execuções do importador (F40) sobre Prisma/MySQL. Troca de situação por compare-and-set.
// Retenção do conteúdo: P-27 (não se guarda o arquivo, só linhas normalizadas e a impressão digital).
import { Prisma } from '@prisma/client';
import { ConcurrencyError } from '../../core/shared/errors.js';

const toExecution = (row) => ({
  id: row.id,
  layout: row.layout,
  fileName: row.fileName,
  origin: row.origin,
  fingerprint: row.fingerprint,
  createdBy: row.createdBy,
  createdAt: row.createdAt.toISOString(),
  status: row.status,
  rows: row.rows,
  totals: row.totals,
  ...(row.committedAt ? { committedAt: row.committedAt.toISOString() } : {}),
  ...(row.committedBy ? { committedBy: row.committedBy } : {}),
  ...(row.result ? { result: row.result } : {}),
  ...(row.review ? { review: row.review } : {}),
  version: row.version,
});

const toData = (execution) => ({
  layout: execution.layout,
  fileName: execution.fileName,
  origin: execution.origin,
  fingerprint: execution.fingerprint,
  createdBy: execution.createdBy,
  createdAt: new Date(execution.createdAt),
  status: execution.status,
  rows: execution.rows,
  totals: execution.totals,
  committedAt: execution.committedAt ? new Date(execution.committedAt) : null,
  committedBy: execution.committedBy ?? null,
  // Ausência de resultado grava NULL (Prisma.DbNull): a situação nova substitui a anterior por inteiro, como na memória.
  result: execution.result ?? Prisma.DbNull,
  review: execution.review ?? Prisma.DbNull,
  version: execution.version ?? 1,
});

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaImportExecutionStore({ db }) {
  return Object.freeze({
    async insert(execution) {
      await db().importExecution.create({ data: { id: execution.id, ...toData(execution) } });
    },

    async get(id) {
      const row = await db().importExecution.findUnique({ where: { id } });
      return row ? toExecution(row) : null;
    },

    /** Só grava se a situação (e, quando informada, a versão) atual for a esperada (compare-and-set). */
    async update(execution, expectedStatus, expectedVersion) {
      const { count } = await db().importExecution.updateMany({
        where: { id: execution.id, status: expectedStatus, ...(expectedVersion === undefined ? {} : { version: expectedVersion }) },
        data: toData(execution),
      });
      if (count === 0) {
        throw new ConcurrencyError();
      }
    },

    /**
     * b7: apaga as linhas lidas das execuções anteriores ao corte (fora de conferência); devolve quantas. `keepLayouts`: tipos
     * de arquivo que nunca são apagados (T-10, Tadeu 19/10: as cargas de colaboradores ficam para sempre).
     */
    async purgeRowsBefore(cutoffIso, purgedAtIso, { keepLayouts = [] } = {}) {
      const keep = keepLayouts.length > 0 ? ` AND \`layout\` NOT IN (${keepLayouts.map(() => '?').join(', ')})` : '';
      return db().$executeRawUnsafe(
        "UPDATE `import_executions` SET `rows` = JSON_ARRAY(), `totals` = JSON_SET(`totals`, '$.purgedAt', ?) " +
          "WHERE `created_at` < ? AND `status` NOT IN ('in-review', 'committing') AND JSON_LENGTH(`rows`) > 0" +
          keep,
        purgedAtIso,
        new Date(cutoffIso),
        ...keepLayouts,
      );
    },

    async findCommittedByFingerprint(fingerprint, layout) {
      // 1.2.9: a ordenação lê só o id e a data. Com as colunas JSON (as linhas de uma folha de ~500 pessoas passam do
      // sort_buffer_size padrão de 256 KB), o MySQL 8.4 recusava com 1038 "Out of sort memory" e a prévia dava 500.
      const first = await db().importExecution.findFirst({
        where: { fingerprint, layout, status: 'committed' },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      const row = first ? await db().importExecution.findUnique({ where: { id: first.id } }) : null;
      return row ? toExecution(row) : null;
    },
  });
}
