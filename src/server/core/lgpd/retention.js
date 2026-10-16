// b7 — Retenção das linhas lidas das prévias e cargas do importador (C9 e P-27 [EM ABERTO] → P-104: 90 dias provisórios,
// alteráveis no registro LGPD). As prévias/cargas guardam as linhas normalizadas do arquivo (dados pessoais); depois do
// prazo, as linhas são apagadas e ficam só os totais, a impressão digital do arquivo e quem gerou, conferiu e aprovou (C8).
// Carga em conferência não é tocada. A limpeza que APAGA linhas vai para a trilha (com a contagem, nunca os dados); a que
// não encontra nada para apagar não altera dado e fica só no log técnico ("LGPD: limpeza por retenção.", com a contagem).
import { randomUUID } from 'node:crypto';

export const RETENTION_ENTITY = 'lgpd-retention';
const DAY_MS = 86_400_000;

/**
 * @param {{ executions: { purgeRowsBefore(cutoffIso: string, purgedAtIso: string): Promise<number> },
 *           lgpd: { importRetentionDays(): Promise<number> }, audit: object, clock?: () => Date, logger?: object,
 *           systemActor: string, newId?: () => string }} deps
 *   systemActor: identificador do "usuário" do sistema na trilha (a limpeza é automática).
 */
export function createRetentionJob({ executions, lgpd, audit, clock = () => new Date(), logger, systemActor, newId = randomUUID }) {
  return Object.freeze({
    /** @returns {Promise<{ days: number, cutoff: string, purged: number }>} */
    async run() {
      const days = await lgpd.importRetentionDays();
      const now = clock();
      const cutoff = new Date(now.getTime() - days * DAY_MS).toISOString();
      const purged = await executions.purgeRowsBefore(cutoff, now.toISOString());
      if (purged > 0) {
        await audit.record({
          actorUserId: systemActor,
          operation: 'purge',
          entityType: RETENTION_ENTITY,
          entityId: 'import-executions',
          after: { days, cutoff, purged },
          correlationId: `retencao-${newId()}`,
          context: { actorLogin: 'sistema (retenção LGPD)' },
        });
      }

      logger?.info('LGPD: limpeza por retenção.', { days, purged });
      return { days, cutoff, purged };
    },
  });
}
