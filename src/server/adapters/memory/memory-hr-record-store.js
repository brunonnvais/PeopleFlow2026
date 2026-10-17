// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Itens dos cadastros do RH em memória (1.1-B; T-07). Mesma suíte de contrato do Prisma.
import { transactional } from './memory-transaction.js';
import { ConcurrencyError } from '../../core/shared/errors.js';

export function createMemoryHrRecordStore() {
  const records = new Map();
  const copy = (value) => structuredClone(value);

  return Object.freeze({
    ...transactional([records]),
    /** Itens de um cadastro, em ordem de nome (desempate pelo id). */
    async list(register) {
      return [...records.values()]
        .filter((record) => record.register === register)
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR') || (a.id < b.id ? -1 : 1))
        .map(copy);
    },
    async get(id) {
      const found = records.get(id);
      return found ? copy(found) : null;
    },
    async findByKey(register, uniqueKey) {
      const found = [...records.values()].find((record) => record.register === register && record.uniqueKey === uniqueKey);
      return found ? copy(found) : null;
    },
    /** Inclui (`expectedVersion` 0) ou atualiza na versão esperada. A chave única do cadastro não repete. */
    async save(record, expectedVersion) {
      const current = records.get(record.id);
      if ((current?.version ?? 0) !== expectedVersion) throw new ConcurrencyError();
      const clash = [...records.values()].find(
        (other) => other.id !== record.id && other.register === record.register && other.uniqueKey === record.uniqueKey,
      );
      if (clash) throw new ConcurrencyError();
      records.set(record.id, copy(record));
    },
  });
}
