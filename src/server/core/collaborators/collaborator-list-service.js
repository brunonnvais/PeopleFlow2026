// F38 × F39 — Lista de colaboradores (grid padrão) e exportação CSV. Só leitura: não depende das políticas de escrita do
// cadastro (chave funcional P-24, unidade P-34). Autorização no servidor (F35/P4):
// - listar: "colaboradores × ver" (P-51 provisória: ADMIN, RH e DP; GESTOR e COLABORADOR recebem 403);
// - exportar: "colaboradores × ver" + "colaboradores × exportar" (F-07; P-56 provisória: só o DP).
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { ExportTooLargeError, parseGridQuery, projectRow, visibleColumns } from '../grid/grid.js';
import { COLLABORATOR_GRID } from './collaborator-grid.js';
import { NotFoundError } from '../shared/errors.js';

const MODULE = 'collaborators';
const EXPORT_BATCH = 500;

/** @param {{ store: { queryPage(query: object): Promise<{ total: number, rows: object[] }>, countMatching(query: object): Promise<number>, findById(id: string): Promise<object|null> }, authorizer: object, grid?: object }} deps */
export function createCollaboratorListService({ store, authorizer, grid = COLLABORATOR_GRID }) {
  const columnsFor = (identity) => visibleColumns(grid, (module, action) => authorizer.can(identity, module, action));

  return Object.freeze({
    /**
     * Detalhe de um colaborador (F39), só leitura: "colaboradores × ver". O id vem da URL, mas a autorização é pela
     * identidade da sessão (P4). canEdit só orienta a tela; a escrita confere de novo no servidor.
     * @returns {Promise<{ record: object, canEdit: boolean }>}
     */
    async get(identity, id) {
      await authorizer.ensure(identity, MODULE, 'view');
      const record = typeof id === 'string' ? await store.findById(id) : null;
      if (!record) {
        throw new NotFoundError();
      }

      return { record, canEdit: await authorizer.can(identity, MODULE, 'edit') };
    },

    /**
     * Página da lista. `entries` = parâmetros da URL (pt-BR). Erro de parâmetro → ValidationError (400).
     * @returns {Promise<{ columns: object[], rows: object[], page: number, pageSize: number, total: number, sort: object, canExport: boolean }>}
     */
    async list(identity, entries) {
      await authorizer.ensure(identity, MODULE, 'view');
      const columns = await columnsFor(identity);
      const query = parseGridQuery(entries, columns, { defaultSort: grid.defaultSort });
      const { total, rows } = await store.queryPage({ ...query, fields: columns.map((column) => column.field) });
      return {
        columns,
        rows: rows.map((row) => projectRow(row, columns)),
        page: query.page,
        pageSize: query.pageSize,
        total,
        sort: { key: query.sort.key, direction: query.sort.direction },
        canExport: await authorizer.can(identity, MODULE, 'export'),
      };
    },

    /**
     * Exportação CSV das linhas que atendem à busca e aos filtros, na ordem atual, só com as colunas visíveis (F-07).
     * Acima de CSV_MAX_ROWS → ExportTooLargeError ANTES de gerar. Gera em lotes (memória limitada).
     * @returns {Promise<{ fileName: string, total: number, chunks: () => AsyncGenerator<string> }>}
     */
    async exportCsv(identity, entries, { now = new Date() } = {}) {
      await authorizer.ensure(identity, MODULE, 'view');
      await authorizer.ensure(identity, MODULE, 'export');
      const columns = await columnsFor(identity);
      const query = parseGridQuery(entries, columns, { defaultSort: grid.defaultSort, paged: false });
      const total = await store.countMatching(query);
      if (total > CSV_MAX_ROWS) {
        throw new ExportTooLargeError(total, CSV_MAX_ROWS);
      }

      const fields = columns.map((column) => column.field);
      return {
        fileName: csvFileName(grid.id, now),
        total,
        async *chunks() {
          yield csvHeader(columns);
          for (let offset = 0; offset < total; offset += EXPORT_BATCH) {
            const { rows } = await store.queryPage({ ...query, fields, offset, limit: EXPORT_BATCH });
            if (rows.length === 0) break;
            yield rows.map((row) => csvRow(projectRow(row, columns), columns)).join('');
          }
        },
      };
    },
  });
}
