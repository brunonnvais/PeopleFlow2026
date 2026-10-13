// F38 — Relatório em memória no grid padrão, com CSV (F-07): itens de uma prévia (importação F40, checagem eSocial F41).
// Quem chama entrega `load(identity, id)`, que já confere permissão e dono da prévia; aqui só consulta, página e exporta.
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from './csv.js';
import { ExportTooLargeError, parseGridQuery, projectRow } from './grid.js';
import { countMatching, pageOf } from './in-memory.js';

/**
 * @param {{ grid: ReturnType<typeof import('./grid.js').defineGrid>,
 *           load: (identity: object, id: string) => Promise<{ fileName: string, items: object[] }> }} deps
 */
export function createReportService({ grid, load }) {
  const columns = grid.columns;
  const fields = columns.map((column) => column.field);

  async function records(identity, id) {
    const { fileName, items } = await load(identity, id);
    // id estável na ordem do relatório: desempate da ordenação (mesmos valores → ordem em que o item foi apontado).
    return { fileName, rows: items.map((item, index) => ({ id: String(index).padStart(6, '0'), ...item })) };
  }

  return Object.freeze({
    async list(identity, id, entries) {
      const { fileName, rows } = await records(identity, id);
      const query = parseGridQuery(entries, columns, { defaultSort: grid.defaultSort });
      return {
        fileName,
        columns,
        rows: pageOf(rows, { ...query, fields }).map((row) => projectRow(row, columns)),
        page: query.page,
        pageSize: query.pageSize,
        total: countMatching(rows, query),
        sort: { key: query.sort.key, direction: query.sort.direction },
      };
    },

    async exportCsv(identity, id, entries, { now = new Date() } = {}) {
      const { rows } = await records(identity, id);
      const query = parseGridQuery(entries, columns, { defaultSort: grid.defaultSort, paged: false });
      const total = countMatching(rows, query);
      if (total > CSV_MAX_ROWS) {
        throw new ExportTooLargeError(total, CSV_MAX_ROWS);
      }

      const page = pageOf(rows, { ...query, fields, offset: 0, limit: total });
      return {
        fileName: csvFileName(grid.id, now),
        total,
        async *chunks() {
          yield csvHeader(columns);
          yield page.map((row) => csvRow(projectRow(row, columns), columns)).join('');
        },
      };
    },
  });
}
