// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Cadastro de colaboradores (F39) em memória (T-07). Removível.
// A unicidade da chave funcional é garantida aqui também (no banco real: índice único).
import { transactional } from './memory-transaction.js';
import { countMatching, pageOf } from './memory-grid-query.js';
import { ConcurrencyError, ValidationError } from '../../core/shared/errors.js';

export function createMemoryCollaboratorStore() {
  const byId = new Map();
  const idByKey = new Map();
  const copy = (value) => structuredClone(value);
  const duplicate = () => new ValidationError('duplicate-key', 'Já existe colaborador com a mesma chave.', { field: 'chave' });

  return Object.freeze({
    ...transactional([byId, idByKey]),
    async findById(id) {
      return byId.has(id) ? copy(byId.get(id).record) : null;
    },

    async findByKey(key) {
      return idByKey.has(key) ? copy(byId.get(idByKey.get(key)).record) : null;
    },

    async list() {
      return [...byId.values()].map((entry) => copy(entry.record));
    },

    /** F38: página da listagem (só o id e os campos pedidos) e total, com busca, filtros e ordem do grid. */
    async queryPage(query) {
      const records = [...byId.values()].map((entry) => entry.record);
      return { total: countMatching(records, query), rows: pageOf(records, query).map(copy) };
    },

    /** F38: total que atende à busca e aos filtros (a exportação confere o limite antes de gerar). */
    async countMatching(query) {
      return countMatching(
        [...byId.values()].map((entry) => entry.record),
        query,
      );
    },

    async insert(record, key) {
      if (idByKey.has(key)) {
        throw duplicate();
      }

      byId.set(record.id, { record: copy(record), key });
      idByKey.set(key, record.id);
    },

    async update(record, key, expectedVersion) {
      const current = byId.get(record.id);
      if (!current || current.record.version !== expectedVersion) {
        throw new ConcurrencyError();
      }

      if (idByKey.has(key) && idByKey.get(key) !== record.id) {
        throw duplicate();
      }

      idByKey.delete(current.key);
      byId.set(record.id, { record: copy(record), key });
      idByKey.set(key, record.id);
    },
  });
}
