// Credenciais do login próprio (F-01) sobre Prisma/MySQL: colunas login (único) e password_hash da tabela users.
// Mesmo contrato do repositório em memória (adapters/memory/memory-credential-store.js).
import { ValidationError } from '../../core/shared/errors.js';
import { isUniqueViolation } from './prisma-context.js';

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaCredentialStore({ db }) {
  return Object.freeze({
    async findByLogin(login) {
      const user = await db().user.findUnique({ where: { login } });
      return user && user.passwordHash
        ? { userId: user.id, login: user.login, passwordHash: user.passwordHash, active: user.active, sessionVersion: user.sessionVersion }
        : null;
    },

    async findLoginByUserId(userId) {
      return (await db().user.findUnique({ where: { id: userId }, select: { login: true } }))?.login ?? null;
    },

    /** Situação para validar a sessão a cada requisição: ativo e versão de sessão atual; null se o usuário não existe. */
    async getSessionState(userId) {
      const user = await db().user.findUnique({ where: { id: userId }, select: { active: true, sessionVersion: true, login: true } });
      return user ? { active: user.active, sessionVersion: user.sessionVersion, login: user.login ?? null } : null;
    },

    /** Invalida todas as sessões do usuário (ex.: "Sair"): incremento atômico no banco. */
    async bumpSessionVersion(userId) {
      await db().user.updateMany({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
    },

    async setCredentials(userId, login, passwordHash) {
      try {
        const { count } = await db().user.updateMany({ where: { id: userId }, data: { login, passwordHash } });
        if (count === 0) {
          throw new TypeError('Usuário inexistente.');
        }
      } catch (error) {
        if (isUniqueViolation(error, 'login')) {
          throw Object.assign(new ValidationError('duplicate-login', 'Login já usado por outro usuário.', { field: 'login' }), {
            cause: error,
          });
        }

        throw error;
      }
    },
  });
}
