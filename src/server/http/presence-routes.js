// Onda 3 / O3-3 (06, 07; AK-4 a AK-6) — API da presença pelo P2P. Nenhuma regra aqui: permissão, ligação, contagem e a trava
// LGPD (AK-6) ficam no núcleo.
// - GET  /api/presenca/agora[?…grid]               presentes agora (F38), com os totais por unidade e site/posto
// - GET  /api/presenca/agora.csv[?…grid]           o mesmo em CSV (emergência e evacuação)
// - GET  /api/presenca/ponto[?de&ate&…grid]        presença × ponto (CLT); sem período, os 7 dias até ontem
// - GET  /api/presenca/ponto.csv[?de&ate&…grid]    o mesmo em CSV
// - GET  /api/presenca/leitura                     situação da leitura do P2P (origem, LGPD, leituras, ligações)
// - POST /api/presenca/leitura                     "Ler agora"
import { AccessDeniedError, ValidationError } from '../core/shared/errors.js';
import { ExportTooLargeError } from '../core/grid/grid.js';
import { P2pReadRunningError } from '../core/presence/p2p-sync-service.js';
import { gridBody, searchParams } from './absence-routes.js';
import { sendCsv } from './csv-response.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));

const presentRun = (run) => ({
  id: run.id,
  gatilho: run.trigger,
  origem: run.source,
  de: run.windowFrom,
  ate: run.windowTo,
  inicio: run.startedAt,
  fim: run.finishedAt,
  situacao: run.status,
  quantidades: run.counts,
  falhas: run.failures,
  mensagem: run.message,
});

/** @param {{ presenceService: object, p2pSync: object, logger?: object }} deps */
export function createPresenceRoutes({ presenceService, p2pSync, logger = { info() {}, error() {} } }) {
  function handleError(error, response) {
    if (error instanceof ExportTooLargeError) {
      sendJson(response, 400, { error: error.message, codigo: error.code });
    } else if (error instanceof P2pReadRunningError) {
      sendJson(response, 409, { error: error.message, codigo: error.code });
    } else if (error instanceof ValidationError && (error.code === 'p2p-off' || error.code === 'p2p-lgpd-pending')) {
      sendJson(response, 409, { error: error.message, codigo: error.code });
    } else if (error instanceof ValidationError) {
      sendJson(response, 400, { error: error.message, campo: error.details.field ?? null, codigo: error.code });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else {
      throw error;
    }
  }

  /** O período não é parâmetro do grid: sai antes da leitura do grid (que recusa o que não conhece). */
  function split(request) {
    const params = searchParams(request);
    return {
      range: { from: params.get('de') || null, to: params.get('ate') || null },
      entries: new URLSearchParams([...params].filter(([key]) => key !== 'de' && key !== 'ate')),
    };
  }

  const handlers = {
    'GET /api/presenca/agora': async (request, response, identity) => {
      const result = await presenceService.now(identity, searchParams(request));
      sendJson(response, 200, {
        ...gridBody(result),
        podeExportar: result.canExport,
        em: result.at,
        totais: result.totals,
        regras: result.regras,
      });
    },
    'GET /api/presenca/agora.csv': async (request, response, identity) => {
      const exported = await presenceService.exportNow(identity, searchParams(request));
      await sendCsv(response, exported, { logger, identity, list: 'presentes-agora' });
    },
    'GET /api/presenca/ponto': async (request, response, identity) => {
      const { range, entries } = split(request);
      const result = await presenceService.check(identity, entries, range);
      sendJson(response, 200, {
        ...gridBody(result),
        podeExportar: result.canExport,
        de: result.from,
        ate: result.to,
        regras: result.regras,
      });
    },
    'GET /api/presenca/ponto.csv': async (request, response, identity) => {
      const { range, entries } = split(request);
      const exported = await presenceService.exportCheck(identity, entries, range);
      await sendCsv(response, exported, { logger, identity, list: 'presenca-x-ponto' });
    },
    'GET /api/presenca/leitura': async (request, response, identity) => {
      const status = await p2pSync.status(identity);
      sendJson(response, 200, {
        configurada: status.configured,
        origem: status.source,
        lgpd: { exigido: status.lgpd.required, pronto: status.lgpd.ready, faltando: status.lgpd.missing },
        podeLer: status.canRun,
        leituras: status.runs.map(presentRun),
        eventos: status.events,
        ligacoes: status.links,
      });
    },
    'POST /api/presenca/leitura': async (request, response, identity) => {
      sendJson(response, 201, presentRun(await p2pSync.run(identity)));
    },
  };

  return async function presenceRoutes(request, response, next) {
    const method = request.method === 'HEAD' ? 'GET' : request.method;
    const handler = handlers[`${method} ${response.locals.path}`];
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
