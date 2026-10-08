// Login próprio do PeopleFlow (F-01) sobre HTTP. Padrão da casa: POST /api/login e GET /api/usuarios/me.
// Diferença deliberada (F-03): o JWT vai em cookie HttpOnly + Secure + SameSite=Strict (não em localStorage) e toda
// requisição que altera estado precisa vir da mesma origem (proteção CSRF). Nenhuma senha em log ou resposta.
import express from 'express';
import { AuthenticationError, TooManyAttemptsError } from '../core/auth/authentication-service.js';

export const SESSION_COOKIE = 'pf_session';
const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ limit: '10kb', strict: true, type: 'application/json' });

/** Cookies do cabeçalho, sem biblioteca. Valores malformados são ignorados. */
export function parseCookies(header) {
  const cookies = {};
  for (const part of String(header ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0) {
      const name = part.slice(0, index).trim();
      try {
        cookies[name] = decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        // valor malformado: ignorado
      }
    }
  }

  return cookies;
}

function sessionCookie(token, maxAgeSeconds) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeSeconds}`;
}

/** A requisição vem da mesma origem (Origin, ou Referer na falta dele)? Compara o host, que o proxy reverso preserva. */
function isSameOrigin(request) {
  const source = request.get('origin') ?? request.get('referer');
  if (!source) {
    return false;
  }

  try {
    return new URL(source).host === request.get('host');
  } catch {
    return false;
  }
}

/**
 * @param {{ service: { login(input: object): Promise<{ userId: string }> },
 *           sessions: ReturnType<typeof import('../adapters/auth/jwt-sessions.js').createJwtSessions>,
 *           describeUser: (userId: string) => Promise<object|null>, logger: object }} deps
 */
export function createAuthMiddleware({ service, sessions, describeUser, logger }) {
  const setSession = (response, userId) => response.append('Set-Cookie', sessionCookie(sessions.issue(userId), sessions.ttlSeconds));
  const clearSession = (response) => response.append('Set-Cookie', sessionCookie('', 0));

  /** Lê a sessão do cookie: identidade em response.locals.identity; renova a validade com o uso. */
  function readSession(request, response) {
    const session = sessions.verify(parseCookies(request.get('cookie'))[SESSION_COOKIE]);
    if (session) {
      response.locals.identity = { userId: session.userId };
      if (sessions.shouldRenew(session)) {
        setSession(response, session.userId);
      }
    }
  }

  async function login(request, response) {
    if (!request.is('application/json')) {
      sendJson(response, 415, { error: 'Envie os dados em JSON.' });
      return;
    }

    try {
      await new Promise((resolve, reject) => parseJsonBody(request, response, (error) => (error ? reject(error) : resolve())));
    } catch {
      sendJson(response, 400, { error: 'Requisição inválida.' });
      return;
    }

    const { login: userLogin, password } = request.body ?? {};
    try {
      const { userId } = await service.login({ login: userLogin, password, clientKey: request.socket.remoteAddress ?? 'desconhecido' });
      setSession(response, userId);
      logger.info('Login realizado.', { userId, correlationId: response.locals.correlationId });
      response.status(204).end();
    } catch (error) {
      if (error instanceof TooManyAttemptsError) {
        logger.warn('Login bloqueado por excesso de tentativas.', { correlationId: response.locals.correlationId });
        sendJson(response, 429, { error: error.message });
      } else if (error instanceof AuthenticationError) {
        logger.info('Login recusado.', { correlationId: response.locals.correlationId });
        sendJson(response, 401, { error: error.message });
      } else {
        throw error;
      }
    }
  }

  async function me(response) {
    const identity = response.locals.identity;
    const user = identity ? await describeUser(identity.userId) : null;
    if (!user) {
      // Sem sessão, ou usuário inativo/removido desde o login: a sessão deixa de valer imediatamente.
      if (identity) clearSession(response);
      sendJson(response, 401, { error: 'Sessão expirada ou inexistente. Faça login.' });
      return;
    }

    sendJson(response, 200, user);
  }

  return async function authMiddleware(request, response, next) {
    readSession(request, response);
    const { path } = response.locals;
    const unsafe = request.method !== 'GET' && request.method !== 'HEAD';

    if (unsafe && !isSameOrigin(request)) {
      sendJson(response, 403, { error: 'Origem da requisição não permitida.' });
      return;
    }

    if (path === '/api/login' && request.method === 'POST') {
      await login(request, response);
    } else if (path === '/api/logout' && request.method === 'POST') {
      clearSession(response);
      response.status(204).end();
    } else if (path === '/api/usuarios/me' && (request.method === 'GET' || request.method === 'HEAD')) {
      await me(response);
    } else {
      next();
    }
  };
}
