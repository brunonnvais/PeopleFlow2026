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
export function createMemoryOutbox({ clock = () => new Date(), newId = randomUUID, deliver = false } = {}) {
  const messages = new Map();
  const update = (id, fromStatus, change) => {
    const message = messages.get(id);
    if (message && message.status === fromStatus) messages.set(id, { ...message, ...change });
  };
  return Object.freeze({
    ...transactional([messages]),
    async send({ to, subject, text, kind }) {
      const id = newId();
      const now = clock();
      messages.set(id, {
        id,
        sentAt: now.toISOString(),
        to,
        subject,
        text,
        kind,
        status: deliver ? 'pending' : 'stored',
        attempts: 0,
        nextAttemptAt: deliver ? now.toISOString() : null,
        deliveredAt: null,
        lastError: null,
      });
    },
    async claimDue(now, limit) {
      const due = [...messages.values()]
        .filter((message) => message.status === 'pending' && message.nextAttemptAt <= now.toISOString())
        .slice(0, limit);
      for (const message of due) update(message.id, 'pending', { status: 'sending', nextAttemptAt: now.toISOString() });
      return due.map(({ id, to, subject, text, kind, attempts }) => ({ id, to, subject, text, kind, attempts }));
    },
    async markSent(id, at, attempts) {
      update(id, 'sending', { status: 'sent', deliveredAt: at.toISOString(), attempts, text: '', lastError: null, nextAttemptAt: null });
    },
    async markRetry(id, { attempts, lastError, nextAttemptAt }) {
      update(id, 'sending', { status: 'pending', attempts, lastError, nextAttemptAt: nextAttemptAt.toISOString() });
    },
    async markFailed(id, { attempts, lastError }) {
      update(id, 'sending', { status: 'failed', attempts, lastError, text: '', nextAttemptAt: null });
    },
    async releaseStale(before) {
      let count = 0;
      for (const message of messages.values()) {
        if (message.status === 'sending' && message.nextAttemptAt < before.toISOString()) {
          update(message.id, 'sending', { status: 'pending', attempts: message.attempts + 1 });
          count += 1;
        }
      }

      return count;
    },
    async latestStatus(to, kinds = null) {
      return (
        [...messages.values()].reverse().find((message) => message.to === to && (!kinds || kinds.includes(message.kind)))?.status ?? null
      );
    },
    async supersede(to, kinds) {
      for (const message of messages.values()) {
        if (message.to === to && kinds.includes(message.kind))
          update(message.id, 'pending', { status: 'superseded', text: '', nextAttemptAt: null });
      }
    },
    async recent(limit = 50) {
      return [...messages.values()]
        .filter((message) => message.status !== 'stored')
        .reverse()
        .slice(0, limit)
        .map(({ id, sentAt, to, kind, status, attempts, deliveredAt, lastError }) => ({
          id,
          createdAt: sentAt,
          to,
          kind,
          status,
          attempts,
          deliveredAt,
          lastError,
        }));
    },
    /** Mais recentes primeiro. */
    async list() {
      return [...messages.values()].reverse();
    },
  });
}
