// 1.1-B (36) — API dos cadastros do RH em lista. Nenhuma regra aqui: permissões, conferência, fila e trilha ficam no núcleo.
// <c> = etiquetas-regime | tipos-feriado | feriados | tipos-efeito | de-para-centros-custo (endereços em português; QA da B; 1.1-A10)
// - GET  /api/cadastros-rh                          os cadastros que a pessoa vê (índice)
// - GET  /api/cadastros-rh/<c>                      lista no grid padrão (F38)
// - GET  /api/cadastros-rh/<c>.csv                  exportação (F-07)
// - GET  /api/cadastros-rh/<c>/opcoes               opções do formulário (tipos de feriado, abrangências)
// - POST /api/cadastros-rh/<c> { campos }           incluir → 202 (pedido; outra pessoa do RH aprova)
// - GET  /api/cadastros-rh/<c>/<id>                 detalhe
// - PUT  /api/cadastros-rh/<c>/<id> { campos, versao }        alterar → 202
// - PUT  /api/cadastros-rh/<c>/<id>/situacao { ativo, versao } inativar/reativar → 202
// - GET  /api/cadastros-rh/<c>/<id>/historico?pagina=N        histórico do item (F37)
// - POST /api/cadastros-rh/de-para-centros-custo/planilha[?enviar=1]  (bytes do CSV/Excel; X-Nome-Arquivo)
//        1.1-A10 (DP-3): prévia da planilha do DE → PARA; com enviar=1 e sem erro, UM pedido → 202
import express from 'express';
import { AccessDeniedError, ConcurrencyError, NotFoundError, ValidationError } from '../core/shared/errors.js';
import { ExportTooLargeError } from '../core/grid/grid.js';
import { HR_REGISTER_GRIDS } from '../core/hr-registers/hr-register-service.js';
import { HR_REGISTERS, registerOfSlug } from '../core/hr-registers/hr-register-definitions.js';
import { sendApprovalOutcome } from './approval-responses.js';
import { sendCsv } from './csv-response.js';
import { MAX_UPLOAD_BYTES } from './import-routes.js';
import { csvTableReader, decodeCsvBytes } from '../adapters/csv/csv-table-reader.js';
import { xlsxTableReader } from '../adapters/xlsx/xlsx-table-reader.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ inflate: false, limit: '10kb', strict: true, type: 'application/json' });
const ID = /^[A-Za-z0-9-]{1,64}$/;

class UnsupportedMediaError extends Error {}
class TooLargeError extends Error {}
const readRawBody = express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES });
const UPLOAD_TYPES = ['text/csv', 'application/octet-stream', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
/** Excel (zip "PK" ou o .xls antigo, recusado pelo leitor) ou CSV — pelos bytes, como no importador (b3). */
const isSpreadsheet = (bytes) => bytes.length >= 4 && (bytes.readUInt32LE(0) === 0x04034b50 || bytes.readUInt32BE(0) === 0xd0cf11e0);

const toApiColumn = (column) => ({
  chave: column.key,
  rotulo: column.label,
  tipo: { text: 'texto', date: 'data', list: 'lista', number: 'numero', datetime: 'datahora' }[column.type],
  classificavel: column.sortable,
  filtro: column.filter,
  pesquisavel: column.searchable,
  principal: column.principal,
  semQuebra: column.nowrap,
  secundaria: column.secondary,
  ...(column.options ? { opcoes: column.options.map((option) => ({ valor: option.value, rotulo: option.label })) } : {}),
});

/**
 * @param {{ hrRegisterService: object, historyServices: Record<string, object>, authorizer: object, logger?: object }} deps
 *   historyServices: o serviço de histórico de cada módulo (regime-tags, holidays, effect-types).
 */
export function createHrRegisterRoutes({ hrRegisterService, historyServices, authorizer, logger = { info() {}, error() {} } }) {
  function handleError(error, response) {
    if (sendApprovalOutcome(error, response)) return;
    if (error instanceof ExportTooLargeError) {
      sendJson(response, 413, { error: error.message });
    } else if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: error.message || 'Envie os dados em JSON.' });
    } else if (error instanceof TooLargeError) {
      sendJson(response, 413, { error: 'O arquivo passa de 1 MB.' });
    } else if (error instanceof ValidationError) {
      const erros = (error.details.errors ?? [{ field: error.details.field, message: error.message }]).map((item) => ({
        campo: item.field ?? null,
        mensagem: item.message,
      }));
      sendJson(response, 400, { error: error.message, campo: error.details.field ?? null, codigo: error.code, erros });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else if (error instanceof NotFoundError) {
      sendJson(response, 404, { error: error.message });
    } else if (error instanceof ConcurrencyError) {
      sendJson(response, 409, { error: 'O item foi alterado por outra pessoa. Recarregue a página.', codigo: 'conflito' });
    } else {
      throw error;
    }
  }

  async function readBody(request, response) {
    if (!request.is('application/json')) throw new UnsupportedMediaError();
    try {
      await new Promise((resolve, reject) => parseJsonBody(request, response, (error) => (error ? reject(error) : resolve())));
    } catch {
      throw new ValidationError('invalid-body', 'Requisição inválida.');
    }

    const body = request.body;
    if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new ValidationError('invalid-body', 'Requisição inválida.');
    return body;
  }

  const searchParams = (request) => new URL(request.originalUrl, 'http://localhost').searchParams;

  async function index(_request, response, identity) {
    const registers = await hrRegisterService.registers(identity);
    if (registers.length === 0) throw new AccessDeniedError();
    sendJson(response, 200, {
      cadastros: registers.map((item) => ({
        chave: HR_REGISTERS[item.register].slug,
        rotulo: item.label,
        aviso: item.note,
        total: item.total,
      })),
    });
  }

  async function list(request, response, identity, register) {
    const result = await hrRegisterService.grid(identity, register, searchParams(request));
    sendJson(response, 200, {
      colunas: result.columns.map(toApiColumn),
      itens: result.rows,
      pagina: result.page,
      tamanho: result.pageSize,
      total: result.total,
      ordem: { coluna: result.sort.key, direcao: result.sort.direction },
      podeExportar: await authorizer.can(identity, HR_REGISTERS[register].module, 'export'),
      podeEditar: result.canEdit,
      cadastro: {
        rotulo: result.definition.label,
        plural: result.definition.plural,
        singular: result.definition.singular,
        genero: result.definition.gender,
        aviso: result.definition.note,
      },
    });
  }

  async function exportCsv(request, response, identity, register) {
    const grid = HR_REGISTER_GRIDS[register];
    await sendCsv(response, await hrRegisterService.exportCsv(identity, register, searchParams(request)), {
      logger,
      identity,
      list: grid.id,
    });
  }

  async function options(_request, response, identity, register) {
    sendJson(response, 200, await hrRegisterService.formOptions(identity, register));
  }

  async function create(request, response, identity, register) {
    const body = await readBody(request, response);
    const result = await hrRegisterService.save(identity, register, { input: body }, response.locals.correlationId);
    sendJson(response, 200, { semMudanca: result?.unchanged === true, id: result?.id ?? null });
  }

  async function detail(_request, response, identity, register, id) {
    const item = await hrRegisterService.detail(identity, register, id);
    sendJson(response, 200, {
      id: item.id,
      versao: item.version,
      ativo: item.active,
      campos: item.input,
      exibicao: item.fields.map((field) => ({ rotulo: field.label, valor: item.display[field.key] || '—' })),
      podeEditar: item.canEdit,
      // P-125 (17/10): quem mantém o cadastro vê o histórico; os demais, com "Auditoria × ver".
      podeVerHistorico: item.canEdit || (await authorizer.can(identity, 'audit', 'view')),
    });
  }

  async function update(request, response, identity, register, id) {
    const body = await readBody(request, response);
    const { versao, ...input } = body;
    const result = await hrRegisterService.save(identity, register, { id, input, expectedVersion: versao }, response.locals.correlationId);
    sendJson(response, 200, { semMudanca: result?.unchanged === true, id });
  }

  async function setActive(request, response, identity, register, id) {
    const body = await readBody(request, response);
    const result = await hrRegisterService.setActive(identity, register, id, body.ativo, body.versao, response.locals.correlationId);
    sendJson(response, 200, { semMudanca: result?.unchanged === true, id });
  }

  /** 1.1-A10 (DP-3): a planilha vira tabela aqui (adaptadores); conferência, fila e trilha ficam no núcleo. */
  async function readSpreadsheet(request, response) {
    const type = (request.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (!UPLOAD_TYPES.includes(type)) throw new UnsupportedMediaError('Envie a planilha em CSV (UTF-8) ou Excel (.xlsx).');
    try {
      await new Promise((resolve, reject) => readRawBody(request, response, (error) => (error ? reject(error) : resolve())));
    } catch (error) {
      if (error?.type === 'entity.too.large') throw new TooLargeError();
      throw new ValidationError('invalid-body', 'Não foi possível ler o arquivo enviado.', { field: 'arquivo' });
    }

    const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
    if (bytes.length === 0) throw new ValidationError('empty-file', 'O arquivo está vazio.', { field: 'arquivo' });
    return isSpreadsheet(bytes) ? xlsxTableReader.read(new Uint8Array(bytes)) : csvTableReader.read(decodeCsvBytes(bytes));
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

  async function mappingSpreadsheet(request, response, identity) {
    await authorizer.ensure(identity, HR_REGISTERS['cost-center-mappings'].module, 'edit'); // 403 antes de ler o arquivo (415/413/400)
    const table = await readSpreadsheet(request, response);
    if (searchParams(request).get('enviar') === '1') {
      await hrRegisterService.submitMappings(identity, table, readFileName(request), response.locals.correlationId);
      return; // o núcleo sempre devolve o pedido (202) ou um erro
    }

    const preview = await hrRegisterService.previewMappings(identity, table);
    logger.info('DE → PARA: prévia da planilha.', { userId: identity.userId, linhas: preview.totals.linhas, erros: preview.totals.erros });
    sendJson(response, 200, {
      linhas: preview.rows.map((row) => ({
        linha: row.line,
        departamento: row.departamento,
        centroCusto: row.centroCusto,
        anterior: row.anterior,
        situacao: row.status,
        erro: row.error,
      })),
      totais: preview.totals,
    });
  }

  async function history(request, response, identity, register, id) {
    const page = Number(searchParams(request).get('pagina') ?? '1');
    sendJson(response, 200, await historyServices[HR_REGISTERS[register].module].history(identity, id, page));
  }

  /** [handler, register, id] da rota, ou null. */
  function route(path, method) {
    const read = method === 'GET' || method === 'HEAD';
    if (path === '/api/cadastros-rh') return read ? [index] : null;
    const match = /^\/api\/cadastros-rh\/([a-z-]+)(\.csv)?(?:\/([^/]+))?(?:\/(situacao|historico))?$/.exec(path);
    if (!match) return null;
    const [, slug, csv, segment, action] = match;
    const register = registerOfSlug(slug); // QA da B: endereços em português
    if (!register) return [notFound];
    if (csv) return segment === undefined && read ? [exportCsv, register] : null;
    if (segment === undefined) return read ? [list, register] : method === 'POST' ? [create, register] : null;
    if (segment === 'opcoes' && action === undefined) return read ? [options, register] : null;
    if (segment === 'planilha' && action === undefined && register === 'cost-center-mappings') {
      return method === 'POST' ? [mappingSpreadsheet, register] : null;
    }
    if (!ID.test(segment)) return [notFound];
    if (action === 'situacao') return method === 'PUT' ? [setActive, register, segment] : null;
    if (action === 'historico') return read ? [history, register, segment] : null;
    return read ? [detail, register, segment] : method === 'PUT' ? [update, register, segment] : null;
  }

  async function notFound() {
    throw new NotFoundError();
  }

  return async function hrRegisterRoutes(request, response, next) {
    const match = route(response.locals.path, request.method);
    if (!match) {
      next();
      return;
    }

    const identity = response.locals.identity;
    if (!identity) {
      sendJson(response, 401, { error: 'Sessão expirada ou inexistente. Faça login.' });
      return;
    }

    const [handler, register, id] = match;
    try {
      await handler(request, response, identity, register, id);
    } catch (error) {
      handleError(error, response);
    }
  };
}
