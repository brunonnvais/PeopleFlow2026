// F40 — Montagem do importador de colaboradores (motor + relatório), fora do núcleo porque liga os leitores (adaptadores)
// ao motor. Usada pela composição real e pelos testes. Leitores: CSV (UTF-8, ";") e Excel .xlsx (b3, T-06). Gravação: tudo
// ou nada (6.8 C3 [DEF]), só pela carga conferida e aprovada por outra pessoa (b4, C5–C7).
import { createImportEngine } from './core/import/import-engine.js';
import { COLLABORATOR_LAYOUT, createCollaboratorImportTarget } from './core/import/collaborator-import.js';
import { createImportReportService } from './core/import/import-report.js';
import { csvTableReader } from './adapters/csv/csv-table-reader.js';
import { xlsxTableReader } from './adapters/xlsx/xlsx-table-reader.js';

/**
 * @param {{ collaborators: object, executions: object, authorizer: object, gate: object, audit: object, transaction?: Function,
 *           logger?: object, keyLabel?: string, clock?: () => Date, newId?: () => string }} deps
 *   collaborators — caso de uso do cadastro (F39) já montado com as políticas (só existem em development/test).
 */
export function createCollaboratorImportPreview({ collaborators, keyLabel, keyField, departmentMappings, ...deps }) {
  const previewEngine = createImportEngine({
    ...deps,
    layout: COLLABORATOR_LAYOUT,
    target: createCollaboratorImportTarget(collaborators, { keyLabel, keyField, departmentMappings }),
    commitPolicy: 'all-or-nothing',
    tableReaders: [csvTableReader, xlsxTableReader],
  });
  return { previewEngine, reportService: createImportReportService({ engine: previewEngine }) };
}
