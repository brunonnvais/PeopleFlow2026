// 1.1-F8 (02) — Cargos e salários: lista no grid padrão (F38), detalhe, incluir, alterar, inativar e reativar, pela fila
// (D10; outra pessoa do RH aprova, P-94) e na trilha (F37). Salário praticado (P-122, S1): só quem tem "Salário × ver" vê
// e digita; para os demais a coluna não existe e o valor não sai do servidor. Cada vez que um salário é mostrado (lista,
// detalhe, CSV, histórico), a visualização vai para a trilha de acesso a dado restrito, sem o valor (P-105). Na trilha da
// alteração o salário é campo sensível (mascarado para quem não vê salário). Nada é excluído: inativa-se.
import { randomUUID } from 'node:crypto';
import { applyChange } from '../shared/apply-change.js';
import { ConcurrencyError, NotFoundError, ValidationError } from '../shared/errors.js';
import { headerKey } from '../import/import-engine.js';
import { safeFileName } from '../import/input-contract.js';
import { normalizeText } from '../shared/values.js';
import { ExportTooLargeError, defineGrid, parseGridQuery, projectRow, visibleColumns } from '../grid/grid.js';
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { countMatching, pageOf } from '../grid/in-memory.js';
import { createEntityHistoryService, historyItemBase } from '../audit/entity-history.js';
import {
  JOB_LEVELS,
  JOB_TITLE_ENTITY,
  JOB_TITLE_MODULE as MODULE,
  JOB_TITLE_REGISTER as REGISTER,
  NO_DEPARTMENT,
  NO_LEVEL,
  alterdataCodeKey,
  formatCbo,
  manualJobTitleKey,
  levelFromSuffix,
  parseCbo,
  SALARY_PERMISSION,
  SALARY_STEP,
  jobTitleKey,
  jobTitleSnapshot,
  parseJobTitle,
  parseMoney,
  presentJobTitleChanges,
  salaryShownIn,
} from './job-title-definitions.js';
import { NO_SALARY_MASK } from '../lgpd/salary-read-mask.js';

/** 1.1-A13: colunas da tabela de funções do Alterdata, lidas pelo nome (como no importador, F40). */
const FUNCTION_COLUMNS = Object.freeze([
  { key: 'code', header: 'Código Função', aliases: ['código da função', 'código', 'cód. função'] },
  { key: 'name', header: 'Função', aliases: ['nome da função', 'descrição da função'] },
  { key: 'cbo', header: 'CBO', aliases: [] },
]);
/** [DECISÃO TÉCNICA DE SEGURANÇA] linhas por tabela de funções (a da Meire tem 146). */
export const MAX_FUNCTION_ROWS = 2000;
/** A tela devolve as linhas lidas na prévia (1.1-A13): 2.000 linhas de até 200 caracteres cabem com folga. */
export const MAX_LOAD_BODY = '2mb';
const MAX_FUNCTION_TEXT = 200;
const LOAD_LEVELS = new Set([...JOB_LEVELS, '']); // '' = "sem nível", confirmado pelo RH
/** O que a carga muda num cargo do Alterdata (o "antes" conferido na aprovação). */
const loadState = (record) =>
  record
    ? JSON.stringify([record.data.alterdataName ?? null, record.data.cbo ?? null, record.name, record.data.level ?? null, record.active])
    : null;
const loadText = ({ name, level, cbo }) => `${name} · ${level ?? NO_LEVEL} · CBO ${formatCbo(cbo)}`;
/** Dados do Alterdata que a edição pela tela preserva (1.1-A13). */
const alterdataOf = (record) =>
  record?.data.alterdataCode
    ? {
        alterdataCode: record.data.alterdataCode,
        alterdataName: record.data.alterdataName ?? null,
        cbo: record.data.cbo ?? null,
        ...(record.data.loadedName ? { loadedName: record.data.loadedName } : {}),
      }
    : {};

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
    // QA da A13: o mesmo cargo em dois códigos do Alterdata (P-135) só se distingue pelo código
    {
      key: 'codigoalterdata',
      label: 'Código no Alterdata',
      type: 'text',
      field: 'alterdataCode',
      filter: true,
      searchable: true,
      nowrap: true,
    },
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
  salaryMask = NO_SALARY_MASK, // 1.2.8 (AA-17 na leitura): o "Salário praticado" sai mascarado na homologação
}) {
  const shownSalary = (record) => salaryMask.jobTitle(record.data.salary ?? null, record.id);
  const canSeeSalary = (identity) => authorizer.can(identity, SALARY_PERMISSION.module, SALARY_PERMISSION.action);
  const columnsFor = (identity) => visibleColumns(JOB_TITLE_GRID, (module, action) => authorizer.can(identity, module, action));

  async function rows() {
    return (await store.list(REGISTER)).map((record) => ({
      id: record.id,
      department: record.data.department ?? NO_DEPARTMENT, // 1.1-A13 (P-136): veio da carga, o RH completa
      name: record.name,
      levelLabel: record.data.level ?? NO_LEVEL,
      alterdataCode: record.data.alterdataCode ?? null,
      salary: shownSalary(record), // 1.2.8: lista, ordenação, filtro e CSV já com o valor mascarado
      marketAverage: record.data.marketAverage ?? null,
      status: record.active ? 'ativo' : 'inativo',
    }));
  }

  /**
   * 1.2.8: a tela devolve o salário que mostrou. Com a máscara ligada, o valor mascarado igual ao mostrado quer dizer "não
   * mudou": o salário gravado continua (sem isso, editar o nível trocaria o salário pelo mascarado e pediria aprovação de
   * salário).
   */
  function withoutShownSalary(input, existing) {
    if (!salaryMask.active || !existing || input.salario === undefined || (existing.data.salary ?? null) === null) return input;
    const errors = [];
    const typed = parseMoney(input.salario, 'salario', 'Salário praticado', errors);
    if (errors.length > 0 || typed !== shownSalary(existing)) return input;
    const rest = { ...input };
    delete rest.salario;
    return rest;
  }

  async function findOrThrow(id) {
    const record = typeof id === 'string' ? await store.get(id) : null;
    if (!record || record.register !== REGISTER) throw new NotFoundError();
    return record;
  }

  /**
   * Revisão da A13: o cargo da carga é único pelo código do Alterdata, mas, com departamento, também vale a regra do F8
   * (departamento + cargo + nível) contra os demais — os da tela e os da carga que já ganharam departamento (P-135 cobre só o
   * mesmo nome em dois códigos SEM departamento ainda).
   */
  async function sameDepartmentNameLevel(candidate) {
    if (!candidate.data.department) return null;
    const wanted = manualJobTitleKey(candidate);
    return (
      (await store.list(REGISTER)).find(
        (record) => record.id !== candidate.id && record.data.department && manualJobTitleKey(record) === wanted,
      ) ?? null
    );
  }

  /** Registra que salários foram mostrados (nunca o valor). */
  async function recordSalaryView(identity, where, count, correlationId, { entityId = null, label = null } = {}) {
    if (count > 0) await restrictedAccess.record(identity, { data: 'salary', where, entityId, label, count, correlationId });
  }

  function change(identity, operation, record, correlationId, approval, proposal, persist, origin = undefined) {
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
        origin, // 1.1-A13: a carga da tabela de funções aparece no histórico como "Carga inicial · arquivo X"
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

  const labelOf = (record) =>
    [record.name, record.data.level].filter(Boolean).join(' ') + ` (${record.data.department ?? NO_DEPARTMENT.toLowerCase()})`;

  const historyService = createEntityHistoryService({
    audit: auditReader,
    authorizer,
    currentLoginOf,
    entityType: JOB_TITLE_ENTITY,
    viewPermission: { module: MODULE, action: 'view' },
    exists: async (id) => (await store.get(id))?.register === REGISTER,
    allowWithoutAudit: (identity) => authorizer.can(identity, MODULE, 'edit'), // quem mantém vê o histórico (como P-125)
    canSeeSensitive: canSeeSalary, // o salário na trilha, só para quem vê salário
    viewerContext: async (identity, id) => ({
      canSeeSalary: await canSeeSalary(identity),
      ...(salaryMask.active ? { salaryValue: (value) => salaryMask.jobTitle(value, id) } : {}),
    }),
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
      const salary = shownSalary(record);
      if (seesSalary && salary !== null) {
        await recordSalaryView(identity, WHERE.detail, 1, correlationId, { entityId: record.id, label: labelOf(record) });
      }

      return {
        id: record.id,
        version: record.version,
        active: record.active,
        department: record.data.department ?? null,
        name: record.name,
        level: record.data.level ?? null,
        alterdata: record.data.alterdataCode
          ? { code: record.data.alterdataCode, name: record.data.alterdataName ?? null, cbo: record.data.cbo ?? null }
          : null, // 1.1-A13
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
      const parsed = parseJobTitle(withoutShownSalary(input ?? {}, existing), {
        salaryAllowed: await canSeeSalary(identity),
        keepSalary: existing?.data.salary ?? null,
      });
      const candidate = {
        id: existing?.id ?? recordId ?? newId(),
        register: REGISTER,
        name: parsed.name,
        data: { ...parsed.data, ...alterdataOf(existing) }, // 1.1-A13: código, nome e CBO do Alterdata continuam
        active: existing?.active ?? true,
        version: (existing?.version ?? 0) + 1,
      };
      const uniqueKey = jobTitleKey(candidate);
      const byKey = await store.findByKey(REGISTER, uniqueKey);
      // o próprio cargo (achado pela chave do código) não impede conferir departamento + cargo + nível contra os outros
      const clash = byKey && byKey.id !== candidate.id ? byKey : await sameDepartmentNameLevel(candidate);
      if (clash) {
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

    /**
     * 1.1-A13 (M-02) — prévia da tabela de funções do Alterdata: colunas pelo nome; linhas repetidas idênticas contam uma vez
     * (aviso); o mesmo código com conteúdo diferente é erro nas linhas envolvidas; nível pelo sufixo; cada linha "nova",
     * "alterada" (outro nome ou CBO no Alterdata), "igual", "repetida" ou "erro". Nada é gravado.
     */
    async previewLoad(identity, table) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const positions = FUNCTION_COLUMNS.map((column) => {
        const wanted = [column.header, ...column.aliases].map(headerKey);
        return table.header.findIndex((name) => wanted.includes(headerKey(name)));
      });
      const missing = FUNCTION_COLUMNS.filter((_, index) => positions[index] < 0).map((column) => column.header);
      if (missing.length > 0) {
        throw new ValidationError('missing-columns', `Faltam colunas na planilha: ${missing.join(', ')}.`, {
          field: 'arquivo',
          columns: missing,
        });
      }

      if (table.records.length === 0)
        throw new ValidationError('no-data-rows', 'A planilha não tem linhas (só o cabeçalho).', { field: 'arquivo' });
      if (table.records.length > MAX_FUNCTION_ROWS) {
        throw new ValidationError('too-many-rows', `A planilha tem mais de ${MAX_FUNCTION_ROWS} linhas.`, { field: 'arquivo' });
      }

      const existing = new Map(
        (await store.list(REGISTER))
          .filter((record) => record.data.alterdataCode)
          .map((record) => [alterdataCodeKey(record.data.alterdataCode), record]),
      );
      const rows = table.records.map(({ line, values }) => {
        const code = normalizeText(String(values[positions[0]] ?? ''));
        const original = normalizeText(String(values[positions[1]] ?? ''));
        const { cbo, valid } = parseCbo(values[positions[2]]);
        const errors = [];
        if (code === '' || code.length > 30) errors.push('Informe o código da função (até 30 caracteres).');
        if (original === '' || original.length > MAX_FUNCTION_TEXT) errors.push(`Informe a função (até ${MAX_FUNCTION_TEXT} caracteres).`);
        if (!valid) errors.push('CBO: 6 dígitos (ex.: 4110-10) ou vazio.');
        return { line, code, alterdataName: original, cbo, key: alterdataCodeKey(code), error: errors[0] ?? null };
      });

      // Repetidas: idênticas contam uma vez (aviso); o mesmo código com conteúdo diferente é erro em todas.
      const groups = new Map();
      for (const row of rows.filter((candidate) => !candidate.error)) groups.set(row.key, [...(groups.get(row.key) ?? []), row]);
      for (const group of groups.values()) {
        if (group.length < 2) continue;
        const same = group.every((row) => row.alterdataName === group[0].alterdataName && row.cbo === group[0].cbo);
        for (const [index, row] of group.entries()) {
          if (!same)
            row.error = `Código ${row.code} repetido com conteúdo diferente (linhas ${group.map((item) => item.line).join(', ')}).`;
          else if (index > 0) row.repeatOf = group[0].line;
        }
      }

      const result = rows.map((row) => {
        if (row.error) return { ...row, status: 'erro', warning: null, name: null, level: null, review: false, previous: null };
        if (row.repeatOf) return { ...row, status: 'repetida', warning: null, name: null, level: null, review: false, previous: null };
        const derived = levelFromSuffix(row.alterdataName);
        const current = existing.get(row.key);
        const same = current && current.data.alterdataName === row.alterdataName && (current.data.cbo ?? null) === row.cbo;
        const status = !current ? 'nova' : same ? 'igual' : 'alterada';
        // S-5 revista (Bruno, 20/10): se o RH renomeou o cargo pela tela (o nome não é mais o que vem do Alterdata), a recarga
        // mantém o nome dele e só atualiza o "Nome no Alterdata"; senão, o nome do cargo acompanha o Alterdata.
        // Revisão: o nome que a carga gravou fica em data.loadedName (sem depender da lista de sufixos de hoje); registros da
        // carga anteriores a ele são conferidos pelo nome calculado do "Nome no Alterdata".
        const loadedName =
          current?.data.loadedName ?? (current?.data.alterdataName ? levelFromSuffix(current.data.alterdataName).name : null);
        const renamed = Boolean(current) && loadedName !== null && current.name !== loadedName;
        const warning =
          status === 'alterada' && renamed && current.data.alterdataName !== row.alterdataName
            ? 'Nome no Alterdata mudou; o nome do cargo foi mantido.'
            : null;
        return {
          ...row,
          status,
          warning,
          renamed,
          name: renamed ? current.name : derived.name,
          // S-5 revista: renomeado pelo RH, o nível também é o dele (a carga só atualiza o que é do Alterdata: nome e CBO)
          level: renamed ? (current.data.level ?? null) : derived.level,
          review: status !== 'igual' && !renamed && derived.review,
          previous:
            current && !same ? loadText({ name: current.name, level: current.data.level ?? null, cbo: current.data.cbo ?? null }) : null,
        };
      });
      const count = (predicate) => result.filter(predicate).length;
      return {
        rows: result.map(({ key: _key, repeatOf, ...row }) => ({ ...row, repeatOf: repeatOf ?? null })),
        totals: {
          linhas: result.length,
          novas: count((row) => row.status === 'nova'),
          alteradas: count((row) => row.status === 'alterada'),
          iguais: count((row) => row.status === 'igual'),
          repetidas: count((row) => row.status === 'repetida'),
          erros: count((row) => row.status === 'erro'),
          revisar: count((row) => row.review),
        },
      };
    },

    /**
     * 1.1-A13 — envia a tabela como UM pedido (outra pessoa do RH aprova). Tudo ou nada: com erro, sem nada novo ou com nível
     * marcado sem revisão, nada é enviado. levels: { código: 'Júnior' | 'Pleno' | 'Sênior' | '' (sem nível) } das marcadas.
     */
    async submitLoad(identity, table, { fileName, levels = {} }, correlationId) {
      const preview = await this.previewLoad(identity, table);
      if (preview.totals.erros > 0) {
        throw new ValidationError(
          'batch-has-errors',
          'A planilha tem linhas com erro: corrija e envie de novo. Com erro, nada é enviado.',
          { field: 'arquivo' },
        );
      }

      const changed = preview.rows.filter((row) => row.status === 'nova' || row.status === 'alterada');
      if (changed.length === 0)
        throw new ValidationError('nothing-to-change', 'Nada novo: todas as funções já estão nos cargos, iguais.', { field: 'arquivo' });
      const chosen = levels && typeof levels === 'object' && !Array.isArray(levels) ? levels : {};
      const pending = changed.filter((row) => row.review && !(Object.hasOwn(chosen, row.code) && LOAD_LEVELS.has(chosen[row.code])));
      if (pending.length > 0) {
        throw new ValidationError(
          'levels-not-reviewed',
          `Revise o nível ${pending.length === 1 ? 'da função marcada' : `das ${pending.length} funções marcadas`} (escolha o nível ou "sem nível").`,
          { field: 'nivel', codes: pending.map((row) => row.code) },
        );
      }

      const existing = new Map(
        (await store.list(REGISTER))
          .filter((record) => record.data.alterdataCode)
          .map((record) => [alterdataCodeKey(record.data.alterdataCode), record]),
      );
      const items = changed.map((row) => ({
        code: row.code,
        alterdataName: row.alterdataName,
        cbo: row.cbo,
        name: row.name,
        level: row.review ? chosen[row.code] || null : row.level,
        reviewed: row.review,
        renamed: row.renamed,
        before: loadState(existing.get(alterdataCodeKey(row.code))),
      }));
      const name = safeFileName(fileName) || 'planilha';
      return applyChange(
        { gate, audit, transaction },
        {
          actorUserId: identity.userId,
          actorLogin: identity.login,
          module: MODULE,
          entityType: JOB_TITLE_ENTITY,
          operation: 'import',
          entityId: `${REGISTER}:carga-alterdata`,
          correlationId,
          proposal: {
            label: `Cargos e salários: tabela de funções do Alterdata ${name} (${items.length} ${items.length === 1 ? 'cargo' : 'cargos'})`,
            lockKey: `hr-record:${REGISTER}:carga-alterdata`,
            before: null,
            after: {
              fileName: name,
              novas: preview.totals.novas,
              alteradas: preview.totals.alteradas,
              iguais: preview.totals.iguais,
              repetidas: preview.totals.repetidas,
              revisados: items.filter((item) => item.reviewed).length,
              // o que o RH confere: cada código, o cargo de antes e o novo (nome · nível · CBO); sem salário (A13-8)
              items: items.map((item) => {
                const current = existing.get(alterdataCodeKey(item.code));
                return {
                  code: item.code,
                  before: current
                    ? loadText({ name: current.name, level: current.data.level ?? null, cbo: current.data.cbo ?? null })
                    : null,
                  after: loadText(item),
                  reviewed: item.reviewed,
                };
              }),
            },
            routing: { steps: [{ kind: 'hr' }] }, // P-131: outra pessoa do RH aprova; a carga não traz salário
            replay: { action: 'import-alterdata', args: { items, fileName: name } },
          },
        },
        async () => {
          throw new TypeError('A fila de aprovação não aplica a carga de cargos no envio.');
        },
      );
    },

    /**
     * Aplica a carga aprovada (executor da fila): cada cargo novo ou alterado, com a sua trilha. Se algum desses cargos mudou
     * desde o envio, recusa tudo (reprovar e enviar de novo). A carga não mexe em departamento, salário nem média de mercado.
     */
    async applyLoad(identity, items, correlationId, { approval, fileName = null }) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const existing = new Map(
        (await store.list(REGISTER))
          .filter((record) => record.data.alterdataCode)
          .map((record) => [alterdataCodeKey(record.data.alterdataCode), record]),
      );
      if (items.some((item) => (item.before ?? null) !== loadState(existing.get(alterdataCodeKey(item.code))))) {
        throw new ValidationError(
          'job-titles-changed',
          'Os cargos mudaram desde o envio da tabela de funções: reprove este pedido e envie a tabela de novo.',
          {
            field: 'arquivo',
          },
        );
      }

      for (const item of items) {
        const current = existing.get(alterdataCodeKey(item.code));
        const candidate = current
          ? {
              ...current,
              name: item.name,
              data: {
                ...current.data,
                level: item.level,
                alterdataName: item.alterdataName,
                cbo: item.cbo,
                // o nome que a carga deu (se o RH renomeou, continua o de antes: a recarga não "desfaz" a renomeação)
                loadedName: item.renamed ? (current.data.loadedName ?? null) : item.name,
              },
              version: current.version + 1,
            }
          : {
              id: newId(),
              register: REGISTER,
              name: item.name,
              data: {
                department: null, // P-136 (a): o RH completa pelo cadastro do cargo
                level: item.level,
                salary: null,
                marketAverage: null,
                alterdataCode: item.code,
                alterdataName: item.alterdataName,
                cbo: item.cbo,
                loadedName: item.name, // S-5: para saber depois se o RH renomeou
              },
              active: true,
              version: 1,
            };
        const uniqueKey = jobTitleKey(candidate);
        const before = current ? jobTitleSnapshot(current) : null;
        const after = jobTitleSnapshot(candidate);
        await change(
          identity,
          current ? 'update' : 'create',
          candidate,
          correlationId,
          approval,
          { label: `Cargos e salários: ${labelOf(candidate)}`, lockKey: `hr-record:${candidate.id}`, before, after, replay: null },
          async () => {
            await store.save({ ...candidate, uniqueKey }, current?.version ?? 0);
            return { before, after, result: { unchanged: false, id: candidate.id } };
          },
          { kind: 'initial-load', fileName },
        );
      }

      return { before: null, after: { applied: items.length }, result: { applied: items.length } };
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
  if (action === 'import-alterdata')
    return service.applyLoad(identity, args.items, request.correlationId, { approval, fileName: args.fileName ?? null }); // 1.1-A13
  if (action === 'set-active')
    return service.setActive(identity, args.id, args.active, args.expectedVersion, request.correlationId, { approval });
  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};
