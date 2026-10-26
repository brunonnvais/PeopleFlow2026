// 1.1-C4.1 (F36) — API mínima da parametrização: o RH vê os parâmetros do catálogo e pede outro valor (vira pedido; outro
// RH aprova, P-94). Nasceu com o prazo da Central (X-3); vale para todo o catálogo.
// - GET /api/parametros                        parâmetros em vigor, pedido pendente de cada um e se esta pessoa pode pedir troca
// - PUT /api/parametros/:chave { valor, versao }  pede outro valor → 202 (200 "semMudanca" se for o mesmo)
// Nenhuma regra aqui: permissão, validação e a fila ficam no núcleo (parameter-service).
import express from 'express';
import { AccessDeniedError, ConcurrencyError, NotFoundError, ValidationError } from '../core/shared/errors.js';
import { sendApprovalOutcome } from './approval-responses.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ inflate: false, limit: '2kb', strict: true, type: 'application/json' });
const KEY_PATTERN = /^[a-z][a-z0-9.-]{1,80}$/;

class UnsupportedMediaError extends Error {}

/** @param {{ parameterService: object, catalog: object[], authorizer: object, pendingFor: Function, logger?: object }} deps */
export function createParameterRoutes({ parameterService, catalog, authorizer, pendingFor, logger = { info() {} } }) {
  const definitions = new Map(catalog.map((definition) => [definition.key, definition]));

  function handleError(error, response) {
    if (sendApprovalOutcome(error, response)) return;
    if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: 'Envie os dados em JSON.' });
    } else if (error instanceof ValidationError) {
      sendJson(response, 400, {
        error: error.message,
        campo: error.details.field ?? null,
        codigo: error.code,
        erros: [{ campo: error.details.field ?? null, mensagem: error.message }],
      });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else if (error instanceof NotFoundError) {
      sendJson(response, 404, { error: 'Parâmetro não encontrado.' });
    } else if (error instanceof ConcurrencyError) {
      sendJson(response, 409, { error: 'O parâmetro mudou desde que você abriu. Recarregue a página.', codigo: 'conflito' });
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
    for (const key of Object.keys(body)) {
      if (!['valor', 'versao'].includes(key)) throw new ValidationError('unknown-field', 'Campo inválido.', { field: key });
    }

    if (!Number.isInteger(body.versao) || body.versao < 0) {
      throw new ValidationError('invalid-version', 'Versão ausente ou inválida. Recarregue e tente novamente.', { field: 'versao' });
    }

    return body;
  }

  async function list(_request, response, identity) {
    const items = await parameterService.list(identity);
    const canEdit = await authorizer.can(identity, 'parameters', 'edit');
    sendJson(response, 200, {
      podeEditar: canEdit,
      itens: await Promise.all(
        items.map(async (item) => {
          const definition = definitions.get(item.key);
          const pending = await pendingFor(`parameter:${item.key}`);
          return {
            chave: item.key,
            rotulo: item.label,
            tipo: item.type,
            valor: item.value,
            ativo: item.active,
            versao: item.version,
            origem: definition.origin,
            minimo: definition.min ?? null,
            maximo: definition.max ?? null,
            pendente: pending ? { aprovacao: pending.id, pedidoPor: pending.requestedByLogin ?? null } : null,
          };
        }),
      ),
    });
  }

  async function change(request, response, identity, key) {
    const body = await readBody(request, response);
    await parameterService.update(identity, key, { value: body.valor }, body.versao, response.locals.correlationId);
    logger.info('Parâmetro sem mudança.', { userId: identity.userId, correlationId: response.locals.correlationId });
    sendJson(response, 200, { semMudanca: true });
  }

  return async function parameterRoutes(request, response, next) {
    const path = response.locals.path;
    const read = request.method === 'GET' || request.method === 'HEAD';
    const one = /^\/api\/parametros\/([^/]+)$/.exec(path);
    const route = path === '/api/parametros' && read ? [list] : one && request.method === 'PUT' ? [change, one[1]] : null;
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
      const [handler, key] = route;
      if (handler === change) {
        await authorizer.ensure(identity, 'parameters', 'edit'); // permissão primeiro (403 antes de 400/404)
        if (!KEY_PATTERN.test(key) || !definitions.has(key)) throw new NotFoundError();
      }

      await handler(request, response, identity, key);
    } catch (error) {
      handleError(error, response);
    }
  };
}
