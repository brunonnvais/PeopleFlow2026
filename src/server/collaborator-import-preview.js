// F40 fase A — Montagem da PRÉVIA da importação de colaboradores (motor + relatório), fora do núcleo porque liga o leitor
// CSV (adaptador) ao motor. Usada pela composição real e pelos testes. SEM política de gravação do lote (P-36, item 9 da pauta): a prévia funciona; a gravação recusaria por falta de
// decisão — e nem é exposta pela API nesta fase. Leitor: CSV (UTF-8, ";"); Excel fica para depois (T-06, P-66).
import { createImportEngine } from './core/import/import-engine.js';
import { COLLABORATOR_LAYOUT, createCollaboratorImportTarget } from './core/import/collaborator-import.js';
import { createImportReportService } from './core/import/import-report.js';
import { csvTableReader } from './adapters/csv/csv-table-reader.js';

/**
 * @param {{ collaborators: object, executions: object, authorizer: object, gate: object, audit: object, transaction?: Function,
 *           logger?: object, keyLabel?: string, clock?: () => Date, newId?: () => string }} deps
 *   collaborators — caso de uso do cadastro (F39) já montado com as políticas (só existem em development/test).
 */
export function createCollaboratorImportPreview({ collaborators, keyLabel, keyField, ...deps }) {
  const previewEngine = createImportEngine({
    ...deps,
    layout: COLLABORATOR_LAYOUT,
    target: createCollaboratorImportTarget(collaborators, { keyLabel, keyField }),
    tableReader: csvTableReader,
  });
  return { previewEngine, reportService: createImportReportService({ engine: previewEngine }) };
}
