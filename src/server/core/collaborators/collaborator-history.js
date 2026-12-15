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
import { RESTRICTED, formatMoney } from '../job-titles/job-title-definitions.js';
import { createSalaryAccess } from './salary-access.js';
import { NO_SALARY_MASK } from '../lgpd/salary-read-mask.js';

export { formatDateTime, HISTORY_PAGE_SIZE } from '../audit/entity-history.js';

/** Campos mostrados (ordem e rótulos da tela). Qualquer outro dado do registro é ignorado. */
const FIELDS = Object.freeze([
  { field: 'name', label: 'Nome', type: 'text' },
  { field: 'cpf', label: 'CPF', type: 'cpf' },
  { field: 'companyCode', label: 'Empresa', type: 'text' },
  { field: 'registration', label: 'Matrícula', type: 'text' },
  { field: 'admissionDate', label: 'Admissão', type: 'date' },
  { field: 'jobFunction', label: 'Função', type: 'text' },
  { field: 'level', label: 'Nível', type: 'text' }, // 1.1-C2
  { field: 'employmentType', label: 'Regime de contratação', type: 'text' }, // 1.1-B (46): antes "Vínculo"
  { field: 'costCenter', label: 'Centro de custo', type: 'text' },
  { field: 'department', label: 'Departamento', type: 'text' },
  { field: 'shift', label: 'Turno', type: 'text' },
  { field: 'unit', label: 'Unidade', type: 'text' },
  { field: 'provider', label: 'Prestadora', type: 'text' }, // 1.1-F2
  { field: 'status', label: 'Situação', type: 'status' },
  { field: 'salary', label: 'Salário', type: 'money' }, // 1.1-A6: só para quem tem "Salário × ver"
  { field: 'timeClockExempt', label: 'Dispensado de registro de ponto', type: 'yesno' }, // ponto (Bruno, 11/12)
]);
const OPERATIONS = Object.freeze({ create: 'Cadastro', update: 'Alteração', terminate: 'Desligamento', import: 'Importação' });
const STATUS_LABELS = Object.freeze({ active: 'Ativo', 'on-leave': 'Afastado', terminated: 'Desligado' });
const EMPTY = '—';
/** Valor como na tela: datas dd/mm/aaaa, situação com o rótulo, vazio "—", sigiloso mascarado. */
function display(value, type, viewer = {}) {
  if (type === 'yesno') return value === true ? 'Sim' : 'Não'; // ponto: registro antigo sem o campo = "não"
  if (value === null || value === undefined || value === '') return EMPTY;
  // 1.1-A6: salário só para quem tem "Salário × ver" (mascarado na trilha para os demais); nunca o número sem a permissão.
  if (type === 'money') {
    if (!viewer.canSeeSalary || value === MASK) return RESTRICTED;
    // 1.2.8 (AA-17 na leitura): com a máscara ligada, o valor mascarado; sem como calcular (falha fechada), restrito
    const shown = viewer.salaryValue ? viewer.salaryValue(value) : value;
    return shown === null || shown === undefined ? RESTRICTED : formatMoney(Number(shown));
  }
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
 * @param {object} [raw] a entrada sem máscara, só para decidir o que mudou (o salário mascarado dos dois lados ainda é mudança)
 */
export function presentHistoryEntry(entry, who, viewer = {}, raw = null) {
  const before = entry.before ?? null;
  const after = entry.after ?? {};
  const changedBefore = raw ? (raw.before ?? null) : before;
  const changedAfter = raw ? (raw.after ?? {}) : after;
  // ponto: sim/não compara pelo "sim" (a trilha antiga não tem o campo, que vale "não")
  const comparable = (record, field, type) => (type === 'yesno' ? record[field] === true : (record[field] ?? null));
  const changes =
    before === null
      ? FIELDS.filter(
          // salário e (revisão da 1.1-F2) prestadora só aparecem no cadastro quando vieram preenchidos; a dispensa, só se "sim"
          ({ field, type }) =>
            type === 'yesno' ? after[field] === true : (type !== 'money' && field !== 'provider') || (after[field] ?? null) !== null,
        ).map(({ field, label, type }) => ({
          campo: label,
          antes: null,
          depois: display(after[field], type, viewer),
        }))
      : FIELDS.filter(({ field, type }) => comparable(changedBefore, field, type) !== comparable(changedAfter, field, type)).map(
          ({ field, label, type }) => ({
            campo: label,
            antes: display(before[field], type, viewer),
            depois: display(after[field], type, viewer),
          }),
        );
  return { ...historyItemBase(entry, who), operacao: OPERATIONS[entry.operation] ?? 'Alteração', mudancas: changes };
}

/**
 * @param {{ audit: { listPage(filter: object): Promise<{ total: number, entries: object[] }> },
 *           collaborators: { findById(id: string): Promise<object|null> }, authorizer: object,
 *           currentLoginOf: (userId: string) => Promise<string|null> }} deps
 */
export function createCollaboratorHistoryService({
  audit,
  collaborators,
  authorizer,
  currentLoginOf,
  salaryAccess = createSalaryAccess({ authorizer }),
  salaryMask = NO_SALARY_MASK, // 1.2.8 (AA-17 na leitura)
}) {
  // 1.1-S1 (T-16): o salário deste colaborador — alcance total, ou de equipe se ele é da equipe de quem vê.
  const canSeeSalary = async (identity, id) => salaryAccess.ofCollaborator(identity, await collaborators.findById(id));
  const salaryValueOf = async (id) => {
    const cpf = (await collaborators.findById(id))?.cpf ?? null;
    return (value) => salaryMask.collaborator(value, cpf);
  };
  return createEntityHistoryService({
    audit,
    authorizer,
    currentLoginOf,
    entityType: 'collaborator',
    viewPermission: { module: 'collaborators', action: 'view' },
    exists: async (id) => (await collaborators.findById(id)) !== null,
    present: presentHistoryEntry,
    // 1.1-A6: o salário (campo sensível da trilha) sem máscara só para quem tem "Salário × ver".
    canSeeSensitive: canSeeSalary,
    viewerContext: async (identity, id) => ({
      canSeeCpf: await authorizer.can(identity, CPF_PERMISSION.module, CPF_PERMISSION.action),
      canSeeSalary: await canSeeSalary(identity, id),
      // 1.2.8: o salário da trilha (inclusive o gravado antes da máscara) sai mascarado, pelo CPF de hoje do colaborador
      ...(salaryMask.active ? { salaryValue: await salaryValueOf(id) } : {}),
    }),
  });
}
