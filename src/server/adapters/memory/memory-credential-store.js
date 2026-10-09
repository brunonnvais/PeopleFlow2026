// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Credenciais de login (F-01) em memória, para testes. Login único (comparação exata do
// login já normalizado). A situação ativo/inativo vem do usuário do repositório de acesso (F35).
// Versão de sessão por usuário: incrementada no "Sair", invalida todos os tokens anteriores do usuário.
import { transactional } from './memory-transaction.js';
import { ValidationError } from '../../core/shared/errors.js';

/** @param {{ accessStore: { getUser(id: string): Promise<{ active: boolean }|null> } }} deps */
export function createMemoryCredentialStore({ accessStore }) {
  const byLogin = new Map();
  const sessionVersions = new Map();
  const versionOf = (userId) => sessionVersions.get(userId) ?? 0;

  return Object.freeze({
    ...transactional([byLogin, sessionVersions]),

    async findByLogin(login) {
      const credential = byLogin.get(login);
      if (!credential) {
        return null;
      }

      const user = await accessStore.getUser(credential.userId);
      return user
        ? {
            userId: credential.userId,
            login,
            passwordHash: credential.passwordHash,
            active: user.active,
            sessionVersion: versionOf(credential.userId),
          }
        : null;
    },

    async findLoginByUserId(userId) {
      return [...byLogin.entries()].find(([, credential]) => credential.userId === userId)?.[0] ?? null;
    },

    /** Situação para validar a sessão a cada requisição: ativo, versão de sessão atual e login; null se o usuário não existe. */
    async getSessionState(userId) {
      const user = await accessStore.getUser(userId);
      if (!user) return null;
      const login = [...byLogin.entries()].find(([, credential]) => credential.userId === userId)?.[0] ?? null;
      return { active: user.active, sessionVersion: versionOf(userId), login };
    },

    /** Invalida todas as sessões do usuário (ex.: "Sair"). */
    async bumpSessionVersion(userId) {
      sessionVersions.set(userId, versionOf(userId) + 1);
    },

    /** Define login e senha (hash) de um usuário existente. Login de outro usuário é recusado. */
    async setCredentials(userId, login, passwordHash) {
      if (!(await accessStore.getUser(userId))) {
        throw new TypeError('Usuário inexistente.');
      }

      const owner = byLogin.get(login);
      if (owner && owner.userId !== userId) {
        throw new ValidationError('duplicate-login', 'Login já usado por outro usuário.', { field: 'login' });
      }

      for (const [existingLogin, credential] of byLogin) {
        if (credential.userId === userId) {
          byLogin.delete(existingLogin);
        }
      }

      byLogin.set(login, { userId, passwordHash });
    },
  });
}
