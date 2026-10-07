// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Porta da trilha de auditoria em memória (T-07). Removível.
// Append-only pela aplicação: só existem append e list; não há update nem delete.
import { deepFreeze } from '../../core/shared/values.js';

export function createMemoryAuditStore() {
  const entries = [];

  return Object.freeze({
    async append(entry) {
      entries.push(deepFreeze(structuredClone(entry)));
    },

    /** @param {{ entityType?: string, entityId?: string, correlationId?: string }} filter */
    async list({ entityType, entityId, correlationId } = {}) {
      return entries.filter(
        (entry) =>
          (entityType === undefined || entry.entityType === entityType) &&
          (entityId === undefined || entry.entityId === entityId) &&
          (correlationId === undefined || entry.correlationId === correlationId),
      );
    },
  });
}
