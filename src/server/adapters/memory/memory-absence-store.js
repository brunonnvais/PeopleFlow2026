// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Ausências aprovadas, anexos e saldos de férias em memória (testes rápidos), mesmo contrato do
// adaptador Prisma. Onda 2 / B3-B4. Datas devolvidas em ISO (como o adaptador Prisma).
import { transactional } from './memory-transaction.js';

const iso = (value) => (value === null || value === undefined ? null : new Date(value).toISOString());

export function createMemoryAbsenceStore() {
  const absences = new Map();
  const attachments = new Map();
  const balances = new Map();

  return Object.freeze({
    ...transactional([absences, attachments, balances]),

    async insertAbsence(record) {
      if (absences.has(record.id)) throw new Error('Ausência repetida.');
      absences.set(record.id, structuredClone({ ...record, approvedAt: iso(record.approvedAt) }));
    },

    async getAbsence(id) {
      return absences.has(id) ? structuredClone(absences.get(id)) : null;
    },

    async listAbsences({ collaboratorId = null } = {}) {
      return [...absences.values()]
        .filter((item) => collaboratorId === null || item.collaboratorId === collaboratorId)
        .sort((a, b) => a.from.localeCompare(b.from) || a.id.localeCompare(b.id))
        .map((item) => structuredClone(item));
    },

    /** Anexo em espera (antes do pedido): bytes e metadados, sem o nome original. */
    async stageAttachment(file) {
      attachments.set(file.id, {
        ...structuredClone({ ...file, bytes: undefined, uploadedAt: iso(file.uploadedAt) }),
        bytes: Uint8Array.from(file.bytes),
      });
    },

    async getAttachment(id) {
      const file = attachments.get(id);
      return file ? { ...structuredClone({ ...file, bytes: undefined }), bytes: Uint8Array.from(file.bytes) } : null;
    },

    async linkAttachment(id, absenceId) {
      const file = attachments.get(id);
      if (!file || file.absenceId !== null) throw new Error('Anexo inexistente ou já usado.');
      attachments.set(id, { ...file, absenceId });
    },

    async getBalance(collaboratorId) {
      return balances.has(collaboratorId) ? structuredClone(balances.get(collaboratorId)) : null;
    },

    /** Substitui o saldo de referência do colaborador (carga aprovada). */
    async saveBalance(balance) {
      balances.set(balance.collaboratorId, structuredClone({ ...balance, loadedAt: iso(balance.loadedAt) }));
    },
  });
}
