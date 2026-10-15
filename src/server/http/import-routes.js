// F40 fase A — API do importador de colaboradores: só PRÉVIA e RELATÓRIO. A gravação da carga NÃO existe nesta fase
// (item 9 da pauta / P-36; P-23/P-35). Nenhuma regra aqui: leitura, validação, permissões e repetições ficam no núcleo.
// Contrato (docs/planos/f40-importador.md, seção 2):
// - POST /api/importacoes/colaboradores/previa   corpo = bytes do CSV (text/csv ou application/octet-stream, até 1 MB);
//                                                nome do arquivo no cabeçalho X-Nome-Arquivo (encodeURIComponent)
// - GET  /api/importacoes/:id                                         resumo de uma prévia (totais, primeiras linhas)
// - GET  /api/importacoes/:id/relatorio?(parâmetros do grid F38)      relatório (erros e avisos) da prévia
// - GET  /api/importacoes/:id/relatorio.csv?(mesmos, sem pagina/tamanho) exportação do relatório (F-07)
// Em todas, "Importador × criar" é conferida ANTES de ler o corpo (403 antes de 503/415/413/400). Só em development/test:
// nos demais ambientes a prévia responde 503 (registro LGPD da carga pendente). O conteúdo NUNCA vai para o log.
import express from 'express';
import { AccessDeniedError, NotFoundError, PendingDecisionError, ValidationError } from '../core/shared/errors.js';
import { ExportTooLargeError } from '../core/grid/grid.js';
import { safeFileName } from '../core/import/input-contract.js';
import { COLLABORATOR_STATUS } from '../core/collaborators/collaborator.js';
import { maskCpf } from '../core/shared/values.js';
import { decodeCsvBytes } from '../adapters/csv/csv-table-reader.js';
import { sendCsv } from './csv-response.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
/** [DECISÃO TÉCNICA DE SEGURANÇA] 1 MB por envio (os 493 colaboradores dão cerca de 50 KB). */
export const MAX_UPLOAD_BYTES = 1024 * 1024;
const readRawBody = express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES });
const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
const ACCEPTED_TYPES = ['text/csv', 'application/octet-stream'];

export const COMMIT_DISABLED_MESSAGE =
  'A gravação da carga está desligada. Falta decidir o que fazer com as linhas com erro (pauta do Tadeu, item 9 / P-36) ' +
  'e quem confere e aprova a carga (P-23/P-35). Nada foi gravado.';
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

/** Linha da prévia com os nomes do contrato (pt-BR); os campos são os do cadastro mínimo (F39). */
const toApiPreviewRow = ({ line, status, data }) => ({
  linha: line,
  situacaoNaImportacao: status === 'new' ? 'nova' : 'ja-cadastrada',
  // CPF sempre mascarado na amostra da prévia (a conferência linha a linha contra o PDF entra no item b4).
  cpf: maskCpf(data.cpf),
  empresa: data.companyCode ?? null,
  nome: data.name ?? null,
  matricula: data.registration,
  admissao: data.admissionDate,
  funcao: data.jobFunction,
  vinculo: data.employmentType,
  centroCusto: data.costCenter ?? null,
  departamento: data.department ?? null,
  turno: data.shift ?? null,
  unidade: data.unit ?? null,
  situacao: COLLABORATOR_STATUS[data.status] ?? null,
});

/** Resumo da prévia no contrato (pt-BR): totais, primeiras linhas e a gravação desligada. */
const toApiSummary = (id, result) => ({
  id,
  arquivo: result.fileName,
  totais: {
    linhas: result.totals.lines,
    novas: result.totals.toCreate,
    jaCadastradas: result.totals.unchanged,
    comErro: result.totals.invalid,
    linhasEmBranco: result.totals.blankLines,
    colunasIgnoradas: result.ignoredColumns.length,
  },
  colunasIgnoradas: result.ignoredColumns,
  previa: result.previewRows.map(toApiPreviewRow),
  gravacao: { disponivel: false, motivo: COMMIT_DISABLED_MESSAGE },
});

/**
 * @param {{ previewEngine: object|null, reportService: object|null, authorizer: { ensure: Function }, logger: object }} deps
 *   previewEngine/reportService null = fora de development/test (503).
 */
export function createImportRoutes({ previewEngine, reportService, authorizer, logger }) {
  if (!authorizer) {
    throw new Error('Rotas de importação: autorizador obrigatório.');
  }

  function handleError(error, response) {
    if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: 'Envie o arquivo CSV.' });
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
      sendJson(response, 404, { error: 'Prévia não encontrada.' });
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

  async function preview(request, response, identity) {
    if (!previewEngine) {
      sendJson(response, 503, { error: UNAVAILABLE_MESSAGE });
      return;
    }

    const bytes = await readUpload(request, response);
    const content = decodeCsvBytes(bytes); // UTF-8 estrito também no servidor (nunca confia só na tela)
    const result = await previewEngine.preview(identity, { fileName: readFileName(request), format: 'csv', origin: 'synthetic', content });
    // Log técnico: quem, nome do arquivo JÁ TRATADO e contagens; nunca o conteúdo nem nomes de colunas do arquivo.
    logger.info('Importação de colaboradores: prévia.', {
      userId: identity.userId,
      arquivo: safeFileName(result.fileName),
      ...result.totals,
      correlationId: response.locals.correlationId,
    });
    sendJson(response, 200, toApiSummary(result.executionId, result));
  }

  /** Resumo de uma prévia já gerada (a tela da prévia tem endereço próprio: refresh e voltar/avançar funcionam). */
  async function summary(_request, response, identity, id) {
    if (!previewEngine) {
      sendJson(response, 503, { error: UNAVAILABLE_MESSAGE });
      return;
    }

    sendJson(response, 200, toApiSummary(id, await previewEngine.report(identity, id)));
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

  /** [handler, id] pelo caminho normalizado (comparação exata) e método; todas exigem "Importador × criar". */
  function match(method, path) {
    const read = method === 'GET' || method === 'HEAD';
    if (path === '/api/importacoes/colaboradores/previa') return method === 'POST' ? [preview] : null;
    const parts = path.split('/'); // ['', 'api', 'importacoes', id, 'relatorio' | 'relatorio.csv' | (nada)]
    if (parts.length < 4 || parts.length > 5 || parts[1] !== 'api' || parts[2] !== 'importacoes' || !ID_PATTERN.test(parts[3]) || !read) {
      return null;
    }

    if (parts.length === 4) return [summary, parts[3]];
    if (parts[4] === 'relatorio') return [report, parts[3]];
    if (parts[4] === 'relatorio.csv') return [reportCsv, parts[3]];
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
      await authorizer.ensure(identity, 'imports', 'create'); // permissão primeiro (403 antes de 503/415/413/400)
      const [handler, id] = route;
      await handler(request, response, identity, id);
    } catch (error) {
      handleError(error, response);
    }
  };
}
