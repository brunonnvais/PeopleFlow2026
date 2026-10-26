// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Procurações de gestor (1.1-C4 parte 3) em memória (testes rápidos). Versão otimista.
import { transactional } from './memory-transaction.js';
import { ConcurrencyError } from '../../core/shared/errors.js';

export function createMemoryManagerDelegationStore() {
  const delegations = new Map();
  const copy = (value) => structuredClone(value);

  return Object.freeze({
    ...transactional([delegations]),
    async insert(record) {
      if (delegations.has(record.id)) throw new ConcurrencyError();
      delegations.set(record.id, copy(record));
    },
    async get(id) {
      const found = delegations.get(id);
      return found ? copy(found) : null;
    },
    async list() {
      return [...delegations.values()].map(copy);
    },
    async update(record, expectedVersion) {
      const current = delegations.get(record.id);
      if (!current || current.version !== expectedVersion) throw new ConcurrencyError();
      delegations.set(record.id, copy(record));
    },
  });
}
