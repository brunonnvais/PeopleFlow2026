// 1.1-F1 (AA-15) — Leitura da lista "Aguardando" (o que falta no sistema, de quem e de onde). Manter a lista é pelos cadastros
// em lista (/api/cadastros-rh/aguardando, com fila e trilha); aqui só a leitura, para qualquer pessoa com sessão (a lista não
// tem dado pessoal):
// - GET /api/aguardando                      a lista inteira (Situação do projeto), aguardando e resolvidos
// - GET /api/aguardando/avisos?tela=<chave>  os avisos de uma tela: só os itens "Aguardando" ligados a ela
const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));

/** @param {{ hrRegisterService: { awaitingList: Function, awaitingNotices: Function } }} deps */
export function createAwaitingRoutes({ hrRegisterService }) {
  return async function awaitingRoutes(request, response, next) {
    const path = response.locals.path;
    if ((path !== '/api/aguardando' && path !== '/api/aguardando/avisos') || (request.method !== 'GET' && request.method !== 'HEAD')) {
      next();
      return;
    }

    if (!response.locals.identity) {
      sendJson(response, 401, { error: 'Sessão expirada ou inexistente. Faça login.' });
      return;
    }

    if (path === '/api/aguardando') {
      sendJson(response, 200, { itens: await hrRegisterService.awaitingList() });
      return;
    }

    const screen = typeof request.query.tela === 'string' ? request.query.tela : '';
    sendJson(response, 200, { tela: screen, avisos: await hrRegisterService.awaitingNotices(screen) });
  };
}
