// 1.1-A9 (P-118, T-08; D40) — Pendências na Central provisória (aba "Pendências" de Aprovações). Calculadas na hora a partir
// do cadastro e da cópia dos centros de custo — nada é gravado nem aprovado aqui; a pendência some quando o colaborador é
// corrigido (pela fila, como hoje):
//  - "Centro de custo inativado" (P-118): colaborador não desligado num centro de custo INATIVO na cópia do Vértice; ele
//    continua nele até o RH trocar (decisão provisória do Bruno, 19/10).
//  - "Sem centro de custo" (base da A10, DE → PARA): colaborador não desligado sem centro de custo.
//  - "Centro de custo fora da cópia do Vértice" (QA da B2, Bruno 22/10; a mesma regra da emenda, E-Q8): o código do colaborador
//    não existe na cópia ou ficou marcado como ausente do Vértice na conciliação diária (sumiu da origem).
// Quem vê: "Pendências × ver" (no seed, o RH). Nunca CPF.
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { ExportTooLargeError, defineGrid, parseGridQuery, projectRow } from '../grid/grid.js';
import { countMatching, pageOf } from '../grid/in-memory.js';
import { caseInsensitiveKey, normalizeText } from '../shared/values.js';

const MODULE = 'pending-items';
const INACTIVE = 'INATIVO';

export const PENDING_KINDS = Object.freeze({
  'cost-center-inactive': Object.freeze({
    label: 'Centro de custo inativado',
    action: 'Centro de custo inativado no Vértice: troque o centro de custo do colaborador.',
  }),
  'no-cost-center': Object.freeze({ label: 'Sem centro de custo', action: 'Colaborador sem centro de custo: informe o centro de custo.' }),
  'cost-center-outside': Object.freeze({
    label: 'Centro de custo fora da cópia do Vértice',
    action: 'Centro de custo não existe mais no Vértice: troque o centro de custo do colaborador.',
  }),
});

export const PENDING_GRID = defineGrid({
  id: 'pendencias',
  columns: [
    {
      key: 'tipo',
      label: 'Tipo',
      type: 'list',
      field: 'kind',
      filter: true,
      options: Object.entries(PENDING_KINDS).map(([stored, kind]) => ({ value: stored, stored, label: kind.label })),
    },
    { key: 'colaborador', label: 'Colaborador', type: 'text', field: 'collaborator', filter: true, searchable: true, principal: true },
    { key: 'centrocusto', label: 'Centro de custo', type: 'text', field: 'costCenter', filter: true, searchable: true, nowrap: true },
    { key: 'desde', label: 'Desde', type: 'date', field: 'since', filter: true },
    { key: 'oquefazer', label: 'O que fazer', type: 'text', field: 'action', filter: false, searchable: false },
  ],
  defaultSort: { key: 'desde', direction: 'desc' },
});

/** Revisão: a data no fuso de Brasília (uma inativação depois das 21h não vira o dia seguinte). */
const dateOf = (iso) =>
  typeof iso === 'string' && iso ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso)) : null;
/** Revisão: o mesmo código com espaço sobrando ou maiúsculas diferentes é o mesmo centro de custo. */
const codeKey = (code) => caseInsensitiveKey(normalizeText(String(code ?? '')));

/**
 * @param {{ authorizer: object, collaborators: () => Promise<object[]>, costCenters: () => Promise<object[]>,
 *           audit?: { list(filter: object): Promise<object[]> } }} deps
 *   collaborators: o cadastro inteiro (leitura interna); costCenters: a cópia dos centros de custo (com os inativos);
 *   audit: a trilha (F37), de onde vem o "Desde" da pendência "Sem centro de custo" (QA da A10).
 */
export function createPendingItemsService({ authorizer, collaborators, costCenters, audit = null }) {
  /**
   * QA da A10: "Desde" de "Sem centro de custo" = quando o colaborador ficou sem centro de custo pela última vez (gravação da
   * carga ou do cadastro), pela trilha dele: o começo da última sequência de gravações com o centro de custo vazio.
   */
  async function withoutCostCenterSince(collaboratorId) {
    if (!audit) return null;
    let since = null;
    for (const entry of await audit.list({ entityType: 'collaborator', entityId: collaboratorId })) {
      if (!entry.after || !('costCenter' in entry.after)) continue;
      const empty = !normalizeText(String(entry.after.costCenter ?? ''));
      if (!empty) since = null;
      else if (since === null) since = entry.occurredAt;
    }

    return dateOf(since);
  }

  async function items() {
    const copy = new Map((await costCenters()).map((record) => [codeKey(record.code), record]));
    const result = [];
    for (const person of await collaborators()) {
      if (person.status === 'terminated') continue; // desligado não é alterado (L-1)
      const label = `${person.registration} — ${person.name ?? 'sem nome'}`;
      const base = { collaboratorId: person.id, collaborator: label };
      if (!normalizeText(String(person.costCenter ?? ''))) {
        const since = await withoutCostCenterSince(person.id);
        result.push({ id: `no-cost-center:${person.id}`, kind: 'no-cost-center', ...base, costCenter: '—', since });
        continue;
      }

      const center = copy.get(codeKey(person.costCenter));
      // fora da cópia: o código não está nela, ou ficou como ausente do Vértice na conciliação (o inativo tem tipo próprio)
      if (!center || (center.absentFromSource && center.status !== INACTIVE)) {
        result.push({
          id: `cost-center-outside:${person.id}`,
          kind: 'cost-center-outside',
          ...base,
          costCenter: String(normalizeText(person.costCenter)),
          since: center ? dateOf(center.syncedAt) : null, // ausente: desde a última vez que veio; fora da cópia: sem data
        });
        continue;
      }

      if (center.status === INACTIVE) {
        result.push({
          id: `cost-center-inactive:${person.id}`,
          kind: 'cost-center-inactive',
          ...base,
          costCenter: center.code,
          since: dateOf(center.sourceUpdatedAt ?? center.syncedAt),
        });
      }
    }

    return result.map((item) => ({ ...item, action: PENDING_KINDS[item.kind].action }));
  }

  /** Linha da lista: as colunas e o id do colaborador (para a ação "Abrir o colaborador"). */
  const present = (row, columns) => ({ ...projectRow(row, columns), colaboradorId: row.collaboratorId });

  /** Revisão: as pendências mostram colaboradores de toda a empresa — exige também "Colaboradores × ver". */
  async function ensureView(identity) {
    await authorizer.ensure(identity, MODULE, 'view');
    await authorizer.ensure(identity, 'collaborators', 'view');
  }

  return Object.freeze({
    async grid(identity, entries) {
      await ensureView(identity);
      const rows = await items();
      const columns = PENDING_GRID.columns;
      const query = parseGridQuery(entries, columns, { defaultSort: PENDING_GRID.defaultSort });
      return {
        columns,
        // O id do colaborador vai junto (só para a ação "Abrir o colaborador"; não é coluna).
        rows: pageOf(rows, { ...query, fields: [...columns.map((column) => column.field), 'collaboratorId'] }).map((row) =>
          present(row, columns),
        ),
        page: query.page,
        pageSize: query.pageSize,
        total: countMatching(rows, query),
        sort: { key: query.sort.key, direction: query.sort.direction },
        canExport: await authorizer.can(identity, MODULE, 'export'),
      };
    },

    async exportCsv(identity, entries, { now = new Date() } = {}) {
      await ensureView(identity);
      await authorizer.ensure(identity, MODULE, 'export'); // F-07: exportar é permissão própria
      const rows = await items();
      const columns = PENDING_GRID.columns;
      const query = parseGridQuery(entries, columns, { defaultSort: PENDING_GRID.defaultSort, paged: false });
      const total = countMatching(rows, query);
      if (total > CSV_MAX_ROWS) throw new ExportTooLargeError(total, CSV_MAX_ROWS);
      const selected = pageOf(rows, { ...query, fields: columns.map((column) => column.field), offset: 0, limit: total });
      return {
        fileName: csvFileName(PENDING_GRID.id, now),
        total,
        async *chunks() {
          yield csvHeader(columns);
          yield selected.map((row) => csvRow(projectRow(row, columns), columns)).join('');
        },
      };
    },
  });
}
