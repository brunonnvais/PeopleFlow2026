// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Registro de gestores por centro de custo (b1, P-89) em memória (T-07).
// Centro de custo comparado sem diferenciar maiúsculas nem espaços nas pontas (a chave é calculada aqui).
import { transactional } from './memory-transaction.js';
import { ConcurrencyError } from '../../core/shared/errors.js';
import { caseInsensitiveKey, normalizeText } from '../../core/shared/values.js';

const keyOf = (costCenter) => caseInsensitiveKey(String(normalizeText(costCenter)));

export function createMemoryCostCenterManagerStore() {
  const managers = new Map();
  const copy = (value) => structuredClone(value);

  return Object.freeze({
    ...transactional([managers]),
    async find(costCenter) {
      const found = managers.get(keyOf(costCenter));
      return found ? copy(found) : null;
    },
    async list() {
      return [...managers.values()].map(copy);
    },
    /** Grava (ou troca) o gestor; `expectedVersion` 0 = ainda não existe. */
    async save(entry, expectedVersion) {
      const current = managers.get(keyOf(entry.costCenter));
      if ((current?.version ?? 0) !== expectedVersion) throw new ConcurrencyError();
      managers.set(keyOf(entry.costCenter), copy(entry));
    },
    async remove(costCenter, expectedVersion) {
      const current = managers.get(keyOf(costCenter));
      if (!current || current.version !== expectedVersion) throw new ConcurrencyError();
      managers.delete(keyOf(costCenter));
    },
  });
}
