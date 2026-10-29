// F41 fase A — API da checagem eSocial só na leitura (plano docs/planos/f41-checagem-esocial.md). Nenhuma regra aqui:
// leitura, sigilo (valores descartados, P-72), comparação e permissões ficam no núcleo (esocial-preview-service).
// - POST /api/esocial/checagens   JSON { arquivos: [{ nome, conteudo (base64 do XML) }] } — 1 a 1.000 arquivos de até 100 KB,
//                                  20 MB no total (1.1-G)
// - POST /api/esocial/checagens/pacote   corpo = o .zip do download do portal (application/zip), X-Nome-Arquivo e X-Origem
//                                  (1.1-G, 29/10): só os XML; outros tipos de evento ignorados e contados por tipo.
//                                  1.1-G2 (30/10): até 10 .zip do mesmo mês em sequência no corpo; X-Tamanhos = "n1,n2,…"
//                                  (bytes de cada um, na ordem) e X-Nomes-Arquivos = JSON dos nomes (URI-encoded).
//                                  Content-Length obrigatório; limites conferidos antes de receber o corpo
// - GET  /api/esocial/checagens/:id                                         resumo da checagem
// - GET  /api/esocial/checagens/:id/relatorio?(parâmetros do grid F38)      relatório (divergências, avisos, erros)
// - GET  /api/esocial/checagens/:id/relatorio.csv?(mesmos, sem pagina/tamanho)  exportação (F-07)
// - GET  /api/esocial/origens     1.1-E (AA-Q2): origens aceitas agora (XML do portal só com o registro LGPD completo)
// Permissão conferida ANTES de ler o corpo: POST "Checagem eSocial × criar"; GET "× ver". Só em development/test (503 nos
// demais: registro LGPD pendente). O conteúdo dos XML NUNCA vai para o log.
import express from 'express';
import { AccessDeniedError, NotFoundError, PendingDecisionError, ValidationError } from '../core/shared/errors.js';
import { ExportTooLargeError } from '../core/grid/grid.js';
import { safeFileName } from '../core/import/input-contract.js';
import {
  ESOCIAL_ORIGINS,
  FILE_COUNT_MESSAGE,
  MAX_CHECK_TOTAL_BYTES,
  MAX_FILES_PER_CHECK,
} from '../core/esocial/esocial-preview-service.js';
import { MAX_XML_FILE_BYTES, decodeXmlBytes } from '../adapters/esocial-xml/xml-bytes.js';
import { checkPackageSizes, readEsocialPackages } from '../adapters/esocial-xml/esocial-package.js';
import { sendCsv } from './csv-response.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
/** Corpo (1.1-G): até 20 MB de XML em base64 (+ ~34%) e a estrutura JSON de até 1.000 arquivos. */
const parseJsonBody = express.json({ inflate: false, limit: '28mb', strict: true, type: 'application/json' });
/** 1.1-G: o .zip vem cru (sem base64). 1.1-G2: lido direto no tamanho declarado (readBody). */
const ZIP_TYPES = ['application/zip', 'application/x-zip-compressed'];
const SIZES_PATTERN = /^\d{1,10}(,\d{1,10}){0,63}$/;
const ABORTED_MESSAGE = 'A conexão caiu durante o envio. Nada foi gravado. Envie de novo.';
const TOTAL_TOO_LARGE = 'O envio passa de 20 MB no total (soma dos arquivos XML). Envie menos arquivos de uma vez.';
const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const UNAVAILABLE_MESSAGE =
  'A checagem eSocial está indisponível neste ambiente: o registro LGPD ainda não existe (P-25/P-26). Nada foi lido.';
const EVENT_LABELS = Object.freeze({ 'S-2200': 's2200', 'S-2299': 's2299', 'S-1200': 's1200' });

class UnsupportedMediaError extends Error {}
class TooLargeError extends Error {}
class BusyError extends Error {}
class LengthRequiredError extends Error {}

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

const ESOCIAL_ORIGIN_HEADERS = Object.freeze({ ficticio: 'synthetic', portal: 'esocial-portal' });

const toApiSummary = ({ id, fileName, origin, totals, pending }) => ({
  id,
  arquivo: fileName,
  origem: origin ?? null, // b9: XML fictício de teste ou baixado do portal
  totais: {
    arquivos: totals.files,
    eventos: Object.fromEntries(Object.entries(totals.events).map(([type, count]) => [EVENT_LABELS[type], count])),
    divergencias: totals.divergences,
    avisos: totals.warnings,
    recusados: totals.rejected,
    // 1.1-G: arquivos ignorados por tipo (outros eventos do eSocial; "não XML" no .zip); checagens antigas: vazio
    ignorados: totals.ignored ?? {},
  },
  // 1.1-A5 (P-112): o CPF dos XML reais foi embaralhado (não é o do arquivo).
  embaralhado: totals.scrambled === true,
  // 1.1-G2 (P-147): mês predominante dos S-1200 dos .zip (aaaa-mm); XML soltos e checagens antigas: null
  competencia: totals.competence ?? null,
  pendencias: pending.map((item) => ({ tema: item.topic, pergunta: item.question })),
});

/** 1.1-E (AA-Q2): sem a leitura do registro LGPD (testes antigos), dado real aparece como não aceito. */
const NO_READINESS = async () => ({ ready: false, missing: [] });

/** @param {{ checkService: object|null, authorizer: { ensure: Function }, logger: object }} deps  checkService null = 503 */
export function createEsocialRoutes({ checkService, authorizer, logger, realDataReadiness = NO_READINESS }) {
  if (!authorizer) {
    throw new Error('Rotas da checagem eSocial: autorizador obrigatório.');
  }

  let packageBusy = false;

  function handleError(error, response) {
    if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: error.message || 'Envie os arquivos em JSON.' });
    } else if (error instanceof BusyError) {
      sendJson(response, 429, { error: 'Outra checagem de .zip está em andamento. Tente de novo em instantes.' });
    } else if (error instanceof LengthRequiredError) {
      sendJson(response, 411, { error: 'Envie o .zip com o tamanho informado (Content-Length).' });
    } else if (error instanceof TooLargeError) {
      sendJson(response, 413, { error: error.message });
    } else if (error instanceof ExportTooLargeError) {
      sendJson(response, 413, { error: error.message, total: error.details.total, limite: error.details.limit });
    } else if (error instanceof ValidationError && error.code === 'package-limit') {
      sendJson(response, 413, { error: error.message, codigo: error.code }); // 1.1-G2: limite do pacote, com o valor encontrado
    } else if (error instanceof ValidationError) {
      sendJson(response, 400, { error: error.message, codigo: error.code });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else if (error instanceof NotFoundError) {
      sendJson(response, 404, { error: 'Checagem não encontrada.' });
    } else if (error instanceof PendingDecisionError) {
      sendJson(response, 422, { error: error.message, pergunta: error.details.question ?? null });
    } else {
      throw error;
    }
  }

  async function readFiles(request, response) {
    if (!request.is('application/json')) throw new UnsupportedMediaError();
    try {
      await new Promise((resolve, reject) => parseJsonBody(request, response, (error) => (error ? reject(error) : resolve())));
    } catch (error) {
      if (error?.type === 'entity.too.large') throw new TooLargeError(TOTAL_TOO_LARGE);
      throw new ValidationError('invalid-body', 'Requisição inválida.', { field: 'arquivos' });
    }

    const list = request.body?.arquivos;
    if (!Array.isArray(list) || list.length === 0 || list.length > MAX_FILES_PER_CHECK) {
      throw new ValidationError('file-count', FILE_COUNT_MESSAGE, { field: 'arquivos' });
    }

    // 1.1-G: a soma pelo tamanho do base64, antes de decodificar qualquer XML
    const total = list.reduce((sum, item) => {
      const encoded = typeof item?.conteudo === 'string' ? item.conteudo : '';
      return sum + Math.floor((encoded.length * 3) / 4) - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0);
    }, 0);
    if (total > MAX_CHECK_TOTAL_BYTES) throw new TooLargeError(TOTAL_TOO_LARGE);

    return list.map((item) => {
      const fileName = safeFileName(item?.nome);
      const encoded = item?.conteudo;
      if (fileName === '' || typeof encoded !== 'string' || encoded.length % 4 !== 0 || !BASE64.test(encoded)) {
        throw new ValidationError('invalid-file', 'Informe o nome e o conteúdo (base64) de cada arquivo.', { field: 'arquivos' });
      }

      const bytes = Buffer.from(encoded, 'base64');
      if (bytes.length === 0) {
        throw new ValidationError('empty-file', `O arquivo "${fileName}" está vazio.`, { field: 'arquivos' });
      }

      if (bytes.length > MAX_XML_FILE_BYTES) {
        throw new TooLargeError(`O arquivo "${fileName}" passa de 100 KB.`);
      }

      return { fileName, content: decodeXmlBytes(bytes, fileName) }; // UTF-8 estrito também no servidor
    });
  }

  /**
   * 1.1-G2: tamanho de cada .zip do envio (X-Tamanhos; sem ele, um .zip só com o corpo inteiro), conferidos ANTES de receber o
   * corpo (Content-Length obrigatório): quantidade, tamanho de cada .zip e do envio, com o valor encontrado.
   */
  function packageSizes(request) {
    if (!request.is(ZIP_TYPES)) throw new UnsupportedMediaError('Envie o .zip do download do portal.');
    const declared = request.headers['content-length'];
    if (declared === undefined || !/^\d{1,12}$/.test(declared)) throw new LengthRequiredError();
    const length = Number(declared);
    if (length === 0) throw new ValidationError('empty-file', 'O .zip está vazio.', { field: 'arquivo' });
    const header = request.headers['x-tamanhos'];
    if (header === undefined) {
      checkPackageSizes([length]);
      return [length];
    }

    if (typeof header !== 'string' || !SIZES_PATTERN.test(header)) {
      throw new ValidationError('invalid-body', 'Requisição inválida.', { field: 'arquivo' });
    }

    const sizes = header.split(',').map(Number);
    checkPackageSizes(sizes);
    if (sizes.some((size) => size === 0) || sizes.reduce((sum, size) => sum + size, 0) !== length) {
      throw new ValidationError('invalid-body', 'Requisição inválida.', { field: 'arquivo' });
    }

    return sizes;
  }

  /**
   * 1.1-G2: lê o corpo direto num espaço do tamanho declarado (sem a cópia dupla do express.raw com 250 MB). Conexão que cai no
   * meio, ou corpo maior que o declarado: recusa, e nada é lido nem gravado.
   */
  function readBody(request, length) {
    return new Promise((resolve, reject) => {
      const body = Buffer.allocUnsafe(length);
      let offset = 0;
      let done = false;
      const fail = (error) => {
        if (done) return;
        done = true;
        request.resume(); // descarta o resto, sem guardar
        reject(error);
      };
      const aborted = () => new ValidationError('upload-aborted', ABORTED_MESSAGE, { field: 'arquivo' });
      request.on('data', (chunk) => {
        if (done) return;
        if (offset + chunk.length > length) {
          fail(new ValidationError('invalid-body', 'Requisição inválida.', { field: 'arquivo' }));
          return;
        }

        chunk.copy(body, offset);
        offset += chunk.length;
      });
      request.on('end', () => {
        if (offset === length) {
          done = true;
          resolve(body);
        } else {
          fail(aborted());
        }
      });
      request.on('error', () => fail(aborted()));
      request.on('close', () => {
        if (!request.complete) fail(aborted());
      });
    });
  }

  /** Nomes dos .zip, só para o nome da checagem (X-Nomes-Arquivos, JSON; ou X-Nome-Arquivo), tratados como texto não confiável. */
  function packageNames(request, total) {
    let names;
    try {
      const many = request.headers['x-nomes-arquivos'];
      names = many ? JSON.parse(decodeURIComponent(String(many))) : [decodeURIComponent(String(request.headers['x-nome-arquivo'] ?? ''))];
    } catch {
      names = []; // nome mal codificado: vale o padrão
    }

    const safe = (Array.isArray(names) ? names : []).slice(0, total).map((name) => safeFileName(String(name ?? '')));
    if (total === 1) return safe[0] || 'pacote.zip';
    return safe.length === total && safe.every(Boolean) ? safeFileName(safe.join(' + ')) : `${total} pacotes .zip`;
  }

  async function checkPackage(request, response, identity) {
    if (!checkService) {
      sendJson(response, 503, { error: UNAVAILABLE_MESSAGE });
      return;
    }

    const origin = ESOCIAL_ORIGIN_HEADERS[request.headers['x-origem'] ?? 'ficticio'];
    if (!origin) throw new ValidationError('unknown-origin', 'Origem dos arquivos inválida.', { field: 'origem' });
    // revisão: permissões, registro LGPD e chave de embaralhamento ANTES de ler o corpo (nenhum XML real descompactado sem eles)
    await checkService.ensureCanCheck(identity, { origin });
    const sizes = packageSizes(request); // 1.1-G2: limites antes de receber o corpo
    // revisão: um envio por vez (a descompactação usa CPF e memória; os demais recebem 429 e tentam de novo)
    if (packageBusy) {
      request.resume(); // 1.1-G2: descarta o corpo (já dentro do limite) para o navegador receber o 429, e não "conexão caiu"
      throw new BusyError();
    }

    packageBusy = true;
    let result;
    try {
      const body = await readBody(
        request,
        sizes.reduce((sum, size) => sum + size, 0),
      );
      const buffers = [];
      let offset = 0;
      for (const size of sizes) {
        buffers.push(body.subarray(offset, offset + size));
        offset += size;
      }

      const { files, ignored, competence } = readEsocialPackages(buffers);
      const packageName = packageNames(request, sizes.length);
      result = await checkService.check(identity, files, { origin, packageName, ignored, competence });
    } finally {
      packageBusy = false;
    }

    logger.info('Checagem eSocial: pacote enviado.', {
      userId: identity.userId,
      arquivos: result.totals.files,
      ignorados: Object.values(result.totals.ignored ?? {}).reduce((sum, n) => sum + n, 0),
      pacotes: sizes.length,
      divergencias: result.totals.divergences,
      correlationId: response.locals.correlationId,
    });
    sendJson(response, 200, toApiSummary(result));
  }

  async function check(request, response, identity) {
    if (!checkService) {
      sendJson(response, 503, { error: UNAVAILABLE_MESSAGE });
      return;
    }

    // b9: origem declarada (cabeçalho X-Origem): XML fictício (padrão) ou baixado do portal (dado real: o núcleo exige o
    // leitor aprovado e o registro LGPD completo).
    const origin = ESOCIAL_ORIGIN_HEADERS[request.headers['x-origem'] ?? 'ficticio'];
    if (!origin) throw new ValidationError('unknown-origin', 'Origem dos arquivos inválida.', { field: 'origem' });
    await checkService.ensureCanCheck(identity, { origin }); // revisão da 1.1-G: antes de decodificar qualquer XML
    const result = await checkService.check(identity, await readFiles(request, response), { origin });
    // Log técnico: quem e contagens; nunca o conteúdo, o CPF, valores ou nomes de arquivo.
    logger.info('Checagem eSocial: enviada.', {
      userId: identity.userId,
      arquivos: result.totals.files,
      divergencias: result.totals.divergences,
      correlationId: response.locals.correlationId,
    });
    sendJson(response, 200, toApiSummary(result));
  }

  async function summary(_request, response, identity, id) {
    if (!checkService) {
      sendJson(response, 503, { error: UNAVAILABLE_MESSAGE });
      return;
    }

    sendJson(response, 200, toApiSummary(await checkService.summary(identity, id)));
  }

  const searchParams = (request) => new URL(request.originalUrl, 'http://localhost').searchParams;

  async function report(request, response, identity, id) {
    if (!checkService) {
      sendJson(response, 503, { error: UNAVAILABLE_MESSAGE });
      return;
    }

    const result = await checkService.reportService.list(identity, id, searchParams(request));
    sendJson(response, 200, {
      arquivo: result.fileName,
      colunas: result.columns.map(toApiColumn),
      itens: result.rows,
      pagina: result.page,
      tamanho: result.pageSize,
      total: result.total,
      ordem: { coluna: result.sort.key, direcao: result.sort.direction },
      podeExportar: true, // relatório da própria checagem: quem a enviou (com "Checagem eSocial × ver") baixa o CSV
    });
  }

  async function reportCsv(request, response, identity, id) {
    if (!checkService) {
      sendJson(response, 503, { error: UNAVAILABLE_MESSAGE });
      return;
    }

    await sendCsv(response, await checkService.reportService.exportCsv(identity, id, searchParams(request)), {
      logger,
      identity,
      list: 'esocial-checagem',
    });
  }

  /** 1.1-E (AA-Q2): o que a tela mostra no aviso fixo — se o XML do portal (dado real) é aceito agora. */
  async function origins(_request, response) {
    // revisão: sem a checagem montada neste ambiente (503), dado real nunca aparece como aceito
    const readiness = checkService ? await realDataReadiness() : { ready: false, missing: ['checagem indisponível neste ambiente'] };
    sendJson(response, 200, {
      dadoRealAceito: readiness.ready === true,
      ...(readiness.ready === true ? {} : { falta: readiness.missing }),
      origens: Object.entries(ESOCIAL_ORIGIN_HEADERS).map(([valor, origin]) => ({
        valor,
        rotulo: ESOCIAL_ORIGINS[origin].label,
        dadoReal: ESOCIAL_ORIGINS[origin].realData,
      })),
    });
  }

  /** [handler, id, ação] pelo caminho normalizado (comparação exata) e método. */
  function match(method, path) {
    const read = method === 'GET' || method === 'HEAD';
    if (path === '/api/esocial/checagens') return method === 'POST' ? [check, null, 'create'] : null;
    if (path === '/api/esocial/checagens/pacote') return method === 'POST' ? [checkPackage, null, 'create'] : null;
    if (path === '/api/esocial/origens') return read ? [origins, null, 'create'] : null;
    const parts = path.split('/'); // ['', 'api', 'esocial', 'checagens', id, sub?]
    if (parts.length < 5 || parts.length > 6 || parts[2] !== 'esocial' || parts[3] !== 'checagens' || !ID_PATTERN.test(parts[4]) || !read) {
      return null;
    }

    if (parts.length === 5) return [summary, parts[4], 'view'];
    if (parts[5] === 'relatorio') return [report, parts[4], 'view'];
    if (parts[5] === 'relatorio.csv') return [reportCsv, parts[4], 'view'];
    return null;
  }

  return async function esocialRoutes(request, response, next) {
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
      const [handler, id, action] = route;
      await authorizer.ensure(identity, 'esocial', action); // permissão primeiro (403 antes de 503/415/413/400)
      await handler(request, response, identity, id);
    } catch (error) {
      handleError(error, response);
    }
  };
}
