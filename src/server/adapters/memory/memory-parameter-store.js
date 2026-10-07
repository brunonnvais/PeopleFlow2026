// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Valores de parâmetro (F36) em memória (T-07). Removível.
import { transactional } from './memory-transaction.js';
import { ConcurrencyError } from '../../core/shared/errors.js';

export function createMemoryParameterStore() {
  const records = new Map();

  return Object.freeze({
    ...transactional([records]),
    async get(key) {
      return records.has(key) ? structuredClone(records.get(key)) : null;
    },

    async save(record, expectedVersion) {
      if ((records.get(record.key)?.version ?? 0) !== expectedVersion) {
        throw new ConcurrencyError();
      }

      records.set(record.key, structuredClone(record));
    },
  });
}
