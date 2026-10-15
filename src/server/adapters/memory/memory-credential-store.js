// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Credenciais de login (F-01) em memória, para testes. Login único (comparação exata do
// login já normalizado). A situação ativo/inativo vem do usuário do repositório de acesso (F35).
// Versão de sessão por usuário: incrementada no "Sair", invalida todos os tokens anteriores do usuário.
// b5: senha provisória (troca obrigatória), data da última troca, validade da provisória, hashes das últimas senhas e o
// vínculo ao cadastro do colaborador (um usuário por colaborador).
import { transactional } from './memory-transaction.js';
import { ValidationError } from '../../core/shared/errors.js';

/** @param {{ accessStore: { getUser(id: string): Promise<{ active: boolean }|null> }, clock?: () => Date }} deps */
export function createMemoryCredentialStore({ accessStore, clock = () => new Date() }) {
  const accounts = new Map(); // userId → conta (login, hash, situação da senha, vínculo)
  const sessionVersions = new Map();
  const versionOf = (userId) => sessionVersions.get(userId) ?? 0;
  const byLogin = (login) => [...accounts.entries()].find(([, account]) => account.login === login);
  const view = (userId, account, user) => ({
    userId,
    login: account.login,
    passwordHash: account.passwordHash,
    active: user.active,
    sessionVersion: versionOf(userId),
    mustChangePassword: account.mustChangePassword === true,
    passwordChangedAt: account.passwordChangedAt ?? null,
    temporaryPasswordExpiresAt: account.temporaryPasswordExpiresAt ?? null,
    passwordHistory: [...(account.passwordHistory ?? [])],
    collaboratorId: account.collaboratorId ?? null,
  });

  return Object.freeze({
    ...transactional([accounts, sessionVersions]),

    async findByLogin(login) {
      const found = byLogin(login);
      if (!found || !found[1].passwordHash) return null;
      const user = await accessStore.getUser(found[0]);
      return user ? view(found[0], found[1], user) : null;
    },

    /** Conta completa de um usuário (para troca de senha e telas de usuários); null se não tem login. */
    async findAccount(userId) {
      const account = accounts.get(userId);
      const user = account ? await accessStore.getUser(userId) : null;
      return user ? view(userId, account, user) : null;
    },

    async findLoginByUserId(userId) {
      return accounts.get(userId)?.login ?? null;
    },

    /** Situação para validar a sessão a cada requisição; null se o usuário não existe. */
    async getSessionState(userId) {
      const user = await accessStore.getUser(userId);
      if (!user) return null;
      const account = accounts.get(userId) ?? {};
      return {
        active: user.active,
        sessionVersion: versionOf(userId),
        login: account.login ?? null,
        mustChangePassword: account.mustChangePassword === true,
        passwordChangedAt: account.passwordChangedAt ?? null,
      };
    },

    /** Invalida todas as sessões do usuário (ex.: "Sair"). */
    async bumpSessionVersion(userId) {
      sessionVersions.set(userId, versionOf(userId) + 1);
    },

    /** Define login e senha (hash) de um usuário existente (seed de teste): senha definitiva, trocada agora. */
    async setCredentials(userId, login, passwordHash) {
      if (!(await accessStore.getUser(userId))) throw new TypeError('Usuário inexistente.');
      const owner = byLogin(login);
      if (owner && owner[0] !== userId) {
        throw new ValidationError('duplicate-login', 'Login já usado por outro usuário.', { field: 'login' });
      }

      const current = accounts.get(userId) ?? {};
      accounts.set(userId, {
        ...current,
        login,
        passwordHash,
        mustChangePassword: false,
        passwordChangedAt: clock().toISOString(),
        temporaryPasswordExpiresAt: null,
      });
    },

    /** Grava a senha nova (troca, redefinição ou provisória), com histórico e situação da troca. */
    async setPassword(userId, { passwordHash, passwordHistory, passwordChangedAt, mustChangePassword, temporaryPasswordExpiresAt }) {
      const current = accounts.get(userId);
      if (!current) throw new TypeError('Usuário sem login.');
      accounts.set(userId, {
        ...current,
        passwordHash,
        passwordHistory: [...(passwordHistory ?? [])],
        passwordChangedAt: passwordChangedAt ?? null,
        mustChangePassword: mustChangePassword === true,
        temporaryPasswordExpiresAt: temporaryPasswordExpiresAt ?? null,
      });
    },

    /** Vincula (ou desvincula, null) o usuário ao colaborador. Um usuário por colaborador. */
    async setCollaborator(userId, collaboratorId) {
      const current = accounts.get(userId);
      if (!current) throw new TypeError('Usuário sem login.');
      const other = collaboratorId
        ? [...accounts.entries()].find(([id, account]) => id !== userId && account.collaboratorId === collaboratorId)
        : null;
      if (other)
        throw new ValidationError('collaborator-linked', 'Este colaborador já está vinculado a outro usuário.', { field: 'colaborador' });
      accounts.set(userId, { ...current, collaboratorId: collaboratorId ?? null });
    },

    async findByCollaborator(collaboratorId) {
      return [...accounts.entries()].find(([, account]) => account.collaboratorId === collaboratorId)?.[0] ?? null;
    },
  });
}
