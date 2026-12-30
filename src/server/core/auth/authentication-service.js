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

/** b5 (L3, P-95): senha certa, mas provisória e vencida (24 h). Só aparece depois da senha certa: não revela contas. */
export class ProvisionalPasswordExpiredError extends DomainError {
  constructor() {
    super('provisional-expired', 'A senha provisória venceu. Use "Esqueci a senha" para receber um link e criar a sua senha.');
  }
}

/** Tentativas demais em pouco tempo. */
export class TooManyAttemptsError extends DomainError {
  /** @param {number} retryAfterSeconds segundos até liberar (vai no cabeçalho Retry-After) */
  constructor(retryAfterSeconds) {
    super(
      'too-many-attempts',
      retryAfterSeconds > 0 && retryAfterSeconds < 60
        ? `Muitas tentativas. Aguarde ${retryAfterSeconds} segundo${retryAfterSeconds === 1 ? '' : 's'} e tente novamente.`
        : 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
    );
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * 1.1-login-trilha (achado da subida de 10/11: o log do container some quando ele é recriado): todo login, aceito ou
 * recusado, vai para a trilha de auditoria (banco, append-only, na cópia cifrada).
 * - Aceito: ator = a própria pessoa; entidade "session" = o id dela.
 * - Recusado: ator = LOGIN_SYSTEM_ACTOR; entidade = o id da pessoa SÓ quando o login existe, senão UNKNOWN_LOGIN. Nunca o
 *   texto digitado (pode ser a senha colada no campo errado), nunca a senha, nunca o IP.
 * - Motivo (context.motivo): senha, inativo, provisoria-vencida ou tentativas (o limite barra antes de procurar o login).
 * A resposta ao navegador continua a mesma ("Usuário ou senha inválidos."): a trilha não é vista por quem tenta entrar.
 */
export const LOGIN_ENTITY = 'session';
export const LOGIN_SYSTEM_ACTOR = 'sistema-login';
export const UNKNOWN_LOGIN = 'login-inexistente';

/** Login normalizado: Unicode NFC, sem espaços nas pontas, minúsculas. */
export function normalizeLogin(login) {
  return typeof login === 'string' ? login.normalize('NFC').trim().toLowerCase() : '';
}

// Hash real de uma senha aleatória que ninguém conhece (gerado uma vez): equaliza o tempo de resposta quando o
// usuário não existe, para o tempo não revelar quais logins existem.
let dummyHash;
const getDummyHash = () => (dummyHash ??= hashPassword(randomBytes(32).toString('base64')));

/**
 * Dois controles, contados ANTES de qualquer espera (requisições simultâneas não escapam). 1.2.2 (revisão de 07/11):
 * - por conta (só o login): espera progressiva, sem trancar (createProgressiveDelay). Conferida PRIMEIRO: a tentativa
 *   contra uma conta em espera não gasta o limite da origem. Sem tranca, ninguém deixa a conta de outra pessoa fechada.
 * - por origem (IP): N tentativas sem sucesso, de qualquer login, na janela. Desligável (PF_LIMITE_IP_LOGIN=0) quando o IP
 *   não é confiável — no Docker Desktop todo acesso chega com o mesmo IP e o limite travaria a empresa inteira.
 * A conta acumulando erros gera um aviso no log a cada warnEvery erros seguidos (alguém tentando a senha de outra pessoa).
 *   clock — relógio das regras de senha (b5; data simulada só em desenvolvimento/teste).
 * @param {{ credentials: { findByLogin(login: string): Promise<{ userId: string, passwordHash: string, active: boolean, sessionVersion?: number }|null> },
 *           accountLimiter: ReturnType<typeof import('./attempt-limiter.js').createProgressiveDelay>,
 *           originLimiter: ReturnType<typeof import('./attempt-limiter.js').createAttemptLimiter>,
 *           warnEvery?: number }} deps
 */
export function createAuthenticationService({
  credentials,
  accountLimiter,
  originLimiter,
  clock = () => new Date(),
  audit = null,
  logger = { error() {}, warn() {} },
  warnEvery = 10,
}) {
  /**
   * [DECISÃO TÉCNICA] Falha ao gravar a trilha do login não impede o login nem muda a resposta (o motivo fica no log):
   * a trilha não pode virar um jeito de derrubar o acesso de todos.
   */
  async function trail(operation, userId, motivo, correlationId) {
    if (!audit) return;
    try {
      await audit.record({
        actorUserId: operation === 'login' || operation === 'logout' ? userId : LOGIN_SYSTEM_ACTOR,
        operation,
        entityType: LOGIN_ENTITY,
        entityId: userId ?? UNKNOWN_LOGIN,
        correlationId: correlationId || 'sem-correlation-id',
        context: motivo ? { motivo } : {},
      });
    } catch (error) {
      logger.error('Login: falha ao gravar na trilha.', { error, operation, correlationId });
    }
  }

  return Object.freeze({
    /**
     * @param {{ login: unknown, password: unknown, clientKey: string }} input clientKey = origem da requisição (IP do cliente)
     * @returns {Promise<{ userId: string, sessionVersion: number }>}
     */
    async login({ login, password, clientKey, correlationId = '' }) {
      const normalized = normalizeLogin(login);
      const tooLong = normalized.length > LOGIN_MAX_LENGTH;
      // Login longo demais nunca vira chave (memória): todos caem numa chave só.
      const accountKey = tooLong ? '#login-longo' : normalized;
      const refuse = async (seconds) => {
        await trail('login-failed', null, 'tentativas', correlationId);
        throw new TooManyAttemptsError(seconds);
      };

      // 1.2.2: a conta primeiro — a tentativa barrada pela espera da conta não gasta o limite da origem
      if (accountLimiter.retryAfterSeconds(accountKey) > 0) await refuse(accountLimiter.retryAfterSeconds(accountKey));
      // a origem barrou: a tentativa não foi avaliada e não conta como erro da conta
      if (!originLimiter.tryAcquire(clientKey)) await refuse(originLimiter.retryAfterSeconds(clientKey));
      // corrida (outra tentativa simultânea entrou antes): devolve a vaga da origem
      if (!accountLimiter.tryAcquire(accountKey)) {
        originLimiter.release(clientKey);
        await refuse(accountLimiter.retryAfterSeconds(accountKey));
      }

      const valid = normalized !== '' && !tooLong && typeof password === 'string';
      const record = valid ? await credentials.findByLogin(normalized) : null;
      const passwordMatches = await verifyPassword(
        typeof password === 'string' ? password : '',
        record?.passwordHash ?? (await getDummyHash()),
      );

      if (!record || !passwordMatches || record.active !== true) {
        // a pessoa só quando o login existe; senha errada vem antes de inativo (não revela, na trilha, a senha de um inativo)
        await trail('login-failed', record?.userId ?? null, !record || !passwordMatches ? 'senha' : 'inativo', correlationId);
        const failures = accountLimiter.failures?.(accountKey) ?? 0;
        if (warnEvery > 0 && failures > 0 && failures % warnEvery === 0) {
          // nunca o texto digitado (pode ser a senha colada no campo errado): só a pessoa, quando o login existe
          logger.warn('Login: muitas falhas seguidas na mesma conta.', {
            conta: record?.userId ?? UNKNOWN_LOGIN,
            falhas: failures,
            origem: clientKey,
            correlationId,
          });
        }

        throw new AuthenticationError(); // as tentativas já foram contadas
      }

      accountLimiter.reset(accountKey);
      originLimiter.release(clientKey); // login certo não consome o limite da origem
      // b5: provisória vencida não entra (a troca no 1º acesso exige uma provisória válida).
      if (record.mustChangePassword && record.temporaryPasswordExpiresAt && new Date(record.temporaryPasswordExpiresAt) < clock()) {
        await trail('login-failed', record.userId, 'provisoria-vencida', correlationId);
        throw new ProvisionalPasswordExpiredError();
      }

      await trail('login', record.userId, null, correlationId);
      return { userId: record.userId, sessionVersion: record.sessionVersion ?? 0 };
    },

    /**
     * NSI-349 (Bruno, 30/12): a saída pelo "Sair" também vai para a trilha (quem e quando). Só com sessão válida: sem
     * identidade não há quem registrar. Falha ao gravar não impede a saída (mesma regra do login).
     * @param {{ userId: string, correlationId?: string }} input
     */
    async logout({ userId, correlationId = '' }) {
      if (!userId) return;
      await trail('logout', userId, null, correlationId);
    },
  });
}
