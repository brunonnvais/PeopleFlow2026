// 1.1-B (36) — Base comum dos cadastros do RH em lista: lista no grid padrão (F38), detalhe, incluir, alterar, inativar e
// reativar. Toda alteração passa pela fila (D10; etapa RH: outra pessoa do RH aprova, D51/A2 — P-125) e fica na trilha
// (F37) com os valores LEGÍVEIS (nomes, datas), nunca ids. Nada é excluído: inativa-se. Cada cadastro está em
// hr-register-definitions.js; aqui ficam as regras comuns.
import { randomUUID } from 'node:crypto';
import { applyChange } from '../shared/apply-change.js';
import { ConcurrencyError, NotFoundError, ValidationError } from '../shared/errors.js';
import { ExportTooLargeError, defineGrid, parseGridQuery, projectRow } from '../grid/grid.js';
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { countMatching, pageOf } from '../grid/in-memory.js';
import { HR_RECORD_ENTITY, HR_REGISTERS, SCOPE_LEVELS, isHrRegister } from './hr-register-definitions.js';

const STATUS_OPTIONS = [
  { value: 'ativo', stored: 'ativo', label: 'Ativo' },
  { value: 'inativo', stored: 'inativo', label: 'Inativo' },
];
const statusColumn = { key: 'situacao', label: 'Situação', type: 'list', field: 'status', filter: true, options: STATUS_OPTIONS };
const nameColumn = { key: 'nome', label: 'Nome', type: 'text', field: 'name', filter: true, searchable: true, principal: true };

/** Colunas da lista de cada cadastro (F38). */
export const HR_REGISTER_GRIDS = Object.freeze({
  'regime-tags': defineGrid({ id: 'etiquetas-de-regime', columns: [nameColumn, statusColumn], defaultSort: { key: 'nome' } }),
  'holiday-types': defineGrid({ id: 'tipos-de-feriado', columns: [nameColumn, statusColumn], defaultSort: { key: 'nome' } }),
  holidays: defineGrid({
    id: 'feriados',
    columns: [
      { key: 'data', label: 'Data', type: 'date', field: 'dateIso', filter: true, nowrap: true },
      { key: 'diadasemana', label: 'Dia da semana', type: 'text', field: 'weekday', filter: true }, // QA da B: também no computador
      nameColumn,
      { key: 'tipo', label: 'Tipo', type: 'text', field: 'type', filter: true, searchable: true },
      { key: 'abrangencia', label: 'Abrangência', type: 'text', field: 'scope', filter: true, searchable: true },
      statusColumn,
    ],
    defaultSort: { key: 'data' },
  }),
  'effect-types': defineGrid({
    id: 'tipos-de-efeito',
    columns: [
      nameColumn,
      { key: 'descricao', label: 'Descrição', type: 'text', field: 'description', searchable: true, secondary: true },
      statusColumn,
    ],
    defaultSort: { key: 'nome' },
  }),
});

function requireRegister(register) {
  if (!isHrRegister(register)) throw new NotFoundError();
  return HR_REGISTERS[register];
}

/**
 * @param {{ store: object, authorizer: object, gate: object, audit: object, transaction?: Function,
 *           scopeOptions: () => Promise<{ empresa: Array<{code: string, label: string}>, filial: object[], local: object[] }>,
 *           newId?: () => string }} deps
 *   scopeOptions: empresas, filiais e Locais da cópia dos centros de custo (entrega A), para a abrangência do feriado.
 */
export function createHrRegisterService({ store, authorizer, gate, audit, transaction, scopeOptions, newId = randomUUID }) {
  /** Referências para conferir e apresentar (tipos de feriado e abrangências). */
  async function references() {
    const holidayTypes = new Map(
      (await store.list('holiday-types')).map((record) => [record.id, { name: record.name, active: record.active }]),
    );
    const options = await scopeOptions();
    const scopes = Object.fromEntries(
      Object.keys(SCOPE_LEVELS).map((level) => [level, new Map((options[level] ?? []).map((option) => [option.code, option.label]))]),
    );
    return { holidayTypes, scopes, options };
  }

  /** Retrato legível (tela, pedido, trilha). */
  const snapshotOf = (register, record, refs) => ({
    register,
    ...HR_REGISTERS[register].present(record, refs),
    active: record.active,
  });

  async function rowsOf(register, refs) {
    return (await store.list(register)).map((record) => ({
      id: record.id,
      ...HR_REGISTERS[register].present(record, refs),
      dateIso: record.data.date ?? null,
      status: record.active ? 'ativo' : 'inativo',
    }));
  }

  async function findOrThrow(register, id) {
    const record = typeof id === 'string' ? await store.get(id) : null;
    if (!record || record.register !== register) throw new NotFoundError();
    return record;
  }

  function change(identity, register, operation, record, correlationId, approval, proposal, persist) {
    const definition = HR_REGISTERS[register];
    return applyChange(
      { gate, audit, transaction },
      {
        actorUserId: identity.userId,
        actorLogin: identity.login,
        module: definition.module,
        entityType: HR_RECORD_ENTITY,
        operation,
        entityId: record.id,
        correlationId,
        approval,
        proposal: { ...proposal, routing: { steps: [{ kind: 'hr' }] } }, // P-125: outra pessoa do RH aprova (A2)
      },
      persist,
    );
  }

  return Object.freeze({
    /** Os cadastros que esta identidade vê (para o índice "Cadastros do RH"). */
    async registers(identity) {
      const visible = [];
      for (const [register, definition] of Object.entries(HR_REGISTERS)) {
        if (await authorizer.can(identity, definition.module, 'view')) {
          visible.push({ register, label: definition.label, note: definition.note, total: (await store.list(register)).length });
        }
      }

      return visible;
    },

    async grid(identity, register, entries) {
      const definition = requireRegister(register);
      await authorizer.ensure(identity, definition.module, 'view');
      const grid = HR_REGISTER_GRIDS[register];
      const rows = await rowsOf(register, await references());
      const query = parseGridQuery(entries, grid.columns, { defaultSort: grid.defaultSort });
      return {
        columns: grid.columns,
        rows: pageOf(rows, { ...query, fields: grid.columns.map((column) => column.field) }).map((row) => projectRow(row, grid.columns)),
        page: query.page,
        pageSize: query.pageSize,
        total: countMatching(rows, query),
        sort: { key: query.sort.key, direction: query.sort.direction },
        canEdit: await authorizer.can(identity, definition.module, 'edit'),
        definition: {
          label: definition.label,
          plural: definition.plural,
          singular: definition.singular,
          gender: definition.gender,
          note: definition.note,
        },
      };
    },

    /** Exportação (F-07): todas as linhas filtradas, até o limite do CSV. */
    async exportCsv(identity, register, entries, { now = new Date() } = {}) {
      const definition = requireRegister(register);
      await authorizer.ensure(identity, definition.module, 'export');
      const grid = HR_REGISTER_GRIDS[register];
      const rows = await rowsOf(register, await references());
      const query = parseGridQuery(entries, grid.columns, { defaultSort: grid.defaultSort, paged: false });
      const total = countMatching(rows, query);
      if (total > CSV_MAX_ROWS) throw new ExportTooLargeError(total, CSV_MAX_ROWS);
      const selected = pageOf(rows, { ...query, fields: grid.columns.map((column) => column.field), offset: 0, limit: total });
      return {
        fileName: csvFileName(grid.id, now),
        total,
        async *chunks() {
          yield csvHeader(grid.columns);
          yield selected.map((row) => csvRow(projectRow(row, grid.columns), grid.columns)).join('');
        },
      };
    },

    /** Opções do formulário: tipos de feriado ativos e as abrangências da cópia dos centros de custo. */
    async formOptions(identity, register) {
      const definition = requireRegister(register);
      await authorizer.ensure(identity, definition.module, 'view');
      if (register !== 'holidays') return {};
      const refs = await references();
      return {
        tipos: [...refs.holidayTypes.entries()].filter(([, type]) => type.active).map(([id, type]) => ({ id, nome: type.name })),
        abrangencias: Object.fromEntries(
          Object.keys(SCOPE_LEVELS).map((level) => [
            level,
            refs.options[level].map((option) => ({ codigo: option.code, rotulo: option.label })),
          ]),
        ),
      };
    },

    async detail(identity, register, id) {
      const definition = requireRegister(register);
      await authorizer.ensure(identity, definition.module, 'view');
      const record = await findOrThrow(register, id);
      const refs = await references();
      return {
        id: record.id,
        version: record.version,
        active: record.active,
        input: { nome: record.name, ...inputOf(record) },
        display: HR_REGISTERS[register].present(record, refs),
        fields: definition.fields,
        canEdit: await authorizer.can(identity, definition.module, 'edit'),
      };
    },

    /** Inclui (sem id) ou altera (com id e versão). Vira pedido; outra pessoa do RH aprova. */
    async save(identity, register, { id = null, input = {}, expectedVersion = 0 }, correlationId, { approval, recordId } = {}) {
      const definition = requireRegister(register);
      await authorizer.ensure(identity, definition.module, 'edit');
      const refs = await references();
      const parsed = definition.parse(input, refs);
      const existing = id ? await findOrThrow(register, id) : null;
      if (existing && existing.version !== expectedVersion) throw new ConcurrencyError();
      const candidate = {
        id: existing?.id ?? recordId ?? newId(),
        register,
        name: parsed.name,
        data: parsed.data,
        active: existing?.active ?? true,
        version: (existing?.version ?? 0) + 1,
      };
      const uniqueKey = definition.uniqueKey(candidate);
      const clash = await store.findByKey(register, uniqueKey);
      if (clash && clash.id !== candidate.id) {
        throw new ValidationError(
          'duplicate-hr-record',
          `Já existe ${definition.gender === 'f' ? 'uma' : 'um'} ${definition.singular} igual neste cadastro.`,
          {
            field: 'nome',
          },
        );
      }

      if (existing && existing.name === candidate.name && JSON.stringify(existing.data) === JSON.stringify(candidate.data)) {
        return { unchanged: true, id: existing.id };
      }

      const before = existing ? snapshotOf(register, existing, refs) : null;
      const after = snapshotOf(register, candidate, refs);
      return change(
        identity,
        register,
        existing ? 'update' : 'create',
        candidate,
        correlationId,
        approval,
        {
          label: `${definition.label}: ${candidate.name}`,
          lockKey: existing ? `hr-record:${candidate.id}` : `hr-record:${register}:${uniqueKey}`,
          before,
          after,
          replay: { action: 'save', args: { register, id, input, expectedVersion, recordId: candidate.id } },
        },
        async () => {
          await store.save({ ...candidate, uniqueKey }, existing?.version ?? 0);
          return { before, after, result: { unchanged: false, id: candidate.id } };
        },
      );
    },

    /** Inativa ou reativa (nada é excluído). */
    async setActive(identity, register, id, active, expectedVersion, correlationId, { approval } = {}) {
      const definition = requireRegister(register);
      await authorizer.ensure(identity, definition.module, 'edit');
      if (typeof active !== 'boolean') throw new ValidationError('invalid-active', 'Situação inválida.', { field: 'ativo' });
      const existing = await findOrThrow(register, id);
      if (existing.version !== expectedVersion) throw new ConcurrencyError();
      if (existing.active === active) return { unchanged: true, id };
      const refs = await references();
      const updated = { ...existing, active, version: existing.version + 1 };
      const before = snapshotOf(register, existing, refs);
      const after = snapshotOf(register, updated, refs);
      return change(
        identity,
        register,
        'update',
        updated,
        correlationId,
        approval,
        {
          label: `${definition.label}: ${active ? 'reativar' : 'inativar'} ${existing.name}`,
          lockKey: `hr-record:${id}`,
          before,
          after,
          replay: { action: 'set-active', args: { register, id, active, expectedVersion } },
        },
        async () => {
          await store.save(updated, existing.version);
          return { before, after, result: { unchanged: false, id } };
        },
      );
    },

    /** Itens ativos de um cadastro (leitura interna; ex.: etiquetas para o regime do colaborador). */
    async activeItems(register) {
      return (await store.list(register)).filter((record) => record.active).map((record) => ({ id: record.id, name: record.name }));
    },

    /** Um item pelo id (leitura interna), ou null. */
    async item(id) {
      return typeof id === 'string' ? store.get(id) : null;
    },

    async exists(id) {
      return Boolean(await store.get(id));
    },
  });
}

/** Valores do formulário de edição (o que a pessoa digita/escolhe). */
function inputOf(record) {
  if (record.register === 'holidays') {
    return {
      data: record.data.date,
      tipo: record.data.typeId,
      abrangencia: record.data.scopeLevel,
      abrangenciaCodigo: record.data.scopeCode,
    };
  }

  if (record.register === 'effect-types') return { descricao: record.data.description ?? '' };
  return {};
}

/** Executor da fila (b1): reaplica a alteração aprovada como quem pediu. */
export const hrRegisterExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { action, args } = request.replay;
  if (action === 'save') {
    return service.save(identity, args.register, args, request.correlationId, { approval, recordId: args.recordId });
  }

  if (action === 'set-active') {
    return service.setActive(identity, args.register, args.id, args.active, args.expectedVersion, request.correlationId, { approval });
  }

  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};
