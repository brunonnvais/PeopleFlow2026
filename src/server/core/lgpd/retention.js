// b7 — Retenção das linhas lidas guardadas no importador. Decisão do Tadeu de 19/10 (T-10, Q-T11): as linhas das prévias
// e cargas de COLABORADORES (aprovadas e rejeitadas) ficam guardadas para sempre — a limpeza não as toca. Continua só para
// os relatórios da checagem do eSocial (P-133, assunção; prazo no registro LGPD). Depois do prazo, as linhas são apagadas e
// ficam só os totais, a impressão digital do arquivo e quem gerou, conferiu e aprovou (C8).
// Carga em conferência não é tocada. A limpeza que APAGA linhas vai para a trilha (com a contagem, nunca os dados); a que
// não encontra nada para apagar não altera dado e fica só no log técnico ("LGPD: limpeza por retenção.", com a contagem).
import { randomUUID } from 'node:crypto';

export const RETENTION_ENTITY = 'lgpd-retention';
const DAY_MS = 86_400_000;

/**
 * @param {{ executions: { purgeRowsBefore(cutoffIso: string, purgedAtIso: string): Promise<number> },
 *           lgpd: { importRetentionDays(): Promise<number> }, audit: object, clock?: () => Date, logger?: object,
 *           systemActor: string, newId?: () => string, keepLayouts?: string[] }} deps
 *   systemActor: identificador do "usuário" do sistema na trilha (a limpeza é automática).
 *   keepLayouts: tipos de arquivo nunca apagados (as cargas de colaboradores, T-10).
 */
export function createRetentionJob({
  executions,
  lgpd,
  audit,
  clock = () => new Date(),
  logger,
  systemActor,
  newId = randomUUID,
  keepLayouts = [],
}) {
  return Object.freeze({
    /** @returns {Promise<{ days: number, cutoff: string, purged: number }>} */
    async run() {
      const days = await lgpd.importRetentionDays();
      const now = clock();
      const cutoff = new Date(now.getTime() - days * DAY_MS).toISOString();
      const purged = await executions.purgeRowsBefore(cutoff, now.toISOString(), { keepLayouts });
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
