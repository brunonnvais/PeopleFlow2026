// 1.1-A (03; 7.1; R-05) — API dos centros de custo (cópia somente leitura do ERP). Nenhuma regra aqui: permissão, grid e
// sincronização ficam no núcleo.
// - GET  /api/centros-de-custo                          cópia (só ativos), grid padrão (F38)
// - GET  /api/centros-de-custo.csv                      exportação (CSV)
// - GET  /api/centros-de-custo/sincronizacoes           registro das sincronizações (7.1; ADMIN)
// - POST /api/centros-de-custo/sincronizacoes { tipo }  "Sincronizar agora": "alterados" ou "completa" (ADMIN)
// - GET  /api/dev/simulador-centros-de-custo            situação do simulador (só desenvolvimento/teste)
// - POST /api/dev/simulador-centros-de-custo { acao }   incluir | renomear | inativar | recusado | fora-do-ar | no-ar
import express from 'express';
import { AccessDeniedError, ValidationError } from '../core/shared/errors.js';
import { ExportTooLargeError } from '../core/grid/grid.js';
import { SyncRunningError, SYNC_MODES } from '../core/cost-centers/cost-center-sync.js';
import { sendCsv } from './csv-response.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ inflate: false, limit: '2kb', strict: true, type: 'application/json' });
const MODES = Object.freeze({ alterados: SYNC_MODES.incremental, completa: SYNC_MODES.full });
const SIMULATOR_ACTIONS = new Set(['incluir', 'renomear', 'inativar', 'recusado', 'fora-do-ar', 'no-ar']);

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

const toApiRun = (run) =>
  run && {
    id: run.id,
    tipo: run.mode === SYNC_MODES.full ? 'completa' : 'alterados',
    situacao: run.status,
    inicio: run.startedAt,
    fim: run.finishedAt,
    contagens: run.counts,
    falhas: run.errors,
    mensagem: run.message,
  };

/**
 * @param {{ costCenterService: object, authorizer: object, logger?: object,
 *           simulator?: { describe(): object, simulate(action: string): string|null }|null }} deps
 *   simulator: só em desenvolvimento/teste com a origem "simulador"; senão as rotas /api/dev/* não existem (404).
 */
export function createCostCenterRoutes({ costCenterService, authorizer, logger = { info() {}, error() {} }, simulator = null }) {
  function handleError(error, response) {
    if (error instanceof ExportTooLargeError) {
      sendJson(response, 413, { error: error.message });
    } else if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: 'Envie os dados em JSON.' });
    } else if (error instanceof SyncRunningError) {
      sendJson(response, 409, { error: error.message, codigo: error.code });
    } else if (error instanceof ValidationError && error.code === 'sync-disabled') {
      sendJson(response, 503, { error: error.message, codigo: error.code });
    } else if (error instanceof ValidationError) {
      sendJson(response, 400, { error: error.message, campo: error.details.field ?? null, codigo: error.code });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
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
  const gridBody = (result) => ({
    colunas: result.columns.map(toApiColumn),
    itens: result.rows,
    pagina: result.page,
    tamanho: result.pageSize,
    total: result.total,
    ordem: { coluna: result.sort.key, direcao: result.sort.direction },
  });

  async function list(request, response, identity) {
    const result = await costCenterService.grid(identity, searchParams(request));
    sendJson(response, 200, {
      ...gridBody(result),
      podeExportar: result.canExport,
      podeVerSincronizacoes: result.canSeeRuns,
      sincronizacaoLigada: result.syncEnabled,
      // QA da A: "Dados atualizados em" vem da última sincronização CONCLUÍDA; quem vê o registro recebe também a última tentativa.
      atualizadoEm: result.lastCompleted?.finishedAt ?? null,
      ultimaTentativaFalhou: result.lastAttemptFailed,
      ...(result.canSeeRuns ? { ultimaSincronizacao: toApiRun(result.lastRun) } : {}),
    });
  }

  async function exportCsv(request, response, identity) {
    await sendCsv(response, await costCenterService.exportCsv(identity, searchParams(request)), {
      logger,
      identity,
      list: 'centros-de-custo',
    });
  }

  async function runs(request, response, identity) {
    const result = await costCenterService.runsGrid(identity, searchParams(request));
    sendJson(response, 200, {
      ...gridBody(result),
      podeExportar: false,
      podeSincronizar: result.canRun,
      sincronizacaoLigada: result.syncEnabled,
      emAndamento: result.running,
    });
  }

  async function runNow(request, response, identity) {
    const body = await readBody(request, response);
    const mode = MODES[body.tipo];
    if (!mode) throw new ValidationError('invalid-mode', 'Escolha "alterados" ou "completa".', { field: 'tipo' });
    const run = await costCenterService.runNow(identity, mode);
    logger.info('Centros de custo: sincronização manual.', { userId: identity.userId, runId: run.id, status: run.status });
    sendJson(response, 200, toApiRun(run));
  }

  async function simulatorState(_request, response) {
    sendJson(response, 200, simulator.describe());
  }

  async function simulate(request, response) {
    const body = await readBody(request, response);
    if (!SIMULATOR_ACTIONS.has(body.acao))
      throw new ValidationError('invalid-action', 'Ação do simulador desconhecida.', { field: 'acao' });
    const code = simulator.simulate(body.acao);
    sendJson(response, 200, { codigo: code, ...simulator.describe() });
  }

  /** [handler, módulo, ação] da rota, ou null se não é desta API. */
  function route(path, method) {
    const read = method === 'GET' || method === 'HEAD';
    if (path === '/api/centros-de-custo') return read ? [list, 'cost-centers', 'view'] : null;
    if (path === '/api/centros-de-custo.csv') return read ? [exportCsv, 'cost-centers', 'export'] : null;
    if (path === '/api/centros-de-custo/sincronizacoes') {
      if (read) return [runs, 'cost-center-sync', 'view'];
      return method === 'POST' ? [runNow, 'cost-center-sync', 'create'] : null;
    }

    if (simulator && path === '/api/dev/simulador-centros-de-custo') {
      if (read) return [simulatorState, 'dev-tools', 'view'];
      return method === 'POST' ? [simulate, 'dev-tools', 'view'] : null;
    }

    return null;
  }

  return async function costCenterRoutes(request, response, next) {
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

    const [handler, module, action] = match;
    try {
      await authorizer.ensure(identity, module, action);
      await handler(request, response, identity);
    } catch (error) {
      handleError(error, response);
    }
  };
}
