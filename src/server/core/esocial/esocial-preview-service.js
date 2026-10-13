// F41 fase A — CHECAGEM eSocial só na leitura (plano docs/planos/f41-checagem-esocial.md). O DP envia XML (fictícios nesta
// fase); o núcleo lê cada arquivo pelo leitor injetado, descarta os valores salariais logo depois da leitura (P-72), compara
// com o cadastro e guarda só o RELATÓRIO da checagem (sem XML, sem CPF, sem valores). NADA é gravado no cadastro nem nos
// eventos; não há "marcar como resolvida". A checagem é vista só por quem a enviou (404 para os demais).
import { createHash, randomUUID } from 'node:crypto';
import { compareRegistryWithEsocial } from './esocial-comparison.js';
import { EVENT_TYPES, normalizeEsocialEvent, withoutSalaryValues } from './esocial-event-model.js';
import { safeFileName } from '../import/input-contract.js';
import { defineGrid } from '../grid/grid.js';
import { createReportService } from '../grid/report.js';
import { NotFoundError, ValidationError, requirePolicy } from '../shared/errors.js';

const MODULE = 'esocial';
/** Leiaute da checagem em import_executions [DECISÃO TÉCNICA]: guarda só o relatório (P-27: retenção antes de XML real). */
export const ESOCIAL_CHECK_LAYOUT = 'esocial-checagem';
/** [DECISÃO TÉCNICA DE SEGURANÇA] arquivos por envio (um evento do eSocial por arquivo). */
export const MAX_FILES_PER_CHECK = 50;

const DIVERGENCE_MESSAGES = Object.freeze({
  'admitted-without-s2200': 'Admitido sem S-2200 nos arquivos enviados.',
  'terminated-without-s2299': 'Desligado no cadastro sem S-2299 nos arquivos enviados.',
  'job-function-mismatch': 'Função diferente entre o cadastro e o S-2200 (confira no cadastro e no XML).',
  'admission-date-mismatch': 'Data de admissão diferente entre o cadastro e o S-2200 (confira no cadastro e no XML).',
});
export const SALARY_PENDING_WARNING = 'S-1200 recebido: comparação de salário pendente (P-28); os valores não são lidos nesta fase.';
const UNMATCHED_WARNING = 'Evento sem colaborador correspondente no cadastro (classificação em aberto, P-46).';
const TERMINATION_OF_ACTIVE_WARNING = 'S-2299 para colaborador ativo ou afastado no cadastro (classificação em aberto, P-46).';
const repeatedWarning = (first) => `Evento repetido no envio (mesmo Id do arquivo ${first}); considerado uma vez.`;

/** Pendências mostradas em toda checagem (o que a fase A não decide). */
export const CHECK_PENDING = Object.freeze([
  { topic: 'Comparação de salário (os valores do S-1200 não são lidos)', question: 'P-28' },
  { topic: 'Assinatura digital do XML não verificada; versão do leiaute', question: 'P-29' },
  { topic: 'Data de desligamento (o cadastro não guarda)', question: 'P-38' },
  { topic: 'Conjunto comparado: só os colaboradores citados nos arquivos (política de teste)', question: 'P-44' },
  { topic: 'Correspondência XML × cadastro pela matrícula (política de teste)', question: 'P-45' },
]);

export const ESOCIAL_REPORT_GRID = defineGrid({
  id: 'esocial-checagem',
  columns: [
    {
      key: 'tipo',
      label: 'Tipo',
      type: 'list',
      field: 'kind',
      filter: true,
      options: [
        { value: 'divergencia', stored: 'divergence', label: 'Divergência' },
        { value: 'erro', stored: 'error', label: 'Erro' },
        { value: 'aviso', stored: 'warning', label: 'Aviso' },
      ],
    },
    { key: 'matricula', label: 'Matrícula', type: 'text', field: 'registration', filter: true, searchable: true, principal: true },
    { key: 'ocorrencia', label: 'Ocorrência', type: 'text', field: 'message', filter: true, searchable: true },
    { key: 'arquivo', label: 'Arquivo', type: 'text', field: 'file', filter: true, searchable: true },
  ],
  defaultSort: { key: 'tipo', direction: 'asc' },
});

const noopLogger = { info() {} };

/**
 * @param {{ collaborators: { list(identity: object): Promise<object[]> }, executions: object, authorizer: object,
 *           eventReader: { read(content: string): object }, matchKey: object,
 *           scope: (registry: object[], events: object[], matchKey: object) => object[],
 *           clock?: () => Date, newId?: () => string, logger?: object }} deps
 *   matchKey — correspondência XML × cadastro (P-45); scope — conjunto do cadastro comparado (P-44). Políticas obrigatórias.
 */
export function createEsocialPreviewService({
  collaborators,
  executions,
  authorizer,
  eventReader,
  matchKey,
  scope,
  clock = () => new Date(),
  newId = randomUUID,
  logger = noopLogger,
}) {
  if (typeof eventReader?.read !== 'function') {
    throw new TypeError('Leitor de eventos do eSocial não informado.');
  }

  requirePolicy(matchKey, 'correspondência entre XML e cadastro', 'P-45');
  requirePolicy(scope, 'conjunto do cadastro comparado', 'P-44');

  /** Lê um arquivo: evento validado e SEM valores salariais (P-72), ou o erro do arquivo (sem valores). */
  function readFile(content) {
    try {
      return { event: withoutSalaryValues(normalizeEsocialEvent(eventReader.read(content))) };
    } catch (error) {
      if (error instanceof ValidationError) return { error: error.message };
      throw error;
    }
  }

  async function requireOwnCheck(identity, id) {
    await authorizer.ensure(identity, MODULE, 'view');
    const check = typeof id === 'string' ? await executions.get(id) : null;
    if (!check || check.layout !== ESOCIAL_CHECK_LAYOUT || check.createdBy !== identity.userId) {
      throw new NotFoundError();
    }

    return check;
  }

  const service = Object.freeze({
    /**
     * Checa os arquivos enviados. "Checagem eSocial × criar" + "Cadastro de colaboradores × ver" (a comparação lê o cadastro).
     * @param {{ fileName: string, content: string }[]} files
     */
    async check(identity, files) {
      await authorizer.ensure(identity, MODULE, 'create');
      await authorizer.ensure(identity, 'collaborators', 'view');
      if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES_PER_CHECK) {
        throw new ValidationError('file-count', `Envie de 1 a ${MAX_FILES_PER_CHECK} arquivos XML.`, { field: 'arquivos' });
      }

      const items = [];
      const events = [];
      const fileOfEvent = new Map();
      for (const file of files) {
        const fileName = safeFileName(file?.fileName);
        if (fileName === '' || typeof file?.content !== 'string') {
          throw new ValidationError('invalid-file', 'Informe o nome e o conteúdo de cada arquivo.', { field: 'arquivos' });
        }

        const { event, error } = readFile(file.content);
        if (error) {
          items.push({ kind: 'error', registration: null, message: error, file: fileName });
        } else if (fileOfEvent.has(event.eventId)) {
          items.push({ kind: 'warning', registration: null, message: repeatedWarning(fileOfEvent.get(event.eventId)), file: fileName });
        } else {
          fileOfEvent.set(event.eventId, fileName);
          events.push(event);
        }
      }

      const registry = await collaborators.list(identity);
      const result = compareRegistryWithEsocial({ collaborators: scope(registry, events, matchKey), events, matchKey });
      const registrationOf = new Map(registry.map((collaborator) => [collaborator.id, collaborator.registration]));
      for (const divergence of result.divergences) {
        items.push({
          kind: 'divergence',
          registration: divergence.registration,
          message: DIVERGENCE_MESSAGES[divergence.type] ?? divergence.label,
          file: divergence.eventId ? fileOfEvent.get(divergence.eventId) : null,
        });
      }

      for (const pending of result.pendingClassification) {
        const registration = registrationOf.get(pending.collaboratorId) ?? null;
        items.push({ kind: 'warning', registration, message: TERMINATION_OF_ACTIVE_WARNING, file: fileOfEvent.get(pending.eventId) });
      }

      for (const unmatched of result.unmatchedEvents) {
        items.push({ kind: 'warning', registration: null, message: UNMATCHED_WARNING, file: fileOfEvent.get(unmatched.eventId) });
      }

      for (const event of events.filter((candidate) => candidate.type === 'S-1200')) {
        items.push({ kind: 'warning', registration: null, message: SALARY_PENDING_WARNING, file: fileOfEvent.get(event.eventId) });
      }

      const count = (kind) => items.filter((item) => item.kind === kind).length;
      const totals = {
        files: files.length,
        events: Object.fromEntries(EVENT_TYPES.map((type) => [type, events.filter((event) => event.type === type).length])),
        divergences: count('divergence'),
        warnings: count('warning'),
        rejected: count('error'),
      };
      const fingerprint = createHash('sha256');
      for (const file of files) fingerprint.update(file.content).update('\u0000');
      const check = {
        id: newId(),
        layout: ESOCIAL_CHECK_LAYOUT,
        fileName: files.length === 1 ? safeFileName(files[0].fileName) : `${files.length} arquivos`,
        origin: 'synthetic',
        fingerprint: fingerprint.digest('hex'),
        createdBy: identity.userId,
        createdAt: clock().toISOString(),
        status: 'previewed', // nunca é "gravada": a checagem não altera nada
        rows: items, // só o relatório: sem XML, sem CPF, sem valores
        totals,
      };
      await executions.insert(check);
      logger.info('Checagem eSocial: gerada.', {
        checkId: check.id,
        files: totals.files,
        divergences: totals.divergences,
        warnings: totals.warnings,
        rejected: totals.rejected,
      });
      return { id: check.id, fileName: check.fileName, totals, pending: CHECK_PENDING };
    },

    /** Resumo de uma checagem (só de quem a enviou). */
    async summary(identity, id) {
      const check = await requireOwnCheck(identity, id);
      return { id: check.id, fileName: check.fileName, totals: check.totals, pending: CHECK_PENDING };
    },

    /** Itens do relatório (só de quem a enviou). */
    async report(identity, id) {
      const check = await requireOwnCheck(identity, id);
      return { fileName: check.fileName, items: check.rows };
    },
  });

  return Object.freeze({ ...service, reportService: createReportService({ grid: ESOCIAL_REPORT_GRID, load: service.report }) });
}
