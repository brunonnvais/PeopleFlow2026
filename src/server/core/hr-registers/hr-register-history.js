// 1.1-B (36 × F37) — O que mudou num item dos cadastros do RH ("Nome: de X → para Y", "Situação: Ativo → Inativo"), para
// o histórico do item e para o pedido de aprovação. Os retratos já vêm legíveis (nomes, datas): nunca id técnico.
import { createEntityHistoryService, historyItemBase } from '../audit/entity-history.js';
import { HR_RECORD_ENTITY, HR_REGISTERS } from './hr-register-definitions.js';

const EMPTY = '—';
const text = (value) => (value === null || value === undefined || value === '' ? EMPTY : String(value));
const status = (value) => (value === true ? 'Ativo' : value === false ? 'Inativo' : EMPTY);

/** Mudanças campo a campo; no cadastro, os valores iniciais. */
export function presentHrChanges(before, after) {
  const register = after?.register ?? before?.register;
  const fields = [...(HR_REGISTERS[register]?.fields ?? []), { key: 'active', label: 'Situação', format: status }];
  return fields
    .filter((field) => before === null || (before?.[field.key] ?? null) !== (after?.[field.key] ?? null))
    .map((field) => {
      const format = field.format ?? text;
      return { campo: field.label, antes: before === null ? null : format(before?.[field.key]), depois: format(after?.[field.key]) };
    });
}

function operationOf(before, after) {
  if (before === null) return 'Cadastro';
  if (before.active === true && after?.active === false) return 'Inativação';
  if (before.active === false && after?.active === true) return 'Reativação';
  return 'Alteração';
}

/** Histórico de um item (o mesmo serviço genérico da trilha: exige ver o cadastro e "Auditoria × ver", P-40/P-111). */
export function createHrRecordHistoryService({ audit, authorizer, currentLoginOf, module, exists }) {
  return createEntityHistoryService({
    audit,
    authorizer,
    currentLoginOf,
    entityType: HR_RECORD_ENTITY,
    viewPermission: { module, action: 'view' },
    exists,
    present: (entry, who) => ({
      ...historyItemBase(entry, who),
      operacao: operationOf(entry.before ?? null, entry.after ?? {}),
      mudancas: presentHrChanges(entry.before ?? null, entry.after ?? {}),
    }),
  });
}
