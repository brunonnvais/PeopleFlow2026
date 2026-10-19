// 1.1-F8 (02) — Cargos e salários: lista no grid padrão (F38), detalhe, incluir, alterar, inativar e reativar, pela fila
// (D10; outra pessoa do RH aprova, P-94) e na trilha (F37). Salário praticado (P-122, S1): só quem tem "Salário × ver" vê
// e digita; para os demais a coluna não existe e o valor não sai do servidor. Cada vez que um salário é mostrado (lista,
// detalhe, CSV, histórico), a visualização vai para a trilha de acesso a dado restrito, sem o valor (P-105). Na trilha da
// alteração o salário é campo sensível (mascarado para quem não vê salário). Nada é excluído: inativa-se.
import { randomUUID } from 'node:crypto';
import { applyChange } from '../shared/apply-change.js';
import { ConcurrencyError, NotFoundError, ValidationError } from '../shared/errors.js';
import { ExportTooLargeError, defineGrid, parseGridQuery, projectRow, visibleColumns } from '../grid/grid.js';
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { countMatching, pageOf } from '../grid/in-memory.js';
import { createEntityHistoryService, historyItemBase } from '../audit/entity-history.js';
import {
  JOB_LEVELS,
  JOB_TITLE_ENTITY,
  JOB_TITLE_MODULE as MODULE,
  JOB_TITLE_REGISTER as REGISTER,
  NO_LEVEL,
  SALARY_PERMISSION,
  SALARY_STEP,
  jobTitleKey,
  jobTitleSnapshot,
  parseJobTitle,
  presentJobTitleChanges,
  salaryShownIn,
} from './job-title-definitions.js';

const WHERE = Object.freeze({
  list: 'Cargos e salários (lista)',
  csv: 'Cargos e salários (CSV)',
  detail: 'Cargos e salários (cargo)',
  history: 'Cargos e salários (histórico)',
});

export const JOB_TITLE_GRID = defineGrid({
  id: 'cargos-e-salarios',
  columns: [
    { key: 'departamento', label: 'Departamento', type: 'text', field: 'department', filter: true, searchable: true },
    { key: 'cargo', label: 'Cargo', type: 'text', field: 'name', filter: true, searchable: true, principal: true },
    {
      key: 'nivel',
      label: 'Nível',
      type: 'list',
      field: 'levelLabel',
      filter: true,
      options: [...JOB_LEVELS, NO_LEVEL].map((label) => ({ value: label, stored: label, label })),
    },
    { key: 'salario', label: 'Salário praticado', type: 'number', field: 'salary', money: true, requires: SALARY_PERMISSION },
    { key: 'mediamercado', label: 'Média de mercado', type: 'number', field: 'marketAverage', money: true },
    {
      key: 'situacao',
      label: 'Situação',
      type: 'list',
      field: 'status',
      filter: true,
      options: [
        { value: 'ativo', stored: 'ativo', label: 'Ativo' },
        { value: 'inativo', stored: 'inativo', label: 'Inativo' },
      ],
    },
  ],
  defaultSort: { key: 'departamento' },
});

/**
 * @param {{ store: object, authorizer: object, gate: object, audit: object, auditReader: object, transaction?: Function,
 *           restrictedAccess: { record(identity: object, access: object): Promise<unknown> },
 *           currentLoginOf: (userId: string) => Promise<string|null>, newId?: () => string }} deps
 *   store: a tabela genérica dos cadastros do RH (F8-f), com o cadastro "job-titles".
 */
export function createJobTitleService({
  store,
  authorizer,
  gate,
  audit,
  auditReader,
  transaction,
  restrictedAccess,
  currentLoginOf,
  newId = randomUUID,
}) {
  const canSeeSalary = (identity) => authorizer.can(identity, SALARY_PERMISSION.module, SALARY_PERMISSION.action);
  const columnsFor = (identity) => visibleColumns(JOB_TITLE_GRID, (module, action) => authorizer.can(identity, module, action));

  async function rows() {
    return (await store.list(REGISTER)).map((record) => ({
      id: record.id,
      department: record.data.department,
      name: record.name,
      levelLabel: record.data.level ?? NO_LEVEL,
      salary: record.data.salary ?? null,
      marketAverage: record.data.marketAverage ?? null,
      status: record.active ? 'ativo' : 'inativo',
    }));
  }

  async function findOrThrow(id) {
    const record = typeof id === 'string' ? await store.get(id) : null;
    if (!record || record.register !== REGISTER) throw new NotFoundError();
    return record;
  }

  /** Registra que salários foram mostrados (nunca o valor). */
  async function recordSalaryView(identity, where, count, correlationId, { entityId = null, label = null } = {}) {
    if (count > 0) await restrictedAccess.record(identity, { data: 'salary', where, entityId, label, count, correlationId });
  }

  function change(identity, operation, record, correlationId, approval, proposal, persist) {
    return applyChange(
      { gate, audit, transaction },
      {
        actorUserId: identity.userId,
        actorLogin: identity.login,
        module: MODULE,
        entityType: JOB_TITLE_ENTITY,
        operation,
        entityId: record.id,
        correlationId,
        approval,
        sensitiveFields: ['salary'], // mascarado na leitura da trilha para quem não vê salário
        // P-131: outra pessoa do RH aprova; P-132: se o salário muda, só quem tem "Salário × ver".
        proposal: {
          ...proposal,
          routing: { steps: [(proposal.before?.salary ?? null) !== (proposal.after?.salary ?? null) ? SALARY_STEP : { kind: 'hr' }] },
        },
      },
      persist,
    );
  }

  const labelOf = (record) => [record.name, record.data.level].filter(Boolean).join(' ') + ` (${record.data.department})`;

  const historyService = createEntityHistoryService({
    audit: auditReader,
    authorizer,
    currentLoginOf,
    entityType: JOB_TITLE_ENTITY,
    viewPermission: { module: MODULE, action: 'view' },
    exists: async (id) => (await store.get(id))?.register === REGISTER,
    allowWithoutAudit: (identity) => authorizer.can(identity, MODULE, 'edit'), // quem mantém vê o histórico (como P-125)
    canSeeSensitive: canSeeSalary, // o salário na trilha, só para quem vê salário
    viewerContext: async (identity) => ({ canSeeSalary: await canSeeSalary(identity) }),
    present: (entry, who, viewer, raw) => {
      const before = entry.before ?? null;
      const after = entry.after ?? null;
      const operation = !before
        ? 'Cadastro'
        : before.active === true && after?.active === false
          ? 'Inativação'
          : before.active === false && after?.active === true
            ? 'Reativação'
            : 'Alteração';
      return { ...historyItemBase(entry, who), operacao: operation, mudancas: presentJobTitleChanges(before, after, viewer, raw) };
    },
  });

  return Object.freeze({
    async grid(identity, entries, correlationId) {
      await authorizer.ensure(identity, MODULE, 'view');
      const columns = await columnsFor(identity);
      const all = await rows();
      const query = parseGridQuery(entries, columns, { defaultSort: JOB_TITLE_GRID.defaultSort });
      const page = pageOf(all, { ...query, fields: columns.map((column) => column.field) });
      const salaryVisible = columns.some((column) => column.key === 'salario');
      if (salaryVisible) await recordSalaryView(identity, WHERE.list, page.filter((row) => row.salary !== null).length, correlationId);
      return {
        columns,
        rows: page.map((row) => projectRow(row, columns)),
        page: query.page,
        pageSize: query.pageSize,
        total: countMatching(all, query),
        sort: { key: query.sort.key, direction: query.sort.direction },
        canEdit: await authorizer.can(identity, MODULE, 'edit'),
        canExport: await authorizer.can(identity, MODULE, 'export'),
        canSeeSalary: salaryVisible,
      };
    },

    /** CSV (F-07): o salário só para quem vê salário, e a exportação dele fica na trilha. */
    async exportCsv(identity, entries, correlationId, { now = new Date() } = {}) {
      await authorizer.ensure(identity, MODULE, 'export');
      const columns = await columnsFor(identity);
      const all = await rows();
      const query = parseGridQuery(entries, columns, { defaultSort: JOB_TITLE_GRID.defaultSort, paged: false });
      const total = countMatching(all, query);
      if (total > CSV_MAX_ROWS) throw new ExportTooLargeError(total, CSV_MAX_ROWS);
      const selected = pageOf(all, { ...query, fields: columns.map((column) => column.field), offset: 0, limit: total });
      if (columns.some((column) => column.key === 'salario')) {
        await recordSalaryView(identity, WHERE.csv, selected.filter((row) => row.salary !== null).length, correlationId);
      }

      return {
        fileName: csvFileName(JOB_TITLE_GRID.id, now),
        total,
        async *chunks() {
          yield csvHeader(columns);
          yield selected.map((row) => csvRow(projectRow(row, columns), columns)).join('');
        },
      };
    },

    async detail(identity, id, correlationId) {
      await authorizer.ensure(identity, MODULE, 'view');
      const record = await findOrThrow(id);
      const seesSalary = await canSeeSalary(identity);
      const salary = record.data.salary ?? null;
      if (seesSalary && salary !== null) {
        await recordSalaryView(identity, WHERE.detail, 1, correlationId, { entityId: record.id, label: labelOf(record) });
      }

      return {
        id: record.id,
        version: record.version,
        active: record.active,
        department: record.data.department,
        name: record.name,
        level: record.data.level ?? null,
        salary: seesSalary ? salary : undefined, // sem a permissão, o valor não sai do servidor
        hasSalary: salary !== null,
        marketAverage: record.data.marketAverage ?? null,
        canEdit: await authorizer.can(identity, MODULE, 'edit'),
        canSeeSalary: seesSalary,
        canSeeHistory: (await authorizer.can(identity, MODULE, 'edit')) || (await authorizer.can(identity, 'audit', 'view')),
      };
    },

    /** Histórico do cargo; o salário aparece só para quem vê salário, e essa visualização vai para a trilha. */
    async history(identity, id, page, correlationId) {
      const result = await historyService.history(identity, id, page);
      if (await canSeeSalary(identity)) {
        const shown = result.itens.filter((item) => salaryShownIn(item.mudancas)).length;
        const record = await store.get(id); // QA do F8: a trilha mostra o nome do cargo, não o id
        await recordSalaryView(identity, WHERE.history, shown, correlationId, { entityId: id, label: record ? labelOf(record) : null });
      }

      return result;
    },

    /** Inclui (sem id) ou altera (com id e versão). Vira pedido; outra pessoa do RH aprova. */
    async save(identity, { id = null, input = {}, expectedVersion = 0 }, correlationId, { approval, recordId } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const existing = id ? await findOrThrow(id) : null;
      if (existing && existing.version !== expectedVersion) throw new ConcurrencyError();
      const parsed = parseJobTitle(input ?? {}, { salaryAllowed: await canSeeSalary(identity), keepSalary: existing?.data.salary ?? null });
      const candidate = {
        id: existing?.id ?? recordId ?? newId(),
        register: REGISTER,
        name: parsed.name,
        data: parsed.data,
        active: existing?.active ?? true,
        version: (existing?.version ?? 0) + 1,
      };
      const uniqueKey = jobTitleKey(candidate);
      const clash = await store.findByKey(REGISTER, uniqueKey);
      if (clash && clash.id !== candidate.id) {
        throw new ValidationError('duplicate-job-title', 'Já existe este cargo, com o mesmo nível, neste departamento.', {
          field: 'cargo',
        });
      }

      if (existing && existing.name === candidate.name && JSON.stringify(existing.data) === JSON.stringify(candidate.data)) {
        return { unchanged: true, id: existing.id };
      }

      const before = existing ? jobTitleSnapshot(existing) : null;
      const after = jobTitleSnapshot(candidate);
      return change(
        identity,
        existing ? 'update' : 'create',
        candidate,
        correlationId,
        approval,
        {
          label: `Cargos e salários: ${labelOf(candidate)}`,
          lockKey: existing ? `hr-record:${candidate.id}` : `hr-record:${REGISTER}:${uniqueKey}`,
          before,
          after,
          replay: { action: 'save', args: { id, input, expectedVersion, recordId: candidate.id } },
        },
        async () => {
          await store.save({ ...candidate, uniqueKey }, existing?.version ?? 0);
          return { before, after, result: { unchanged: false, id: candidate.id } };
        },
      );
    },

    /** Inativa ou reativa (nada é excluído). */
    async setActive(identity, id, active, expectedVersion, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      if (typeof active !== 'boolean') throw new ValidationError('invalid-active', 'Situação inválida.', { field: 'ativo' });
      const existing = await findOrThrow(id);
      if (existing.version !== expectedVersion) throw new ConcurrencyError();
      if (existing.active === active) return { unchanged: true, id };
      const updated = { ...existing, active, version: existing.version + 1 };
      const before = jobTitleSnapshot(existing);
      const after = jobTitleSnapshot(updated);
      return change(
        identity,
        'update',
        updated,
        correlationId,
        approval,
        {
          label: `Cargos e salários: ${active ? 'reativar' : 'inativar'} ${labelOf(existing)}`,
          lockKey: `hr-record:${id}`,
          before,
          after,
          replay: { action: 'set-active', args: { id, active, expectedVersion } },
        },
        async () => {
          await store.save(updated, existing.version);
          return { before, after, result: { unchanged: false, id } };
        },
      );
    },
  });
}

/** Executor da fila (b1): reaplica a alteração aprovada como quem pediu (com as mesmas permissões e validações). */
export const jobTitleExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { action, args } = request.replay;
  if (action === 'save') return service.save(identity, args, request.correlationId, { approval, recordId: args.recordId });
  if (action === 'set-active')
    return service.setActive(identity, args.id, args.active, args.expectedVersion, request.correlationId, { approval });
  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};
