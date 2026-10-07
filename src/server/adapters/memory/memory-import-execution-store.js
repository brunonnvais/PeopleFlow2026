// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Execuções do importador (F40) em memória (T-07). Removível.
// Retenção do arquivo e do relatório: P-27 (aqui não se guarda o conteúdo do arquivo, só linhas normalizadas e a impressão digital).

export function createMemoryImportExecutionStore() {
  const executions = new Map();
  const copy = (value) => structuredClone(value);

  return Object.freeze({
    async insert(execution) {
      executions.set(execution.id, copy(execution));
    },
    async get(id) {
      return executions.has(id) ? copy(executions.get(id)) : null;
    },
    async update(execution) {
      executions.set(execution.id, copy(execution));
    },
    async findCommittedByFingerprint(fingerprint, layout) {
      const found = [...executions.values()].find((e) => e.fingerprint === fingerprint && e.layout === layout && e.status === 'committed');
      return found ? copy(found) : null;
    },
  });
}
