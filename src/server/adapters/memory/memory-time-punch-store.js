// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Marcações do ponto em memória (testes rápidos), mesmo contrato do adaptador Prisma.
// Onda 2 / B2. Datas devolvidas em ISO (como o adaptador Prisma).
import { transactional } from './memory-transaction.js';
import { AEJ_UNKNOWN_REP_PREFIX } from '../../core/time-clock/aej-reader.js';

const iso = (value) => (value === null || value === undefined ? null : new Date(value).toISOString());

function insertNew(map, records, extra) {
  let inserted = 0;
  for (const record of records) {
    if (map.has(record.key)) continue;
    map.set(record.key, structuredClone({ ...record, ...extra }));
    inserted += 1;
  }

  return inserted;
}

function listByDay(map, { collaboratorId = null, from = null, to = null }) {
  return [...map.values()]
    .filter(
      (item) =>
        (collaboratorId === null || item.collaboratorId === collaboratorId) &&
        (from === null || item.date >= from) &&
        (to === null || item.date <= to),
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

export function createMemoryTimePunchStore() {
  const files = new Map();
  const punches = new Map();
  const justifications = new Map();
  const journalDays = new Map();
  const aejAbsences = new Map();

  return Object.freeze({
    ...transactional([files, punches, justifications, journalDays, aejAbsences]),

    /** Guarda o arquivo em espera (antes da aprovação). */
    async stageFile(file) {
      files.set(file.id, structuredClone({ ...file, stagedAt: iso(file.stagedAt), importedAt: null, totals: null }));
    },

    async getFile(id) {
      return files.has(id) ? structuredClone(files.get(id)) : null;
    },

    /** Arquivo idêntico (mesmo sha256) já importado, ou null. */
    async findImportedByFingerprint(fingerprint) {
      const found = [...files.values()].find((file) => file.fingerprint === fingerprint && file.status === 'imported');
      return found ? { id: found.id, importedAt: found.importedAt } : null;
    },

    async finishFile(id, { totals, importedAt }) {
      const file = files.get(id);
      files.set(id, { ...file, status: 'imported', totals: structuredClone(totals), importedAt: iso(importedAt) });
    },

    /** As chaves (de `keys`) que já estão gravadas. */
    async existingKeys(keys) {
      return new Set(keys.filter((key) => punches.has(key)));
    },

    /** Grava só as marcações de chave nova; devolve quantas entraram. Marcação gravada nunca é alterada. */
    async insertPunches(records, { fileId, importedAt }) {
      let inserted = 0;
      for (const record of records) {
        if (punches.has(record.key)) continue;
        punches.set(record.key, { ...record, occurredAt: iso(record.occurredAt), fileId, importedAt: iso(importedAt) });
        inserted += 1;
      }

      return inserted;
    },

    /**
     * AFD depois do AEJ (Bruno, 11/12): completa o REP e o NSR da marcação do AEJ cujo REP só tinha o código do arquivo.
     * Nunca troca um REP já conhecido. Devolve quantas mudaram.
     */
    async completeRep(completions) {
      let changed = 0;
      for (const { key, repNumber, nsr } of completions) {
        const punch = punches.get(key);
        if (!punch || !punch.repNumber.startsWith(AEJ_UNKNOWN_REP_PREFIX)) continue;
        punches.set(key, { ...punch, repNumber, nsr });
        changed += 1;
      }

      return changed;
    },

    /** P-150: horários do dia (AEJ 04) e registros 07; só chave nova entra, nada gravado muda. */
    async insertJournalDays(records, { fileId, importedAt }) {
      return insertNew(journalDays, records, { fileId, importedAt: iso(importedAt) });
    },

    async insertAejAbsences(records, { fileId, importedAt }) {
      return insertNew(aejAbsences, records, { fileId, importedAt: iso(importedAt) });
    },

    async listJournalDays(filter = {}) {
      return listByDay(journalDays, filter).map(({ collaboratorId, date, scheduleCode, durationMinutes, pairs }) => ({
        collaboratorId,
        date,
        scheduleCode,
        durationMinutes,
        pairs: structuredClone(pairs),
      }));
    },

    async listAejAbsences(filter = {}) {
      return listByDay(aejAbsences, filter).map(({ collaboratorId, date, code, minutes, bankMove }) => ({
        collaboratorId,
        date,
        code,
        minutes,
        bankMove,
      }));
    },

    /** Maior NSR já gravado de um REP (0 se nenhum): a leitura do RHiD continua dali (B2b). */
    async maxNsr(repNumber) {
      let max = 0;
      for (const punch of punches.values()) if (punch.repNumber === repNumber && punch.nsr !== null && punch.nsr > max) max = punch.nsr;
      return max;
    },

    /** Marcações, opcionalmente de um colaborador e entre dois instantes (ISO, inclusivos). */
    async listPunches({ collaboratorId = null, fromInstant = null, toInstant = null } = {}) {
      return [...punches.values()]
        .filter(
          (item) =>
            (collaboratorId === null || item.collaboratorId === collaboratorId) &&
            (fromInstant === null || item.occurredAt >= iso(fromInstant)) &&
            (toInstant === null || item.occurredAt <= iso(toInstant)),
        )
        .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.key.localeCompare(b.key))
        .map((item) => ({ ...item }));
    },

    /** B5: primeira e última marcação gravada da empresa (instantes ISO), ou null. */
    async coverage(companyCode) {
      const times = [...punches.values()].filter((item) => item.companyCode === companyCode).map((item) => item.occurredAt);
      if (times.length === 0) return null;
      times.sort();
      return { from: times[0], to: times.at(-1) };
    },

    /** B5: justificativa aprovada (uma por colaborador, dia e ocorrência). */
    async insertJustification(record) {
      const unique = `${record.collaboratorId}|${record.date}|${record.kind}`;
      if ([...justifications.values()].some((item) => `${item.collaboratorId}|${item.date}|${item.kind}` === unique)) {
        throw new Error('Justificativa repetida.');
      }

      justifications.set(record.id, structuredClone({ ...record, approvedAt: iso(record.approvedAt) }));
    },

    async listJustifications({ collaboratorId = null } = {}) {
      return [...justifications.values()]
        .filter((item) => collaboratorId === null || item.collaboratorId === collaboratorId)
        .sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind))
        .map((item) => structuredClone(item));
    },
  });
}
