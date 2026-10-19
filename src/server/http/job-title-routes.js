// 1.1-F8 (02) — API de Cargos e salários. Nenhuma regra aqui: permissões, salário restrito, fila e trilha ficam no núcleo.
// - GET  /api/cargos                                lista no grid padrão (F38); a coluna do salário só com "Salário × ver"
// - GET  /api/cargos.csv                            exportação (F-07)
// - POST /api/cargos { departamento, cargo, nivel, salario?, mediaMercado }   incluir → 202 (outra pessoa do RH aprova)
// - GET  /api/cargos/<id>                           detalhe (o salário só vem para quem vê salário)
// - PUT  /api/cargos/<id> { ..., versao }           alterar → 202
// - PUT  /api/cargos/<id>/situacao { ativo, versao } inativar/reativar → 202
// - GET  /api/cargos/<id>/historico?pagina=N        histórico do cargo (F37)
import express from 'express';
import { AccessDeniedError, ConcurrencyError, NotFoundError, ValidationError } from '../core/shared/errors.js';
import { ExportTooLargeError } from '../core/grid/grid.js';
import { JOB_LEVELS } from '../core/job-titles/job-title-definitions.js';
import { JOB_TITLE_GRID } from '../core/job-titles/job-title-service.js';
import { sendApprovalOutcome } from './approval-responses.js';
import { sendCsv } from './csv-response.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ limit: '10kb', strict: true, type: 'application/json' });
const ID = /^[A-Za-z0-9-]{1,64}$/;
const FORM_FIELDS = ['departamento', 'cargo', 'nivel', 'salario', 'mediaMercado'];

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
  moeda: column.money,
  ...(column.options ? { opcoes: column.options.map((option) => ({ valor: option.value, rotulo: option.label })) } : {}),
});

/** Só os campos do formulário (o que não veio não muda; o salário ausente fica como estava). */
const formInput = (body) =>
  Object.fromEntries(FORM_FIELDS.filter((field) => body[field] !== undefined).map((field) => [field, body[field]]));

/** @param {{ jobTitleService: object, logger?: object }} deps */
export function createJobTitleRoutes({ jobTitleService, logger = { info() {}, error() {} } }) {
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
    } else if (error instanceof NotFoundError) {
      sendJson(response, 404, { error: error.message });
    } else if (error instanceof ConcurrencyError) {
      sendJson(response, 409, { error: 'O cargo foi alterado por outra pessoa. Recarregue a página.', codigo: 'conflito' });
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

  async function list(request, response, identity) {
    const result = await jobTitleService.grid(identity, searchParams(request), response.locals.correlationId);
    sendJson(response, 200, {
      colunas: result.columns.map(toApiColumn),
      itens: result.rows,
      pagina: result.page,
      tamanho: result.pageSize,
      total: result.total,
      ordem: { coluna: result.sort.key, direcao: result.sort.direction },
      podeExportar: result.canExport,
      podeEditar: result.canEdit,
      podeVerSalario: result.canSeeSalary,
    });
  }

  async function exportCsv(request, response, identity) {
    await sendCsv(response, await jobTitleService.exportCsv(identity, searchParams(request), response.locals.correlationId), {
      logger,
      identity,
      list: JOB_TITLE_GRID.id,
    });
  }

  async function create(request, response, identity) {
    const body = await readBody(request, response);
    const result = await jobTitleService.save(identity, { input: formInput(body) }, response.locals.correlationId);
    sendJson(response, 200, { semMudanca: result?.unchanged === true, id: result?.id ?? null });
  }

  async function detail(_request, response, identity, id) {
    const item = await jobTitleService.detail(identity, id, response.locals.correlationId);
    sendJson(response, 200, {
      id: item.id,
      versao: item.version,
      ativo: item.active,
      departamento: item.department,
      cargo: item.name,
      nivel: item.level,
      ...(item.canSeeSalary ? { salario: item.salary } : {}),
      temSalario: item.hasSalary,
      mediaMercado: item.marketAverage,
      niveis: JOB_LEVELS,
      podeEditar: item.canEdit,
      podeVerSalario: item.canSeeSalary,
      podeVerHistorico: item.canSeeHistory,
    });
  }

  async function update(request, response, identity, id) {
    const body = await readBody(request, response);
    const result = await jobTitleService.save(
      identity,
      { id, input: formInput(body), expectedVersion: body.versao },
      response.locals.correlationId,
    );
    sendJson(response, 200, { semMudanca: result?.unchanged === true, id });
  }

  async function setActive(request, response, identity, id) {
    const body = await readBody(request, response);
    const result = await jobTitleService.setActive(identity, id, body.ativo, body.versao, response.locals.correlationId);
    sendJson(response, 200, { semMudanca: result?.unchanged === true, id });
  }

  async function history(request, response, identity, id) {
    const page = Number(searchParams(request).get('pagina') ?? '1');
    sendJson(response, 200, await jobTitleService.history(identity, id, page, response.locals.correlationId));
  }

  async function notFound() {
    throw new NotFoundError();
  }

  /** [handler, id] da rota, ou null. */
  function route(path, method) {
    const read = method === 'GET' || method === 'HEAD';
    if (path === '/api/cargos') return read ? [list] : method === 'POST' ? [create] : null;
    if (path === '/api/cargos.csv') return read ? [exportCsv] : null;
    const match = /^\/api\/cargos\/([^/]+)(?:\/(situacao|historico))?$/.exec(path);
    if (!match) return null;
    const [, id, action] = match;
    if (!ID.test(id)) return [notFound];
    if (action === 'situacao') return method === 'PUT' ? [setActive, id] : null;
    if (action === 'historico') return read ? [history, id] : null;
    return read ? [detail, id] : method === 'PUT' ? [update, id] : null;
  }

  return async function jobTitleRoutes(request, response, next) {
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

    const [handler, id] = match;
    try {
      await handler(request, response, identity, id);
    } catch (error) {
      handleError(error, response);
    }
  };
}
