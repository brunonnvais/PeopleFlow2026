// b8 (D55; P-107) — API de "Empresas do grupo": código da empresa × raiz do CNPJ × nome (liga o XML do eSocial ao cadastro).
// - GET /api/empresas                                     lista e versão
// - PUT /api/empresas { codigo, cnpjRaiz, nome, versao }  inclui ou altera (vira pedido; o RH aprova) → 202
// Nenhuma regra aqui: permissões, validação e a fila ficam no núcleo.
import express from 'express';
import { AccessDeniedError, ConcurrencyError, ValidationError } from '../core/shared/errors.js';
import { sendApprovalOutcome } from './approval-responses.js';
import { sendCsv } from './csv-response.js';
import { ExportTooLargeError } from '../core/grid/grid.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ limit: '10kb', strict: true, type: 'application/json' });

class UnsupportedMediaError extends Error {}

const toApiColumn = (column) => ({
  chave: column.key,
  rotulo: column.label,
  tipo: 'texto',
  classificavel: column.sortable,
  filtro: column.filter,
  pesquisavel: column.searchable,
  principal: column.principal,
  semQuebra: column.nowrap,
});

/** @param {{ companyService: object, authorizer: object, logger?: object }} deps */
export function createCompanyRoutes({ companyService, authorizer, logger = { info() {}, error() {} } }) {
  function handleError(error, response) {
    if (sendApprovalOutcome(error, response)) return;
    if (error instanceof ExportTooLargeError) {
      sendJson(response, 413, { error: error.message });
    } else if (error instanceof UnsupportedMediaError) {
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

  const searchParams = (request) => new URL(request.originalUrl, 'http://localhost').searchParams;

  /** Lista no contrato do grid padrão (F38), com a versão e "pode editar" para o formulário. */
  async function list(request, response, identity) {
    const result = await companyService.grid(identity, searchParams(request));
    sendJson(response, 200, {
      colunas: result.columns.map(toApiColumn),
      // as chaves das colunas (para a lista padrão) e cnpjRaiz (para quem lê a API pelo nome do campo)
      itens: result.rows.map((row) => ({ ...row, cnpjRaiz: row.cnpjraiz })),
      pagina: result.page,
      tamanho: result.pageSize,
      total: result.total,
      ordem: { coluna: result.sort.key, direcao: result.sort.direction },
      podeExportar: true,
      versao: result.version,
      podeEditar: result.canEdit,
    });
  }

  async function exportCsv(request, response, identity) {
    await sendCsv(response, await companyService.exportCsv(identity, searchParams(request)), {
      logger,
      identity,
      list: 'empresas-do-grupo',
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
    const path = response.locals.path;
    const read = request.method === 'GET' || request.method === 'HEAD';
    const isCsv = path === '/api/empresas.csv' && read;
    if (!isCsv && (path !== '/api/empresas' || (!read && request.method !== 'PUT'))) {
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
      await (isCsv ? exportCsv : read ? list : save)(request, response, identity);
    } catch (error) {
      handleError(error, response);
    }
  };
}
