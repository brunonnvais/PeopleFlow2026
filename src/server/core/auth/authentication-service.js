// Login próprio do PeopleFlow (F-01): usuário e senha. Resultado é só a identidade { userId }; perfis e permissões
// continuam vindo do banco a cada requisição (F35). Falha sempre genérica: não revela se o usuário existe ou está inativo.
import { randomBytes } from 'node:crypto';
import { DomainError } from '../shared/errors.js';
import { hashPassword, verifyPassword } from './password.js';

export const LOGIN_MAX_LENGTH = 100;

/** Usuário ou senha inválidos (mensagem única, sem detalhe). */
export class AuthenticationError extends DomainError {
  constructor() {
    super('invalid-credentials', 'Usuário ou senha inválidos.');
  }
}

/** Tentativas demais em pouco tempo. */
export class TooManyAttemptsError extends DomainError {
  constructor() {
    super('too-many-attempts', 'Muitas tentativas. Aguarde alguns minutos e tente novamente.');
  }
}

/** Login normalizado: sem espaços nas pontas, minúsculas. */
export function normalizeLogin(login) {
  return typeof login === 'string' ? login.trim().toLowerCase() : '';
}

// Hash real de uma senha aleatória que ninguém conhece (gerado uma vez): equaliza o tempo de resposta quando o
// usuário não existe, para o tempo não revelar quais logins existem.
let dummyHash;
const getDummyHash = () => (dummyHash ??= hashPassword(randomBytes(32).toString('base64')));

/**
 * @param {{ credentials: { findByLogin(login: string): Promise<{ userId: string, passwordHash: string, active: boolean }|null> },
 *           limiter: ReturnType<typeof import('./attempt-limiter.js').createAttemptLimiter> }} deps
 */
export function createAuthenticationService({ credentials, limiter }) {
  return Object.freeze({
    /**
     * @param {{ login: unknown, password: unknown, clientKey: string }} input clientKey = origem da requisição (ex.: IP)
     * @returns {Promise<{ userId: string }>}
     */
    async login({ login, password, clientKey }) {
      const normalized = normalizeLogin(login);
      const limiterKey = `${clientKey}|${normalized}`;
      if (limiter.isBlocked(limiterKey)) {
        throw new TooManyAttemptsError();
      }

      const valid = normalized !== '' && normalized.length <= LOGIN_MAX_LENGTH && typeof password === 'string';
      const record = valid ? await credentials.findByLogin(normalized) : null;
      const passwordMatches = await verifyPassword(
        typeof password === 'string' ? password : '',
        record?.passwordHash ?? (await getDummyHash()),
      );

      if (!record || !passwordMatches || record.active !== true) {
        limiter.registerFailure(limiterKey);
        throw new AuthenticationError();
      }

      limiter.reset(limiterKey);
      return { userId: record.userId };
    },
  });
}
