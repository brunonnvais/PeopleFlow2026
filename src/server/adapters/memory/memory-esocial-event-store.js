// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Eventos do eSocial normalizados (F41) em memória (T-07). Removível.
// O XML original não é guardado (retenção: P-27).
import { transactional } from './memory-transaction.js';

export function createMemoryEsocialEventStore() {
  const events = new Map();

  return Object.freeze({
    ...transactional([events]),
    async has(eventId) {
      return events.has(eventId);
    },
    async insert(event) {
      events.set(event.eventId, structuredClone(event));
    },
    async list() {
      return [...events.values()].map((event) => structuredClone(event));
    },
  });
}
