// 1.1-C4 parte 4 (9.1) — API da matriz de aprovadores. Nenhuma regra aqui: permissão, validação, qual linha vale e a fila
// ficam no núcleo.
// - GET  /api/matriz-aprovadores                         linhas da matriz e o padrão do sistema de cada processo (grid F38)
// - GET  /api/matriz-aprovadores.csv                     exportação (CSV)
// - GET  /api/matriz-aprovadores/opcoes                  processos (aprovadores e padrão), centros de custo, Locais e Atividades
// - POST /api/matriz-aprovadores { processo, centroCusto?, local?, atividade?, etapas, versao }   define/troca → 202
// - GET  /api/matriz-aprovadores/:id                     uma linha (ou "padrao-<processo>"), com o pedido pendente
// - POST /api/matriz-aprovadores/:id/padrao { versao }   volta ao padrão do sistema → 202
// - POST /api/dev/escalonar                              só desenvolvimento/teste: escalona as etapas atuais como se o prazo
//                                                        tivesse vencido (Ferramentas de teste; ADMIN)
import express from 'express';
import { AccessDeniedError, ConcurrencyError, NotFoundError, ValidationError } from '../core/shared/errors.js';
import { ExportTooLargeError } from '../core/grid/grid.js';
import { MATRIX_APPROVERS, MATRIX_PROCESSES } from '../core/approvals/approval-matrix-service.js';
import { sendApprovalOutcome } from './approval-responses.js';
import { sendCsv } from './csv-response.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ inflate: false, limit: '4kb', strict: true, type: 'application/json' });
const ID_PATTERN = /^[A-Za-z0-9-]{1,80}$/;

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

/** @param {{ matrixService: object, authorizer: object, logger?: object, devEscalation?: (() => Promise<{ escalated: number }>)|null }} deps */
export function createApprovalMatrixRoutes({ matrixService, authorizer, logger = { info() {} }, devEscalation = null }) {
  const service = matrixService;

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
      sendJson(response, 404, { error: 'Linha da matriz não encontrada.' });
    } else if (error instanceof ConcurrencyError) {
      sendJson(response, 409, { error: 'A matriz mudou desde que você abriu. Recarregue a página.', codigo: 'conflito' });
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

  const readVersion = (body) => {
    if (!Number.isInteger(body.versao) || body.versao < 0) {
      throw new ValidationError('invalid-version', 'Versão ausente ou inválida. Recarregue e tente novamente.', { field: 'versao' });
    }

    return body.versao;
  };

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
      podeEditar: result.canEdit,
    });
  }

  async function exportCsv(request, response, identity) {
    await sendCsv(response, await service.exportCsv(identity, gridParams(request)), { logger, identity, list: 'matriz-aprovadores' });
  }

  async function options(_request, response, identity) {
    const result = await service.options(identity);
    sendJson(response, 200, {
      processos: result.processes.map((item) => ({
        chave: item.key,
        rotulo: item.label,
        escopo: item.dimension === 'location-activity' ? 'local-atividade' : 'centro-custo',
        aprovadores: item.approvers.map(({ kind, label }) => ({ chave: kind, rotulo: label })),
        padrao: item.defaultSequence,
      })),
      centrosCusto: result.costCenters.map((item) => ({ codigo: item.code, rotulo: item.label })),
      locais: result.locations.map((item) => ({ codigo: item.code, nome: item.name })),
      atividades: result.activities.map((item) => ({ codigo: item.code, nome: item.name })),
    });
  }

  async function set(request, response, identity) {
    const body = await readBody(request, response, ['id', 'processo', 'centroCusto', 'local', 'atividade', 'etapas', 'versao']);
    await service.set(
      identity,
      {
        ...(typeof body.id === 'string' && body.id !== '' ? { id: body.id } : {}),
        process: body.processo,
        costCenter: body.centroCusto || null,
        locationCode: body.local || null,
        activityCode: body.atividade || null,
        steps: body.etapas,
      },
      readVersion(body),
      response.locals.correlationId,
    );
    sendJson(response, 200, { semMudanca: true });
  }

  async function detail(_request, response, identity, id) {
    const { row, stored, steps, pending, canEdit, afterRemove } = await service.get(identity, id);
    sendJson(response, 200, {
      id: row.id,
      processo: row.process,
      processoRotulo: MATRIX_PROCESSES[row.process].label,
      escopo: row.scope,
      centroCusto: stored?.costCenter ?? null,
      local: stored?.locationCode ?? null,
      atividade: stored?.activityCode ?? null,
      etapas: steps.map((kind) => ({ chave: kind, rotulo: MATRIX_APPROVERS[kind] })),
      sequencia: row.sequence,
      faixaValor: row.valueRange,
      origem: row.origin === 'matrix' ? 'matriz' : 'padrao',
      padraoDoSistema: MATRIX_PROCESSES[row.process].defaultSteps.map((kind) => MATRIX_APPROVERS[kind]).join(' → '),
      depoisDoPadrao: afterRemove, // QA M4 b: o que passa a valer se voltar ao padrão
      pendente: pending ? { aprovacao: pending.requestId, pedidoEm: pending.requestedAt, pedidoPor: pending.requestedByLogin } : null,
      podeEditar: canEdit && !pending,
      versao: row.version,
    });
  }

  /** QA M4 a: GET /api/matriz-aprovadores/vale?processo=&centroCusto=&local=&atividade= → o que vale hoje para o escopo. */
  async function applying(request, response, identity) {
    const params = gridParams(request);
    const text = await service.applying(identity, {
      process: params.get('processo'),
      costCenter: params.get('centroCusto'),
      locationCode: params.get('local'),
      activityCode: params.get('atividade'),
    });
    sendJson(response, 200, { valeHoje: text });
  }

  async function backToDefault(request, response, identity, id) {
    const body = await readBody(request, response, ['versao']);
    await service.remove(identity, id, readVersion(body), response.locals.correlationId);
    sendJson(response, 200, { semMudanca: true });
  }

  async function escalateNow(_request, response, identity) {
    await authorizer.ensure(identity, 'dev-tools', 'view');
    const { escalated } = await devEscalation();
    logger.info('Ferramentas de teste: escalonamento forçado.', { userId: identity.userId, escalated });
    sendJson(response, 200, { escalonados: escalated });
  }

  function match(method, path) {
    const read = method === 'GET' || method === 'HEAD';
    if (devEscalation && path === '/api/dev/escalonar') return method === 'POST' ? [escalateNow] : null;
    if (path === '/api/matriz-aprovadores') return read ? [list] : method === 'POST' ? [set] : null;
    if (path === '/api/matriz-aprovadores.csv') return read ? [exportCsv] : null;
    if (path === '/api/matriz-aprovadores/opcoes') return read ? [options] : null;
    if (path === '/api/matriz-aprovadores/vale') return read ? [applying] : null;
    const item = /^\/api\/matriz-aprovadores\/([^/]+)(\/padrao)?$/.exec(path);
    if (item && ID_PATTERN.test(item[1])) {
      if (item[2]) return method === 'POST' ? [backToDefault, item[1]] : null;
      return read ? [detail, item[1]] : null;
    }

    return null;
  }

  return async function approvalMatrixRoutes(request, response, next) {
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
