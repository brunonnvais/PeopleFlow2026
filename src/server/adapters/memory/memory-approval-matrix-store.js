// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Matriz de aprovadores (1.1-C4 parte 4) em memória (testes rápidos). Uma linha por processo ×
// escopo; versão otimista (0 = ainda não existe).
import { transactional } from './memory-transaction.js';
import { ConcurrencyError } from '../../core/shared/errors.js';

export function createMemoryApprovalMatrixStore() {
  const rows = new Map();
  const keyOf = (process, scopeKey) => `${process}|${scopeKey}`;
  const copy = (value) => structuredClone(value);

  return Object.freeze({
    ...transactional([rows]),
    async list() {
      return [...rows.values()].map(copy);
    },
    async find(process, scopeKey) {
      const found = rows.get(keyOf(process, scopeKey));
      return found ? copy(found) : null;
    },
    async save(row, expectedVersion) {
      const current = rows.get(keyOf(row.process, row.scopeKey));
      if ((current?.version ?? 0) !== expectedVersion) throw new ConcurrencyError();
      rows.set(keyOf(row.process, row.scopeKey), copy(row));
    },
    async remove(process, scopeKey, expectedVersion) {
      const current = rows.get(keyOf(process, scopeKey));
      if (!current || current.version !== expectedVersion) throw new ConcurrencyError();
      rows.delete(keyOf(process, scopeKey));
    },
  });
}
