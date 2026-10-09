// Login próprio do PeopleFlow (F-01) sobre HTTP. Padrão da casa: POST /api/login e GET /api/usuarios/me.
// Diferença deliberada (F-03): o JWT vai em cookie __Host- HttpOnly + Secure + SameSite=Strict (não em localStorage) e toda
// requisição que altera estado precisa vir da mesma origem (proteção CSRF). Nenhuma senha em log ou resposta.
// A sessão é revalidada no banco a cada requisição (usuário ativo + versão de sessão): "Sair" e inativação valem na hora.
import express from 'express';
import { AuthenticationError, TooManyAttemptsError } from '../core/auth/authentication-service.js';

/** Prefixo __Host-: só aceito com Secure, Path=/ e sem Domain — outro subdomínio não consegue gravar nem trocar o cookie. */
export const SESSION_COOKIE = '__Host-pf_session';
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

/**
 * A requisição vem da mesma origem (Origin, ou Referer na falta dele)?
 * Com publicOrigin configurado (PF_PUBLIC_ORIGIN), compara a origem completa (esquema + host + porta);
 * sem ele, compara o host com o cabeçalho Host (que o proxy reverso deve preservar).
 */
function isSameOrigin(request, publicOrigin) {
  const source = request.get('origin') ?? request.get('referer');
  if (!source) {
    return false;
  }

  try {
    const url = new URL(source);
    return publicOrigin ? url.origin === publicOrigin : url.host === request.get('host');
  } catch {
    return false;
  }
}

/**
 * @param {{ service: { login(input: object): Promise<{ userId: string, sessionVersion: number }> },
 *           sessions: ReturnType<typeof import('../adapters/auth/jwt-sessions.js').createJwtSessions>,
 *           sessionState: { getSessionState(userId: string): Promise<{ active: boolean, sessionVersion: number }|null>,
 *                           bumpSessionVersion(userId: string): Promise<void> },
 *           describeUser: (userId: string) => Promise<object|null>, logger: object, publicOrigin?: string|null }} deps
 */
export function createAuthMiddleware({ service, sessions, sessionState, describeUser, logger, publicOrigin = null }) {
  const setSession = (response, session) => response.append('Set-Cookie', sessionCookie(sessions.issue(session), sessions.ttlSeconds));
  const clearSession = (response) => response.append('Set-Cookie', sessionCookie('', 0));

  /**
   * Lê a sessão do cookie e a confere no banco: usuário existente, ativo e com a mesma versão de sessão.
   * Válida → response.locals.identity. Inválida → sem identidade e cookie limpo. Renovação só em chamadas de API.
   */
  async function readSession(request, response) {
    const session = sessions.verify(parseCookies(request.get('cookie'))[SESSION_COOKIE]);
    if (!session) {
      return;
    }

    const state = await sessionState.getSessionState(session.userId);
    if (!state || state.active !== true || state.sessionVersion !== session.sessionVersion) {
      clearSession(response);
      return;
    }

    // login lido do banco junto com a sessão (nunca do navegador): a trilha grava quem alterou (F37).
    response.locals.identity = { userId: session.userId, login: state.login ?? null };
    if (response.locals.path.startsWith('/api/') && sessions.shouldRenew(session)) {
      setSession(response, session);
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
      // request.ip: IP do cliente; atrás do proxy reverso, vem do X-Forwarded-For só se o proxy for confiável (trust proxy).
      const { userId, sessionVersion } = await service.login({ login: userLogin, password, clientKey: request.ip ?? 'desconhecido' });
      setSession(response, { userId, sessionVersion });
      logger.info('Login realizado.', { userId, correlationId: response.locals.correlationId });
      response.status(204).end();
    } catch (error) {
      if (error instanceof TooManyAttemptsError) {
        logger.warn('Login bloqueado por excesso de tentativas.', { correlationId: response.locals.correlationId });
        response.set('Retry-After', String(error.retryAfterSeconds ?? 60)); // segundos até liberar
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
      sendJson(response, 401, { error: 'Sessão expirada ou inexistente. Faça login.' });
      return;
    }

    sendJson(response, 200, user);
  }

  return async function authMiddleware(request, response, next) {
    await readSession(request, response);
    const { path } = response.locals;
    const unsafe = request.method !== 'GET' && request.method !== 'HEAD';

    if (unsafe && !isSameOrigin(request, publicOrigin)) {
      sendJson(response, 403, { error: 'Origem da requisição não permitida.' });
      return;
    }

    if (path === '/api/login' && request.method === 'POST') {
      await login(request, response);
    } else if (path === '/api/logout' && request.method === 'POST') {
      // Invalida TODAS as sessões do usuário (inclusive um token copiado), não só o cookie deste navegador.
      if (response.locals.identity) {
        await sessionState.bumpSessionVersion(response.locals.identity.userId);
      }

      clearSession(response);
      response.status(204).end();
    } else if (path === '/api/usuarios/me' && (request.method === 'GET' || request.method === 'HEAD')) {
      await me(response);
    } else {
      next();
    }
  };
}
