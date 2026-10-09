// F37 × F39 — "Histórico de alterações" do colaborador (plano docs/planos/f37-historico.md). Só LEITURA da trilha
// (append-only): apresentação amigável (lição B15) sem alterar o registro canônico.
// - Ver exige "colaboradores × ver" E "auditoria × ver" (P-40 provisória: ADMIN e DP); sensíveis mascarados sem
//   "valores sensíveis da auditoria × ver" (P-48).
// - Só os campos da tela, por lista permitida: a chave interna (inclusive o sufixo "#duplicada-<id>") nunca aparece.
// - Quem alterou = login gravado no momento da alteração; nunca um id. Nenhum texto diz que a D10 foi cumprida.
import { NotFoundError, ValidationError } from '../shared/errors.js';
import { MASK, projectAuditEntry } from '../audit/audit-trail.js';

export const HISTORY_PAGE_SIZE = 20;
const MAX_PAGE = 10_000;

/** Campos mostrados (ordem e rótulos da tela). Qualquer outro dado do registro é ignorado. */
const FIELDS = Object.freeze([
  { field: 'registration', label: 'Matrícula', type: 'text' },
  { field: 'admissionDate', label: 'Admissão', type: 'date' },
  { field: 'jobFunction', label: 'Função', type: 'text' },
  { field: 'employmentType', label: 'Vínculo', type: 'text' },
  { field: 'unit', label: 'Unidade', type: 'text' },
  { field: 'status', label: 'Situação', type: 'status' },
]);
const OPERATIONS = Object.freeze({ create: 'Cadastro', update: 'Alteração', terminate: 'Desligamento', import: 'Importação' });
const STATUS_LABELS = Object.freeze({ active: 'Ativo', 'on-leave': 'Afastado', terminated: 'Desligado' });
const EMPTY = '—';
const DATE_TIME = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Data e hora no fuso America/Sao_Paulo: dd/mm/aaaa hh:mm. */
export function formatDateTime(iso) {
  const parts = Object.fromEntries(DATE_TIME.formatToParts(new Date(iso)).map((part) => [part.type, part.value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

/** Valor como na tela: datas dd/mm/aaaa, situação com o rótulo, vazio "—", sigiloso mascarado. */
function display(value, type) {
  if (value === null || value === undefined || value === '') return EMPTY;
  if (value === MASK) return 'Valor sigiloso';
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
export function presentHistoryEntry(entry, who) {
  const before = entry.before ?? null;
  const after = entry.after ?? {};
  const changes =
    before === null
      ? FIELDS.map(({ field, label, type }) => ({ campo: label, antes: null, depois: display(after[field], type) }))
      : FIELDS.filter(({ field }) => (before[field] ?? null) !== (after[field] ?? null)).map(({ field, label, type }) => ({
          campo: label,
          antes: display(before[field], type),
          depois: display(after[field], type),
        }));
  return {
    quando: formatDateTime(entry.occurredAt),
    quandoIso: entry.occurredAt,
    quem: who,
    operacao: OPERATIONS[entry.operation] ?? 'Alteração',
    // Sem referência de aprovação: gravada direto pelo portão provisório (D10 NÃO implementada).
    aplicadaDireto: !entry.context?.approvalRef,
    mudancas: changes,
  };
}

/**
 * @param {{ audit: { listPage(filter: object): Promise<{ total: number, entries: object[] }> },
 *           collaborators: { findById(id: string): Promise<object|null> }, authorizer: object,
 *           currentLoginOf: (userId: string) => Promise<string|null> }} deps
 *   currentLoginOf: só para entradas antigas, gravadas antes do login no contexto (mostra "(login atual)").
 */
export function createCollaboratorHistoryService({ audit, collaborators, authorizer, currentLoginOf }) {
  async function who(entry, cache) {
    if (entry.context?.actorLogin) return entry.context.actorLogin;
    if (!cache.has(entry.actorUserId)) cache.set(entry.actorUserId, await currentLoginOf(entry.actorUserId));
    const current = cache.get(entry.actorUserId);
    return current ? `${current} (login atual)` : 'usuário não identificado';
  }

  return Object.freeze({
    /** @returns {Promise<{ itens: object[], total: number, temMais: boolean, pagina: number }>} */
    async history(identity, id, page = 1) {
      // Permissões primeiro (403 igual para qualquer falta); "não encontrado" só para quem pode ver.
      await authorizer.ensure(identity, 'collaborators', 'view');
      await authorizer.ensure(identity, 'audit', 'view');
      if (!Number.isInteger(page) || page < 1 || page > MAX_PAGE) {
        throw new ValidationError('invalid-page', 'Página inválida.', { field: 'pagina' });
      }

      if (typeof id !== 'string' || !(await collaborators.findById(id))) {
        throw new NotFoundError();
      }

      const canSeeSensitive = await authorizer.can(identity, 'audit-sensitive', 'view');
      const offset = (page - 1) * HISTORY_PAGE_SIZE;
      const { total, entries } = await audit.listPage({ entityType: 'collaborator', entityId: id, offset, limit: HISTORY_PAGE_SIZE });
      const cache = new Map();
      const itens = [];
      for (const entry of entries) {
        const projected = projectAuditEntry(entry, { canSeeSensitive });
        itens.push(presentHistoryEntry(projected, await who(entry, cache)));
      }

      return { itens, total, temMais: offset + entries.length < total, pagina: page };
    },
  });
}
