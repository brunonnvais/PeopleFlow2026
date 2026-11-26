// 1.1-D (01) — API do organograma:
// - GET /api/organograma?quadro=ocupadas|aprovado       árvore, corte em vigor e o que a identidade pode fazer (1.1-C1: filtro)
// - PUT /api/organograma/nivel-corte { valor, versao } o RH pede outro nível de corte (vira pedido; outro RH aprova) → 202
// Organograma provisório (Tadeu, 26/11):
// - GET /api/organograma/provisorio                     o documento em vigor (se o provisório vale), a versão e as ações
// - PUT /api/organograma/provisorio { documento, versao }  o ADMIN carrega uma versão (vira pedido; a Diretoria aprova) → 202
// - PUT /api/organograma/fonte { fonte, versao }        provisório ↔ automático (vira pedido; a Diretoria aprova) → 202
// Nenhuma regra aqui: permissões, montagem da árvore e a fila ficam no núcleo.
import express from 'express';
import { AccessDeniedError, ConcurrencyError, NotFoundError, ValidationError } from '../core/shared/errors.js';
import { sendApprovalOutcome } from './approval-responses.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ inflate: false, limit: '2kb', strict: true, type: 'application/json' });
/** O documento do provisório: até 500 áreas (cabe com folga em 512 KB). */
const parseDocumentBody = express.json({ inflate: false, limit: '512kb', strict: true, type: 'application/json' });

class UnsupportedMediaError extends Error {}

/** @param {{ orgChartService: object, logger?: object }} deps */
export function createOrgChartRoutes({ orgChartService, provisionalService = null, logger = { info() {}, error() {} } }) {
  function handleError(error, response) {
    if (sendApprovalOutcome(error, response)) return;
    if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: 'Envie os dados em JSON.' });
    } else if (error instanceof ValidationError) {
      sendJson(response, 400, {
        error: error.message,
        campo: error.details.field ?? null,
        codigo: error.code,
        ...(error.details.problems ? { problemas: error.details.problems } : {}),
      });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else if (error instanceof NotFoundError) {
      sendJson(response, 404, { error: 'Não encontrado.' });
    } else if (error instanceof ConcurrencyError) {
      sendJson(response, 409, { error: 'O organograma mudou desde que você abriu. Recarregue a página.', codigo: 'conflito' });
    } else {
      throw error;
    }
  }

  async function readBody(request, response, parser = parseJsonBody) {
    if (!request.is('application/json')) throw new UnsupportedMediaError();
    try {
      await new Promise((resolve, reject) => parser(request, response, (error) => (error ? reject(error) : resolve())));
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

  async function provisional(request, response, identity) {
    const view = await provisionalService.view(identity);
    sendJson(response, 200, {
      fonteEmVigor: view.effective,
      fonteEscolhida: view.chosen,
      carregado: view.loaded,
      versao: view.version,
      versaoRotulo: view.versionLabel,
      aplicadoEm: view.appliedAt,
      documento: view.document,
      podeEditar: view.canEdit,
      automaticoDisponivel: view.automaticAvailable,
      pendente: view.pending
        ? {
            aprovacao: view.pending.requestId,
            pedidoEm: view.pending.requestedAt,
            pedidoPor: view.pending.requestedByLogin,
            rotulo: view.pending.label,
          }
        : null,
    });
  }

  async function loadProvisional(request, response, identity) {
    const body = await readBody(request, response, parseDocumentBody);
    await provisionalService.load(identity, body.documento, body.versao, response.locals.correlationId);
    sendJson(response, 200, { semMudanca: true });
  }

  async function setSource(request, response, identity) {
    const body = await readBody(request, response);
    await provisionalService.setSource(identity, body.fonte, body.versao, response.locals.correlationId);
    sendJson(response, 200, { semMudanca: true });
  }

  /** [handler] pelo caminho e o método; as rotas do provisório só existem com o serviço. */
  function match(path, method) {
    const read = method === 'GET' || method === 'HEAD';
    if (path === '/api/organograma') return read ? tree : null;
    if (path === '/api/organograma/nivel-corte') return method === 'PUT' ? changeCut : null;
    if (!provisionalService) return null;
    if (path === '/api/organograma/provisorio') return read ? provisional : method === 'PUT' ? loadProvisional : null;
    if (path === '/api/organograma/fonte') return method === 'PUT' ? setSource : null;
    return null;
  }

  return async function orgChartRoutes(request, response, next) {
    const path = response.locals.path;
    const handler = match(path, request.method);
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
