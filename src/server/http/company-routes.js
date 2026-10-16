// b8 (D55; P-107) — API de "Empresas do grupo": código da empresa × raiz do CNPJ × nome (liga o XML do eSocial ao cadastro).
// - GET /api/empresas                                     lista e versão
// - PUT /api/empresas { codigo, cnpjRaiz, nome, versao }  inclui ou altera (vira pedido; o RH aprova) → 202
// Nenhuma regra aqui: permissões, validação e a fila ficam no núcleo.
import express from 'express';
import { AccessDeniedError, ConcurrencyError, ValidationError } from '../core/shared/errors.js';
import { sendApprovalOutcome } from './approval-responses.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ limit: '10kb', strict: true, type: 'application/json' });

class UnsupportedMediaError extends Error {}

/** @param {{ companyService: object, authorizer: object }} deps */
export function createCompanyRoutes({ companyService, authorizer }) {
  function handleError(error, response) {
    if (sendApprovalOutcome(error, response)) return;
    if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: 'Envie os dados em JSON.' });
    } else if (error instanceof ValidationError) {
      const erros = (error.details.errors ?? [{ field: error.details.field, message: error.message }]).map((item) => ({
        campo: item.field ?? null,
        mensagem: item.message,
      }));
      sendJson(response, 400, { error: error.message, campo: error.details.field ?? null, codigo: error.code, erros });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else if (error instanceof ConcurrencyError) {
      sendJson(response, 409, { error: 'A lista mudou desde que você abriu. Recarregue a página.', codigo: 'conflito' });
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

  async function list(_request, response, identity) {
    const result = await companyService.list(identity);
    sendJson(response, 200, {
      itens: result.companies.map((company) => ({ codigo: company.code, cnpjRaiz: company.cnpjRoot, nome: company.name })),
      versao: result.version,
      podeEditar: result.canEdit,
    });
  }

  async function save(request, response, identity) {
    const body = await readBody(request, response);
    const result = await companyService.save(
      identity,
      { code: body.codigo, cnpjRoot: body.cnpjRaiz, name: body.nome },
      body.versao,
      response.locals.correlationId,
    );
    sendJson(response, 200, { semMudanca: result?.unchanged === true });
  }

  return async function companyRoutes(request, response, next) {
    if (response.locals.path !== '/api/empresas') {
      next();
      return;
    }

    const read = request.method === 'GET' || request.method === 'HEAD';
    if (!read && request.method !== 'PUT') {
      next();
      return;
    }

    const identity = response.locals.identity;
    if (!identity) {
      sendJson(response, 401, { error: 'Sessão expirada ou inexistente. Faça login.' });
      return;
    }

    try {
      await authorizer.ensure(identity, 'companies', read ? 'view' : 'edit');
      await (read ? list : save)(request, response, identity);
    } catch (error) {
      handleError(error, response);
    }
  };
}
