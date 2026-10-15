// b1 — Registro de gestores por centro de custo (P-89 [ASSUNÇÃO FUNCIONAL TEMPORÁRIA]): diz quem é o gestor que aprova o
// que é da gestão (A2: desligamento, cargo, centro de custo). Provisório até o organograma (6.1, entrega 1.1).
// Ver: "Gestores de centro de custo × ver"; mudar: "× editar" (seed: ADMIN). Toda mudança também passa pela fila (RH, P-94).
import { applyChange } from '../shared/apply-change.js';
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { ExportTooLargeError, defineGrid, parseGridQuery, projectRow } from '../grid/grid.js';
import { countMatching, pageOf } from '../grid/in-memory.js';
import { ConcurrencyError, NotFoundError, ValidationError } from '../shared/errors.js';
import { caseInsensitiveKey, normalizeText } from '../shared/values.js';

const MODULE = 'cost-center-managers';
const MAX_LENGTH = 200;

/** Lista do registro no grid padrão (F38), em memória (poucas centenas de centros de custo no máximo). */
export const MANAGER_GRID = defineGrid({
  id: 'gestores-centro-custo',
  columns: [
    { key: 'centrocusto', label: 'Centro de custo', type: 'text', field: 'costCenter', filter: true, searchable: true, principal: true },
    { key: 'gestor', label: 'Gestor', type: 'text', field: 'login', filter: true, searchable: true },
  ],
  defaultSort: { key: 'centrocusto', direction: 'asc' },
});

/**
 * @param {{ store: object, users: { isActive(userId: string): Promise<boolean>, loginOf(userId: string): Promise<string|null>,
 *           listActive(): Promise<{ userId: string, login: string }[]> }, authorizer: object, gate: object, audit: object,
 *           transaction?: Function }} deps
 */
export function createCostCenterManagerService({ store, users, authorizer, gate, audit, transaction }) {
  const write = (identity, change, persist) =>
    applyChange(
      { gate, audit, transaction },
      { actorUserId: identity.userId, actorLogin: identity.login, module: MODULE, entityType: 'cost-center-manager', ...change },
      persist,
    );

  function costCenterText(value) {
    const text = typeof value === 'string' ? String(normalizeText(value)) : '';
    if (text === '') throw new ValidationError('required', 'Informe o centro de custo.', { field: 'centroCusto' });
    if (text.length > MAX_LENGTH) {
      throw new ValidationError('too-long', `O centro de custo pode ter no máximo ${MAX_LENGTH} caracteres.`, { field: 'centroCusto' });
    }

    return text;
  }

  const snapshot = async (entry) => (entry ? { costCenter: entry.costCenter, manager: await users.loginOf(entry.userId) } : null);
  const lockKey = (costCenter) => `cost-center:${caseInsensitiveKey(costCenter)}`;

  async function rows(identity) {
    await authorizer.ensure(identity, MODULE, 'view');
    const entries = await store.list();
    return Promise.all(
      entries.map(async (entry) => ({ id: caseInsensitiveKey(entry.costCenter), ...entry, login: await users.loginOf(entry.userId) })),
    );
  }

  const columns = MANAGER_GRID.columns;
  const fields = columns.map((column) => column.field);

  return Object.freeze({
    /** Página do grid (F38) com o que a tela precisa para trocar ou retirar (versão e usuário de cada linha). */
    async listGrid(identity, entries) {
      const all = await rows(identity);
      const query = parseGridQuery(entries, columns, { defaultSort: MANAGER_GRID.defaultSort });
      const page = pageOf(all, { ...query, fields: [...fields, 'userId', 'version'] });
      return {
        columns,
        rows: page.map((row) => ({ ...projectRow(row, columns), usuario: row.userId, versao: row.version })),
        page: query.page,
        pageSize: query.pageSize,
        total: countMatching(all, query),
        sort: { key: query.sort.key, direction: query.sort.direction },
        canEdit: await authorizer.can(identity, MODULE, 'edit'),
      };
    },

    async exportCsv(identity, entries, { now = new Date() } = {}) {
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

    /** Usuários ativos que podem ser escolhidos como gestor (para a tela). */
    async candidates(identity) {
      await authorizer.ensure(identity, MODULE, 'edit');
      return users.listActive();
    },

    /** Define (ou troca) o gestor de um centro de custo. `expectedVersion` 0 = centro de custo ainda sem gestor. */
    async set(identity, { costCenter, userId }, expectedVersion, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const text = costCenterText(costCenter);
      if (typeof userId !== 'string' || !(await users.isActive(userId))) {
        throw new ValidationError('invalid-manager', 'Escolha um usuário ativo como gestor.', { field: 'gestor' });
      }

      const current = await store.find(text);
      if ((current?.version ?? 0) !== expectedVersion) throw new ConcurrencyError();
      if (current && current.userId === userId && current.costCenter === text) return current;

      const entry = { costCenter: text, userId, version: (current?.version ?? 0) + 1 };
      const before = await snapshot(current);
      const after = await snapshot(entry);
      return write(
        identity,
        {
          operation: current ? 'update' : 'create',
          entityId: caseInsensitiveKey(text),
          correlationId,
          approval,
          proposal: {
            label: `Gestor do centro de custo ${text}`,
            lockKey: lockKey(text),
            before,
            after,
            routing: { steps: [{ kind: 'hr' }] }, // P-94
            replay: { action: 'set', args: { costCenter: text, userId, expectedVersion } },
          },
        },
        async () => {
          await store.save(entry, expectedVersion);
          return { before, after, result: entry };
        },
      );
    },

    /** Tira o gestor do centro de custo (as aprovações de gestão desse centro de custo voltam para o RH, A3). */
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
