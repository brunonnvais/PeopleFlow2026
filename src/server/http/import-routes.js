// F40 — API do importador de colaboradores: prévia, relatório e (b4) a carga conferida e aprovada por outra pessoa
// (6.8 C3–C7). Nenhuma regra aqui: leitura, validação, permissões, amostra e conferência ficam no núcleo.
// Contrato (docs/planos/f40-importador.md, seção 2):
// - POST /api/importacoes/colaboradores/previa   corpo = bytes do CSV ou da planilha .xlsx (b3), até 1 MB;
//                                                nome do arquivo no cabeçalho X-Nome-Arquivo (encodeURIComponent)
// - GET  /api/importacoes/:id                                         resumo de uma prévia (totais, primeiras linhas)
// - GET  /api/importacoes/:id/relatorio?(parâmetros do grid F38)      relatório (erros e avisos) da prévia
// - GET  /api/importacoes/:id/relatorio.csv?(mesmos, sem pagina/tamanho) exportação do relatório (F-07)
// - POST /api/importacoes/:id/enviar            b4: envia a carga para conferência e aprovação (202 + número do pedido)
// - GET  /api/importacoes/:id/conferencia       b4: amostra (ou todas as novas) com quem conferiu cada linha
// - PUT  /api/importacoes/:id/conferencia/:linha { correta: true|false }   b4: marca a linha (quem gerou não confere)
// - GET  /api/importacoes/origens               1.1-E (AA-Q2): origens aceitas agora (dado real só com o registro LGPD completo)
// "Importador × criar" é conferida ANTES de ler o corpo (403 antes de 503/415/413/400); a conferência exige "Importador ×
// aprovar" (ou ter gerado a carga, só para acompanhar), decidido no núcleo. Só em development/test:
// nos demais ambientes a prévia responde 503 (registro LGPD da carga pendente). O conteúdo NUNCA vai para o log.
import express from 'express';
import { AccessDeniedError, NotFoundError, PendingDecisionError, ValidationError } from '../core/shared/errors.js';
import { ExportTooLargeError } from '../core/grid/grid.js';
import { SOURCE_ORIGINS, safeFileName } from '../core/import/input-contract.js';
import { COLLABORATOR_STATUS } from '../core/collaborators/collaborator.js';
import { formatCpf, maskCpf } from '../core/shared/values.js';
import { RESTRICTED, SALARY_PERMISSION, formatMoney } from '../core/job-titles/job-title-definitions.js';
import { NO_SALARY_MASK } from '../core/lgpd/salary-read-mask.js';
import { decodeCsvBytes } from '../adapters/csv/csv-table-reader.js';
import { sendApprovalOutcome } from './approval-responses.js';
import { sendCsv } from './csv-response.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
/** [DECISÃO TÉCNICA DE SEGURANÇA] 1 MB por envio (os 493 colaboradores dão cerca de 50 KB). */
export const MAX_UPLOAD_BYTES = 1024 * 1024;
const readRawBody = express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES });
const parseJsonBody = express.json({ inflate: false, limit: '10kb', strict: true, type: 'application/json' });
const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
/** b7: origens que a tela pode declarar (a regra de dado real fica no núcleo). */
// 1.1-E (AA-Q1): + Planilha do RH (dado real, sem IA). A ordem é a da tela; a Planilha do DP continua fora.
const ORIGINS = Object.freeze({ ficticio: 'synthetic', 'planilha-rh': 'hr-spreadsheet', 'alterdata-ia': 'alterdata-ai-conversion' });
const ACCEPTED_TYPES = ['text/csv', 'application/octet-stream', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];

/** b3: planilha do Excel (zip "PK" ou o .xls antigo, recusado com mensagem própria pelo leitor) ou CSV. Pelos bytes, nunca pelo nome. */
const formatOf = (bytes) =>
  bytes.length >= 4 && (bytes.readUInt32LE(0) === 0x04034b50 || bytes.readUInt32BE(0) === 0xd0cf11e0) ? 'xlsx' : 'csv';

/** b4: por que a carga não pode ser enviada (tudo ou nada, 6.8 C3; reenvio sem nada novo). */
export const COMMIT_BLOCKED_ERRORS = 'O arquivo tem linhas com erro: corrija e envie de novo. Com erro, nada é gravado (tudo ou nada).';
export const COMMIT_BLOCKED_NOTHING_NEW = 'Nada novo para gravar: todas as linhas já estão cadastradas, iguais.';
const UNAVAILABLE_MESSAGE =
  'A importação está indisponível neste ambiente: o registro LGPD da carga ainda não existe (P-25/P-26). Nada foi lido.';

class UnsupportedMediaError extends Error {}
class TooLargeError extends Error {}

const toApiColumn = (column) => ({
  chave: column.key,
  rotulo: column.label,
  tipo: { text: 'texto', date: 'data', list: 'lista', number: 'numero' }[column.type],
  classificavel: column.sortable,
  filtro: column.filter,
  pesquisavel: column.searchable,
  principal: column.principal,
  ...(column.options ? { opcoes: column.options.map((option) => ({ valor: option.value, rotulo: option.label })) } : {}),
});

/** Campos do cadastro lidos da linha (pt-BR). CPF: mascarado, salvo quando a tela da conferência pode mostrá-lo. */
const toApiData = (data, { showCpf = false, showSalary = false, salaryMask = NO_SALARY_MASK } = {}) => ({
  cpf: showCpf ? formatCpf(data.cpf) : maskCpf(data.cpf),
  empresa: data.companyCode ?? null,
  nome: data.name ?? null,
  matricula: data.registration,
  admissao: data.admissionDate,
  funcao: data.jobFunction,
  nivel: data.level ?? null, // 1.1-C2
  vinculo: data.employmentType,
  centroCusto: data.costCenter ?? null,
  departamento: data.department ?? null,
  // 1.1-A10 (DP-4): o centro de custo veio do Departamento pelo DE → PARA
  centroCustoPeloDePara: data.costCenterOrigin === 'department-mapping',
  turno: data.shift ?? null,
  unidade: data.unit ?? null,
  prestadora: data.provider ?? null, // 1.1-F2
  situacao: COLLABORATOR_STATUS[data.status] ?? null,
  // 1.1-A6: salário só para quem tem "Salário × ver"; para os demais, "valor restrito" (nunca o número).
  // 1.2.8 (AA-17 na leitura): com a máscara ligada, também as linhas das cargas anteriores saem mascaradas
  salario:
    data.salary === null || data.salary === undefined
      ? null
      : showSalary
        ? shownMoney(salaryMask.collaborator(data.salary, data.cpf))
        : RESTRICTED,
});
/** Falha fechada: sem como calcular a máscara, "valor restrito". */
const shownMoney = (value) => (value === null || value === undefined ? RESTRICTED : formatMoney(value));
/** Quantas linhas mostram o salário (para a trilha de acesso a dado restrito, P-105). */
const salaryCount = (rows) => rows.filter((row) => row.data && row.data.salary !== null && row.data.salary !== undefined).length;

/** Linha da prévia com os nomes do contrato (pt-BR); CPF sempre mascarado na prévia (a conferência é outra tela). */
/** 1.1-carga-cc: o que a linha "preencher" preenche (sem a lista = só o salário, como antes). */
const fillStatus = (fields = ['salary']) =>
  fields.includes('salary') && fields.includes('costCenter')
    ? 'salario-e-centro-de-custo-a-preencher'
    : fields.includes('costCenter')
      ? 'centro-de-custo-a-preencher'
      : 'salario-a-preencher';
/** Totais do preenchimento: salário e centro de custo, cada um só quando houver (sem a divisão = tudo é salário). */
const fillTotals = (totals) => ({
  ...((totals.toFillSalary ?? (totals.toFillCostCenter ? 0 : totals.toFill))
    ? { salarioAPreencher: totals.toFillSalary ?? totals.toFill }
    : {}),
  ...(totals.toFillCostCenter ? { centroCustoAPreencher: totals.toFillCostCenter } : {}),
});

const toApiPreviewRow = ({ line, status, data, fillFields }, showSalary = false, salaryMask = NO_SALARY_MASK) => ({
  linha: line,
  situacaoNaImportacao: status === 'new' ? 'nova' : status === 'fill' ? fillStatus(fillFields) : 'ja-cadastrada', // P-139
  ...toApiData(data, { showSalary, salaryMask }),
});

const REVIEW_STATUS = { 'in-review': 'em-conferencia', committing: 'gravando', committed: 'gravada', rejected: 'reprovada' };
const LOAD_STATUS = { previewed: 'previa', ...REVIEW_STATUS };

/** Conferência da carga no contrato (pt-BR). */
const toApiReview = (view, { showCpf, showSalary = false, salaryMask = NO_SALARY_MASK }) => ({
  id: view.executionId,
  arquivo: view.fileName,
  origem: view.origin,
  situacao: REVIEW_STATUS[view.status],
  geradaPor: view.generatedByLogin,
  enviadaEm: view.submittedAt,
  aprovacao: view.requestId,
  empresas: view.companies.map((company) => ({ empresa: company.company, linhasNovas: company.total, amostra: company.sample })),
  conferirTodas: view.full,
  totais: {
    novas: view.totals.toCreate,
    ...fillTotals(view.totals), // P-139 e 1.1-carga-cc
    exigidas: view.totals.required,
    conferidas: view.totals.checked,
    erradas: view.totals.wrong,
  },
  podeConferir: view.canCheck,
  souQuemGerou: view.isGenerator,
  embaralhado: view.scrambled === true, // 1.1-A5 (P-112)
  salarioMascarado: view.salaryMasked === true || salaryMask.active, // AA-17 (1.2.8: também na leitura)
  linhas: view.lines.map(({ line, data, check }) => ({
    linha: line,
    ...(data ? toApiData(data, { showCpf, showSalary, salaryMask }) : {}),
    conferencia: check ? { correta: check.correct, por: check.byLogin, em: check.at } : null,
  })),
  resultado: view.result ? { gravados: view.result.created, aprovadaPor: view.result.approvedBy ?? null } : null,
});

/** Resumo da prévia no contrato (pt-BR): totais, primeiras linhas e a gravação desligada. */
const toApiSummary = (id, result, { showSalary = false, salaryMask = NO_SALARY_MASK } = {}) => ({
  id,
  arquivo: result.fileName,
  embaralhado: result.scrambled === true, // 1.1-A5 (P-112): CPF e salário não são os do arquivo
  salarioMascarado: result.salaryMasked === true || salaryMask.active, // AA-17 (1.2.8: também na leitura)
  origem: result.origin ?? null, // b8: origem declarada no envio
  totais: {
    linhas: result.totals.lines,
    novas: result.totals.toCreate,
    jaCadastradas: result.totals.unchanged,
    comErro: result.totals.invalid,
    linhasEmBranco: result.totals.blankLines,
    colunasIgnoradas: result.ignoredColumns.length,
    // 1.1-S1 (P-139): só quando há linha que preenche o salário de quem já está cadastrado.
    ...fillTotals(result.totals), // 1.1-carga-cc: e o centro de custo
  },
  colunasIgnoradas: result.ignoredColumns,
  // b7 (P-104): as linhas lidas foram apagadas pela retenção (fica o resumo).
  linhasApagadasEm: result.totals.purgedAt ?? null,
  previa: result.previewRows.map((row) => toApiPreviewRow(row, showSalary, salaryMask)),
  // b4: a carga só segue sem erro e com algo novo (tudo ou nada, 6.8 C3); depois de enviada, a situação e o pedido.
  situacao: LOAD_STATUS[result.status ?? 'previewed'],
  aprovacao: result.requestId ?? null,
  gravacao:
    result.totals.invalid > 0
      ? { disponivel: false, motivo: COMMIT_BLOCKED_ERRORS }
      : result.totals.toCreate === 0 && !result.totals.toFill
        ? { disponivel: false, motivo: COMMIT_BLOCKED_NOTHING_NEW }
        : { disponivel: (result.status ?? 'previewed') === 'previewed', motivo: null },
});

/**
 * @param {{ previewEngine: object|null, reportService: object|null, authorizer: { ensure: Function }, logger: object }} deps
 *   previewEngine/reportService null = fora de development/test (503).
 */
// b7: trilha de acesso a dado restrito (CPF sem máscara); sem ela (testes antigos), nada é registrado.
const NO_ACCESS_LOG = Object.freeze({ record: async () => null });

/** 1.1-E (AA-Q2): sem a leitura do registro LGPD (testes antigos), dado real aparece como não aceito. */
const NO_READINESS = async () => ({ ready: false, missing: [] });

export function createImportRoutes({
  previewEngine,
  reportService,
  authorizer,
  logger,
  restrictedAccess = NO_ACCESS_LOG,
  realDataReadiness = NO_READINESS,
  salaryMask = NO_SALARY_MASK, // 1.2.8 (AA-17 na leitura)
}) {
  if (!authorizer) {
    throw new Error('Rotas de importação: autorizador obrigatório.');
  }

  function handleError(error, response) {
    if (sendApprovalOutcome(error, response)) {
      return;
    } else if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: 'Envie a planilha (.xlsx) ou o arquivo CSV.' });
    } else if (error instanceof TooLargeError) {
      sendJson(response, 413, { error: 'O arquivo passa de 1 MB.' });
    } else if (error instanceof ExportTooLargeError) {
      sendJson(response, 413, { error: error.message, total: error.details.total, limite: error.details.limit });
    } else if (error instanceof ValidationError) {
      sendJson(response, 400, {
        error: error.message,
        codigo: error.code,
        ...(error.details.columns ? { colunas: error.details.columns } : {}),
      });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else if (error instanceof NotFoundError) {
      sendJson(response, 404, { error: 'Importação não encontrada.' });
    } else if (error instanceof PendingDecisionError) {
      sendJson(response, 422, { error: error.message, pergunta: error.details.question ?? null });
    } else {
      throw error;
    }
  }

  async function readUpload(request, response) {
    const type = (request.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (!ACCEPTED_TYPES.includes(type)) throw new UnsupportedMediaError();
    try {
      await new Promise((resolve, reject) => readRawBody(request, response, (error) => (error ? reject(error) : resolve())));
    } catch (error) {
      if (error?.type === 'entity.too.large') throw new TooLargeError();
      throw new ValidationError('invalid-body', 'Não foi possível ler o arquivo enviado.', { field: 'arquivo' });
    }

    const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
    if (bytes.length === 0) {
      throw new ValidationError('empty-file', 'O arquivo está vazio.', { field: 'arquivo' });
    }

    return bytes;
  }

  function readFileName(request) {
    const raw = request.headers['x-nome-arquivo'];
    if (typeof raw !== 'string') return '';
    try {
      return decodeURIComponent(raw);
    } catch {
      return '';
    }
  }

  /** 1.1-E (AA-Q2): o que a tela mostra no aviso fixo — se dado real é aceito agora e por quais origens. */
  async function origins(_request, response) {
    // revisão: sem a prévia montada neste ambiente (503), dado real nunca aparece como aceito
    const readiness = previewEngine ? await realDataReadiness() : { ready: false, missing: ['importação indisponível neste ambiente'] };
    // 1.1-F2 (AA-15): cada origem com dado real diz se está aceita agora (a carga por IA exige também o tratamento dela)
    const origens = await Promise.all(
      Object.entries(ORIGINS).map(async ([valor, origin]) => {
        const realData = SOURCE_ORIGINS[origin].realData;
        const own = realData && readiness.ready === true ? await realDataReadiness({ origin }) : readiness;
        return {
          valor,
          rotulo: SOURCE_ORIGINS[origin].label,
          dadoReal: realData,
          ...(realData ? { aceita: own.ready === true, ...(own.ready === true ? {} : { falta: own.missing }) } : {}),
        };
      }),
    );
    sendJson(response, 200, {
      dadoRealAceito: readiness.ready === true,
      ...(readiness.ready === true ? {} : { falta: readiness.missing }),
      origens,
    });
  }

  async function preview(request, response, identity) {
    if (!previewEngine) {
      sendJson(response, 503, { error: UNAVAILABLE_MESSAGE });
      return;
    }

    const bytes = await readUpload(request, response);
    const format = formatOf(bytes);
    // CSV: UTF-8 estrito também no servidor (nunca confia só na tela). Excel: os bytes vão ao leitor de planilha.
    const content = format === 'csv' ? decodeCsvBytes(bytes) : new Uint8Array(bytes);
    // b7: origem declarada (cabeçalho X-Origem): dados fictícios (padrão), a planilha do RH (1.1-E) ou o relatório do Alterdata
    // convertido por IA; as duas últimas são dado real, aceito só com o registro LGPD completo (o núcleo confere).
    const origin = ORIGINS[request.headers['x-origem'] ?? 'ficticio'];
    if (!origin) throw new ValidationError('unknown-origin', 'Origem do arquivo inválida.', { field: 'origem' });
    const result = await previewEngine.preview(identity, { fileName: readFileName(request), format, origin, content });
    // Log técnico: quem, nome do arquivo JÁ TRATADO e contagens; nunca o conteúdo nem nomes de colunas do arquivo.
    logger.info('Importação de colaboradores: prévia.', {
      userId: identity.userId,
      arquivo: safeFileName(result.fileName),
      ...result.totals,
      correlationId: response.locals.correlationId,
    });
    sendJson(response, 200, toApiSummary(result.executionId, result, await salaryViewOf(identity, response, result, result.executionId)));
  }

  /**
   * 1.1-A6: quem tem "Salário × ver" vê o salário da amostra; cada vez fica na trilha (P-105), com quantas linhas.
   * @returns {Promise<{ showSalary: boolean }>}
   */
  async function salaryViewOf(identity, response, result, id) {
    const showSalary = await authorizer.can(identity, SALARY_PERMISSION.module, SALARY_PERMISSION.action);
    const count = showSalary ? salaryCount(result.previewRows) : 0;
    if (count > 0) {
      await restrictedAccess.record(identity, {
        data: 'salary',
        where: 'Prévia da importação',
        entityId: id,
        label: result.fileName,
        count,
        correlationId: response.locals.correlationId,
      });
    }

    return { showSalary, salaryMask };
  }

  /** Resumo de uma prévia já gerada (a tela da prévia tem endereço próprio: refresh e voltar/avançar funcionam). */
  async function summary(_request, response, identity, id) {
    if (!previewEngine) {
      sendJson(response, 503, { error: UNAVAILABLE_MESSAGE });
      return;
    }

    const result = await previewEngine.report(identity, id);
    sendJson(response, 200, toApiSummary(id, result, await salaryViewOf(identity, response, result, id)));
  }

  const searchParams = (request) => new URL(request.originalUrl, 'http://localhost').searchParams;

  async function report(request, response, identity, id) {
    if (!reportService) {
      sendJson(response, 503, { error: UNAVAILABLE_MESSAGE });
      return;
    }

    const result = await reportService.list(identity, id, searchParams(request));
    sendJson(response, 200, {
      arquivo: result.fileName,
      colunas: result.columns.map(toApiColumn),
      itens: result.rows,
      pagina: result.page,
      tamanho: result.pageSize,
      total: result.total,
      ordem: { coluna: result.sort.key, direcao: result.sort.direction },
      podeExportar: true, // o relatório é da própria prévia: quem a gerou (com "Importador × criar") baixa o CSV
    });
  }

  async function reportCsv(request, response, identity, id) {
    if (!reportService) {
      sendJson(response, 503, { error: UNAVAILABLE_MESSAGE });
      return;
    }

    await sendCsv(response, await reportService.exportCsv(identity, id, searchParams(request)), {
      logger,
      identity,
      list: 'importacao-relatorio',
    });
  }

  async function readJson(request, response) {
    try {
      await new Promise((resolve, reject) => parseJsonBody(request, response, (error) => (error ? reject(error) : resolve())));
    } catch {
      throw new ValidationError('invalid-body', 'Requisição inválida.');
    }

    return request.body && typeof request.body === 'object' ? request.body : {};
  }

  /** b4: envia a carga para conferência e aprovação (a resposta é o 202 da fila, com o número do pedido). */
  async function submit(_request, response, identity, id) {
    if (!previewEngine) {
      sendJson(response, 503, { error: UNAVAILABLE_MESSAGE });
      return;
    }

    await previewEngine.submitForReview(identity, id, response.locals.correlationId);
  }

  async function review(_request, response, identity, id) {
    if (!previewEngine) {
      sendJson(response, 503, { error: UNAVAILABLE_MESSAGE });
      return;
    }

    const view = await previewEngine.reviewView(identity, id);
    // CPF por inteiro só para quem pode vê-lo (P-83); quem confere compara com o PDF de origem.
    const showCpf = await authorizer.can(identity, 'collaborator-cpf', 'view');
    const withData = view.lines.filter((line) => line.data).length;
    if (showCpf && withData > 0) {
      await restrictedAccess.record(identity, {
        data: 'cpf',
        where: 'Conferência da carga',
        entityId: id,
        label: view.fileName,
        count: withData,
        correlationId: response.locals.correlationId,
      });
    }

    // 1.1-A6: salário das linhas da conferência só para quem vê salário, na trilha (P-105).
    const showSalary = await authorizer.can(identity, SALARY_PERMISSION.module, SALARY_PERMISSION.action);
    const salaries = showSalary ? salaryCount(view.lines) : 0;
    if (salaries > 0) {
      await restrictedAccess.record(identity, {
        data: 'salary',
        where: 'Conferência da carga',
        entityId: id,
        label: view.fileName,
        count: salaries,
        correlationId: response.locals.correlationId,
      });
    }

    sendJson(response, 200, toApiReview(view, { showCpf, showSalary, salaryMask }));
  }

  async function check(request, response, identity, id, line) {
    if (!previewEngine) {
      sendJson(response, 503, { error: UNAVAILABLE_MESSAGE });
      return;
    }

    const body = await readJson(request, response);
    const saved = await previewEngine.checkLine(identity, id, line, { correct: body.correta });
    sendJson(response, 200, { linha: saved.line, correta: saved.correct, por: saved.byLogin, em: saved.at });
  }

  /**
   * [handler, id, linha, exigeCriar] pelo caminho normalizado (comparação exata) e método. A prévia, o relatório e o envio
   * exigem "Importador × criar" antes de ler o corpo; a conferência é decidida no núcleo (aprovar, ou quem gerou).
   */
  function match(method, path) {
    const read = method === 'GET' || method === 'HEAD';
    if (path === '/api/importacoes/colaboradores/previa') return method === 'POST' ? [preview, null, null, true] : null;
    if (path === '/api/importacoes/origens') return read ? [origins, null, null, true] : null;
    const parts = path.split('/'); // ['', 'api', 'importacoes', id, ...]
    if (parts.length < 4 || parts.length > 6 || parts[1] !== 'api' || parts[2] !== 'importacoes' || !ID_PATTERN.test(parts[3])) {
      return null;
    }

    const id = parts[3];
    if (parts.length === 4) return read ? [summary, id, null, true] : null;
    if (parts.length === 5 && parts[4] === 'relatorio') return read ? [report, id, null, true] : null;
    if (parts.length === 5 && parts[4] === 'relatorio.csv') return read ? [reportCsv, id, null, true] : null;
    if (parts.length === 5 && parts[4] === 'enviar') return method === 'POST' ? [submit, id, null, true] : null;
    if (parts.length === 5 && parts[4] === 'conferencia') return read ? [review, id, null, false] : null;
    if (parts.length === 6 && parts[4] === 'conferencia' && /^[1-9]\d{0,5}$/.test(parts[5])) {
      return method === 'PUT' ? [check, id, Number(parts[5]), false] : null;
    }

    return null;
  }

  return async function importRoutes(request, response, next) {
    const route = match(request.method, response.locals.path);
    if (!route) {
      next();
      return;
    }

    const identity = response.locals.identity;
    if (!identity) {
      sendJson(response, 401, { error: 'Sessão expirada ou inexistente. Faça login.' });
      return;
    }

    try {
      const [handler, id, line, requiresCreate] = route;
      if (requiresCreate) await authorizer.ensure(identity, 'imports', 'create'); // permissão primeiro (403 antes de 503/415/413/400)
      await handler(request, response, identity, id, line);
    } catch (error) {
      handleError(error, response);
    }
  };
}
