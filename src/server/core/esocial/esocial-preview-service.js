// F41 fase A — CHECAGEM eSocial só na leitura (plano docs/planos/f41-checagem-esocial.md). O DP envia XML (fictícios nesta
// fase); o núcleo lê cada arquivo pelo leitor injetado, descarta os valores salariais logo depois da leitura (P-72), compara
// com o cadastro e guarda só o RELATÓRIO da checagem (sem XML, sem CPF, sem valores). NADA é gravado no cadastro nem nos
// eventos; não há "marcar como resolvida". A checagem é vista só por quem a enviou (404 para os demais).
import { createHash, randomUUID } from 'node:crypto';
import { compareRegistryWithEsocial } from './esocial-comparison.js';
import { EVENT_TYPES, eventCodeOf, normalizeEsocialEvent, withoutSalaryValues } from './esocial-event-model.js';
import { safeFileName } from '../import/input-contract.js';
import { defineGrid } from '../grid/grid.js';
import { createReportService } from '../grid/report.js';
import { NotFoundError, PendingDecisionError, ValidationError, requirePolicy } from '../shared/errors.js';
import { formatCnpj, matchCompany } from '../companies/inscriptions.js';
import { caseInsensitiveKey } from '../shared/values.js';
import { SCRAMBLE_KEY_MISSING } from '../lgpd/scrambler.js';

const MODULE = 'esocial';
/** Leiaute da checagem em import_executions [DECISÃO TÉCNICA]: guarda só o relatório (P-27: retenção antes de XML real). */
export const ESOCIAL_CHECK_LAYOUT = 'esocial-checagem';
/**
 * [DECISÃO TÉCNICA DE SEGURANÇA] arquivos por envio (um evento do eSocial por arquivo). 1.1-G (Bruno, 28/10): 1.000 — com dado
 * real são cerca de 495 S-1200 por mês, e a comparação só vale dentro do mesmo envio (P-44), então lotes separados não servem.
 */
export const MAX_FILES_PER_CHECK = 1000;
/** 1.1-G: soma máxima dos arquivos XML de um envio (cada um continua com até 100 KB). */
export const MAX_CHECK_TOTAL_BYTES = 20 * 1024 * 1024;
/**
 * 1.1-G2 (limites aprovados pelo Bruno, 30/10, medidos com o pacote real de agosto: 1.021 comparados, 15,3 MB): eventos
 * comparados (S-2200, S-2299, S-1200) por envio de pacotes .zip. Os XML soltos continuam com 1.000 / 20 MB.
 */
export const MAX_PACKAGE_EVENTS = 10_000;
export const MAX_PACKAGE_EVENT_BYTES = 150 * 1024 * 1024;
/** Mensagem da quantidade, com o número como a tela escreve ("1.000"). */
export const FILE_COUNT_MESSAGE = `Envie de 1 a ${MAX_FILES_PER_CHECK.toLocaleString('pt-BR')} arquivos XML.`;

const DIVERGENCE_MESSAGES = Object.freeze({
  'admitted-without-s2200': 'Admitido sem S-2200 nos arquivos enviados.',
  'terminated-without-s2299': 'Desligado no cadastro sem S-2299 nos arquivos enviados.',
  'job-function-mismatch': 'Função diferente entre o cadastro e o S-2200 (confira no cadastro e no XML).',
  'admission-date-mismatch': 'Data de admissão diferente entre o cadastro e o S-2200 (confira no cadastro e no XML).',
});
export const SALARY_PENDING_WARNING = 'S-1200 recebido: comparação de salário pendente (P-28); os valores não são lidos nesta fase.';
const UNMATCHED_WARNING = 'Colaborador não encontrado no cadastro (CPF + empresa); classificação em aberto (P-46).';
/**
 * b8 (P-107) + 1.1-A14: empregador ou estabelecimento do XML sem código em "Empresas do grupo" — o arquivo não é comparado.
 * A raiz e o CNPJ são da empresa (públicos); o CPF do empregador pessoa física nunca aparece.
 */
function companyProblemMessage({ problem, employer, establishment }) {
  if (!employer) return 'Evento sem a inscrição do empregador (ideEmpregador tpInsc/nrInsc); o arquivo não foi comparado.';
  const who = employer.type === 'cpf' ? 'empregador pessoa física (CPF)' : `CNPJ raiz ${employer.number}`;
  if (problem === 'inconsistent') {
    return `O estabelecimento do XML está em "Empresas do grupo" com outro empregador (${who} no XML): confira o arquivo; ele não foi comparado.`;
  }

  if (problem === 'unknown-establishment') {
    const where = establishment.type === 'cnpj' ? `CNPJ ${formatCnpj(establishment.number)}` : 'CAEPF do XML';
    return `Estabelecimento do XML (${where}) sem código cadastrado em "Empresas do grupo" (${who}); o arquivo não foi comparado.`;
  }

  return `Empresa do XML (${who}) sem código cadastrado em "Empresas do grupo" (P-107); o arquivo não foi comparado.`;
}

/**
 * P-144 (Bruno, 20/10): desligamento (S-2299, sem estabelecimento) com a raiz em mais de um código — procura o colaborador
 * por CPF + matrícula entre os códigos dessa raiz. Um só → casa com o código dele; nenhum ou mais de um → continua
 * "empresa ambígua". Não é chute: CPF e matrícula identificam o vínculo.
 */
function bySameCpfAndRegistration(match, event, registry) {
  if (match?.problem !== 'ambiguous' || match.establishment || event.type !== 'S-2299') return match;
  const codes = new Set((match.candidates ?? []).map((code) => caseInsensitiveKey(code)));
  const found = registry.filter(
    (collaborator) =>
      collaborator.cpf === event.cpf &&
      caseInsensitiveKey(collaborator.registration ?? '') === caseInsensitiveKey(event.registration ?? '') &&
      codes.has(caseInsensitiveKey(collaborator.companyCode ?? '')),
  );
  return found.length === 1 ? { code: found[0].companyCode } : match;
}

/** 1.1-A14: raiz (ou CPF) com mais de um código e o XML sem o estabelecimento — nunca se chuta a empresa. */
export const AMBIGUOUS_COMPANY_WARNING =
  'Empresa ambígua: a raiz do CNPJ tem mais de um código em "Empresas do grupo" e o XML não traz o estabelecimento; o arquivo não foi comparado.';
/** Revisão da A14: o aviso diz o caso (CPF; estabelecimento do XML sem código e mais de um código ainda sem estabelecimento). */
function ambiguousMessage({ employer, establishment }) {
  if (establishment) {
    return 'Empresa ambígua: o estabelecimento do XML não está em "Empresas do grupo" e o empregador tem mais de um código sem estabelecimento; o arquivo não foi comparado.';
  }

  if (employer?.type === 'cpf') {
    return 'Empresa ambígua: o empregador pessoa física tem mais de um código em "Empresas do grupo" e o XML não traz o estabelecimento (CAEPF); o arquivo não foi comparado.';
  }

  return AMBIGUOUS_COMPANY_WARNING;
}
const unknownVersion = (version) =>
  `Versão do leiaute ${version ? `não reconhecida (${version})` : 'não identificada'}: o arquivo foi lido; confira (P-29, P-108).`;
/** b9: origens do envio — XML fictício de teste ou baixado do portal (dado real: exige o registro LGPD completo, b7). */
export const ESOCIAL_ORIGINS = Object.freeze({
  synthetic: { label: 'XML fictício de teste', realData: false },
  'esocial-portal': { label: 'XML baixado do portal do eSocial', realData: true },
});
const TERMINATION_OF_ACTIVE_WARNING = 'S-2299 para colaborador ativo ou afastado no cadastro (classificação em aberto, P-46).';
const repeatedWarning = (first) => `Evento repetido no envio (mesmo Id do arquivo ${first}); considerado uma vez.`;

/** Pendências mostradas em toda checagem (o que a fase A não decide). */
export const CHECK_PENDING = Object.freeze([
  {
    topic: 'Comparação de salário só depois de cargos e salários e das faixas (02 e 48, entrega 1.1); valores não são lidos',
    question: 'P-28',
  },
  { topic: 'Assinatura digital do XML não verificada', question: 'P-29' },
  { topic: 'Data de desligamento (o cadastro não guarda)', question: 'P-38' },
  { topic: 'Conjunto comparado: só os colaboradores citados nos arquivos (política de teste)', question: 'P-44' },
  { topic: 'Raiz do CNPJ de cada empresa ("Empresas do grupo")', question: 'P-107' },
  { topic: 'Formato do arquivo baixado e versão do leiaute; só celetista', question: 'P-108' },
  { topic: 'Função do cadastro comparada com o cargo (nmCargo) do S-2200', question: 'P-109' },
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
  companyRegistry = null, // b8 + 1.1-A14: () => Promise<empresas normalizadas> ("Empresas do grupo", por estabelecimento)
  realDataGate = null, // b9: () => Promise<{ ready: boolean, missing: string[] }> — registro LGPD completo?
  // 1.1-A5 (P-112): fora de produção, o CPF do XML real é embaralhado com a mesma chave da carga (casa com o cadastro).
  scrambling = { required: false, scrambler: null },
}) {
  if (typeof eventReader?.read !== 'function') {
    throw new TypeError('Leitor de eventos do eSocial não informado.');
  }

  requirePolicy(matchKey, 'correspondência entre XML e cadastro', 'P-45');
  requirePolicy(scope, 'conjunto do cadastro comparado', 'P-44');

  /** Lê um arquivo: evento validado e SEM valores salariais (P-72), ou o erro do arquivo (sem valores). 1.1-A5: CPF embaralhado. */
  function readFile(content, scrambler = null) {
    try {
      const event = withoutSalaryValues(normalizeEsocialEvent(eventReader.read(content)));
      return { event: scrambler ? { ...event, cpf: scrambler.cpf(event.cpf) } : event };
    } catch (error) {
      // 1.1-G (Bruno, 29/10): outro evento do eSocial (S-1210, S-2205…) é ignorado sem erro e contado por tipo
      if (error instanceof ValidationError && error.code === 'event-unsupported' && error.details.event) {
        return { ignored: eventCodeOf(error.details.event) };
      }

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

  /**
   * Revisão da 1.1-G: tudo o que não depende dos arquivos — permissões, origem, leitor aprovado, registro LGPD (dado real) e
   * chave de embaralhamento. As rotas chamam ANTES de ler o corpo: nenhum XML real é descompactado ou decodificado sem o registro.
   */
  async function ensureCanCheck(identity, origin) {
    await authorizer.ensure(identity, MODULE, 'create');
    await authorizer.ensure(identity, 'collaborators', 'view');
    if (!Object.hasOwn(ESOCIAL_ORIGINS, origin)) {
      throw new ValidationError('unknown-origin', 'Origem dos arquivos inválida.', { field: 'origem' });
    }

    // b9: XML do portal é dado real — só com o leitor aprovado e o registro LGPD completo (b7).
    if (ESOCIAL_ORIGINS[origin].realData) {
      if (eventReader.approvedForRealData !== true) {
        throw new PendingDecisionError('real-xml-reader-pending', 'O leitor de XML não está aprovado para arquivos reais.', 'P-29');
      }

      const readiness = realDataGate ? await realDataGate() : { ready: false, missing: ['registro LGPD'] };
      if (!readiness.ready) {
        throw new PendingDecisionError(
          'real-data-lgpd-pending',
          `Dados reais só com o registro LGPD completo. Falta: ${readiness.missing.join('; ')}.`,
          'D56',
        );
      }
    }

    // 1.1-A5 (P-112): XML real fora de produção só entra embaralhado; sem a chave no servidor, é recusado. Com a chave,
    // todo XML é embaralhado, qualquer que seja a origem declarada (a mesma regra da carga).
    if (ESOCIAL_ORIGINS[origin].realData && scrambling.required === true && !scrambling.scrambler) {
      throw new PendingDecisionError('scramble-key-missing', SCRAMBLE_KEY_MISSING, 'P-112');
    }
  }

  const service = Object.freeze({
    ensureCanCheck: (identity, { origin = 'synthetic' } = {}) => ensureCanCheck(identity, origin),
    /**
     * Checa os arquivos enviados. "Checagem eSocial × criar" + "Cadastro de colaboradores × ver" (a comparação lê o cadastro).
     * @param {{ fileName: string, content: string }[]} files
     * @param {{ origin?: keyof typeof ESOCIAL_ORIGINS, packageName?: string|null, ignored?: Record<string, number>,
     *   competence?: string|null }} [options]
     *   1.1-G: packageName = nome do(s) .zip do portal; ignored = arquivos do .zip já separados (por tipo; "não XML");
     *   1.1-G2: competence = mês predominante dos S-1200 dos .zip (aaaa-mm), só para o resumo
     */
    async check(identity, files, { origin = 'synthetic', packageName = null, ignored: ignoredInPackage = {}, competence = null } = {}) {
      await ensureCanCheck(identity, origin);
      const scrambleNow = scrambling.required === true && Boolean(scrambling.scrambler);

      const companies = companyRegistry ? await companyRegistry() : null;
      const knownVersions = eventReader.knownVersions ?? null;
      // 1.1-G2: no envio de pacotes, o limite dos comparados é o do pacote (o adaptador já conferiu, com o valor encontrado)
      const maxFiles = packageName ? MAX_PACKAGE_EVENTS : MAX_FILES_PER_CHECK;
      if (!Array.isArray(files) || files.length === 0 || files.length > maxFiles) {
        throw new ValidationError('file-count', FILE_COUNT_MESSAGE, { field: 'arquivos' });
      }

      const items = [];
      const events = [];
      const fileOfEvent = new Map();
      const ignored = { ...ignoredInPackage };
      // P-144 (Bruno, 20/10): o cadastro é lido antes, para o S-2299 sem estabelecimento casar por CPF + matrícula.
      const registry = await collaborators.list(identity);
      for (const file of files) {
        const fileName = safeFileName(file?.fileName);
        if (fileName === '' || typeof file?.content !== 'string') {
          throw new ValidationError('invalid-file', 'Informe o nome e o conteúdo de cada arquivo.', { field: 'arquivos' });
        }

        const { event, error, ignored: ignoredType } = readFile(file.content, scrambleNow ? scrambling.scrambler : null);
        const match = event && companies ? bySameCpfAndRegistration(matchCompany(companies, event), event, registry) : null;
        if (ignoredType) {
          ignored[ignoredType] = (ignored[ignoredType] ?? 0) + 1;
        } else if (error) {
          items.push({ kind: 'error', registration: null, message: error, file: fileName });
        } else if (match?.problem === 'ambiguous') {
          items.push({ kind: 'warning', registration: null, message: ambiguousMessage(match), file: fileName });
        } else if (match?.problem) {
          items.push({ kind: 'error', registration: null, message: companyProblemMessage(match), file: fileName });
        } else if (fileOfEvent.has(event.eventId)) {
          items.push({ kind: 'warning', registration: null, message: repeatedWarning(fileOfEvent.get(event.eventId)), file: fileName });
        } else {
          fileOfEvent.set(event.eventId, fileName);
          events.push(match ? { ...event, companyCode: match.code } : event);
          if (knownVersions && !knownVersions.includes(event.layoutVersion)) {
            items.push({ kind: 'warning', registration: null, message: unknownVersion(event.layoutVersion), file: fileName });
          }
        }
      }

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
        // 1.1-G: no .zip, todos os arquivos do pacote (os ignorados também), como nos XML soltos
        files: files.length + Object.values(ignoredInPackage).reduce((sum, n) => sum + n, 0),
        events: Object.fromEntries(EVENT_TYPES.map((type) => [type, events.filter((event) => event.type === type).length])),
        divergences: count('divergence'),
        warnings: count('warning'),
        rejected: count('error'),
        // 1.1-G: arquivos ignorados, por tipo (ordem do código), sem erro
        ignored: Object.fromEntries(Object.entries(ignored).sort(([a], [b]) => a.localeCompare(b, 'pt-BR'))),
        ...(scrambleNow ? { scrambled: true } : {}),
        ...(competence ? { competence } : {}),
      };
      const fingerprint = createHash('sha256');
      for (const file of files) fingerprint.update(file.content).update('\u0000');
      const check = {
        id: newId(),
        layout: ESOCIAL_CHECK_LAYOUT,
        fileName: packageName
          ? safeFileName(packageName)
          : files.length === 1
            ? safeFileName(files[0].fileName)
            : `${files.length} arquivos`,
        origin,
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
      return { id: check.id, fileName: check.fileName, origin: ESOCIAL_ORIGINS[origin].label, totals, pending: CHECK_PENDING };
    },

    /** Resumo de uma checagem (só de quem a enviou). */
    async summary(identity, id) {
      const check = await requireOwnCheck(identity, id);
      return {
        id: check.id,
        fileName: check.fileName,
        origin: ESOCIAL_ORIGINS[check.origin]?.label ?? null,
        totals: check.totals,
        pending: CHECK_PENDING,
      };
    },

    /** Itens do relatório (só de quem a enviou). */
    async report(identity, id) {
      const check = await requireOwnCheck(identity, id);
      return { fileName: check.fileName, items: check.rows };
    },
  });

  return Object.freeze({ ...service, reportService: createReportService({ grid: ESOCIAL_REPORT_GRID, load: service.report }) });
}
