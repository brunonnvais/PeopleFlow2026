// b5 — Senha da própria pessoa (v2.4 6.6): troca (obrigatória na provisória — L4 — e a cada 90 dias — L7), "esqueci a
// senha" (L5) e redefinição pelo link. É a própria pessoa cuidando da credencial dela: não passa pela fila de aprovação
// (a D10 trata de alteração de dados do sistema; a senha nunca vira dado visível a ninguém).
// Segurança: o link é de uso único, vale 30 min (P-95) e só o hash SHA-256 fica no banco; a resposta do "esqueci a senha"
// é sempre a mesma (não revela se o e-mail existe) e o trabalho acontece depois da resposta; tentativas limitadas.
import { createHash, randomBytes } from 'node:crypto';
import { AccessDeniedError, ValidationError } from '../shared/errors.js';
import { TooManyAttemptsError, normalizeLogin } from './authentication-service.js';
import { hashPassword, verifyPassword } from './password.js';
import { PASSWORD_HISTORY_SIZE, RESET_LINK_MINUTES, assertStrongPassword, isRecentPassword } from './password-policy.js';

export const RESET_REQUESTED_MESSAGE =
  'Se o e-mail estiver cadastrado, você vai receber um link para criar uma nova senha. O link vale 30 minutos e só pode ser usado uma vez.';
export const INVALID_LINK_MESSAGE = 'Este link é inválido, já foi usado ou venceu. Peça um novo em "Esqueci a senha".';

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

/**
 * @param {{ credentials: object, resetTokens: object, emailSender: { send(message: object): Promise<void> }|null,
 *           clock?: () => Date, appOrigin: string, requestLimiter: object, resetLimiter: object,
 *           logger?: { warn: Function, error: Function }, random?: (size: number) => Buffer }} deps
 *   clock — relógio das regras de senha (data simulada só em desenvolvimento/teste).
 */
export function createAccountService({
  credentials,
  resetTokens,
  emailSender,
  clock = () => new Date(),
  appOrigin,
  requestLimiter,
  resetLimiter,
  logger = { warn() {}, error() {} },
  random = randomBytes,
}) {
  /** Grava a senha nova depois das regras (força e as 5 últimas) e encerra as outras sessões. */
  async function storeNewPassword(account, next) {
    assertStrongPassword(next, { login: account.login });
    if (await isRecentPassword(next, [account.passwordHash, ...account.passwordHistory])) {
      throw new ValidationError('reused-password', `A nova senha não pode ser igual a nenhuma das ${PASSWORD_HISTORY_SIZE} últimas.`, {
        field: 'novaSenha',
      });
    }

    await credentials.setPassword(account.userId, {
      passwordHash: await hashPassword(next),
      passwordHistory: [account.passwordHash, ...account.passwordHistory].slice(0, PASSWORD_HISTORY_SIZE - 1),
      passwordChangedAt: clock().toISOString(),
      mustChangePassword: false,
      temporaryPasswordExpiresAt: null,
    });
    await credentials.bumpSessionVersion(account.userId); // senha nova: as sessões antigas caem
  }

  /** O trabalho do "esqueci a senha", feito depois da resposta (o tempo não revela se o e-mail existe). */
  async function sendResetLink(login) {
    const account = await credentials.findByLogin(login);
    if (!account || account.active !== true) return;
    if (!emailSender) {
      logger.warn('Esqueci a senha: envio de e-mail indisponível neste ambiente (D53).', {});
      return;
    }

    const now = clock();
    const token = random(32).toString('base64url');
    await resetTokens.invalidateFor(account.userId, now.toISOString());
    await resetTokens.insert({
      tokenHash: sha256(token),
      userId: account.userId,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + RESET_LINK_MINUTES * 60_000).toISOString(),
    });
    // O token vai no fragmento (#): o navegador não o envia ao servidor ao abrir a página (não aparece em log de acesso).
    await emailSender.send({
      to: account.login,
      kind: 'redefinir-senha',
      subject: 'PeopleFlow: criar uma nova senha',
      text: [
        'Olá.',
        '',
        'Recebemos um pedido para criar uma nova senha do PeopleFlow para este e-mail.',
        `Para criar a nova senha, abra: ${appOrigin}/redefinir-senha#token=${token}`,
        '',
        `O link vale ${RESET_LINK_MINUTES} minutos e só pode ser usado uma vez.`,
        'Se você não pediu, ignore este e-mail: a senha atual continua valendo.',
      ].join('\n'),
    });
  }

  /** Link utilizável: existe, não foi usado, não venceu e a conta está ativa; senão "inválido, usado ou vencido". */
  async function usableLink(token) {
    const invalid = () => new ValidationError('invalid-link', INVALID_LINK_MESSAGE, { field: 'token' });
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) throw invalid();
    const found = await resetTokens.find(sha256(token));
    const now = clock();
    if (!found || found.usedAt || new Date(found.expiresAt).getTime() < now.getTime()) throw invalid();
    const account = await credentials.findAccount(found.userId);
    if (!account || account.active !== true) throw invalid();
    return { found, account, now };
  }

  return Object.freeze({
    /** Troca pela própria pessoa logada: exige a senha atual. */
    async changePassword(identity, { current, next }) {
      const account = identity?.userId ? await credentials.findAccount(identity.userId) : null;
      if (!account || account.active !== true) throw new AccessDeniedError();
      if (!(await verifyPassword(typeof current === 'string' ? current : '', account.passwordHash))) {
        throw new ValidationError('wrong-password', 'A senha atual não confere.', { field: 'senhaAtual' });
      }

      await storeNewPassword(account, next);
      return { userId: account.userId };
    },

    /**
     * "Esqueci a senha": sempre a mesma resposta. Limite por origem e por e-mail (contado antes de tudo).
     * @returns {{ message: string, done: Promise<void> }} done = o trabalho em segundo plano (os testes esperam por ele)
     */
    requestReset({ email, clientKey }) {
      const login = normalizeLogin(email);
      const emailKey = `${clientKey}|${login.slice(0, 254)}`;
      if (!requestLimiter.tryAcquire(clientKey)) throw new TooManyAttemptsError(requestLimiter.retryAfterSeconds(clientKey));
      if (!requestLimiter.tryAcquire(emailKey)) throw new TooManyAttemptsError(requestLimiter.retryAfterSeconds(emailKey));
      const done =
        login && login.length <= 254
          ? sendResetLink(login).catch((error) => logger.error('Esqueci a senha: falha no envio.', { error }))
          : Promise.resolve();
      return { message: RESET_REQUESTED_MESSAGE, done };
    },

    /** Redefine pelo link: uso único, validade curta; senha fraca ou repetida não gasta o link. */
    /**
     * Confere o link ao abrir a página (QA do b5): inválido, usado ou vencido → a mensagem, sem o formulário. Não gasta o
     * link e conta no mesmo limite de tentativas da redefinição.
     */
    async verifyResetLink({ token, clientKey }) {
      if (!resetLimiter.tryAcquire(clientKey)) throw new TooManyAttemptsError(resetLimiter.retryAfterSeconds(clientKey));
      await usableLink(token);
    },

    async resetPassword({ token, next, clientKey }) {
      if (!resetLimiter.tryAcquire(clientKey)) throw new TooManyAttemptsError(resetLimiter.retryAfterSeconds(clientKey));
      const invalid = () => new ValidationError('invalid-link', INVALID_LINK_MESSAGE, { field: 'token' });
      const { found, account, now } = await usableLink(token);

      assertStrongPassword(next, { login: account.login }); // antes de gastar o link: dá para tentar de novo
      if (await isRecentPassword(next, [account.passwordHash, ...account.passwordHistory])) {
        throw new ValidationError('reused-password', `A nova senha não pode ser igual a nenhuma das ${PASSWORD_HISTORY_SIZE} últimas.`, {
          field: 'novaSenha',
        });
      }

      if (!(await resetTokens.markUsed(found.tokenHash, now.toISOString()))) throw invalid(); // corrida: um só usa
      await storeNewPassword(account, next);
      resetLimiter.reset(clientKey);
    },
  });
}
