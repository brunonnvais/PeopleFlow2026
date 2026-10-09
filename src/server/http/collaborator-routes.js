// F38 × F39 — API da lista de colaboradores (padrão da casa: prefixo /api/). Nenhuma regra de negócio aqui: autorização,
// sigilo, validação e limite ficam no núcleo (collaborator-list-service). Contrato: docs/planos/f38-grid-padrao.md, seção 4.
// - GET /api/colaboradores?pagina=&tamanho=&ordem=&direcao=&busca=&filtro.<coluna>=...
// - GET /api/colaboradores/exportar.csv?(mesmos parâmetros, sem pagina/tamanho)
// A query string NUNCA vai para o log (pode conter dado pessoal digitado na busca/filtro).
import { AccessDeniedError, ValidationError } from '../core/shared/errors.js';
import { ExportTooLargeError } from '../core/grid/grid.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));

/** Coluna no contrato da API (pt-BR). */
const toApiColumn = (column) => ({
  chave: column.key,
  rotulo: column.label,
  tipo: { text: 'texto', date: 'data', list: 'lista' }[column.type],
  classificavel: column.sortable,
  filtro: column.filter,
  pesquisavel: column.searchable,
  principal: column.principal,
  ...(column.options ? { opcoes: column.options.map((option) => ({ valor: option.value, rotulo: option.label })) } : {}),
});

/**
 * @param {{ listService: ReturnType<typeof import('../core/collaborators/collaborator-list-service.js').createCollaboratorListService>,
 *           logger: object }} deps
 */
export function createCollaboratorRoutes({ listService, logger }) {
  function handleError(error, response) {
    if (error instanceof ValidationError) {
      sendJson(response, 400, { error: error.message, campo: error.details.field ?? null });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else if (error instanceof ExportTooLargeError) {
      sendJson(response, 413, { error: error.message, total: error.details.total, limite: error.details.limit });
    } else {
      throw error;
    }
  }

  async function list(request, response, identity) {
    const result = await listService.list(identity, new URL(request.originalUrl, 'http://localhost').searchParams);
    sendJson(response, 200, {
      colunas: result.columns.map(toApiColumn),
      itens: result.rows,
      pagina: result.page,
      tamanho: result.pageSize,
      total: result.total,
      ordem: { coluna: result.sort.key, direcao: result.sort.direction },
      podeExportar: result.canExport,
    });
  }

  async function exportCsv(request, response, identity) {
    const exported = await listService.exportCsv(identity, new URL(request.originalUrl, 'http://localhost').searchParams);
    response.status(200);
    response.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${exported.fileName}"`,
    });
    try {
      for await (const chunk of exported.chunks()) {
        if (!response.write(chunk)) {
          await new Promise((resolve) => response.once('drain', resolve));
        }
      }
    } catch (error) {
      // Cabeçalho já enviado: encerra a conexão para o arquivo não parecer completo; detalhe só no log.
      logger.error('Exportação CSV interrompida.', { correlationId: response.locals.correlationId, error });
      response.destroy();
      return;
    }

    response.end();
    // P-54 (provisória): exportação no log técnico — quem, qual lista, quantas linhas; nunca os valores dos filtros.
    logger.info('Exportação CSV.', {
      userId: identity.userId,
      lista: 'colaboradores',
      linhas: exported.total,
      correlationId: response.locals.correlationId,
    });
  }

  return async function collaboratorRoutes(request, response, next) {
    const { path } = response.locals;
    const route = path === '/api/colaboradores' ? list : path === '/api/colaboradores/exportar.csv' ? exportCsv : null;
    if (!route || (request.method !== 'GET' && request.method !== 'HEAD')) {
      next();
      return;
    }

    const identity = response.locals.identity;
    if (!identity) {
      sendJson(response, 401, { error: 'Sessão expirada ou inexistente. Faça login.' });
      return;
    }

    try {
      await route(request, response, identity);
    } catch (error) {
      handleError(error, response);
    }
  };
}
