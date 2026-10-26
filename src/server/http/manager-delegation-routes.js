// 1.1-C4 parte 3 (47; 6.5 PC1; 6.9 A5) — API das procurações de gestor. Nenhuma regra aqui: permissão, validação e a fila
// ficam no núcleo.
// - GET  /api/procuracoes                                   procurações que esta pessoa vê, grid padrão (F38)
// - GET  /api/procuracoes.csv                               exportação (CSV)
// - GET  /api/procuracoes/opcoes                            gestores que a pessoa pode escolher e os usuários ativos
// - POST /api/procuracoes { gestor, procurador, inicio, fim }   pede (vira pedido; o RH aprova) → 202
// - GET  /api/procuracoes/:id                               uma procuração, com o pedido pendente
// - POST /api/procuracoes/:id/encerrar { versao }           pede o encerramento antecipado (vira pedido; o RH aprova) → 202
import express from 'express';
import { AccessDeniedError, ConcurrencyError, NotFoundError, ValidationError } from '../core/shared/errors.js';
import { ExportTooLargeError } from '../core/grid/grid.js';
import { DELEGATION_STATUS, formatYmd } from '../core/approvals/manager-delegation-service.js';
import { sendApprovalOutcome } from './approval-responses.js';
import { sendCsv } from './csv-response.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ inflate: false, limit: '2kb', strict: true, type: 'application/json' });
const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

class UnsupportedMediaError extends Error {}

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

/** @param {{ delegationService: object, logger?: object }} deps */
export function createManagerDelegationRoutes({ delegationService, logger = { info() {} } }) {
  const service = delegationService;

  function handleError(error, response) {
    if (sendApprovalOutcome(error, response)) return;
    if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: 'Envie os dados em JSON.' });
    } else if (error instanceof ExportTooLargeError) {
      sendJson(response, 413, { error: error.message });
    } else if (error instanceof ValidationError) {
      const erros = (error.details.errors ?? [{ field: error.details.field, message: error.message }]).map((item) => ({
        campo: item.field ?? null,
        mensagem: item.message,
      }));
      sendJson(response, 400, { error: error.message, campo: error.details.field ?? null, codigo: error.code, erros });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else if (error instanceof NotFoundError) {
      sendJson(response, 404, { error: 'Procuração não encontrada.' });
    } else if (error instanceof ConcurrencyError) {
      sendJson(response, 409, { error: 'A procuração mudou desde que você abriu. Recarregue a página.', codigo: 'conflito' });
    } else {
      throw error;
    }
  }

  async function readBody(request, response, allowed) {
    if (!request.is('application/json')) throw new UnsupportedMediaError();
    try {
      await new Promise((resolve, reject) => parseJsonBody(request, response, (error) => (error ? reject(error) : resolve())));
    } catch {
      throw new ValidationError('invalid-body', 'Requisição inválida.');
    }

    const body = request.body;
    if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new ValidationError('invalid-body', 'Requisição inválida.');
    for (const key of Object.keys(body)) {
      if (!allowed.includes(key)) throw new ValidationError('unknown-field', 'Campo inválido.', { field: key });
    }

    return body;
  }

  const gridParams = (request) => new URL(request.originalUrl, 'http://localhost').searchParams;

  async function list(request, response, identity) {
    const result = await service.listGrid(identity, gridParams(request));
    sendJson(response, 200, {
      colunas: result.columns.map(toApiColumn),
      itens: result.rows,
      pagina: result.page,
      tamanho: result.pageSize,
      total: result.total,
      ordem: { coluna: result.sort.key, direcao: result.sort.direction },
      podeExportar: result.canExport,
      podePedir: result.canCreate,
    });
  }

  async function exportCsv(request, response, identity) {
    await sendCsv(response, await service.exportCsv(identity, gridParams(request)), { logger, identity, list: 'procuracoes' });
  }

  async function options(_request, response, identity) {
    const result = await service.options(identity);
    sendJson(response, 200, {
      gestores: result.managers.map(({ userId, login }) => ({ usuario: userId, login })),
      procuradores: result.delegates.map(({ userId, login }) => ({ usuario: userId, login })),
      hoje: result.today,
    });
  }

  async function create(request, response, identity) {
    const body = await readBody(request, response, ['gestor', 'procurador', 'inicio', 'fim']);
    await service.create(
      identity,
      { managerUserId: body.gestor, delegateUserId: body.procurador, startDate: body.inicio, endDate: body.fim },
      response.locals.correlationId,
    );
    sendJson(response, 200, { semMudanca: true });
  }

  async function detail(_request, response, identity, id) {
    const { delegation, status, pending, canEnd } = await service.get(identity, id);
    sendJson(response, 200, {
      id: delegation.id,
      gestor: delegation.managerLogin,
      procurador: delegation.delegateLogin,
      inicio: formatYmd(delegation.startDate),
      fim: formatYmd(delegation.endDate),
      situacao: status,
      situacaoRotulo: DELEGATION_STATUS[status],
      encerradaAntes: delegation.endedEarly === true,
      pedidaPor: delegation.requestedByLogin ?? null,
      aprovacao: delegation.approvedRequestId ?? null,
      pendente: pending ? { aprovacao: pending.requestId, pedidoEm: pending.requestedAt, pedidoPor: pending.requestedByLogin } : null,
      podeEncerrar: canEnd,
      versao: delegation.version,
    });
  }

  async function end(request, response, identity, id) {
    const body = await readBody(request, response, ['versao']);
    if (!Number.isInteger(body.versao) || body.versao < 1) {
      throw new ValidationError('invalid-version', 'Versão ausente ou inválida. Recarregue e tente novamente.', { field: 'versao' });
    }

    await service.end(identity, id, body.versao, response.locals.correlationId);
    sendJson(response, 200, { semMudanca: true });
  }

  function match(method, path) {
    const read = method === 'GET' || method === 'HEAD';
    if (path === '/api/procuracoes') return read ? [list] : method === 'POST' ? [create] : null;
    if (path === '/api/procuracoes.csv') return read ? [exportCsv] : null;
    if (path === '/api/procuracoes/opcoes') return read ? [options] : null;
    const item = /^\/api\/procuracoes\/([^/]+)(\/encerrar)?$/.exec(path);
    if (item && ID_PATTERN.test(item[1])) {
      if (item[2]) return method === 'POST' ? [end, item[1]] : null;
      return read ? [detail, item[1]] : null;
    }

    return null;
  }

  return async function managerDelegationRoutes(request, response, next) {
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
      const [handler, id] = route;
      await handler(request, response, identity, id);
    } catch (error) {
      handleError(error, response);
    }
  };
}
