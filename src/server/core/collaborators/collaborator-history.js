// F37 × F39 — "Histórico de alterações" do colaborador (plano docs/planos/f37-historico.md). Só LEITURA da trilha
// (append-only): apresentação amigável (lição B15) sem alterar o registro canônico.
// - Ver exige "colaboradores × ver" E "auditoria × ver" (P-40 provisória: ADMIN e DP); sensíveis mascarados sem
//   "valores sensíveis da auditoria × ver" (P-48).
// - Só os campos da tela, por lista permitida: a chave interna (inclusive o sufixo "#duplicada-<id>") nunca aparece.
// - Quem alterou = login gravado no momento da alteração; nunca um id. Nenhum texto diz que a D10 foi cumprida.
import { MASK } from '../audit/audit-trail.js';
import { createEntityHistoryService, historyItemBase } from '../audit/entity-history.js';
import { CPF_PERMISSION } from './collaborator-grid.js';
import { formatCpf, maskCpf } from '../shared/values.js';

export { formatDateTime, HISTORY_PAGE_SIZE } from '../audit/entity-history.js';

/** Campos mostrados (ordem e rótulos da tela). Qualquer outro dado do registro é ignorado. */
const FIELDS = Object.freeze([
  { field: 'name', label: 'Nome', type: 'text' },
  { field: 'cpf', label: 'CPF', type: 'cpf' },
  { field: 'companyCode', label: 'Empresa', type: 'text' },
  { field: 'registration', label: 'Matrícula', type: 'text' },
  { field: 'admissionDate', label: 'Admissão', type: 'date' },
  { field: 'jobFunction', label: 'Função', type: 'text' },
  { field: 'employmentType', label: 'Regime de contratação', type: 'text' }, // 1.1-B (46): antes "Vínculo"
  { field: 'costCenter', label: 'Centro de custo', type: 'text' },
  { field: 'department', label: 'Departamento', type: 'text' },
  { field: 'shift', label: 'Turno', type: 'text' },
  { field: 'unit', label: 'Unidade', type: 'text' },
  { field: 'status', label: 'Situação', type: 'status' },
]);
const OPERATIONS = Object.freeze({ create: 'Cadastro', update: 'Alteração', terminate: 'Desligamento', import: 'Importação' });
const STATUS_LABELS = Object.freeze({ active: 'Ativo', 'on-leave': 'Afastado', terminated: 'Desligado' });
const EMPTY = '—';
/** Valor como na tela: datas dd/mm/aaaa, situação com o rótulo, vazio "—", sigiloso mascarado. */
function display(value, type, viewer = {}) {
  if (value === null || value === undefined || value === '') return EMPTY;
  if (value === MASK) return 'Valor sigiloso';
  // CPF: sem máscara só para quem tem "CPF do colaborador × ver" (P-83); a trilha gravada não muda.
  if (type === 'cpf') return (viewer.canSeeCpf ? formatCpf(value) : maskCpf(value)) ?? EMPTY;
  if (type === 'date') return String(value).split('-').reverse().join('/');
  if (type === 'status') return STATUS_LABELS[value] ?? EMPTY;
  return String(value);
}

/**
 * Item do histórico a partir de uma entrada JÁ projetada (máscara aplicada).
 * Cadastro: valores iniciais. Alteração/Desligamento: só os campos que mudaram, de → para.
 * @param {object} entry
 * @param {string} who login para exibir
 */
export function presentHistoryEntry(entry, who, viewer = {}) {
  const before = entry.before ?? null;
  const after = entry.after ?? {};
  const changes =
    before === null
      ? FIELDS.map(({ field, label, type }) => ({ campo: label, antes: null, depois: display(after[field], type, viewer) }))
      : FIELDS.filter(({ field }) => (before[field] ?? null) !== (after[field] ?? null)).map(({ field, label, type }) => ({
          campo: label,
          antes: display(before[field], type, viewer),
          depois: display(after[field], type, viewer),
        }));
  return { ...historyItemBase(entry, who), operacao: OPERATIONS[entry.operation] ?? 'Alteração', mudancas: changes };
}

/**
 * @param {{ audit: { listPage(filter: object): Promise<{ total: number, entries: object[] }> },
 *           collaborators: { findById(id: string): Promise<object|null> }, authorizer: object,
 *           currentLoginOf: (userId: string) => Promise<string|null> }} deps
 */
export function createCollaboratorHistoryService({ audit, collaborators, authorizer, currentLoginOf }) {
  return createEntityHistoryService({
    audit,
    authorizer,
    currentLoginOf,
    entityType: 'collaborator',
    viewPermission: { module: 'collaborators', action: 'view' },
    exists: async (id) => (await collaborators.findById(id)) !== null,
    present: presentHistoryEntry,
    viewerContext: async (identity) => ({ canSeeCpf: await authorizer.can(identity, CPF_PERMISSION.module, CPF_PERMISSION.action) }),
  });
}
