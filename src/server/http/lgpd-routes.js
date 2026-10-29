// b7 — API do registro LGPD (D56; C9; P-103 a P-106) e da trilha de acesso a dado restrito (Seção 11; P-105).
// - GET /api/lgpd                                registro: encarregado, IA da carga, tratamentos, base legal, retenção
// - PUT /api/lgpd/tratamentos/:chave { basesLegais: string[], retencao?: string, versao }   → 202 (vai para a fila)
// - PUT /api/lgpd/retencao { dias, versao }      retenção das linhas das prévias e cargas (P-104 provisório) → 202
// - GET /api/lgpd/acessos?(parâmetros do grid F38)   quem viu CPF sem máscara ou salário
// - GET /api/lgpd/acessos.csv                    exportação (F-07)
// Nenhuma regra aqui: permissões, validação e a fila ficam no núcleo.
import express from 'express';
import { AccessDeniedError, ConcurrencyError, NotFoundError, ValidationError } from '../core/shared/errors.js';
import { ExportTooLargeError } from '../core/grid/grid.js';
import { sendApprovalOutcome } from './approval-responses.js';
import { sendCsv } from './csv-response.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ inflate: false, limit: '10kb', strict: true, type: 'application/json' });
const KEY_PATTERN = /^[a-z-]{1,40}$/;
const FIELDS = Object.freeze({ legalBases: 'basesLegais' });

class UnsupportedMediaError extends Error {}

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

const toApiPending = (pending) =>
  pending ? { aprovacao: pending.requestId, pedidoEm: pending.requestedAt, pedidoPor: pending.requestedByLogin } : null;

const toApiRegistry = (view) => ({
  encarregado: view.settings.officer,
  ia: { ferramenta: view.settings.aiTool, responsavel: view.settings.aiResponsible },
  retencao: {
    dias: view.settings.importRetentionDays,
    provisoria: !view.settings.retentionConfirmedAt,
    confirmadaPor: view.settings.retentionConfirmedBy,
    confirmadaEm: view.settings.retentionConfirmedAt,
    versao: view.settings.version,
    pendente: toApiPending(view.settings.pending),
  },
  basesLegais: view.legalBases.map((base) => ({ codigo: base.code, rotulo: base.label })),
  tratamentos: view.treatments.map((item) => ({
    chave: item.key,
    nome: item.label,
    dados: item.data,
    finalidade: item.purpose,
    origem: item.origin,
    basesLegais: item.legalBases,
    retencao: item.retention,
    confirmadoPor: item.confirmedBy,
    confirmadoEm: item.confirmedAt,
    versao: item.version,
    pendente: toApiPending(item.pending),
  })),
  prontoParaDadosReais: view.readiness.ready,
  falta: view.readiness.missing,
  // 1.1-F2 (AA-15): a origem "Relatório do Alterdata convertido por IA" exige também o tratamento "Carga inicial por IA"
  cargaIaLiberada: view.aiLoadReadiness?.ready === true,
  faltaCargaIa: view.aiLoadReadiness?.missing ?? [],
  podeEditar: view.canEdit,
});

/** @param {{ lgpdService: object, accessList: object, authorizer: object, logger: object }} deps */
export function createLgpdRoutes({ lgpdService, accessList, authorizer, logger }) {
  function handleError(error, response) {
    if (sendApprovalOutcome(error, response)) return;
    if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: 'Envie os dados em JSON.' });
    } else if (error instanceof ExportTooLargeError) {
      sendJson(response, 413, { error: error.message, total: error.details.total, limite: error.details.limit });
    } else if (error instanceof ValidationError) {
      const field = FIELDS[error.details.field] ?? error.details.field ?? null;
      sendJson(response, 400, {
        error: error.message,
        campo: field,
        codigo: error.code,
        erros: [{ campo: field, mensagem: error.message }],
      });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else if (error instanceof NotFoundError) {
      sendJson(response, 404, { error: 'Tratamento não encontrado.' });
    } else if (error instanceof ConcurrencyError) {
      sendJson(response, 409, { error: 'O registro mudou desde que você abriu. Recarregue a página.', codigo: 'conflito' });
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

  async function registry(_request, response, identity) {
    sendJson(response, 200, toApiRegistry(await lgpdService.view(identity)));
  }

  async function treatment(request, response, identity, key) {
    const body = await readBody(request, response);
    const result = await lgpdService.updateTreatment(
      identity,
      key,
      { legalBases: body.basesLegais, retention: body.retencao },
      body.versao,
      response.locals.correlationId,
    );
    sendJson(response, 200, { semMudanca: result?.unchanged === true });
  }

  async function retention(request, response, identity) {
    const body = await readBody(request, response);
    const result = await lgpdService.updateRetention(
      identity,
      { importRetentionDays: body.dias },
      body.versao,
      response.locals.correlationId,
    );
    sendJson(response, 200, { semMudanca: result?.unchanged === true });
  }

  async function accesses(request, response, identity) {
    const result = await accessList.list(identity, searchParams(request));
    sendJson(response, 200, {
      colunas: result.columns.map(toApiColumn),
      itens: result.rows,
      pagina: result.page,
      tamanho: result.pageSize,
      total: result.total,
      ordem: { coluna: result.sort.key, direcao: result.sort.direction },
      podeExportar: true, // quem vê a trilha (LGPD × ver) baixa a planilha dela
    });
  }

  async function accessesCsv(request, response, identity) {
    await sendCsv(response, await accessList.exportCsv(identity, searchParams(request)), { logger, identity, list: 'lgpd-acessos' });
  }

  /** [handler, chave, módulo, ação] — permissão conferida antes de ler o corpo. */
  function match(method, path) {
    const read = method === 'GET' || method === 'HEAD';
    if (path === '/api/lgpd') return read ? [registry, null, 'lgpd', 'view'] : null;
    if (path === '/api/lgpd/retencao') return method === 'PUT' ? [retention, null, 'lgpd', 'edit'] : null;
    if (path === '/api/lgpd/acessos') return read ? [accesses, null, 'lgpd', 'view'] : null;
    if (path === '/api/lgpd/acessos.csv') return read ? [accessesCsv, null, 'lgpd', 'view'] : null;
    const parts = path.split('/'); // ['', 'api', 'lgpd', 'tratamentos', chave]
    if (parts.length === 5 && parts[3] === 'tratamentos' && KEY_PATTERN.test(parts[4]) && method === 'PUT') {
      return [treatment, parts[4], 'lgpd', 'edit'];
    }

    return null;
  }

  return async function lgpdRoutes(request, response, next) {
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
      const [handler, key, module, action] = route;
      await authorizer.ensure(identity, module, action);
      await handler(request, response, identity, key);
    } catch (error) {
      handleError(error, response);
    }
  };
}
