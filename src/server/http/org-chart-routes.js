// 1.1-D (01) — API do organograma:
// - GET /api/organograma?quadro=ocupadas|aprovado       árvore, corte em vigor e o que a identidade pode fazer (1.1-C1: filtro)
// - PUT /api/organograma/nivel-corte { valor, versao } o RH pede outro nível de corte (vira pedido; outro RH aprova) → 202
// Nenhuma regra aqui: permissões, montagem da árvore e a fila ficam no núcleo.
import express from 'express';
import { AccessDeniedError, ConcurrencyError, NotFoundError, ValidationError } from '../core/shared/errors.js';
import { sendApprovalOutcome } from './approval-responses.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ inflate: false, limit: '2kb', strict: true, type: 'application/json' });

class UnsupportedMediaError extends Error {}

/** @param {{ orgChartService: object, logger?: object }} deps */
export function createOrgChartRoutes({ orgChartService, logger = { info() {}, error() {} } }) {
  function handleError(error, response) {
    if (sendApprovalOutcome(error, response)) return;
    if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: 'Envie os dados em JSON.' });
    } else if (error instanceof ValidationError) {
      sendJson(response, 400, { error: error.message, campo: error.details.field ?? null, codigo: error.code });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else if (error instanceof NotFoundError) {
      sendJson(response, 404, { error: 'Não encontrado.' });
    } else if (error instanceof ConcurrencyError) {
      sendJson(response, 409, { error: 'O nível de corte mudou desde que você abriu. Recarregue a página.', codigo: 'conflito' });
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

  async function tree(request, response, identity) {
    const view = new URL(request.originalUrl, 'http://localhost').searchParams.get('quadro') ?? undefined;
    const result = await orgChartService.tree(identity, { view });
    sendJson(response, 200, {
      configurado: result.configured,
      fonte: result.source,
      foraDoQuadro: result.outside, // P-78
      quadro: result.view, // 1.1-C1
      quadroFicticio: result.fictitiousQuadro, // Q-T6
      nivelCorte: result.cut,
      versaoCorte: result.cutVersion,
      podeAlterarCorte: result.canChangeCut,
      podeAbrir: result.canOpen,
      pendenteCorte: result.pending
        ? {
            aprovacao: result.pending.requestId,
            pedidoEm: result.pending.requestedAt,
            pedidoPor: result.pending.requestedByLogin,
            valor: result.pending.requestedValue,
          }
        : null,
      niveis: result.levels.map((item) => ({ nivel: item.level, rotulo: item.label })),
      raizes: result.roots,
    });
  }

  async function changeCut(request, response, identity) {
    const body = await readBody(request, response);
    await orgChartService.changeCut(identity, body.valor, body.versao, response.locals.correlationId);
    logger.info('Nível de corte do organograma sem mudança.', { userId: identity.userId, correlationId: response.locals.correlationId });
    sendJson(response, 200, { semMudanca: true });
  }

  return async function orgChartRoutes(request, response, next) {
    const path = response.locals.path;
    const read = request.method === 'GET' || request.method === 'HEAD';
    const handler =
      path === '/api/organograma' && read ? tree : path === '/api/organograma/nivel-corte' && request.method === 'PUT' ? changeCut : null;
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
      handleError(error, response);
    }
  };
}
