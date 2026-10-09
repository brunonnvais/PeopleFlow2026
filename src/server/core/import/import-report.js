// F40 fase A × F38 — Relatório de uma prévia de importação (erros e avisos) no grid padrão, com CSV (F-07).
// Fonte: o próprio motor (engine.report), que confere "Importador × criar" e que só quem gerou a prévia a consulta.
// Nunca contém o valor de uma célula (F40-RN-007). O nome de coluna ignorada vem do arquivo enviado: texto não confiável,
// sempre exibido como texto e, no CSV, com fórmulas neutralizadas (core/grid/csv.js).
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { ExportTooLargeError, defineGrid, parseGridQuery, projectRow } from '../grid/grid.js';
import { countMatching, pageOf } from '../grid/in-memory.js';

export const IMPORT_REPORT_GRID = defineGrid({
  id: 'importacao-relatorio',
  columns: [
    { key: 'linha', label: 'Linha', type: 'number', field: 'line', principal: true },
    {
      key: 'tipo',
      label: 'Tipo',
      type: 'list',
      field: 'kind',
      filter: true,
      options: [
        { value: 'erro', stored: 'error', label: 'Erro' },
        { value: 'aviso', stored: 'warning', label: 'Aviso' },
      ],
    },
    { key: 'coluna', label: 'Coluna', type: 'text', field: 'column', filter: true, searchable: true },
    { key: 'motivo', label: 'Motivo', type: 'text', field: 'message', filter: true, searchable: true },
  ],
  defaultSort: { key: 'linha', direction: 'asc' },
});

/** @param {{ engine: { report(identity: object, executionId: string): Promise<{ fileName: string, items: object[] }> } }} deps */
export function createImportReportService({ engine }) {
  const columns = IMPORT_REPORT_GRID.columns;
  const fields = columns.map((column) => column.field);

  async function records(identity, executionId) {
    const { fileName, items } = await engine.report(identity, executionId);
    // id estável na ordem do relatório: desempate da ordenação (mesma linha → ordem em que o erro foi apontado).
    return {
      fileName,
      rows: items.map((item, index) => ({ id: String(index).padStart(6, '0'), ...item })),
    };
  }

  return Object.freeze({
    async list(identity, executionId, entries) {
      const { fileName, rows } = await records(identity, executionId);
      const query = parseGridQuery(entries, columns, { defaultSort: IMPORT_REPORT_GRID.defaultSort });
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

    async exportCsv(identity, executionId, entries, { now = new Date() } = {}) {
      const { rows } = await records(identity, executionId);
      const query = parseGridQuery(entries, columns, { defaultSort: IMPORT_REPORT_GRID.defaultSort, paged: false });
      const total = countMatching(rows, query);
      if (total > CSV_MAX_ROWS) {
        throw new ExportTooLargeError(total, CSV_MAX_ROWS);
      }

      const page = pageOf(rows, { ...query, fields, offset: 0, limit: total });
      return {
        fileName: csvFileName(IMPORT_REPORT_GRID.id, now),
        total,
        async *chunks() {
          yield csvHeader(columns);
          yield page.map((row) => csvRow(projectRow(row, columns), columns)).join('');
        },
      };
    },
  });
}
