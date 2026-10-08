// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Credenciais de login (F-01) em memória, para testes. Login único (comparação exata do
// login já normalizado). A situação ativo/inativo vem do usuário do repositório de acesso (F35).
import { transactional } from './memory-transaction.js';
import { ValidationError } from '../../core/shared/errors.js';

/** @param {{ accessStore: { getUser(id: string): Promise<{ active: boolean }|null> } }} deps */
export function createMemoryCredentialStore({ accessStore }) {
  const byLogin = new Map();

  return Object.freeze({
    ...transactional([byLogin]),

    async findByLogin(login) {
      const credential = byLogin.get(login);
      if (!credential) {
        return null;
      }

      const user = await accessStore.getUser(credential.userId);
      return user ? { userId: credential.userId, login, passwordHash: credential.passwordHash, active: user.active } : null;
    },

    async findLoginByUserId(userId) {
      return [...byLogin.entries()].find(([, credential]) => credential.userId === userId)?.[0] ?? null;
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
