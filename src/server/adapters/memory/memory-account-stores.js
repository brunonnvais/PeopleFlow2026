// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Repositórios em memória do b5 (T-07): links de "esqueci a senha" (só o hash do token,
// uso único) e a caixa de saída de e-mails de desenvolvimento/teste.
import { randomUUID } from 'node:crypto';
import { transactional } from './memory-transaction.js';

export function createMemoryResetTokenStore() {
  const tokens = new Map(); // hash → { userId, createdAt, expiresAt, usedAt }
  return Object.freeze({
    ...transactional([tokens]),
    async insert({ tokenHash, userId, createdAt, expiresAt }) {
      tokens.set(tokenHash, { userId, createdAt, expiresAt, usedAt: null });
    },
    async find(tokenHash) {
      const found = tokens.get(tokenHash);
      return found ? { tokenHash, ...found } : null;
    },
    /** Marca como usado só se ainda não foi (uso único sob concorrência): true se este chamador usou. */
    async markUsed(tokenHash, usedAt) {
      const found = tokens.get(tokenHash);
      if (!found || found.usedAt) return false;
      tokens.set(tokenHash, { ...found, usedAt });
      return true;
    },
    /** Um link novo invalida os anteriores do mesmo usuário. */
    async invalidateFor(userId, usedAt) {
      for (const [hash, token] of tokens) {
        if (token.userId === userId && !token.usedAt) tokens.set(hash, { ...token, usedAt });
      }
    },
  });
}

/** Caixa de saída (também implementa o envio de e-mail de desenvolvimento/teste). */
export function createMemoryOutbox({ clock = () => new Date(), newId = randomUUID } = {}) {
  const messages = new Map();
  return Object.freeze({
    ...transactional([messages]),
    async send({ to, subject, text, kind }) {
      const id = newId();
      messages.set(id, { id, sentAt: clock().toISOString(), to, subject, text, kind });
    },
    /** Mais recentes primeiro. */
    async list() {
      return [...messages.values()].reverse();
    },
  });
}
