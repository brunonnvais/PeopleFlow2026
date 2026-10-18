// Gestor por centro de custo (42; 6.1 A1–A7; E9 [DEF]): diz quem é o gestor que aprova o que é da gestão (A2: desligamento,
// cargo, centro de custo). Nasceu no b1 como texto livre (P-89); na 1.1-C passa a valer sobre a CÓPIA dos centros de custo
// (entrega A): a lista mostra todos os centros de custo ativos da cópia, com o gestor ou "sem gestor", e só se escolhe centro
// de custo ativo da cópia. Registro antigo fora da cópia aparece "fora da cópia — revise": pode ser retirado, não trocado.
// Um gestor por centro de custo (a chave do registro garante, E9). Quem mantém: P-127 [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (RH e
// ADMIN; DP e Gestor de área veem). Toda mudança passa pela fila e outra pessoa do RH aprova (P-94).
import { applyChange } from '../shared/apply-change.js';
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { ExportTooLargeError, defineGrid, parseGridQuery, projectRow } from '../grid/grid.js';
import { countMatching, pageOf } from '../grid/in-memory.js';
import { createEntityHistoryService, historyItemBase } from '../audit/entity-history.js';
import { ConcurrencyError, NotFoundError, ValidationError } from '../shared/errors.js';
import { caseInsensitiveKey, normalizeText } from '../shared/values.js';

const MODULE = 'cost-center-managers';
export const MANAGER_ENTITY = 'cost-center-manager';
const MAX_LENGTH = 200;
const ACTIVE = 'ATIVO';
const NO_MANAGER = 'sem gestor';

/** Situação de cada linha (lista do filtro). */
export const MANAGER_STATUS = Object.freeze({
  'com-gestor': 'Com gestor',
  'sem-gestor': 'Sem gestor',
  'fora-da-copia': 'Fora da cópia — revise',
});

/** Lista no grid padrão (F38), em memória (centenas de centros de custo no máximo). */
export const MANAGER_GRID = defineGrid({
  id: 'gestores-centro-custo',
  columns: [
    {
      key: 'centrocusto',
      label: 'Centro de custo',
      type: 'text',
      field: 'costCenter',
      filter: true,
      searchable: true,
      principal: true,
      nowrap: true,
    },
    { key: 'descricao', label: 'Descrição', type: 'text', field: 'description', filter: true, searchable: true },
    { key: 'gestor', label: 'Gestor', type: 'text', field: 'login', filter: true, searchable: true },
    {
      key: 'situacao',
      label: 'Situação',
      type: 'list',
      field: 'status',
      filter: true,
      options: Object.entries(MANAGER_STATUS).map(([stored, label]) => ({ value: stored, stored, label })),
    },
  ],
  defaultSort: { key: 'centrocusto', direction: 'asc' },
});

/** Descrição legível de um centro de custo da cópia (filial · local · atividade). */
export const describeCostCenter = (record) => [record.branchName, record.locationName, record.activityName].filter(Boolean).join(' · ');

/**
 * @param {{ store: object, users: { isActive(userId: string): Promise<boolean>, loginOf(userId: string): Promise<string|null>,
 *           listActive(): Promise<{ userId: string, login: string }[]> }, authorizer: object, gate: object, audit: object,
 *           transaction?: Function, costCenters: () => Promise<object[]>, auditReader: object,
 *           pendingFor?: (lockKey: string) => Promise<object|null> }} deps
 *   costCenters: os registros da cópia dos centros de custo (entrega A), ativos e inativos.
 *   auditReader: leitura paginada da trilha (listPage), para o histórico de cada centro de custo.
 *   pendingFor: pedido pendente pela chave de travamento (fila, b1), para a tela avisar (QA da C).
 */
export function createCostCenterManagerService({
  store,
  users,
  authorizer,
  gate,
  audit,
  transaction,
  costCenters,
  auditReader,
  pendingFor = async () => null,
}) {
  const write = (identity, change, persist) =>
    applyChange(
      { gate, audit, transaction },
      { actorUserId: identity.userId, actorLogin: identity.login, module: MODULE, entityType: MANAGER_ENTITY, ...change },
      persist,
    );

  function costCenterText(value) {
    const text = typeof value === 'string' ? String(normalizeText(value)) : '';
    if (text === '') throw new ValidationError('required', 'Escolha o centro de custo.', { field: 'centroCusto' });
    if (text.length > MAX_LENGTH) {
      throw new ValidationError('too-long', `O centro de custo pode ter no máximo ${MAX_LENGTH} caracteres.`, { field: 'centroCusto' });
    }

    return text;
  }

  /** Cópia indexada pela chave comparável (sem maiúsculas; P-128 em aberto: a comparação é exata). */
  async function copyByKey() {
    return new Map((await costCenters()).map((record) => [caseInsensitiveKey(record.code), record]));
  }

  const snapshot = async (entry) => (entry ? { costCenter: entry.costCenter, manager: await users.loginOf(entry.userId) } : null);
  const lockKey = (costCenter) => `cost-center:${caseInsensitiveKey(costCenter)}`;

  /** Uma linha por centro de custo ativo da cópia (com ou sem gestor) e uma por registro fora da cópia. */
  async function rows(identity) {
    await authorizer.ensure(identity, MODULE, 'view');
    const copy = await copyByKey();
    const entries = new Map((await store.list()).map((entry) => [caseInsensitiveKey(entry.costCenter), entry]));
    const result = [];
    for (const [key, record] of copy) {
      if (record.status !== ACTIVE) continue;
      const entry = entries.get(key);
      result.push({
        id: key,
        costCenter: record.code,
        description: describeCostCenter(record),
        userId: entry?.userId ?? null,
        login: entry ? await users.loginOf(entry.userId) : NO_MANAGER,
        status: entry ? 'com-gestor' : 'sem-gestor',
        version: entry?.version ?? 0,
        outside: false,
      });
    }

    for (const [key, entry] of entries) {
      const record = copy.get(key);
      if (record?.status === ACTIVE) continue;
      result.push({
        id: key,
        costCenter: entry.costCenter,
        description: record ? `${describeCostCenter(record)} (inativo na cópia)` : 'Não está na cópia dos centros de custo',
        userId: entry.userId,
        login: await users.loginOf(entry.userId),
        status: 'fora-da-copia',
        version: entry.version,
        outside: true,
      });
    }

    return result;
  }

  const columns = MANAGER_GRID.columns;
  const fields = columns.map((column) => column.field);
  const canSeeHistory = async (identity) =>
    (await authorizer.can(identity, MODULE, 'edit')) || (await authorizer.can(identity, 'audit', 'view'));

  // Histórico de um centro de custo (F37, C-3). Vê quem tem "Auditoria × ver" ou quem MANTÉM o registro (editar), como nos
  // cadastros do RH (P-125).
  const historyService = createEntityHistoryService({
    audit: auditReader,
    authorizer,
    currentLoginOf: (userId) => users.loginOf(userId),
    entityType: MANAGER_ENTITY,
    viewPermission: { module: MODULE, action: 'view' },
    exists: async (key) => (await copyByKey()).has(key) || (await store.find(key)) !== null,
    allowWithoutAudit: (identity) => authorizer.can(identity, MODULE, 'edit'),
    present: (entry, who) => {
      const before = entry.before ?? null;
      const after = entry.after ?? null;
      return {
        ...historyItemBase(entry, who),
        operacao: !before ? 'Gestor definido' : !after ? 'Gestor retirado' : 'Gestor trocado',
        mudancas: [{ campo: 'Gestor', antes: before ? (before.manager ?? '—') : null, depois: after?.manager ?? NO_MANAGER }],
      };
    },
  });

  return Object.freeze({
    /** Página do grid (F38) com o que a tela precisa para definir, trocar ou retirar (versão, usuário, fora da cópia). */
    async listGrid(identity, entries) {
      const all = await rows(identity);
      const query = parseGridQuery(entries, columns, { defaultSort: MANAGER_GRID.defaultSort });
      const page = pageOf(all, { ...query, fields: [...fields, 'id', 'userId', 'version', 'outside'] });
      return {
        columns,
        rows: page.map((row) => ({
          ...projectRow(row, columns),
          id: row.id,
          usuario: row.userId,
          versao: row.version,
          foraDaCopia: row.outside,
        })),
        page: query.page,
        pageSize: query.pageSize,
        total: countMatching(all, query),
        sort: { key: query.sort.key, direction: query.sort.direction },
        canEdit: await authorizer.can(identity, MODULE, 'edit'),
        canExport: await authorizer.can(identity, MODULE, 'export'),
        canSeeHistory: await canSeeHistory(identity),
      };
    },

    async exportCsv(identity, entries, { now = new Date() } = {}) {
      await authorizer.ensure(identity, MODULE, 'export'); // QA da C: só RH e DP exportam (o Gestor de área só vê)
      const all = await rows(identity);
      const query = parseGridQuery(entries, columns, { defaultSort: MANAGER_GRID.defaultSort, paged: false });
      const total = countMatching(all, query);
      if (total > CSV_MAX_ROWS) throw new ExportTooLargeError(total, CSV_MAX_ROWS);
      const page = pageOf(all, { ...query, fields, offset: 0, limit: total });
      return {
        fileName: csvFileName(MANAGER_GRID.id, now),
        total,
        async *chunks() {
          yield csvHeader(columns);
          yield page.map((row) => csvRow(projectRow(row, columns), columns)).join('');
        },
      };
    },

    /** Gestores cadastrados, com o login de cada um. */
    async list(identity) {
      await authorizer.ensure(identity, MODULE, 'view');
      const entries = await store.list();
      return Promise.all(entries.map(async (entry) => ({ ...entry, login: await users.loginOf(entry.userId) })));
    },

    /** Usuários ativos que podem ser escolhidos como gestor (para a tela). C-b: o gestor é um usuário ativo (P-127). */
    async candidates(identity) {
      await authorizer.ensure(identity, MODULE, 'edit');
      return users.listActive();
    },

    /** Uma linha (para a tela do histórico): código, descrição e gestor atual. */
    async find(identity, key) {
      const row = (await rows(identity)).find((item) => item.id === caseInsensitiveKey(String(key ?? '')));
      if (!row) throw new NotFoundError();
      // QA da C: com pedido pendente, a tela avisa e não oferece outro envio (como o cartão da LGPD).
      const request = await pendingFor(lockKey(row.costCenter));
      const pending = request
        ? { requestId: request.id, requestedAt: request.requestedAt, requestedByLogin: request.requestedByLogin }
        : null;
      return { ...row, pending, canEdit: await authorizer.can(identity, MODULE, 'edit'), canSeeHistory: await canSeeHistory(identity) };
    },

    /** Histórico do centro de custo pela chave (o código sem maiúsculas). */
    history(identity, key, page) {
      return historyService.history(identity, typeof key === 'string' ? caseInsensitiveKey(key) : key, page);
    },

    /** Define (ou troca) o gestor de um centro de custo ATIVO da cópia. `expectedVersion` 0 = ainda sem gestor. */
    async set(identity, { costCenter, userId }, expectedVersion, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const text = costCenterText(costCenter);
      const record = (await copyByKey()).get(caseInsensitiveKey(text));
      const current = await store.find(text);
      if (record?.status !== ACTIVE) {
        throw current
          ? new ValidationError('outside-copy', 'Este centro de custo não está ativo na cópia: o gestor só pode ser retirado.', {
              field: 'centroCusto',
            })
          : new ValidationError('not-in-copy', 'Escolha um centro de custo ativo da cópia dos centros de custo.', {
              field: 'centroCusto',
            });
      }

      if (typeof userId !== 'string' || !(await users.isActive(userId))) {
        throw new ValidationError('invalid-manager', 'Escolha um usuário ativo como gestor.', { field: 'gestor' });
      }

      if ((current?.version ?? 0) !== expectedVersion) throw new ConcurrencyError();
      // QA da C: trocar pelo mesmo gestor não é troca.
      if (current && current.userId === userId) {
        throw new ValidationError('same-manager', 'O gestor escolhido já é o atual.', { field: 'gestor' });
      }

      const entry = { costCenter: record.code, userId, version: (current?.version ?? 0) + 1 };
      const before = await snapshot(current);
      const after = await snapshot(entry);
      return write(
        identity,
        {
          operation: current ? 'update' : 'create',
          entityId: caseInsensitiveKey(record.code),
          correlationId,
          approval,
          proposal: {
            label: `Gestor do centro de custo ${record.code}`,
            lockKey: lockKey(record.code),
            before,
            after,
            routing: { steps: [{ kind: 'hr' }] }, // P-94
            replay: { action: 'set', args: { costCenter: record.code, userId, expectedVersion } },
          },
        },
        async () => {
          await store.save(entry, expectedVersion);
          return { before, after, result: entry };
        },
      );
    },

    /** Tira o gestor (as aprovações de gestão desse centro de custo voltam para o RH, A3). Vale também fora da cópia. */
    async remove(identity, costCenter, expectedVersion, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const text = costCenterText(costCenter);
      const current = await store.find(text);
      if (!current) throw new NotFoundError();
      if (current.version !== expectedVersion) throw new ConcurrencyError();
      const before = await snapshot(current);
      return write(
        identity,
        {
          operation: 'update',
          entityId: caseInsensitiveKey(text),
          correlationId,
          approval,
          proposal: {
            label: `Gestor do centro de custo ${current.costCenter} (retirar)`,
            lockKey: lockKey(text),
            before,
            after: null,
            routing: { steps: [{ kind: 'hr' }] }, // P-94
            replay: { action: 'remove', args: { costCenter: text, expectedVersion } },
          },
        },
        async () => {
          await store.remove(text, expectedVersion);
          return { before, after: null, result: { costCenter: current.costCenter } };
        },
      );
    },
  });
}

/** Executor da fila para este módulo: reaplica a ação aprovada como quem gerou. */
export const costCenterManagerExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { action, args } = request.replay;
  if (action === 'set') return service.set(identity, args, args.expectedVersion, request.correlationId, { approval });
  if (action === 'remove') return service.remove(identity, args.costCenter, args.expectedVersion, request.correlationId, { approval });
  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};
