// Onda 2 / B7 (08, D41) — API do relatório de VA, refeição e VT × presença. Nenhuma regra aqui: permissão, contagem e a
// regra D5 (parâmetros sem valor) ficam no núcleo.
// - GET /api/beneficios/presenca[?mes=aaaa-mm&…grid]       relatório no grid padrão (F38); sem mês, o mês anterior
// - GET /api/beneficios/presenca.csv[?mes=aaaa-mm&…grid]   o mesmo em CSV (F-07)
import { AccessDeniedError, ValidationError } from '../core/shared/errors.js';
import { ExportTooLargeError } from '../core/grid/grid.js';
import { gridBody, searchParams } from './absence-routes.js';
import { sendCsv } from './csv-response.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));

/** @param {{ benefitReport: object, logger?: object }} deps */
export function createBenefitReportRoutes({ benefitReport, logger = { info() {}, error() {} } }) {
  function handleError(error, response) {
    if (error instanceof ExportTooLargeError) {
      sendJson(response, 400, { error: error.message, codigo: error.code });
    } else if (error instanceof ValidationError) {
      sendJson(response, 400, { error: error.message, campo: error.details.field ?? null, codigo: error.code });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else {
      throw error;
    }
  }

  /** O mês não é parâmetro do grid: sai antes da leitura do grid (que recusa o que não conhece). */
  function split(request) {
    const params = searchParams(request);
    return { month: params.get('mes') || null, entries: new URLSearchParams([...params].filter(([key]) => key !== 'mes')) };
  }

  return async function benefitReportRoutes(request, response, next) {
    const path = response.locals.path;
    const read = request.method === 'GET' || request.method === 'HEAD';
    const isCsv = path === '/api/beneficios/presenca.csv';
    if (!read || (!isCsv && path !== '/api/beneficios/presenca')) {
      next();
      return;
    }

    const identity = response.locals.identity;
    if (!identity) {
      sendJson(response, 401, { error: 'Sessão expirada ou inexistente. Faça login.' });
      return;
    }

    try {
      const { month, entries } = split(request);
      if (isCsv) {
        const exported = await benefitReport.exportCsv(identity, entries, month);
        await sendCsv(response, exported, { logger, identity, list: 'beneficios-x-presenca' });
        return;
      }

      const result = await benefitReport.grid(identity, entries, month);
      sendJson(response, 200, {
        ...gridBody(result),
        podeExportar: result.canExport,
        mes: result.month,
        de: result.from,
        ate: result.to,
        regras: result.regras,
      });
    } catch (error) {
      handleError(error, response);
    }
  };
}
