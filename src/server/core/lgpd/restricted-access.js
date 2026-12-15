// b7 — Trilha de acesso a dado restrito (Seção 11: "todo acesso a salário fica na trilha"; P4; P-105): cada vez que alguém
// vê o CPF sem máscara ou um salário, fica registrado quem, quando, qual dado, em que tela e de quantos registros. Vai para
// a trilha de auditoria (append-only), como "visualização" — nunca com o valor visto. A lista (F38) é da tela "LGPD".
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { ExportTooLargeError, defineGrid, parseGridQuery, projectRow } from '../grid/grid.js';
import { countMatching, pageOf } from '../grid/in-memory.js';

/** medical: anexo de ausência (pode ser atestado, com o CID — LGPD art. 11), aberto por qualquer pessoa (Bruno, 14/12). */
export const RESTRICTED_DATA = Object.freeze({ cpf: 'CPF sem máscara', salary: 'Salário', medical: 'Anexo de ausência (atestado)' });
export const RESTRICTED_ACCESS_ENTITY = 'restricted-access';
/** [DECISÃO TÉCNICA] a lista lê as entradas mais recentes (até este limite) e filtra em memória. */
export const RESTRICTED_ACCESS_LIST_LIMIT = 5000;

/** @param {{ audit: { record(entry: object): Promise<object> } }} deps */
export function createRestrictedAccessLog({ audit }) {
  return Object.freeze({
    /**
     * @param {{ userId: string, login?: string }} identity
     * @param {{ data: 'cpf'|'salary'|'medical', where: string, entityId?: string|null, label?: string|null, count?: number, correlationId: string }} access
     *   label: o registro em texto legível (ex.: matrícula e nome; nome do arquivo) — a lista mostra o texto; o id vai só no CSV.
     */
    async record(identity, { data, where, entityId = null, label = null, count = 1, correlationId }) {
      if (!RESTRICTED_DATA[data]) throw new TypeError(`Dado restrito desconhecido: ${data}`);
      if (!count) return null; // tela sem nenhum registro restrito: nada foi visto
      return audit.record({
        actorUserId: identity.userId,
        operation: 'view',
        entityType: RESTRICTED_ACCESS_ENTITY,
        entityId: entityId ?? where,
        after: { data, where, record: entityId, recordLabel: label, count },
        correlationId,
        context: identity.login ? { actorLogin: identity.login } : {},
      });
    },
  });
}

export const RESTRICTED_ACCESS_GRID = defineGrid({
  id: 'acessos-dados-restritos',
  columns: [
    { key: 'quando', label: 'Quando', type: 'date', field: 'date', filter: true },
    { key: 'hora', label: 'Hora', type: 'text', field: 'time', filter: false, searchable: false },
    { key: 'quem', label: 'Quem', type: 'text', field: 'who', filter: true, searchable: true, principal: true },
    {
      key: 'dado',
      label: 'Dado',
      type: 'list',
      field: 'data',
      filter: true,
      options: Object.entries(RESTRICTED_DATA).map(([stored, label]) => ({ value: stored, stored, label })),
    },
    { key: 'tela', label: 'Tela', type: 'text', field: 'where', filter: true, searchable: true },
    { key: 'registro', label: 'Registro', type: 'text', field: 'record', filter: true, searchable: true },
    { key: 'quantidade', label: 'Registros vistos', type: 'number', field: 'count' },
  ],
  defaultSort: { key: 'quando', direction: 'desc' },
});

const saoPaulo = (iso, options) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', ...options }).format(new Date(iso));

/** @param {{ audit: { list(filter: object): Promise<object[]> }, authorizer: object }} deps */
export function createRestrictedAccessListService({ audit, authorizer }) {
  const columns = RESTRICTED_ACCESS_GRID.columns;
  const fields = columns.map((column) => column.field);

  async function rows(identity) {
    await authorizer.ensure(identity, 'lgpd', 'view');
    const entries = (await audit.list({ entityType: RESTRICTED_ACCESS_ENTITY }))
      .sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : a.occurredAt > b.occurredAt ? -1 : 0))
      .slice(0, RESTRICTED_ACCESS_LIST_LIMIT);
    // Ordem estável por data e hora: o id da linha é a posição (mais recente primeiro).
    return entries.map((entry, index) => ({
      id: String(index).padStart(6, '0'),
      date: saoPaulo(entry.occurredAt, {}),
      time: saoPaulo(entry.occurredAt, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
      who: entry.context?.actorLogin ?? 'usuário não identificado',
      data: entry.after?.data ?? null,
      where: entry.after?.where ?? null,
      // Texto legível (QA do b7); entradas antigas, sem texto, mostram o id.
      record: entry.after?.recordLabel ?? entry.after?.record ?? null,
      recordId: entry.after?.record ?? null,
      count: entry.after?.count ?? null,
    }));
  }

  return Object.freeze({
    async list(identity, entries) {
      const all = await rows(identity);
      const query = parseGridQuery(entries, columns, { defaultSort: RESTRICTED_ACCESS_GRID.defaultSort });
      return {
        columns,
        rows: pageOf(all, { ...query, fields }).map((row) => projectRow(row, columns)),
        page: query.page,
        pageSize: query.pageSize,
        total: countMatching(all, query),
        sort: { key: query.sort.key, direction: query.sort.direction },
      };
    },

    async exportCsv(identity, entries, { now = new Date() } = {}) {
      const all = await rows(identity);
      const query = parseGridQuery(entries, columns, { defaultSort: RESTRICTED_ACCESS_GRID.defaultSort, paged: false });
      const total = countMatching(all, query);
      if (total > CSV_MAX_ROWS) throw new ExportTooLargeError(total, CSV_MAX_ROWS);
      const selected = pageOf(all, { ...query, fields: [...fields, 'recordId'], offset: 0, limit: total });
      // O id do registro só na planilha (QA do b7), na última coluna.
      const csvColumns = [...columns, { key: 'idregistro', label: 'Id do registro', type: 'text', field: 'recordId' }];
      return {
        fileName: csvFileName(RESTRICTED_ACCESS_GRID.id, now),
        total,
        async *chunks() {
          yield csvHeader(csvColumns);
          yield selected.map((row) => csvRow({ ...projectRow(row, columns), idregistro: row.recordId ?? '' }, csvColumns)).join('');
        },
      };
    },
  });
}
