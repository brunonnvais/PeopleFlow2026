// Repositórios do b5 sobre Prisma/MySQL: links de "esqueci a senha" (só o hash SHA-256 do token; uso único condicionado
// a used_at IS NULL) e a caixa de saída de e-mails — SÓ desenvolvimento e teste (D53: o serviço do TI entra depois).
import { randomUUID } from 'node:crypto';

const iso = (date) => (date ? date.toISOString() : null);

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaResetTokenStore({ db }) {
  return Object.freeze({
    async insert({ tokenHash, userId, createdAt, expiresAt }) {
      await db().passwordResetToken.create({ data: { tokenHash, userId, createdAt: new Date(createdAt), expiresAt: new Date(expiresAt) } });
    },
    async find(tokenHash) {
      const row = await db().passwordResetToken.findUnique({ where: { tokenHash } });
      return row
        ? { tokenHash, userId: row.userId, createdAt: iso(row.createdAt), expiresAt: iso(row.expiresAt), usedAt: iso(row.usedAt) }
        : null;
    },
    /** Uso único sob concorrência: só marca se ainda não foi usado; true se este chamador usou. */
    async markUsed(tokenHash, usedAt) {
      const { count } = await db().passwordResetToken.updateMany({
        where: { tokenHash, usedAt: null },
        data: { usedAt: new Date(usedAt) },
      });
      return count === 1;
    },
    async invalidateFor(userId, usedAt) {
      await db().passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date(usedAt) } });
    },
  });
}

/** Caixa de saída de e-mails (desenvolvimento/teste): grava a mensagem em vez de enviar. */
export function createPrismaOutbox({ db }, { clock = () => new Date(), newId = randomUUID } = {}) {
  return Object.freeze({
    async send({ to, subject, text, kind }) {
      await db().emailOutbox.create({ data: { id: newId(), sentAt: clock(), toAddress: to, subject, body: text, kind } });
    },
    /** Mais recentes primeiro (até 200). */
    async list() {
      const rows = await db().emailOutbox.findMany({ orderBy: { seq: 'desc' }, take: 200 });
      return rows.map((row) => ({
        id: row.id,
        sentAt: iso(row.sentAt),
        to: row.toAddress,
        subject: row.subject,
        text: row.body,
        kind: row.kind,
      }));
    },
  });
}
