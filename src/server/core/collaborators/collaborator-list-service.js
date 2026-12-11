// F38 × F39 — Lista de colaboradores (grid padrão) e exportação CSV. Só leitura: não depende das políticas de escrita do
// cadastro (chave funcional P-24, unidade P-34). Autorização no servidor (F35/P4):
// - listar: "colaboradores × ver" (P-51 provisória: ADMIN, RH e DP; GESTOR e COLABORADOR recebem 403);
// - exportar: "colaboradores × ver" + "colaboradores × exportar" (F-07; P-56 provisória: só o DP).
import { createSalaryAccess } from './salary-access.js';
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { ExportTooLargeError, parseGridQuery, projectRow, visibleColumns } from '../grid/grid.js';
import { COLLABORATOR_GRID, CPF_PERMISSION } from './collaborator-grid.js';
import { formatCpf, maskCpf } from '../shared/values.js';
import { caseInsensitiveKey } from '../shared/values.js';
import { NotFoundError } from '../shared/errors.js';

const MODULE = 'collaborators';
const TEAM_MODULE = 'collaborators-team'; // 1.1-A1 (Q-T2)
const EXPORT_BATCH = 500;

/**
 * @param {{ store: { queryPage(query: object): Promise<{ total: number, rows: object[] }>, countMatching(query: object): Promise<number>, findById(id: string): Promise<object|null> }, authorizer: object, grid?: object,
 *           regimeNames?: () => Promise<string[]> }} deps
 *   regimeNames: nomes de TODAS as etiquetas de regime (ativas e inativas), para o filtro "Regime" (46; QA da B).
 */
export function createCollaboratorListService({
  store,
  authorizer,
  grid = COLLABORATOR_GRID,
  regimeNames = async () => [],
  teamCostCenters = async () => [],
  salaryAccess = createSalaryAccess({ authorizer, teamCostCenters }), // 1.1-S1 (T-16)
}) {
  /**
   * 1.1-A1 (Q-T2): quem tem "Cadastro de colaboradores × ver" vê todos (null); quem só tem "Colaboradores da minha equipe ×
   * ver" vê os dos centros de custo de que é gestor (a lista de códigos). Sem nenhuma das duas: 403. Pela permissão, nunca
   * pelo nome do grupo.
   */
  async function scopeOf(identity) {
    if (await authorizer.can(identity, MODULE, 'view')) return null;
    await authorizer.ensure(identity, TEAM_MODULE, 'view');
    const codes = await teamCostCenters(identity.userId);
    return { codes, keys: new Set(codes.map((code) => caseInsensitiveKey(code))) };
  }

  const inScope = (scope, record) =>
    scope === null || (record.costCenter !== null && scope.keys.has(caseInsensitiveKey(record.costCenter)));
  /** A equipe vira um filtro a mais da mesma consulta (centro de custo em [os do Gestor]), em memória e no banco. */
  const scoped = (scope, query) =>
    scope === null ? query : { ...query, filters: [...query.filters, { type: 'list', field: 'costCenter', values: scope.codes }] };

  const canSeeCpf = (identity) => authorizer.can(identity, CPF_PERMISSION.module, CPF_PERMISSION.action);

  /**
   * Colunas desta identidade. Sem "CPF do colaborador × ver" (P-83), o CPF continua na lista, mas mascarado e sem
   * ordenar, filtrar ou pesquisar (ordenar ou filtrar pelo valor revelaria o CPF aos poucos).
   */
  async function columnsFor(identity) {
    const visible = await visibleColumns(grid, (module, action) => authorizer.can(identity, module, action));
    const seesCpf = await canSeeCpf(identity);
    // 1.1-B: as opções do regime são CLT e as etiquetas do RH (a coluna é uma lista; o filtro escolhe entre elas).
    const regimes = ['CLT', ...(await regimeNames()).filter((name) => name !== 'CLT').sort((a, b) => a.localeCompare(b, 'pt-BR'))];
    const withRegimes = visible.map((column) =>
      column.key === 'regime'
        ? Object.freeze({
            ...column,
            options: Object.freeze(regimes.map((name) => Object.freeze({ value: name, stored: name, label: name }))),
          })
        : column,
    );
    const columns = seesCpf
      ? Object.freeze(withRegimes)
      : Object.freeze(
          withRegimes.map((column) =>
            column.field === 'cpf' ? Object.freeze({ ...column, sortable: false, filter: false, searchable: false, masked: true }) : column,
          ),
        );
    return { columns, seesCpf };
  }

  /** Linha projetada com o CPF no formato de exibição (ou mascarado). */
  const present = (row, { columns, seesCpf }) => {
    const projected = projectRow(row, columns);
    if ('cpf' in projected && projected.cpf !== null) projected.cpf = seesCpf ? formatCpf(projected.cpf) : maskCpf(projected.cpf);
    return projected;
  };

  return Object.freeze({
    /**
     * Detalhe de um colaborador (F39), só leitura: "colaboradores × ver". O id vem da URL, mas a autorização é pela
     * identidade da sessão (P4). canEdit só orienta a tela; a escrita confere de novo no servidor.
     * @returns {Promise<{ record: object, canEdit: boolean }>}
     */
    async get(identity, id) {
      const scope = await scopeOf(identity);
      const record = typeof id === 'string' ? await store.findById(id) : null;
      // Fora da equipe do Gestor: "não encontrado", sem revelar que existe (A1-d).
      if (!record || !inScope(scope, record)) {
        throw new NotFoundError();
      }

      return {
        record,
        canEdit: record.status !== 'terminated' && (await authorizer.can(identity, MODULE, 'edit')), // QA da A1 (d)
        canTerminate: await authorizer.can(identity, 'collaborator-termination', 'create'), // 1.1-A1 (Q-T1)
        // ponto (Bruno, 11/12): RH e DP marcam a dispensa de registro de ponto (permissão própria)
        canEditExemption: record.status !== 'terminated' && (await authorizer.can(identity, 'time-clock-exemption', 'edit')),
        canSeeCpf: await canSeeCpf(identity),
        canSeeSalary: await salaryAccess.ofCollaborator(identity, record), // 1.1-A6; 1.1-S1 (T-16): total ou da equipe
      };
    },

    /**
     * Página da lista. `entries` = parâmetros da URL (pt-BR). Erro de parâmetro → ValidationError (400).
     * @returns {Promise<{ columns: object[], rows: object[], page: number, pageSize: number, total: number, sort: object, canExport: boolean }>}
     */
    async list(identity, entries) {
      const scope = await scopeOf(identity);
      const view = await columnsFor(identity);
      const { columns } = view;
      const query = parseGridQuery(entries, columns, { defaultSort: grid.defaultSort });
      // Gestor sem nenhum centro de custo: lista vazia (sem consultar o banco com um IN vazio).
      const { total, rows } =
        scope !== null && scope.codes.length === 0
          ? { total: 0, rows: [] }
          : await store.queryPage({ ...scoped(scope, query), fields: columns.map((column) => column.field) });
      return {
        columns,
        rows: rows.map((row) => present(row, view)),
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
      const view = await columnsFor(identity);
      const { columns } = view;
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
            yield rows.map((row) => csvRow(present(row, view), columns)).join('');
          }
        },
      };
    },
  });
}
