// 1.1-A7 (D53; U-4) — Entrega do e-mail DEPOIS do commit. Os casos de uso gravam o e-mail na caixa de saída dentro da própria
// transação (criar usuário, reenviar acesso, esqueci a senha); este entregador pega o que está "pendente" e manda pelo
// transporte (SMTP do TI, adaptador). Falha = nova tentativa com espera crescente; esgotadas as tentativas, "falhou" (o
// Administrador vê e reenvia pela tela, A8). Entregue ou esgotado, o texto é apagado da caixa de saída (a senha provisória e o
// link não ficam no banco). [DECISÃO TÉCNICA] um processo só (a homologação roda um): a "vaga" de cada e-mail é tomada por
// atualização condicional (pendente → enviando), então dois entregadores no mesmo banco não mandam o mesmo e-mail duas vezes.

import { isSafeRecipient } from './mailbox.js';

/** [DECISÃO TÉCNICA] 5 tentativas; espera de 1, 2, 4 e 8 minutos entre elas (A7-3). */
export const MAX_DELIVERY_ATTEMPTS = 5;
export const retryDelayMs = (attempts) => 2 ** (attempts - 1) * 60_000;
/** E-mail preso em "enviando" (o servidor caiu no meio): volta a pendente depois de 5 minutos. */
export const STALE_SENDING_MS = 5 * 60_000;
/** NSI-364: autor das tentativas de envio na trilha (não é um usuário). */
export const EMAIL_ACTOR = 'sistema-email';
export const EMAIL_LOGIN = 'sistema (e-mail)';
/** NSI-364: resultado de cada tentativa, como aparece na trilha. */
export const EMAIL_RESULTS = Object.freeze({
  sent: 'enviado',
  retry: 'não saiu; nova tentativa agendada',
  failed: 'não saiu; tentativas esgotadas',
});

/** Motivo da falha sem dado do e-mail nem da resposta do servidor (pode ecoar endereço ou texto): só o código. */
export function failureReason(error) {
  const parts = [error?.code, error?.responseCode].filter((part) => part !== undefined && part !== null && part !== '');
  return (parts.length > 0 ? parts.join(' ') : 'falha no envio').toString().slice(0, 120);
}

/**
 * @param {{ outbox: { claimDue(now: Date, limit: number): Promise<object[]>, markSent(id: string, at: Date): Promise<void>,
 *                     markRetry(id: string, change: object): Promise<void>, markFailed(id: string, change: object): Promise<void>,
 *                     releaseStale(before: Date): Promise<number> },
 *           transport: { send(message: { from: string, to: string, subject: string, text: string }): Promise<void> },
 *           from: string, clock?: () => Date, logger?: object, batchSize?: number,
 *           schedule?: (run: () => void, ms: number) => void,
 *           audit?: { record(entry: object): Promise<void> }|null }} deps
 *   audit (NSI-364): a trilha (F37) recebe cada tentativa — para quem, quando, assunto, tipo e resultado; nunca o texto.
 */
export function createEmailDelivery({
  outbox,
  transport,
  from,
  audit = null,
  clock = () => new Date(),
  logger = { info() {}, warn() {}, error() {} },
  batchSize = 20,
  schedule = (run, ms) => setTimeout(run, ms).unref?.(),
}) {
  let running = null;
  let again = false;

  /**
   * NSI-364: uma linha na trilha por tentativa. Sem o texto (a senha provisória e o link nunca vão para a trilha). Uma falha da
   * trilha não desfaz nem repete o envio (o e-mail já saiu ou já foi remarcado): fica no log, sem o conteúdo.
   */
  async function recordAttempt(message, attempts, delivered, lastError) {
    if (!audit) return;
    const result = delivered ? EMAIL_RESULTS.sent : attempts >= MAX_DELIVERY_ATTEMPTS ? EMAIL_RESULTS.failed : EMAIL_RESULTS.retry;
    try {
      await audit.record({
        actorUserId: EMAIL_ACTOR,
        operation: 'send',
        entityType: 'email',
        entityId: message.id,
        after: {
          para: message.to,
          assunto: message.subject,
          tipo: message.kind,
          tentativa: attempts,
          resultado: result,
          ...(lastError ? { motivo: lastError } : {}),
        },
        correlationId: `email-${message.id}-${attempts}`.slice(0, 64),
        context: { actorLogin: EMAIL_LOGIN },
      });
    } catch (error) {
      logger.error('E-mail: falha ao gravar a tentativa na trilha de auditoria.', { emailId: message.id, error });
    }
  }

  async function deliverOnce() {
    const now = clock();
    await outbox.releaseStale(new Date(now.getTime() - STALE_SENDING_MS));
    const due = await outbox.claimDue(now, batchSize);
    let sent = 0;
    for (const message of due) {
      const attempts = message.attempts + 1;
      let delivered = false;
      let lastError = null;
      try {
        // E-SEC-1: destinatário fora da regra nunca chega ao SMTP (falha registrada, sem o endereço no log)
        if (!isSafeRecipient(message.to)) throw Object.assign(new Error('destinatário recusado'), { code: 'EDESTINATARIO' });
        await transport.send({ from, to: message.to, subject: message.subject, text: message.text });
        delivered = true;
      } catch (error) {
        lastError = failureReason(error);
      }

      // Revisão: uma falha do banco ao marcar não derruba a rodada (os outros e-mails seguem); fica no log, sem o conteúdo.
      try {
        if (delivered) {
          await outbox.markSent(message.id, clock(), attempts);
          sent += 1;
        } else if (attempts >= MAX_DELIVERY_ATTEMPTS) {
          await outbox.markFailed(message.id, { attempts, lastError });
          logger.error('E-mail: entrega falhou depois de todas as tentativas.', {
            emailId: message.id,
            kind: message.kind,
            attempts,
            lastError,
          });
        } else {
          await outbox.markRetry(message.id, { attempts, lastError, nextAttemptAt: new Date(clock().getTime() + retryDelayMs(attempts)) });
          logger.warn('E-mail: entrega falhou; nova tentativa agendada.', { emailId: message.id, kind: message.kind, attempts, lastError });
        }
      } catch (error) {
        logger.error('E-mail: falha ao registrar a situação da entrega.', { emailId: message.id, delivered, error });
      }

      await recordAttempt(message, attempts, delivered, lastError);
    }

    return { claimed: due.length, sent };
  }

  /** Entrega o que está pendente (uma rodada por vez; um pedido durante a rodada gera mais uma no fim). */
  async function deliverDue() {
    if (running) {
      again = true;
      return running;
    }

    running = (async () => {
      let total = { claimed: 0, sent: 0 };
      do {
        again = false;
        const round = await deliverOnce();
        total = { claimed: total.claimed + round.claimed, sent: total.sent + round.sent };
      } while (again);
      return total;
    })().finally(() => {
      running = null;
    });
    return running;
  }

  return Object.freeze({
    deliverDue,
    /**
     * Logo depois de gravar. A transação de quem gravou pode ainda estar aberta: o entregador lê pelo cliente raiz, então só
     * vê o e-mail depois do commit (U-4); o que ainda não estiver confirmado sai na rodada periódica.
     */
    soon() {
      schedule(() => {
        deliverDue().catch((error) => logger.error('E-mail: falha na rodada de entrega.', { error }));
      }, 300);
    },
  });
}
