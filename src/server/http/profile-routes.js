// F35 — API de grupos de usuários (v2.4: antes "perfis de acesso"; padrão da casa: /api/). Nenhuma regra aqui: autorização, último administrador,
// portão D10 e auditoria ficam no núcleo (access-admin-service). Contrato: docs/planos/f35-perfis.md (seções 4 e 7).
// - GET  /api/grupos?(parâmetros do grid F38)                    lista
// - GET  /api/grupos/exportar.csv?(mesmos, sem pagina/tamanho)   exportação (F-07; "perfis × exportar")
// - POST /api/grupos                { codigo, nome }              novo grupo
// - GET  /api/grupos/:id                                          detalhe + matriz
// - PUT  /api/grupos/:id/situacao   { ativo, versao }             ativar/inativar
// - PUT  /api/grupos/:id/permissoes { permissoes: [{ modulo, acao }], versao }   grava a matriz de uma vez
// - GET  /api/grupos/:id/historico?pagina=N                       histórico (F37)
// Nas escritas, a permissão é conferida ANTES de ler o corpo (sem permissão: 403, nunca retorno de validação).
import express from 'express';
import { AccessDeniedError, ChangeNotApprovedError, ConcurrencyError, NotFoundError, ValidationError } from '../core/shared/errors.js';
import { ACTIONS } from '../core/access/catalog.js';
import { ExportTooLargeError } from '../core/grid/grid.js';
import { sendCsv } from './csv-response.js';
import { sendApprovalOutcome } from './approval-responses.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ inflate: false, limit: '20kb', strict: true, type: 'application/json' });
const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
const FIELD_BY_LABEL = Object.freeze({
  código: 'codigo',
  nome: 'nome',
  permissoes: 'permissoes',
  permissão: 'permissoes',
  usuario: 'usuario',
});
const actionLabel = (action) => (ACTIONS[action] ?? action).toLocaleLowerCase('pt-BR');

class UnsupportedMediaError extends Error {}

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

const toApiDetail = (detail) => ({
  id: detail.profile.id,
  codigo: detail.profile.code,
  nome: detail.profile.name,
  ativo: detail.profile.active,
  versao: detail.profile.version,
  oficial: detail.official,
  tipo: detail.kindLabel,
  podeInativar: detail.canDeactivate,
  podeEditar: detail.canEdit,
  matriz: detail.matrix.map((entry) => ({
    modulo: entry.module,
    rotulo: entry.label,
    sensivel: entry.sensitive,
    ...(entry.sensitiveNote ? { avisoSensivel: entry.sensitiveNote } : {}),
    acoes: entry.actions.map((item) => ({
      acao: item.action,
      rotulo: actionLabel(item.action),
      concedida: item.granted,
      // NSI-360: permissão que este grupo nunca pode receber (a caixa fica travada; o servidor e o banco recusam de todo jeito).
      ...(item.forbiddenReason ? { bloqueada: true, motivoBloqueio: item.forbiddenReason } : {}),
    })),
  })),
});

/**
 * @param {{ adminService: object, listService: object, historyService: object, authorizer: { ensure: Function }, logger: object }} deps
 */
export function createProfileRoutes({ adminService, listService, historyService, authorizer, logger }) {
  if (!authorizer) {
    throw new Error('Rotas de perfis: autorizador obrigatório.');
  }

  function handleError(error, response) {
    if (sendApprovalOutcome(error, response)) return; // b1: 202 (pedido) ou 409 (pendência no mesmo registro)
    if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: 'Envie os dados em JSON.' });
    } else if (error instanceof ValidationError) {
      const toField = (label) => FIELD_BY_LABEL[label] ?? label ?? null;
      const erros = (error.details.errors ?? [{ field: error.details.field, message: error.message }]).map((item) => ({
        campo: toField(item.field),
        mensagem: item.message,
      }));
      sendJson(response, 400, { error: error.message, campo: toField(error.details.field), codigo: error.code, erros });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else if (error instanceof NotFoundError) {
      sendJson(response, 404, { error: 'Grupo não encontrado.' });
    } else if (error instanceof ConcurrencyError) {
      sendJson(response, 409, { error: error.message, codigo: 'conflito' });
    } else if (error instanceof ExportTooLargeError) {
      sendJson(response, 413, { error: error.message, total: error.details.total, limite: error.details.limit });
    } else if (error instanceof ChangeNotApprovedError) {
      sendJson(response, 409, {
        error: `${error.message} O fluxo de aprovação ainda não está disponível (P-23). Nada foi gravado.`,
        codigo: 'd10',
      });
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
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw new ValidationError('invalid-body', 'Requisição inválida.');
    }

    return body;
  }

  function readVersion(body) {
    if (!Number.isInteger(body.versao) || body.versao < 1) {
      throw new ValidationError('invalid-version', 'Versão do grupo ausente ou inválida. Recarregue e tente novamente.', {
        field: 'versao',
      });
    }

    return body.versao;
  }

  const logWrite = (operation, identity, id, response) =>
    logger.info('Grupo de usuários alterado.', {
      operacao: operation,
      userId: identity.userId,
      profileId: id,
      correlationId: response.locals.correlationId,
    });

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
      podeCriar: result.canCreate,
    });
  }

  async function exportCsv(request, response, identity) {
    const params = new URL(request.originalUrl, 'http://localhost').searchParams;
    await sendCsv(response, await listService.exportCsv(identity, params), { logger, identity, list: 'grupos' });
  }

  async function detail(_request, response, identity, id) {
    sendJson(response, 200, toApiDetail(await adminService.getProfile(identity, id)));
  }

  async function create(request, response, identity) {
    const body = await readBody(request, response);
    for (const key of Object.keys(body)) {
      if (key !== 'codigo' && key !== 'nome') throw new ValidationError('unknown-field', 'Campo não pertence ao grupo.', { field: key });
    }

    const profile = await adminService.createProfile(identity, { code: body.codigo, name: body.nome }, response.locals.correlationId);
    logWrite('create', identity, profile.id, response);
    sendJson(response, 201, toApiDetail(await adminService.getProfile(identity, profile.id)));
  }

  async function setActive(request, response, identity, id) {
    const body = await readBody(request, response);
    if (typeof body.ativo !== 'boolean') throw new ValidationError('invalid-active', 'Informe se o grupo fica ativo.', { field: 'ativo' });
    const version = readVersion(body);
    const profile = await adminService.setProfileActive(identity, id, body.ativo, version, response.locals.correlationId);
    const unchanged = profile.version === version;
    if (!unchanged) logWrite(body.ativo ? 'activate' : 'deactivate', identity, id, response);
    sendJson(response, 200, { ...toApiDetail(await adminService.getProfile(identity, id)), semMudanca: unchanged });
  }

  async function saveMatrix(request, response, identity, id) {
    const body = await readBody(request, response);
    if (!Array.isArray(body.permissoes)) throw new ValidationError('invalid-matrix', 'Permissões inválidas.', { field: 'permissoes' });
    const desired = body.permissoes.map((item) => ({ module: item?.modulo, action: item?.acao }));
    const result = await adminService.saveMatrix(identity, id, desired, readVersion(body), response.locals.correlationId);
    if (!result.unchanged) logWrite('matrix', identity, id, response);
    sendJson(response, 200, {
      ...toApiDetail(await adminService.getProfile(identity, id)),
      semMudanca: result.unchanged,
      concedidas: result.granted,
      retiradas: result.revoked,
    });
  }

  /** Pessoas do grupo (b1): quem está e quem pode entrar. */
  async function members(_request, response, identity, id) {
    const result = await adminService.listMembers(identity, id);
    const person = ({ userId, login }) => ({ usuario: userId, login });
    sendJson(response, 200, {
      pessoas: result.members.map(person),
      candidatos: result.candidates.map(person),
      podeEditar: await authorizer.can(identity, 'access-profiles', 'edit'),
    });
  }

  /** Incluir ou tirar uma pessoa do grupo: vira pedido de aprovação (202); sem mudança → 200 semMudanca. */
  async function setMember(request, response, identity, id) {
    const body = await readBody(request, response);
    for (const key of Object.keys(body)) {
      if (key !== 'usuario' && key !== 'incluir') throw new ValidationError('unknown-field', 'Campo inválido.', { field: key });
    }

    if (typeof body.incluir !== 'boolean') {
      throw new ValidationError('invalid-member', 'Informe se a pessoa entra ou sai do grupo.', { field: 'incluir' });
    }

    await adminService.setMember(identity, id, body.usuario, body.incluir, response.locals.correlationId);
    sendJson(response, 200, { semMudanca: true });
  }

  async function history(request, response, identity, id) {
    const params = new URL(request.originalUrl, 'http://localhost').searchParams;
    for (const key of params.keys()) {
      if (key !== 'pagina') throw new ValidationError('unknown-parameter', 'Parâmetro desconhecido.', { field: key });
    }

    const raw = params.get('pagina') ?? '1';
    sendJson(response, 200, await historyService.history(identity, id, /^[1-9]\d{0,4}$/.test(raw) ? Number(raw) : Number.NaN));
  }

  /** [handler, id, ação a conferir antes de ler o corpo] pelo caminho normalizado (comparação exata) e método. */
  function match(method, path) {
    const read = method === 'GET' || method === 'HEAD';
    if (path === '/api/grupos') return read ? [list] : method === 'POST' ? [create, null, 'create'] : null;
    if (path === '/api/grupos/exportar.csv') return read ? [exportCsv] : null;
    const parts = path.split('/'); // ['', 'api', 'grupos', id, sub?]
    if (parts.length < 4 || parts.length > 5 || parts[1] !== 'api' || parts[2] !== 'grupos' || !ID_PATTERN.test(parts[3])) {
      return null;
    }

    if (parts.length === 4) return read ? [detail, parts[3]] : null;
    if (parts[4] === 'situacao' && method === 'PUT') return [setActive, parts[3], 'edit'];
    if (parts[4] === 'permissoes' && method === 'PUT') return [saveMatrix, parts[3], 'edit'];
    if (parts[4] === 'historico' && read) return [history, parts[3]];
    if (parts[4] === 'pessoas' && read) return [members, parts[3]];
    if (parts[4] === 'pessoas' && method === 'PUT') return [setMember, parts[3], 'edit'];
    return null;
  }

  return async function profileRoutes(request, response, next) {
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
      const [handler, id, action] = route;
      if (action) {
        await authorizer.ensure(identity, 'access-profiles', action); // permissão primeiro (403 antes de 415/400)
      }

      await handler(request, response, identity, id);
    } catch (error) {
      handleError(error, response);
    }
  };
}
