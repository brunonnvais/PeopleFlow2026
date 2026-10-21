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

/**
 * Caixa de saída de e-mails. Sem SMTP (desenvolvimento/teste): grava a mensagem em vez de enviar ("stored"). 1.1-A7 (U-4),
 * com `deliver`: grava como "pendente", na transação de quem chama, e o entregador manda depois do commit.
 */
export function createPrismaOutbox({ db }, { clock = () => new Date(), newId = randomUUID, deliver = false, root = null } = {}) {
  const ERASED = ''; // texto apagado depois da entrega (a senha provisória e o link não ficam no banco)
  // Revisão da A7 (U-4): o entregador usa SEMPRE o cliente raiz, fora de qualquer transação aberta — assim nunca vê (nem
  // manda) um e-mail de uma transação que ainda não confirmou, e não segura bloqueios dela. Só send() usa a transação.
  const worker = root ? () => root : db;
  return Object.freeze({
    async send({ to, subject, text, kind }) {
      const now = clock();
      await db().emailOutbox.create({
        data: {
          id: newId(),
          sentAt: now,
          toAddress: to,
          subject,
          body: text,
          kind,
          ...(deliver ? { status: 'pending', nextAttemptAt: now } : {}),
        },
      });
    },
    /** 1.1-A7: toma os pendentes vencidos (pendente → enviando, condicional: um entregador por e-mail). */
    async claimDue(now, limit) {
      const candidates = await worker().emailOutbox.findMany({
        where: { status: 'pending', nextAttemptAt: { lte: now } },
        orderBy: { seq: 'asc' },
        take: limit,
      });
      const claimed = [];
      for (const row of candidates) {
        const { count } = await worker().emailOutbox.updateMany({
          // revisão: confere de novo o prazo e as tentativas (outro entregador pode ter tentado no meio)
          where: { id: row.id, status: 'pending', attempts: row.attempts, nextAttemptAt: { lte: now } },
          data: { status: 'sending', nextAttemptAt: now },
        });
        if (count === 1)
          claimed.push({ id: row.id, to: row.toAddress, subject: row.subject, text: row.body, kind: row.kind, attempts: row.attempts });
      }

      return claimed;
    },
    async markSent(id, at, attempts) {
      await worker().emailOutbox.updateMany({
        where: { id, status: 'sending' },
        data: { status: 'sent', deliveredAt: at, attempts, body: ERASED, lastError: null, nextAttemptAt: null },
      });
    },
    async markRetry(id, { attempts, lastError, nextAttemptAt }) {
      await worker().emailOutbox.updateMany({
        where: { id, status: 'sending' },
        data: { status: 'pending', attempts, lastError, nextAttemptAt },
      });
    },
    async markFailed(id, { attempts, lastError }) {
      await worker().emailOutbox.updateMany({
        where: { id, status: 'sending' },
        data: { status: 'failed', attempts, lastError, body: ERASED, nextAttemptAt: null },
      });
    },
    /** "Enviando" há muito tempo (o servidor caiu no meio): volta a pendente. */
    async releaseStale(before) {
      const { count } = await worker().emailOutbox.updateMany({
        where: { status: 'sending', nextAttemptAt: { lt: before } },
        data: { status: 'pending' },
      });
      return count;
    },
    /**
     * Revisão da A7: um e-mail de acesso novo (reenvio) substitui os antigos ainda não entregues para a mesma pessoa — na
     * transação do reenvio. O texto (com a senha que já não vale) é apagado e o antigo não sai mais.
     */
    async supersede(to, kinds) {
      await db().emailOutbox.updateMany({
        where: { toAddress: to, kind: { in: kinds }, status: 'pending' },
        data: { status: 'superseded', body: ERASED, nextAttemptAt: null },
      });
    },
    /** QA da A7: situação do e-mail mais recente para o endereço (para o aviso da tela: entregue ou na fila). */
    async latestStatus(to, kinds = null) {
      const row = await worker().emailOutbox.findFirst({
        where: { toAddress: to, ...(kinds ? { kind: { in: kinds } } : {}) },
        orderBy: { seq: 'desc' },
        select: { status: true },
      });
      return row?.status ?? null;
    },
    /** 1.1-A7 (A7-6): últimos envios para o Administrador — SEM o texto. */
    async recent(limit = 50) {
      const rows = await worker().emailOutbox.findMany({
        where: { status: { not: 'stored' } },
        orderBy: { seq: 'desc' },
        take: limit,
        select: { id: true, sentAt: true, toAddress: true, kind: true, status: true, attempts: true, deliveredAt: true, lastError: true },
      });
      return rows.map((row) => ({
        id: row.id,
        createdAt: iso(row.sentAt),
        to: row.toAddress,
        kind: row.kind,
        status: row.status,
        attempts: row.attempts,
        deliveredAt: row.deliveredAt ? iso(row.deliveredAt) : null,
        lastError: row.lastError,
      }));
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
