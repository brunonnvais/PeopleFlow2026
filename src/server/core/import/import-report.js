// F40 fase A × F38 — Relatório de uma prévia de importação (erros e avisos) no grid padrão, com CSV (F-07).
// Fonte: o próprio motor (engine.report), que confere "Importador × criar" e que só quem gerou a prévia a consulta.
// Nunca contém o valor de uma célula (F40-RN-007). O nome de coluna ignorada vem do arquivo enviado: texto não confiável,
// sempre exibido como texto e, no CSV, com fórmulas neutralizadas (core/grid/csv.js).
import { defineGrid } from '../grid/grid.js';
import { createReportService } from '../grid/report.js';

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
  return createReportService({ grid: IMPORT_REPORT_GRID, load: (identity, id) => engine.report(identity, id) });
}
