// b5 — Senha da própria pessoa (v2.4 6.6): troca (obrigatória na provisória — L4 — e a cada 90 dias — L7), "esqueci a
// senha" (L5) e redefinição pelo link. É a própria pessoa cuidando da credencial dela: não passa pela fila de aprovação
// (a D10 trata de alteração de dados do sistema; a senha nunca vira dado visível a ninguém). Mas a troca ALTERA o cadastro
// do usuário, e a F37 manda registrar toda alteração de dado: cada troca (pela pessoa ou pelo link) vai para a trilha na
// mesma transação, com quem, quando e o que mudou — nunca a senha nem o hash (QA da homologação, b10).
// Segurança: o link é de uso único, vale 30 min (P-95) e só o hash SHA-256 fica no banco; a resposta do "esqueci a senha"
// é sempre a mesma (não revela se o e-mail existe) e o trabalho acontece depois da resposta; tentativas limitadas.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { AccessDeniedError, ValidationError } from '../shared/errors.js';
import { TooManyAttemptsError, normalizeLogin } from './authentication-service.js';
import { hashPassword, verifyPassword } from './password.js';
import { PASSWORD_HISTORY_SIZE, RESET_LINK_MINUTES, assertStrongPassword, isRecentPassword } from './password-policy.js';
import { isSafeRecipient } from '../email/mailbox.js';
import { AUTOMATIC_FOOTER } from '../email/central-notice.js';

export const RESET_REQUESTED_MESSAGE =
  'Se o e-mail estiver cadastrado, você vai receber um link para criar uma nova senha. O link vale 30 minutos e só pode ser usado uma vez.';
export const INVALID_LINK_MESSAGE = 'Este link é inválido, já foi usado ou venceu. Peça um novo em "Esqueci a senha".';

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

/**
 * @param {{ credentials: object, resetTokens: object, emailSender: { send(message: object): Promise<void> }|null,
 *           clock?: () => Date, appOrigin: string, requestLimiter: object, emailLimiter?: object, resetLimiter: object,
 *           logger?: { warn: Function, error: Function }, random?: (size: number) => Buffer,
 *           audit: { record(entry: object): Promise<object> }, transaction?: (work: () => Promise<any>) => Promise<any> }} deps
 *   clock — relógio das regras de senha (data simulada só em desenvolvimento/teste). A trilha usa o relógio real dela.
 */
export function createAccountService({
  credentials,
  resetTokens,
  emailSender,
  clock = () => new Date(),
  appOrigin,
  requestLimiter,
  emailLimiter = requestLimiter,
  resetLimiter,
  logger = { warn() {}, error() {} },
  random = randomBytes,
  audit,
  transaction = (work) => work(),
}) {
  if (!audit) throw new TypeError('createAccountService exige a trilha de auditoria (F37).');

  /**
   * Grava a senha nova depois das regras (força e as 5 últimas), encerra as outras sessões e registra na trilha, tudo na
   * mesma transação. via: 'troca' (a própria pessoa, logada) ou 'link' ("esqueci a senha").
   */
  async function storeNewPassword(account, next, { via, correlationId }) {
    assertStrongPassword(next, { login: account.login });
    if (await isRecentPassword(next, [account.passwordHash, ...account.passwordHistory])) {
      throw new ValidationError('reused-password', `A nova senha não pode ser igual a nenhuma das ${PASSWORD_HISTORY_SIZE} últimas.`, {
        field: 'novaSenha',
      });
    }

    const passwordHash = await hashPassword(next);
    const passwordChangedAt = clock().toISOString();
    await transaction(async () => {
      await credentials.setPassword(account.userId, {
        passwordHash,
        passwordHistory: [account.passwordHash, ...account.passwordHistory].slice(0, PASSWORD_HISTORY_SIZE - 1),
        passwordChangedAt,
        mustChangePassword: false,
        temporaryPasswordExpiresAt: null,
      });
      await credentials.bumpSessionVersion(account.userId); // senha nova: as sessões antigas caem
      await audit.record({
        actorUserId: account.userId,
        operation: 'update',
        entityType: 'user',
        entityId: account.userId,
        // Só o que muda no cadastro, sem a senha nem o hash.
        before: { mustChangePassword: account.mustChangePassword === true, passwordChangedAt: account.passwordChangedAt ?? null },
        after: { mustChangePassword: false, passwordChangedAt, password: via === 'link' ? 'redefinida pelo link' : 'trocada' },
        correlationId: correlationId || `senha-${randomUUID()}`,
        context: { actorLogin: account.login },
      });
    });
  }

  /** O trabalho do "esqueci a senha", feito depois da resposta (o tempo não revela se o e-mail existe). */
  async function sendResetLink(login) {
    const account = await credentials.findByLogin(login);
    if (!account || account.active !== true) return;
    // E-SEC-1: login gravado que não é destinatário seguro não recebe e-mail (a resposta à pessoa é sempre a mesma)
    if (!isSafeRecipient(account.login)) {
      logger.warn('Esqueci a senha: o login não é um destinatário de e-mail aceito (E-SEC-1); nada enviado.', {});
      return;
    }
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
        '',
        AUTOMATIC_FOOTER, // NSI-364: remetente "não responda"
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
    async changePassword(identity, { current, next, correlationId }) {
      const account = identity?.userId ? await credentials.findAccount(identity.userId) : null;
      if (!account || account.active !== true) throw new AccessDeniedError();
      if (!(await verifyPassword(typeof current === 'string' ? current : '', account.passwordHash))) {
        throw new ValidationError('wrong-password', 'A senha atual não confere.', { field: 'senhaAtual' });
      }

      await storeNewPassword(account, next, { via: 'troca', correlationId });
      return { userId: account.userId };
    },

    /**
     * "Esqueci a senha": sempre a mesma resposta. Limite por origem e por e-mail (contado antes de tudo).
     * @returns {{ message: string, done: Promise<void> }} done = o trabalho em segundo plano (os testes esperam por ele)
     */
    requestReset({ email, clientKey }) {
      const login = normalizeLogin(email);
      // 1.2.2: por e-mail sem o IP (atrás do Docker Desktop o IP é o mesmo para todos); por IP, desligável
      const emailKey = login.slice(0, 254);
      if (!requestLimiter.tryAcquire(clientKey)) throw new TooManyAttemptsError(requestLimiter.retryAfterSeconds(clientKey));
      if (!emailLimiter.tryAcquire(emailKey)) {
        requestLimiter.release(clientKey);
        throw new TooManyAttemptsError(emailLimiter.retryAfterSeconds(emailKey));
      }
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

    async resetPassword({ token, next, clientKey, correlationId }) {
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
      await storeNewPassword(account, next, { via: 'link', correlationId });
      resetLimiter.reset(clientKey);
    },
  });
}
