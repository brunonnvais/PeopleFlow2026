// b5 — API de usuários (TI/ADMIN) e das ferramentas de teste (só desenvolvimento/teste). Nenhuma regra aqui.
// - GET  /api/usuarios?(grid F38)                         lista
// - GET  /api/usuarios/grupos                             grupos ativos para escolher ao criar
// - POST /api/usuarios { email, grupos: [id], colaborador? }   criar (vira pedido: 202)
// - GET  /api/usuarios/:id                                detalhe
// - PUT  /api/usuarios/:id/situacao { ativo }             inativar/reativar (vira pedido: 202)
// - PUT  /api/usuarios/:id/colaborador { colaborador }    vínculo ao cadastro (id da lista; null tira) — vira pedido
// - POST /api/usuarios/:id/reenviar-acesso                 1.1-A8: reenvia o e-mail de acesso com senha provisória nova (direto, com trilha)
// - GET  /api/usuarios/emails                              1.1-A7: situação dos últimos e-mails (sem o texto); disponivel=false sem SMTP
// - GET  /api/emails                                       NSI-364: a mesma situação + quantos não saíram ("Situação dos e-mails × ver")
// - GET  /api/dev/caixa-de-saida                         e-mails "enviados" (dev/teste; ADMIN)
// - GET  /api/dev/relogio  |  PUT /api/dev/relogio { dias }    data simulada das regras de senha (dev/teste; ADMIN)
import express from 'express';
import { AccessDeniedError, ConcurrencyError, NotFoundError, PendingDecisionError, ValidationError } from '../core/shared/errors.js';
import { sendApprovalOutcome } from './approval-responses.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ inflate: false, limit: '10kb', strict: true, type: 'application/json' });
const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
const FIELDS = Object.freeze({ email: 'email', grupos: 'grupos', colaborador: 'colaborador', usuario: 'usuario' });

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

/**
 * @param {{ userService: object, authorizer: object, logger: object,
 *           devTools?: { outbox: { list(): Promise<object[]> }, getOffsetDays(): number, setOffsetDays(days: number): void }|null }} deps
 *   devTools: só em desenvolvimento/teste; nos demais ambientes as rotas /api/dev/* não existem (404).
 */
export function createUserRoutes({ userService, authorizer, logger, devTools = null, emailStatus = null, accessEmailStatus = null }) {
  function handleError(error, response) {
    if (sendApprovalOutcome(error, response)) return;
    if (error instanceof UnsupportedMediaError) {
      sendJson(response, 415, { error: 'Envie os dados em JSON.' });
    } else if (error instanceof ValidationError) {
      const erros = (error.details.errors ?? [{ field: error.details.field, message: error.message }]).map((item) => ({
        campo: FIELDS[item.field] ?? item.field ?? null,
        mensagem: item.message,
      }));
      sendJson(response, 400, {
        error: error.message,
        campo: FIELDS[error.details.field] ?? error.details.field ?? null,
        codigo: error.code,
        erros,
      });
    } else if (error instanceof AccessDeniedError) {
      sendJson(response, 403, { error: error.message });
    } else if (error instanceof NotFoundError) {
      sendJson(response, 404, { error: 'Usuário não encontrado.' });
    } else if (error instanceof ConcurrencyError) {
      sendJson(response, 409, { error: error.message, codigo: 'conflito' });
    } else if (error instanceof PendingDecisionError) {
      sendJson(response, 503, { error: error.message, pergunta: error.details.question ?? null });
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

  function onlyFields(body, allowed) {
    for (const key of Object.keys(body)) {
      if (!allowed.includes(key)) throw new ValidationError('unknown-field', 'Campo inválido.', { field: key });
    }
  }

  async function list(request, response, identity) {
    const result = await userService.list(identity, new URL(request.originalUrl, 'http://localhost').searchParams);
    sendJson(response, 200, {
      colunas: result.columns.map(toApiColumn),
      itens: result.rows,
      pagina: result.page,
      tamanho: result.pageSize,
      total: result.total,
      ordem: { coluna: result.sort.key, direcao: result.sort.direction },
      podeExportar: false,
      podeCriar: result.canCreate,
    });
  }

  async function groups(_request, response, identity) {
    const profiles = await userService.groupOptions(identity);
    sendJson(response, 200, {
      itens: profiles.map((profile) => ({ id: profile.id, codigo: profile.code, nome: profile.name })),
      // QA da A11: sem o envio de e-mail ligado (D53), criar usuário responde 503 — a tela avisa antes e desabilita o botão
      envioDisponivel: userService.emailAvailable?.() ?? true,
    });
  }

  async function detail(_request, response, identity, id) {
    const result = await userService.get(identity, id);
    sendJson(response, 200, {
      id: result.user.id,
      email: result.login,
      ativo: result.user.active === true,
      senhaProvisoria: result.temporaryPassword,
      grupos: result.groups.map((profile) => ({ id: profile.id, codigo: profile.code, nome: profile.name })),
      colaborador: result.collaborator
        ? {
            id: result.collaborator.id,
            nome: result.collaborator.name,
            matricula: result.collaborator.registration,
            empresa: result.collaborator.companyCode,
            cpf: result.collaborator.cpf,
          }
        : null,
      podeEditar: result.canEdit,
      podeReenviarAcesso: result.canResendAccess, // 1.1-A8
    });
  }

  async function resendAccess(_request, response, identity, id) {
    const result = await userService.resendAccess(identity, id, response.locals.correlationId);
    logger.info('Usuários: e-mail de acesso reenviado.', {
      userId: identity.userId,
      para: id,
      correlationId: response.locals.correlationId,
    });
    // QA da A7: 'enviado' só com a entrega confirmada; 'fila' = ainda não saiu; 'caixa-de-saida' = dev/teste sem SMTP
    // revisão: o reenvio já foi feito; uma falha ao ler a situação não pode virar erro (e um segundo reenvio)
    const email = accessEmailStatus ? await accessEmailStatus(result.login).catch(() => 'fila') : 'caixa-de-saida';
    sendJson(response, 200, { email, validade: result.expiresAt }); // nunca a senha
  }

  async function create(request, response, identity) {
    const body = await readBody(request, response);
    onlyFields(body, ['email', 'grupos', 'colaborador']);
    await userService.create(
      identity,
      { email: body.email, profileIds: body.grupos, collaboratorId: body.colaborador ?? null },
      response.locals.correlationId,
    );
    sendJson(response, 200, { semMudanca: true });
  }

  async function setActive(request, response, identity, id) {
    const body = await readBody(request, response);
    onlyFields(body, ['ativo']);
    if (typeof body.ativo !== 'boolean')
      throw new ValidationError('invalid-active', 'Informe se o usuário fica ativo.', { field: 'ativo' });
    await userService.setActive(identity, id, body.ativo, response.locals.correlationId);
    sendJson(response, 200, { semMudanca: true });
  }

  async function setCollaborator(request, response, identity, id) {
    const body = await readBody(request, response);
    onlyFields(body, ['colaborador']);
    await userService.setCollaborator(identity, id, body.colaborador ?? null, response.locals.correlationId);
    sendJson(response, 200, { semMudanca: true });
  }

  const STATUS_LABELS = Object.freeze({
    pending: 'Aguardando',
    sending: 'Enviando',
    sent: 'Entregue',
    failed: 'Falhou',
    superseded: 'Substituído',
  });
  const KIND_LABELS = Object.freeze({
    acesso: 'Acesso',
    'reenvio-acesso': 'Reenvio do acesso',
    'redefinir-senha': 'Esqueci a senha',
    'aviso-central': 'Aviso da Central', // NSI-364
  });

  async function emails(_request, response) {
    if (!emailStatus) {
      sendJson(response, 200, { disponivel: false, itens: [] }); // sem SMTP configurado (D53): o quadro não aparece
      return;
    }

    sendJson(response, 200, { disponivel: true, itens: (await emailStatus()).map(emailItem) });
  }

  const emailItem = (row) => ({
    id: row.id,
    quando: row.createdAt,
    para: row.to,
    tipo: KIND_LABELS[row.kind] ?? row.kind,
    situacao: STATUS_LABELS[row.status] ?? row.status,
    tentativas: row.attempts,
    entregueEm: row.deliveredAt,
    motivo: row.lastError,
    // NSI-364: não saiu = falhou de vez, ou ainda aguardando depois de uma tentativa que falhou
    naoSaiu: row.status === 'failed' || (row.status === 'pending' && row.attempts > 0),
  });

  /**
   * NSI-364 (pedido do Tadeu, 28/12): "E-mails enviados" — a mesma situação, para quem tem "Situação dos e-mails × ver" (no
   * seed, o RH e o ADMIN): o RH vê que um e-mail não saiu (senha provisória, esqueci a senha, aviso da Central). Sem o texto.
   */
  async function allEmails(_request, response) {
    if (!emailStatus) {
      sendJson(response, 200, { disponivel: false, naoSairam: 0, itens: [] }); // sem SMTP: o PeopleFlow não envia e-mail
      return;
    }

    const itens = (await emailStatus()).map(emailItem);
    sendJson(response, 200, { disponivel: true, naoSairam: itens.filter((item) => item.naoSaiu).length, itens });
  }

  async function outbox(_request, response) {
    const messages = await devTools.outbox.list();
    sendJson(response, 200, {
      itens: messages.map((message) => ({
        id: message.id,
        quando: message.sentAt,
        para: message.to,
        assunto: message.subject,
        texto: message.text,
        tipo: message.kind,
      })),
    });
  }

  async function clock(request, response) {
    if (request.method === 'PUT') {
      const body = await readBody(request, response);
      onlyFields(body, ['dias']);
      if (!Number.isInteger(body.dias) || body.dias < 0 || body.dias > 400) {
        throw new ValidationError('invalid-days', 'Informe de 0 a 400 dias.', { field: 'dias' });
      }

      devTools.setOffsetDays(body.dias);
      logger.warn('Data simulada das regras de senha alterada (só desenvolvimento/teste).', {
        dias: body.dias,
        correlationId: response.locals.correlationId,
      });
    }

    const days = devTools.getOffsetDays();
    sendJson(response, 200, { dias: days, dataSimulada: new Date(Date.now() + days * 86_400_000).toISOString() });
  }

  /** [handler, id, módulo, ação] — permissão conferida antes de ler o corpo. */
  function match(method, path) {
    const read = method === 'GET' || method === 'HEAD';
    if (devTools && path === '/api/dev/caixa-de-saida') return read ? [outbox, null, 'dev-tools', 'view'] : null;
    if (devTools && path === '/api/dev/relogio') return read || method === 'PUT' ? [clock, null, 'dev-tools', 'view'] : null;
    if (path === '/api/usuarios')
      return read ? [list, null, 'users', 'view'] : method === 'POST' ? [create, null, 'users', 'create'] : null;
    if (path === '/api/usuarios/grupos') return read ? [groups, null, 'users', 'create'] : null;
    if (path === '/api/usuarios/emails') return read ? [emails, null, 'users', 'edit'] : null; // 1.1-A7
    if (path === '/api/emails') return read ? [allEmails, null, 'email-status', 'view'] : null; // NSI-364
    const parts = path.split('/'); // ['', 'api', 'usuarios', id, sub?]
    if (parts.length < 4 || parts.length > 5 || parts[1] !== 'api' || parts[2] !== 'usuarios' || !ID_PATTERN.test(parts[3])) return null;
    if (parts[3] === 'me') return null; // /api/usuarios/me é do login
    if (parts.length === 4) return read ? [detail, parts[3], 'users', 'view'] : null;
    if (parts[4] === 'situacao' && method === 'PUT') return [setActive, parts[3], 'users', 'edit'];
    if (parts[4] === 'colaborador' && method === 'PUT') return [setCollaborator, parts[3], 'users', 'edit'];
    if (parts[4] === 'reenviar-acesso' && method === 'POST') return [resendAccess, parts[3], 'users', 'edit']; // 1.1-A8
    return null;
  }

  return async function userRoutes(request, response, next) {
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
      const [handler, id, module, action] = route;
      await authorizer.ensure(identity, module, action);
      await handler(request, response, identity, id);
    } catch (error) {
      handleError(error, response);
    }
  };
}
