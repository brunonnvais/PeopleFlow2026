// F37 — Trilha de auditoria funcional. Separada do log técnico (não usa o logger e o logger não recebe antes/depois).
// Registro: ator, instante UTC, operação, entidade, identificador, antes, depois, correlation ID. Append-only pela aplicação.
import { randomUUID } from 'node:crypto';
import { clone, deepFreeze } from '../shared/values.js';

export const MASK = '***';

/** Operações registradas. */
export const AUDIT_OPERATIONS = Object.freeze(['create', 'update', 'terminate', 'grant', 'revoke', 'import']);

/** Copia o retrato mascarando os campos sensíveis (P4). Não altera o original. */
export function maskSnapshot(snapshot, sensitiveFields = []) {
  if (snapshot === null || snapshot === undefined) {
    return null;
  }

  const copy = clone(snapshot);
  for (const field of sensitiveFields) {
    if (field in copy && copy[field] !== null && copy[field] !== undefined) {
      copy[field] = MASK;
    }
  }

  return copy;
}

/**
 * @param {{ store: { append(entry: object): Promise<void>, list(filter?: object): Promise<object[]> },
 *           clock?: () => Date, newId?: () => string }} deps
 */
export function createAuditTrail({ store, clock = () => new Date(), newId = randomUUID }) {
  return {
    /**
     * @param {{ actorUserId: string, operation: string, entityType: string, entityId: string,
     *           before?: object|null, after?: object|null, correlationId: string,
     *           sensitiveFields?: string[], context?: Record<string, string> }} input
     */
    async record({
      actorUserId,
      operation,
      entityType,
      entityId,
      before = null,
      after = null,
      correlationId,
      sensitiveFields = [],
      context = {},
    }) {
      if (!actorUserId || !entityType || !entityId) {
        throw new TypeError('Auditoria sem ator, entidade ou identificador.');
      }

      if (!AUDIT_OPERATIONS.includes(operation)) {
        throw new TypeError(`Operação de auditoria desconhecida: ${operation}`);
      }

      if (typeof correlationId !== 'string' || correlationId.trim() === '') {
        throw new TypeError('Auditoria sem correlation ID.');
      }

      const entry = deepFreeze({
        id: newId(),
        occurredAt: clock().toISOString(),
        actorUserId,
        operation,
        entityType,
        entityId: String(entityId),
        before: maskSnapshot(before, sensitiveFields),
        after: maskSnapshot(after, sensitiveFields),
        correlationId,
        context: clone(context),
      });
      await store.append(entry);
      return entry;
    },

    /** Leitura INTERNA, sem autorização. Para expor a alguém, use audit-query-service.js (exige "auditoria × ver"). */
    async list(filter = {}) {
      return store.list(filter);
    },
  };
}
