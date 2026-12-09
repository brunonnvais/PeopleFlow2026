// 1.1-B (36) — Base comum dos cadastros do RH em lista: lista no grid padrão (F38), detalhe, incluir, alterar, inativar e
// reativar. Toda alteração passa pela fila (D10; etapa RH: outra pessoa do RH aprova, D51/A2 — P-125) e fica na trilha
// (F37) com os valores LEGÍVEIS (nomes, datas), nunca ids. Nada é excluído: inativa-se. Cada cadastro está em
// hr-register-definitions.js; aqui ficam as regras comuns.
import { randomUUID } from 'node:crypto';
import { applyChange } from '../shared/apply-change.js';
import { absenceTypeInput } from '../absences/absence-types.js';
import { accessPointInput } from '../presence/access-points.js';
import { ConcurrencyError, DomainError, NotFoundError, ValidationError } from '../shared/errors.js';
import { ExportTooLargeError, defineGrid, parseGridQuery, projectRow } from '../grid/grid.js';
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { countMatching, pageOf } from '../grid/in-memory.js';
import {
  AWAITING_SCREENS,
  AWAITING_STATUS,
  HR_RECORD_ENTITY,
  HR_REGISTERS,
  SCOPE_LEVELS,
  isHrRegister,
} from './hr-register-definitions.js';
import { caseInsensitiveKey, foldedName, normalizeText } from '../shared/values.js';
import { headerKey } from '../import/import-engine.js';
import { safeFileName } from '../import/input-contract.js';

/** 1.1-A10 (DP-3): colunas da planilha do DE → PARA, lidas pelo nome (como no importador, F40). */
const MAPPING_COLUMNS = Object.freeze([
  { key: 'nome', header: 'Departamento', aliases: ['departamento do alterdata'] },
  { key: 'centroCusto', header: 'Centro de custo', aliases: ['centro de custo do vértice', 'código do vértice', 'código vértice'] },
]);
/** [DECISÃO TÉCNICA DE SEGURANÇA] linhas por planilha do DE → PARA (o Alterdata tem 20 Departamentos, M-06). */
export const MAX_MAPPING_ROWS = 2000;
const MAPPINGS = 'cost-center-mappings';
/** Como a correspondência está agora ("código" ou "código (inativa)"), ou null: o "antes" da prévia e da aprovação. */
const mappingState = (record) => (record ? `${record.data.costCenter}${record.active ? '' : ' (inativa)'}` : null);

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
  // 1.1-A10: DE → PARA (Departamento do Alterdata → centro de custo do Vértice).
  'cost-center-mappings': defineGrid({
    id: 'de-para-centros-de-custo',
    columns: [
      { key: 'nome', label: 'Departamento (Alterdata)', type: 'text', field: 'name', filter: true, searchable: true, principal: true },
      { key: 'centrocusto', label: 'Centro de custo (Vértice)', type: 'text', field: 'costCenter', filter: true, searchable: true },
      statusColumn,
    ],
    defaultSort: { key: 'nome' },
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
  'justification-reasons': defineGrid({
    id: 'motivos-de-justificativa',
    columns: [nameColumn, statusColumn],
    defaultSort: { key: 'nome' },
  }),
  'absence-types': defineGrid({
    id: 'tipos-de-ausencia',
    columns: [
      nameColumn,
      { key: 'primeira', label: 'Primeira aprovação', type: 'text', field: 'firstApprover', filter: true },
      { key: 'saldo', label: 'Usa o saldo de férias', type: 'text', field: 'usesVacationBalance', filter: true },
      statusColumn,
    ],
    defaultSort: { key: 'nome' },
  }),
  // Onda 3 / O3-1 (07): pontos de acesso
  'access-points': defineGrid({
    id: 'pontos-de-acesso',
    columns: [
      nameColumn,
      { key: 'tipo', label: 'Tipo', type: 'text', field: 'kind', filter: true },
      { key: 'unidade', label: 'Unidade', type: 'text', field: 'unit', filter: true, secondary: true },
      { key: 'indica', label: 'Mostra que a pessoa está', type: 'text', field: 'level', filter: true },
      statusColumn,
    ],
    defaultSort: { key: 'nome' },
  }),
  // 1.1-F1 (AA-15): a lista "Aguardando"
  'awaiting-items': defineGrid({
    id: 'aguardando',
    columns: [
      { key: 'nome', label: 'O que falta', type: 'text', field: 'name', filter: true, searchable: true, principal: true },
      { key: 'dequem', label: 'De quem', type: 'text', field: 'from', filter: true, searchable: true },
      { key: 'deonde', label: 'De onde', type: 'text', field: 'source', filter: true, searchable: true, secondary: true },
      { key: 'desde', label: 'Desde', type: 'date', field: 'sinceIso', filter: true, nowrap: true },
      {
        key: 'aguardando',
        label: 'Situação do item',
        type: 'list',
        field: 'awaitingKey',
        filter: true,
        options: Object.entries(AWAITING_STATUS).map(([value, label]) => ({ value, stored: value, label })),
      },
      { ...statusColumn, label: 'Registro' }, // QA da F1 (T2): não confundir com a situação do item
    ],
    defaultSort: { key: 'desde' },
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
export function createHrRegisterService({
  store,
  authorizer,
  gate,
  audit,
  transaction,
  scopeOptions,
  costCenters = async () => [], // 1.1-A10: a cópia dos centros de custo (o DE → PARA aponta para um ATIVO)
  newId = randomUUID,
}) {
  /** Referências para conferir e apresentar (tipos de feriado e abrangências). */
  async function references() {
    const holidayTypes = new Map(
      (await store.list('holiday-types')).map((record) => [record.id, { name: record.name, active: record.active }]),
    );
    const options = await scopeOptions();
    const scopes = Object.fromEntries(
      Object.keys(SCOPE_LEVELS).map((level) => [level, new Map((options[level] ?? []).map((option) => [option.code, option.label]))]),
    );
    const centers = new Map(
      (await costCenters())
        .filter((record) => record.status === 'ATIVO')
        .map((record) => [
          caseInsensitiveKey(normalizeText(record.code)),
          { code: record.code, label: `${record.code} — ${[record.locationName, record.activityName].filter(Boolean).join(' · ')}` },
        ]),
    );
    return { holidayTypes, scopes, options, costCenters: centers };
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
      sinceIso: record.data.since ?? null, // 1.1-F1
      awaitingKey: record.data.status ?? null, // 1.1-F1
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
        // P-125: outra pessoa do RH aprova (A2); 1.1-F1: a lista "Aguardando" tem a própria etapa (definition.approval)
        proposal: { ...proposal, routing: { steps: [{ kind: definition.approval ?? 'hr' }] } },
      },
      persist,
    );
  }

  /** 1.1-F1: os itens da lista "Aguardando" em texto de tela (sem dado pessoal; vistos por quem tem sessão). Revisão: a lista
   *  inteira inclui os inativados (situação "resolvido"); os avisos, só os ativos e "Aguardando". */
  async function awaitingItems() {
    return (await store.list('awaiting-items'))
      .map((record) => ({
        id: record.id,
        oQueFalta: record.name,
        deQuem: record.data.from,
        deOnde: record.data.source,
        desde: record.data.since,
        situacao: record.active ? record.data.status : 'resolvido',
        ativo: record.active,
        telas: record.data.screens ?? [],
      }))
      .sort((a, b) => String(a.desde).localeCompare(String(b.desde)) || a.oQueFalta.localeCompare(b.oQueFalta, 'pt-BR'));
  }

  return Object.freeze({
    /** 1.1-F1 (AA-15): a lista inteira (Situação do projeto). */
    awaitingList: () => awaitingItems(),
    /** 1.1-F1: os avisos de uma tela — só os itens "Aguardando" ligados a ela. Tela fora do catálogo: nenhum. */
    async awaitingNotices(screen) {
      if (!Object.hasOwn(AWAITING_SCREENS, screen)) return [];
      return (await awaitingItems()).filter((item) => item.ativo && item.situacao === 'aguardando' && item.telas.includes(screen));
    },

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
      if (register === 'cost-center-mappings') {
        const { costCenters: centers } = await references();
        return { centrosCusto: [...centers.values()].map((center) => ({ codigo: center.code, rotulo: center.label })) };
      }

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

    /**
     * 1.1-A10 (DP-3) — prévia da planilha do DE → PARA: colunas pelo nome; cada linha conferida como no formulário (Departamento
     * e centro de custo ativo da cópia); Departamento repetido no arquivo (pelo nome normalizado) é erro nas linhas envolvidas;
     * cada linha é "nova", "alterada" (outro centro de custo) ou "igual". Nada é gravado.
     * @param {{ header: string[], records: { line: number, values: string[] }[] }} table (dos leitores CSV/Excel do importador)
     */
    async previewMappings(identity, table) {
      const definition = requireRegister(MAPPINGS);
      await authorizer.ensure(identity, definition.module, 'edit');
      const positions = MAPPING_COLUMNS.map((column) => {
        const wanted = [column.header, ...column.aliases].map(headerKey);
        return table.header.findIndex((name) => wanted.includes(headerKey(name)));
      });
      const missing = MAPPING_COLUMNS.filter((_, index) => positions[index] < 0).map((column) => column.header);
      if (missing.length > 0) {
        throw new ValidationError('missing-columns', `Faltam colunas na planilha: ${missing.join(', ')}.`, {
          field: 'arquivo',
          columns: missing,
        });
      }

      if (table.records.length === 0)
        throw new ValidationError('no-data-rows', 'A planilha não tem linhas (só o cabeçalho).', { field: 'arquivo' });
      if (table.records.length > MAX_MAPPING_ROWS) {
        throw new ValidationError('too-many-rows', `A planilha tem mais de ${MAX_MAPPING_ROWS} linhas.`, { field: 'arquivo' });
      }

      const refs = await references();
      const existing = new Map((await store.list(MAPPINGS)).map((record) => [definition.uniqueKey(record), record]));
      const rows = table.records.map(({ line, values }) => {
        const input = { nome: values[positions[0]] ?? '', centroCusto: values[positions[1]] ?? '' };
        try {
          const parsed = definition.parse(input, refs);
          const key = foldedName(parsed.name);
          const current = existing.get(key);
          const status = !current ? 'nova' : current.data.costCenter === parsed.data.costCenter && current.active ? 'igual' : 'alterada';
          const previous = mappingState(current);
          return { line, departamento: parsed.name, centroCusto: parsed.data.costCenter, anterior: previous, status, key, error: null };
        } catch (error) {
          if (!(error instanceof DomainError)) throw error;
          return {
            line,
            departamento: normalizeText(String(input.nome)),
            centroCusto: normalizeText(String(input.centroCusto)),
            anterior: null,
            status: 'erro',
            key: null,
            error: error.message,
          };
        }
      });
      const byKey = new Map();
      for (const row of rows.filter((candidate) => candidate.key)) byKey.set(row.key, [...(byKey.get(row.key) ?? []), row.line]);
      for (const row of rows) {
        const lines = row.key ? byKey.get(row.key) : null;
        if (lines && lines.length > 1) {
          row.status = 'erro';
          row.error = `Departamento repetido na planilha (linhas ${lines.join(', ')}).`;
        }
      }

      const count = (status) => rows.filter((row) => row.status === status).length;
      return {
        rows: rows.map(({ key: _key, ...row }) => row),
        totals: { linhas: rows.length, novas: count('nova'), alteradas: count('alterada'), iguais: count('igual'), erros: count('erro') },
      };
    },

    /**
     * 1.1-A10 (DP-3) — envia a planilha como UM pedido (o RH aprova; quem gera não aprova). Tudo ou nada: com erro, ou sem
     * nada novo, nada é enviado. Na aprovação, cada correspondência nova ou alterada é gravada (com a trilha de cada uma).
     */
    async submitMappings(identity, table, fileName, correlationId) {
      const preview = await this.previewMappings(identity, table);
      if (preview.totals.erros > 0) {
        throw new ValidationError(
          'batch-has-errors',
          'A planilha tem linhas com erro: corrija e envie de novo. Com erro, nada é enviado.',
          { field: 'arquivo' },
        );
      }

      const changed = preview.rows.filter((row) => row.status === 'nova' || row.status === 'alterada');
      if (changed.length === 0)
        throw new ValidationError('nothing-to-change', 'Nada novo: todas as linhas já estão no DE → PARA, iguais.', { field: 'arquivo' });
      const definition = requireRegister(MAPPINGS);
      const name = safeFileName(fileName) || 'planilha'; // sem caminho nem caracteres de controle, como no importador
      return applyChange(
        { gate, audit, transaction },
        {
          actorUserId: identity.userId,
          actorLogin: identity.login,
          module: definition.module,
          entityType: HR_RECORD_ENTITY,
          operation: 'import',
          entityId: `${MAPPINGS}:carga`,
          correlationId,
          proposal: {
            label: `${definition.label}: planilha ${name} (${changed.length} correspondências)`,
            lockKey: `hr-record:${MAPPINGS}:carga`,
            before: null,
            after: {
              fileName: name,
              novas: preview.totals.novas,
              alteradas: preview.totals.alteradas,
              iguais: preview.totals.iguais,
              // o que o RH confere na aprovação: cada Departamento, o centro de custo de antes e o novo (nenhum dado pessoal)
              items: changed.map((row) => ({ name: row.departamento, before: row.anterior, after: row.centroCusto })),
            },
            routing: { steps: [{ kind: 'hr' }] }, // Q2: o DP mantém, o RH aprova
            replay: {
              action: 'import-mappings',
              args: { rows: changed.map((row) => ({ nome: row.departamento, centroCusto: row.centroCusto, before: row.anterior })) },
            },
          },
        },
        async () => {
          throw new TypeError('A fila de aprovação não aplica a planilha no envio.');
        },
      );
    },

    /**
     * Aplica a planilha aprovada (executor da fila): cada linha como inclusão ou alteração, com a validação refeita. Se o
     * DE → PARA mudou desde o envio (o "antes" que o RH conferiu não vale mais), recusa tudo: reprovar e enviar de novo.
     */
    async applyMappings(identity, rows, correlationId, { approval }) {
      const definition = requireRegister(MAPPINGS);
      const existing = new Map((await store.list(MAPPINGS)).map((record) => [definition.uniqueKey(record), record]));
      if (rows.some((row) => (row.before ?? null) !== mappingState(existing.get(foldedName(row.nome))))) {
        throw new ValidationError(
          'mappings-changed',
          'O DE → PARA mudou desde o envio da planilha: reprove este pedido e envie a planilha de novo.',
          { field: 'arquivo' },
        );
      }

      let applied = 0;
      for (const row of rows) {
        const current = existing.get(foldedName(row.nome));
        const result = await this.save(
          identity,
          MAPPINGS,
          // a grafia já cadastrada continua (a planilha só troca o centro de custo; renomear é pela tela)
          {
            id: current?.id ?? null,
            input: { nome: current?.name ?? row.nome, centroCusto: row.centroCusto },
            expectedVersion: current?.version ?? 0,
          },
          correlationId,
          { approval },
        );
        let changed = !result?.unchanged;
        if (current && !current.active) {
          const refreshed = await store.get(current.id);
          await this.setActive(identity, MAPPINGS, current.id, true, refreshed.version, correlationId, { approval });
          changed = true;
        }

        if (changed) applied += 1;
      }

      return { before: null, after: { applied }, result: { applied } };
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

    /** 1.1-A10 (DP-4): o DE → PARA ativo, Departamento normalizado → código do Vértice (leitura interna da carga). */
    async departmentMappings() {
      const active = (await store.list(MAPPINGS)).filter((record) => record.active);
      return new Map(active.map((record) => [foldedName(record.name), record.data.costCenter]));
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
  // 1.1-F1 (AA-15): a lista "Aguardando"
  if (record.register === 'awaiting-items') {
    return {
      deQuem: record.data.from,
      deOnde: record.data.source,
      desde: record.data.since,
      situacao: record.data.status,
      telas: record.data.screens ?? [],
    };
  }

  if (record.register === 'holidays') {
    return {
      data: record.data.date,
      tipo: record.data.typeId,
      abrangencia: record.data.scopeLevel,
      abrangenciaCodigo: record.data.scopeCode,
    };
  }

  if (record.register === 'effect-types') {
    const yes = (value) => (value === true ? 'sim' : 'nao');
    return {
      descricao: record.data.description ?? '',
      geraFalta: yes(record.data.generatesAbsence),
      descontaBeneficios: yes(record.data.deductsBenefits),
      debitaFerias: yes(record.data.debitsVacation),
      diasFerias: record.data.vacationDays ? String(record.data.vacationDays) : '',
      exigeCompensacao: yes(record.data.requiresCompensation),
      prazoCompensacao: record.data.compensationDays ? String(record.data.compensationDays) : '',
    };
  }
  if (record.register === 'absence-types') return absenceTypeInput(record); // Onda 2 / B3
  if (record.register === 'access-points') return accessPointInput(record); // Onda 3 / O3-1
  if (record.register === 'cost-center-mappings') return { centroCusto: record.data.costCenter };
  return {};
}

/** Executor da fila (b1): reaplica a alteração aprovada como quem pediu. */
export const hrRegisterExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { action, args } = request.replay;
  if (action === 'save') {
    return service.save(identity, args.register, args, request.correlationId, { approval, recordId: args.recordId });
  }

  if (action === 'import-mappings') {
    return service.applyMappings(identity, args.rows, request.correlationId, { approval }); // 1.1-A10 (DP-3)
  }

  if (action === 'set-active') {
    return service.setActive(identity, args.register, args.id, args.active, args.expectedVersion, request.correlationId, { approval });
  }

  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};
