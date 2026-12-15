// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] A pessoa gestora de cada centro de custo (1.2.10) em memória (T-07): a ficha
// (collaboratorId) ou só o nome provisório — nunca os dois. Centro de custo comparado sem maiúsculas nem espaços nas pontas.
import { transactional } from './memory-transaction.js';
import { ConcurrencyError } from '../../core/shared/errors.js';
import { caseInsensitiveKey, normalizeText } from '../../core/shared/values.js';

const keyOf = (costCenter) => caseInsensitiveKey(String(normalizeText(costCenter)));

export function createMemoryCostCenterManagerPersonStore() {
  const people = new Map();
  const copy = (value) => structuredClone(value);
  const assertOneKind = (entry) => {
    if (((entry.collaboratorId ?? null) === null) === ((entry.provisionalName ?? null) === null)) {
      throw new TypeError('A pessoa gestora é a ficha ou o nome provisório, nunca os dois (nem nenhum).');
    }
  };

  return Object.freeze({
    ...transactional([people]),
    async find(costCenter) {
      const found = people.get(keyOf(costCenter));
      return found ? copy(found) : null;
    },
    async list() {
      return [...people.values()].map(copy);
    },
    /** Grava (ou troca) a pessoa; `expectedVersion` 0 = ainda não existe. */
    async save(entry, expectedVersion) {
      assertOneKind(entry);
      const current = people.get(keyOf(entry.costCenter));
      if ((current?.version ?? 0) !== expectedVersion) throw new ConcurrencyError();
      people.set(keyOf(entry.costCenter), copy({ collaboratorId: null, provisionalName: null, ...entry }));
    },
    async remove(costCenter, expectedVersion) {
      const current = people.get(keyOf(costCenter));
      if (!current || current.version !== expectedVersion) throw new ConcurrencyError();
      people.delete(keyOf(costCenter));
    },
  });
}
