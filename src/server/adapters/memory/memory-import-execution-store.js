// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Execuções do importador (F40) em memória (T-07). Removível.
// Retenção do arquivo e do relatório: P-27 (aqui não se guarda o conteúdo do arquivo, só linhas normalizadas e a impressão digital).
import { transactional } from './memory-transaction.js';
import { ConcurrencyError } from '../../core/shared/errors.js';

export function createMemoryImportExecutionStore() {
  const executions = new Map();
  const copy = (value) => structuredClone(value);

  return Object.freeze({
    ...transactional([executions]),
    async insert(execution) {
      executions.set(execution.id, copy({ version: 1, ...execution }));
    },
    async get(id) {
      return executions.has(id) ? copy(executions.get(id)) : null;
    },
    /** Troca condicionada (compare-and-set): só grava se a situação (e, quando informada, a versão) for a esperada. */
    async update(execution, expectedStatus, expectedVersion) {
      const current = executions.get(execution.id);
      if (current?.status !== expectedStatus || (expectedVersion !== undefined && current.version !== expectedVersion)) {
        throw new ConcurrencyError();
      }

      executions.set(execution.id, copy({ version: 1, ...execution }));
    },
    async findCommittedByFingerprint(fingerprint, layout) {
      const found = [...executions.values()].find((e) => e.fingerprint === fingerprint && e.layout === layout && e.status === 'committed');
      return found ? copy(found) : null;
    },
  });
}
