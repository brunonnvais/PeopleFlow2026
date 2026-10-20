// 1.1-A9 (P-118, T-08) — API da aba "Pendências" (Central provisória):
// - GET /api/pendencias?pagina=&tamanho=&ordem=&direcao=&busca=&filtro.<coluna>=...   lista (F38)
// - GET /api/pendencias/exportar.csv                                                   exportação (F-07)
// Nenhuma regra aqui: permissão e cálculo ficam no núcleo (pending-items-service).
import { AccessDeniedError, ValidationError } from '../core/shared/errors.js';
import { ExportTooLargeError } from '../core/grid/grid.js';
import { sendCsv } from './csv-response.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));

const toApiColumn = (column) => ({
  chave: column.key,
  rotulo: column.label,
  tipo: { text: 'texto', date: 'data', list: 'lista' }[column.type],
  classificavel: column.sortable,
  filtro: column.filter,
  pesquisavel: column.searchable,
  principal: column.principal,
  ...(column.nowrap ? { semQuebra: true } : {}),
  ...(column.options ? { opcoes: column.options.map((option) => ({ valor: option.value, rotulo: option.label })) } : {}),
});

/** @param {{ pendingService: object, logger?: object }} deps */
export function createPendingRoutes({ pendingService, logger = { info() {}, error() {} } }) {
  const searchParams = (request) => new URL(request.originalUrl, 'http://localhost').searchParams;

  async function list(request, response, identity) {
    const result = await pendingService.grid(identity, searchParams(request));
    sendJson(response, 200, {
      colunas: result.columns.map(toApiColumn),
      itens: result.rows,
      pagina: result.page,
      tamanho: result.pageSize,
      total: result.total,
      ordem: { coluna: result.sort.key, direcao: result.sort.direction },
      podeExportar: result.canExport,
    });
  }

  async function exportCsv(request, response, identity) {
    await sendCsv(response, await pendingService.exportCsv(identity, searchParams(request)), { logger, identity, list: 'pendencias' });
  }

  return async function pendingRoutes(request, response, next) {
    const path = response.locals.path;
    const read = request.method === 'GET' || request.method === 'HEAD';
    const handler = !read ? null : path === '/api/pendencias' ? list : path === '/api/pendencias/exportar.csv' ? exportCsv : null;
    if (!handler) {
      next();
      return;
    }

    const identity = response.locals.identity;
    if (!identity) {
      sendJson(response, 401, { error: 'Sessão expirada ou inexistente. Faça login.' });
      return;
    }

    try {
      await handler(request, response, identity);
    } catch (error) {
      if (error instanceof AccessDeniedError) sendJson(response, 403, { error: error.message });
      else if (error instanceof ValidationError) sendJson(response, 400, { error: error.message, campo: error.details.field ?? null });
      else if (error instanceof ExportTooLargeError) sendJson(response, 413, { error: error.message });
      else throw error;
    }
  };
}
