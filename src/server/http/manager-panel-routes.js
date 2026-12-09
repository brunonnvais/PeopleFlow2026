// Onda 3 / O3-2 (30) — API do painel do gestor. Nenhuma regra aqui: hierarquia, permissão e contagens ficam no núcleo.
// - GET /api/painel-gestor   o painel da hierarquia de quem está logado (nunca de outro usuário escolhido pelo navegador)
import { AccessDeniedError } from '../core/shared/errors.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));

const person = (item) => ({
  colaborador: item.collaboratorId,
  nome: item.name,
  centroCusto: item.costCenter,
  tipo: item.type,
  de: item.from,
  ate: item.to,
});

/** @param {{ managerPanelService: object }} deps */
export function createManagerPanelRoutes({ managerPanelService }) {
  return async function managerPanelRoutes(request, response, next) {
    const read = request.method === 'GET' || request.method === 'HEAD';
    if (!read || response.locals.path !== '/api/painel-gestor') {
      next();
      return;
    }

    const identity = response.locals.identity;
    if (!identity) {
      sendJson(response, 401, { error: 'Sessão expirada ou inexistente. Faça login.' });
      return;
    }

    try {
      const panel = await managerPanelService.panel(identity);
      sendJson(response, 200, {
        hoje: panel.today,
        ate: panel.until,
        centros: panel.centers.map((item) => ({ codigo: item.code, direto: item.direct, nivel: item.depth, pessoas: item.people })),
        totais: {
          pessoas: panel.totals.people,
          ativos: panel.totals.active,
          afastados: panel.totals.onLeave,
          ausentesHoje: panel.totals.absentToday,
          pedidosNaFila: panel.totals.queued,
          desligados: panel.totals.terminated,
        },
        regimes: panel.regimes.map((item) => ({ regime: item.regime, ativos: item.active, afastados: item.onLeave })),
        ausentesHoje: panel.absentToday.map(person),
        proximas: panel.upcoming.map(person),
        naFila: panel.queued.map(person),
        desligamentos: panel.terminations.map((item) => ({
          colaborador: item.collaboratorId,
          nome: item.name,
          centroCusto: item.costCenter,
          dia: item.date,
        })),
        vagas: panel.vacancies,
      });
    } catch (error) {
      if (error instanceof AccessDeniedError) {
        sendJson(response, 403, { error: error.message });
        return;
      }

      throw error;
    }
  };
}
