// 1.1-A (03; 7.1; R-05) — Leitura da cópia dos centros de custo e do registro das sincronizações, no grid padrão (F38), e o
// "Sincronizar agora" do administrador. A cópia é somente leitura (E2): não há criar, editar nem inativar aqui.
// Só os centros de custo ATIVOS aparecem (reunião de 16/10, R-05; 03: só ativos recebem posições); o inativo continua
// guardado para o histórico. Quem vê: P-124 ([ASSUNÇÃO FUNCIONAL TEMPORÁRIA]). Em memória: centenas a poucos milhares.
import { formatCnpj } from '../companies/inscriptions.js';
import { ValidationError } from '../shared/errors.js';
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { ExportTooLargeError, defineGrid, parseGridQuery, projectRow } from '../grid/grid.js';
import { countMatching, pageOf } from '../grid/in-memory.js';
import { COST_CENTER_STATUS } from './cost-center-contract.js';
import { SYNC_MODES, SYNC_STATUS, SYNC_TRIGGERS } from './cost-center-sync.js';
import { localDate } from '../approvals/business-days.js';

export const COST_CENTER_MODULE = 'cost-centers';
export const COST_CENTER_SYNC_MODULE = 'cost-center-sync';

export const COST_CENTER_GRID = defineGrid({
  id: 'centros-de-custo',
  columns: [
    { key: 'codigo', label: 'Código', type: 'text', field: 'code', filter: true, searchable: true, principal: true, nowrap: true },
    { key: 'empresa', label: 'Empresa', type: 'text', field: 'company', filter: true, searchable: true },
    { key: 'filial', label: 'Filial', type: 'text', field: 'branch', filter: true, searchable: true },
    { key: 'cnpj', label: 'CNPJ da filial', type: 'text', field: 'cnpj', filter: true, digitsOnly: true, nowrap: true, secondary: true },
    { key: 'local', label: 'Local', type: 'text', field: 'location', filter: true, searchable: true },
    { key: 'atividade', label: 'Atividade', type: 'text', field: 'activity', filter: true, searchable: true },
    { key: 'alteradoem', label: 'Última alteração na origem', type: 'date', field: 'updatedOn', filter: true, secondary: true },
  ],
  defaultSort: { key: 'codigo', direction: 'asc' },
});

const MODE_LABELS = Object.freeze({ [SYNC_MODES.incremental]: 'Alterados', [SYNC_MODES.full]: 'Completa' });
const STATUS_LABELS = Object.freeze({
  [SYNC_STATUS.ok]: 'Concluída',
  [SYNC_STATUS.partial]: 'Concluída com falhas',
  [SYNC_STATUS.failed]: 'Falhou',
});
const options = (labels) => Object.entries(labels).map(([stored, label]) => ({ value: stored, stored, label }));

export const SYNC_RUN_GRID = defineGrid({
  id: 'sincronizacoes-centros-de-custo',
  columns: [
    // Instante completo (ordena com milissegundos); a tela e o CSV mostram dd/mm/aaaa hh:mm:ss (QA da A).
    { key: 'inicio', label: 'Início', type: 'datetime', field: 'started', principal: true },
    { key: 'tipo', label: 'Tipo', type: 'list', field: 'mode', filter: true, options: options(MODE_LABELS) },
    { key: 'disparo', label: 'Disparo', type: 'text', field: 'triggeredBy', filter: true, searchable: true },
    { key: 'situacao', label: 'Situação', type: 'list', field: 'status', filter: true, options: options(STATUS_LABELS) },
    { key: 'recebidos', label: 'Recebidos', type: 'number', field: 'received' },
    { key: 'novos', label: 'Novos', type: 'number', field: 'inserted' },
    { key: 'alterados', label: 'Alterados', type: 'number', field: 'updated' },
    { key: 'inativados', label: 'Inativados', type: 'number', field: 'inactivated' },
    { key: 'invalidos', label: 'Recusados', type: 'number', field: 'invalid' },
    { key: 'ausentes', label: 'Ausentes', type: 'number', field: 'absent', secondary: true },
    { key: 'duracao', label: 'Duração (s)', type: 'number', field: 'seconds', secondary: true },
    { key: 'mensagem', label: 'Mensagem', type: 'text', field: 'messageText', searchable: true, secondary: true },
  ],
  defaultSort: { key: 'inicio', direction: 'desc' },
});

// 1.1-A15: a máscara do CNPJ é a mesma das empresas (aceita letras)
const labelled = (code, name) => `${code} — ${name}`;

function toCopyRow(record) {
  return {
    id: record.code,
    code: record.code,
    company: labelled(record.companyCode, record.companyName),
    branch: labelled(record.branchCode, record.branchName),
    cnpj: formatCnpj(record.branchCnpj),
    location: labelled(record.locationCode, record.locationName),
    activity: labelled(record.activityCode, record.activityName),
    // 1.1-B2: o Vértice pode não ter a data; o dia é o de São Paulo (21h–23h59 não vira o dia seguinte)
    updatedOn: record.sourceUpdatedAt ? localDate(record.sourceUpdatedAt) : null,
  };
}

/**
 * @param {{ store: object, sync: ReturnType<typeof import('./cost-center-sync.js').createCostCenterSync>,
 *           authorizer: object, loginOf?: (userId: string) => Promise<string|null> }} deps
 */
export function createCostCenterService({ store, sync, authorizer, loginOf = async () => null }) {
  async function activeRows() {
    return (await store.list()).filter((record) => record.status === COST_CENTER_STATUS.active).map(toCopyRow);
  }

  async function runRows() {
    const runs = await store.listRuns();
    const logins = new Map();
    for (const userId of new Set(runs.map((run) => run.actorUserId).filter(Boolean))) logins.set(userId, await loginOf(userId));
    return runs.map((run) => ({
      id: run.id,
      started: run.startedAt,
      mode: run.mode,
      triggeredBy:
        run.trigger === SYNC_TRIGGERS.manual
          ? `Manual — ${logins.get(run.actorUserId) ?? 'usuário'}`
          : run.trigger === SYNC_TRIGGERS.startup
            ? 'Na inicialização'
            : 'Agendada',
      status: run.status,
      received: run.counts.received,
      inserted: run.counts.inserted,
      updated: run.counts.updated,
      inactivated: run.counts.inactivated,
      invalid: run.counts.invalid,
      absent: run.counts.absent,
      seconds: run.finishedAt ? Math.round((new Date(run.finishedAt) - new Date(run.startedAt)) / 100) / 10 : null,
      messageText: run.message ?? '',
      errors: run.errors,
    }));
  }

  function gridOf(definition, rows, entries) {
    const columns = definition.columns;
    const query = parseGridQuery(entries, columns, { defaultSort: definition.defaultSort });
    return {
      columns,
      rows: pageOf(rows, { ...query, fields: columns.map((column) => column.field) }).map((row) => projectRow(row, columns)),
      page: query.page,
      pageSize: query.pageSize,
      total: countMatching(rows, query),
      sort: { key: query.sort.key, direction: query.sort.direction },
    };
  }

  return Object.freeze({
    /** Cópia (só ativos) no grid padrão, com o que a tela precisa saber da sincronização. */
    async grid(identity, entries) {
      await authorizer.ensure(identity, COST_CENTER_MODULE, 'view');
      return {
        ...gridOf(COST_CENTER_GRID, await activeRows(), entries),
        canExport: await authorizer.can(identity, COST_CENTER_MODULE, 'export'),
        canSeeRuns: await authorizer.can(identity, COST_CENTER_SYNC_MODULE, 'view'),
        syncEnabled: sync.enabled,
        ...(await (async () => {
          const runs = await store.listRuns();
          return {
            lastRun: runs[0] ?? null,
            lastCompleted: runs.find((run) => run.status !== SYNC_STATUS.failed) ?? null,
            lastAttemptFailed: runs[0]?.status === SYNC_STATUS.failed,
          };
        })()),
      };
    },

    async exportCsv(identity, entries, { now = new Date() } = {}) {
      await authorizer.ensure(identity, COST_CENTER_MODULE, 'export');
      const rows = await activeRows();
      const columns = COST_CENTER_GRID.columns;
      const query = parseGridQuery(entries, columns, { defaultSort: COST_CENTER_GRID.defaultSort, paged: false });
      const total = countMatching(rows, query);
      if (total > CSV_MAX_ROWS) throw new ExportTooLargeError(total, CSV_MAX_ROWS);
      const selected = pageOf(rows, { ...query, fields: columns.map((column) => column.field), offset: 0, limit: total });
      return {
        fileName: csvFileName(COST_CENTER_GRID.id, now),
        total,
        async *chunks() {
          yield csvHeader(columns);
          yield selected.map((row) => csvRow(projectRow(row, columns), columns)).join('');
        },
      };
    },

    /** Registro das sincronizações (7.1: visível ao administrador), com as falhas da execução mais recente de cada linha. */
    async runsGrid(identity, entries) {
      await authorizer.ensure(identity, COST_CENTER_SYNC_MODULE, 'view');
      const rows = await runRows();
      const result = gridOf(SYNC_RUN_GRID, rows, entries);
      const errorsById = new Map(rows.map((row) => [row.id, row.errors]));
      return {
        ...result,
        rows: result.rows.map((row) => ({ ...row, falhas: errorsById.get(row.id) ?? [] })),
        canRun: await authorizer.can(identity, COST_CENTER_SYNC_MODULE, 'create'),
        syncEnabled: sync.enabled,
        running: sync.running,
      };
    },

    /** "Sincronizar agora" (ADMIN): só os alterados ou a conciliação completa. */
    async runNow(identity, mode) {
      await authorizer.ensure(identity, COST_CENTER_SYNC_MODULE, 'create');
      if (!Object.values(SYNC_MODES).includes(mode)) {
        throw new ValidationError('invalid-mode', 'Escolha "alterados" ou "completa".', { field: 'tipo' });
      }

      if (!sync.enabled) {
        throw new ValidationError('sync-disabled', 'A sincronização está desligada: nenhuma origem dos centros de custo foi configurada.');
      }

      return sync.runManual({ mode, actorUserId: identity.userId, actorLogin: identity.login });
    },
  });
}
