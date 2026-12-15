// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Cadastro de colaboradores (F39) em memória (T-07). Removível.
// A unicidade da chave funcional é garantida aqui também (no banco real: índice único com collation utf8mb4_0900_as_ci):
// comparada SEM diferenciar maiúsculas e minúsculas, acentos diferenciados.
import { transactional } from './memory-transaction.js';
import { countMatching, pageOf } from '../../core/grid/in-memory.js';
import { ConcurrencyError, ValidationError } from '../../core/shared/errors.js';
import { caseInsensitiveKey } from '../../core/shared/values.js';

/** W-6: como a visão collaborators_list — o nível com o texto da tela ("Sem nível" quando vazio). */
// como a visão collaborators_list: sem a dispensa de registro de ponto
const listed = ({ timeClockExempt: _exempt, ...record }) => ({ ...record, levelLabel: record.level ?? 'Sem nível' });

export function createMemoryCollaboratorStore() {
  const byId = new Map();
  const idByKey = new Map();
  // ponto (Bruno, 11/12): como no banco, sem o campo a dispensa vale "não"
  const copy = (value) => ({ ...structuredClone(value), timeClockExempt: value.timeClockExempt === true });
  const fold = caseInsensitiveKey; // imita utf8mb4_0900_as_ci
  const duplicate = () => new ValidationError('duplicate-key', 'Já existe colaborador com a mesma chave.', { field: 'chave' });

  return Object.freeze({
    ...transactional([byId, idByKey]),
    async findById(id) {
      return byId.has(id) ? copy(byId.get(id).record) : null;
    },

    async findByKey(key) {
      return idByKey.has(fold(key)) ? copy(byId.get(idByKey.get(fold(key))).record) : null;
    },

    async list() {
      return [...byId.values()].map((entry) => copy(entry.record));
    },

    /** F38: página da listagem (só o id e os campos pedidos) e total, com busca, filtros e ordem do grid. */
    async queryPage(query) {
      const records = [...byId.values()].map((entry) => listed(entry.record));
      return { total: countMatching(records, query), rows: pageOf(records, query).map((row) => structuredClone(row)) };
    },

    /** F38: total que atende à busca e aos filtros (a exportação confere o limite antes de gerar). */
    async countMatching(query) {
      return countMatching(
        [...byId.values()].map((entry) => listed(entry.record)),
        query,
      );
    },

    async insert(record, key) {
      if (idByKey.has(fold(key))) {
        throw duplicate();
      }

      byId.set(record.id, { record: copy(record), key: fold(key) });
      idByKey.set(fold(key), record.id);
    },

    async update(record, key, expectedVersion) {
      const current = byId.get(record.id);
      if (!current || current.record.version !== expectedVersion) {
        throw new ConcurrencyError();
      }

      if (idByKey.has(fold(key)) && idByKey.get(fold(key)) !== record.id) {
        throw duplicate();
      }

      idByKey.delete(current.key);
      byId.set(record.id, { record: copy(record), key: fold(key) });
      idByKey.set(fold(key), record.id);
    },
  });
}
