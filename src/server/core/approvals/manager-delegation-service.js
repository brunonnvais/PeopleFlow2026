// 1.1-C4 parte 3 — Procuração temporária de gestor (47; 6.5 PC1 [DEF]: o gestor ausente atribui a outra pessoa a gestão do
// seu centro de custo por um período, com início e fim; quando ele não puder, o RH atribui. 6.9 A5 [DEF]: a aprovação vai
// para o procurador). Só o princípio na 1.1 (D50 provisória, X-6). Decisões do Bruno: P3-Q1 (só o procurador decide a etapa
// do gestor no período, também os pedidos já abertos), P3-Q2 (todos os centros de custo do gestor), P3-Q3 (dar e encerrar
// antes vão à fila e o RH aprova), P3-Q4 (procurador = qualquer usuário ativo, menos o próprio gestor), P3-Q5 (o procurador
// não vê a equipe nem os salários do gestor). Datas inclusivas, no fuso de São Paulo. A fila (approval-service) e a emenda
// perguntam aqui "quem decide pelo gestor hoje" (activeFor) — conferido na hora, sem tarefa agendada.
import { randomUUID } from 'node:crypto';
import { applyChange } from '../shared/apply-change.js';
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { ExportTooLargeError, defineGrid, parseGridQuery, projectRow } from '../grid/grid.js';
import { countMatching, pageOf } from '../grid/in-memory.js';
import { AccessDeniedError, ConcurrencyError, NotFoundError, ValidationError } from '../shared/errors.js';
import { localDate } from './business-days.js';

export const DELEGATION_MODULE = 'manager-delegations';
export const DELEGATION_ENTITY = 'manager-delegation';

/** Situação, pelas datas (e o cancelamento de uma procuração que ainda não tinha começado). */
export const DELEGATION_STATUS = Object.freeze({
  vigente: 'Vigente',
  futura: 'Futura',
  encerrada: 'Encerrada',
  cancelada: 'Cancelada',
});

export const DELEGATION_GRID = defineGrid({
  id: 'procuracoes',
  columns: [
    { key: 'gestor', label: 'Gestor', type: 'text', field: 'managerLogin', filter: true, searchable: true, principal: true },
    { key: 'procurador', label: 'Procurador', type: 'text', field: 'delegateLogin', filter: true, searchable: true, secondary: true },
    { key: 'inicio', label: 'Início', type: 'date', field: 'startDate', filter: true },
    { key: 'fim', label: 'Fim', type: 'date', field: 'endDate', filter: true },
    {
      key: 'situacao',
      label: 'Situação',
      type: 'list',
      field: 'status',
      filter: true,
      options: Object.entries(DELEGATION_STATUS).map(([stored, label]) => ({ value: stored, stored, label })),
    },
  ],
  defaultSort: { key: 'inicio', direction: 'desc' },
});

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
/** Data válida AAAA-MM-DD (dia que existe no calendário) ou null. */
function validYmd(value) {
  const match = typeof value === 'string' ? YMD.exec(value) : null;
  if (!match) return null;
  const date = new Date(`${value}T12:00:00.000Z`);
  return date.toISOString().slice(0, 10) === value ? value : null;
}

export const formatYmd = (ymd) => ymd.split('-').reverse().join('/');

/** Situação no dia (AAAA-MM-DD, São Paulo). Encerrada antes: o fim é o dia da aprovação e vale já (o gestor volta a decidir). */
export const statusOf = (delegation, day) =>
  delegation.cancelled
    ? 'cancelada'
    : day < delegation.startDate
      ? 'futura'
      : day > delegation.endDate || (delegation.endedEarly && day >= delegation.endDate)
        ? 'encerrada'
        : 'vigente';

/** Uma pendência por gestor (P-92): dar e encerrar antes da mesma pessoa esperam um ao outro. */
const lockKey = (managerUserId) => `manager-delegation:${managerUserId}`;

/** Retrato legível para o pedido e a trilha (logins e datas; nunca id técnico). */
const snapshot = (delegation, status) => ({
  manager: delegation.managerLogin,
  delegate: delegation.delegateLogin,
  start: formatYmd(delegation.startDate),
  end: formatYmd(delegation.endDate),
  status: DELEGATION_STATUS[status],
});

/**
 * @param {{ store: { insert(record: object): Promise<void>, get(id: string): Promise<object|null>, update(record: object, expectedVersion: number): Promise<void>, list(): Promise<object[]> },
 *           managers: { list(): Promise<{ costCenter: string, userId: string }[]> },
 *           users: { isActive(id: string): Promise<boolean>, loginOf(id: string): Promise<string|null>, listActive(): Promise<{ userId: string, login: string }[]> },
 *           authorizer: object, gate: object, audit: object, transaction?: Function, clock?: () => Date, newId?: () => string,
 *           pendingFor?: (lockKey: string) => Promise<object|null> }} deps
 *   managers: o registro de gestores por centro de custo (42) — "gestor" é quem está nele.
 */
export function createManagerDelegationService({
  store,
  managers,
  users,
  authorizer,
  gate,
  audit,
  transaction,
  clock = () => new Date(),
  newId = randomUUID,
  pendingFor = async () => null,
}) {
  const today = () => localDate(clock());
  const managerIds = async () => [...new Set((await managers.list()).map((entry) => entry.userId))];

  /** Quem a pessoa pode escolher como gestor: qualquer gestor (editar, o RH) ou ela mesma (criar, se for gestora). */
  async function managersFor(identity) {
    const ids = await managerIds();
    if (await authorizer.can(identity, DELEGATION_MODULE, 'edit')) return ids;
    if ((await authorizer.can(identity, DELEGATION_MODULE, 'create')) && ids.includes(identity.userId)) return [identity.userId];
    return [];
  }

  const canRequestFor = async (identity, managerUserId) => (await managersFor(identity)).includes(managerUserId);

  /** Vê todas (ver) ou as em que é gestor ou procurador. */
  async function visible(identity) {
    const all = await authorizer.can(identity, DELEGATION_MODULE, 'view');
    return (await store.list()).filter(
      (delegation) => all || delegation.managerUserId === identity.userId || delegation.delegateUserId === identity.userId,
    );
  }

  async function rows(identity) {
    if (!identity?.userId) throw new AccessDeniedError();
    const day = today();
    return (await visible(identity)).map((delegation) => ({ ...delegation, status: statusOf(delegation, day) }));
  }

  /** Procuração ainda não terminada do gestor (vigente ou futura), menos a própria. */
  const openOf = async (managerUserId, day, exceptId = null) =>
    (await store.list()).find(
      (delegation) =>
        delegation.managerUserId === managerUserId &&
        delegation.id !== exceptId &&
        ['vigente', 'futura'].includes(statusOf(delegation, day)),
    ) ?? null;

  async function requireDelegation(identity, id) {
    const delegation = typeof id === 'string' ? await store.get(id) : null;
    if (!delegation || !(await visible(identity)).some((item) => item.id === delegation.id)) throw new NotFoundError();
    return delegation;
  }

  const write = (identity, change, persist) =>
    applyChange(
      { gate, audit, transaction },
      { actorUserId: identity.userId, actorLogin: identity.login, module: DELEGATION_MODULE, entityType: DELEGATION_ENTITY, ...change },
      persist,
    );

  const columns = DELEGATION_GRID.columns;
  const fields = columns.map((column) => column.field);

  return Object.freeze({
    /**
     * Quem decide pelo gestor no momento `at` (P3-Q1): a procuração vigente nesse dia (São Paulo), ou null. Sem identidade:
     * é consulta interna da fila e da emenda.
     */
    async activeFor(managerUserId, at = clock()) {
      if (typeof managerUserId !== 'string') return null;
      const day = localDate(at);
      return (await store.list()).find((item) => item.managerUserId === managerUserId && statusOf(item, day) === 'vigente') ?? null;
    },

    /** Uma procuração pelo id, sem identidade (consulta interna: o envio da emenda feito como procurador). */
    async byId(id) {
      return typeof id === 'string' ? store.get(id) : null;
    },

    /** Página do grid (F38) das procurações que esta pessoa vê. */
    async listGrid(identity, entries) {
      const all = await rows(identity);
      const query = parseGridQuery(entries, columns, { defaultSort: DELEGATION_GRID.defaultSort });
      return {
        columns,
        rows: pageOf(all, { ...query, fields: [...fields, 'id'] }).map((row) => ({ ...projectRow(row, columns), id: row.id })),
        page: query.page,
        pageSize: query.pageSize,
        total: countMatching(all, query),
        sort: { key: query.sort.key, direction: query.sort.direction },
        canCreate: (await managersFor(identity)).length > 0,
        canExport: await authorizer.can(identity, DELEGATION_MODULE, 'export'),
      };
    },

    async exportCsv(identity, entries, { now = new Date() } = {}) {
      await authorizer.ensure(identity, DELEGATION_MODULE, 'export');
      const all = await rows(identity);
      const query = parseGridQuery(entries, columns, { defaultSort: DELEGATION_GRID.defaultSort, paged: false });
      const total = countMatching(all, query);
      if (total > CSV_MAX_ROWS) throw new ExportTooLargeError(total, CSV_MAX_ROWS);
      const page = pageOf(all, { ...query, fields, offset: 0, limit: total });
      return {
        fileName: csvFileName(DELEGATION_GRID.id, now),
        total,
        async *chunks() {
          yield csvHeader(columns);
          yield page.map((row) => csvRow(projectRow(row, columns), columns)).join('');
        },
      };
    },

    /** Opções da tela "Nova procuração": os gestores que a pessoa pode escolher e os usuários ativos (P3-Q4). */
    async options(identity) {
      if (!identity?.userId) throw new AccessDeniedError();
      const ids = await managersFor(identity);
      if (ids.length === 0) throw new AccessDeniedError('Só o gestor de um centro de custo (para si) ou o RH pedem procuração.');
      const active = await users.listActive();
      return {
        managers: active.filter((user) => ids.includes(user.userId)),
        delegates: active,
        today: today(),
      };
    },

    /** Uma procuração, com o pedido pendente (se houver) e se a pessoa pode pedir o encerramento. */
    async get(identity, id) {
      if (!identity?.userId) throw new AccessDeniedError();
      const delegation = await requireDelegation(identity, id);
      const status = statusOf(delegation, today());
      const request = await pendingFor(lockKey(delegation.managerUserId));
      return {
        delegation,
        status,
        pending: request ? { requestId: request.id, requestedAt: request.requestedAt, requestedByLogin: request.requestedByLogin } : null,
        canEnd: !request && ['vigente', 'futura'].includes(status) && (await canRequestFor(identity, delegation.managerUserId)),
      };
    },

    /**
     * Pede a procuração (P-1/P-2): vai à fila e o RH aprova (P3-Q3). Na aprovação (`approval`), tudo é conferido de novo,
     * menos "início não pode ser antes de hoje" (quem pediu já conferiu; o período só começa mais cedo do que a aprovação).
     */
    async create(identity, input, correlationId, { approval, id = null } = {}) {
      if (!identity?.userId) throw new AccessDeniedError();
      const { managerUserId, delegateUserId, startDate, endDate } = input ?? {};
      if (typeof managerUserId !== 'string' || !(await canRequestFor(identity, managerUserId))) {
        throw (await managersFor(identity)).length === 0
          ? new AccessDeniedError('Só o gestor de um centro de custo (para si) ou o RH pedem procuração.')
          : new ValidationError('invalid-manager', 'Escolha o gestor (quem está no registro de gestores de centro de custo).', {
              field: 'gestor',
            });
      }

      const errors = [];
      if (!(await users.isActive(managerUserId))) errors.push({ field: 'gestor', message: 'O gestor precisa ser um usuário ativo.' });
      if (typeof delegateUserId !== 'string' || delegateUserId === managerUserId || !(await users.isActive(delegateUserId))) {
        errors.push({ field: 'procurador', message: 'Escolha o procurador: um usuário ativo que não seja o próprio gestor.' });
      }

      const start = validYmd(startDate);
      const end = validYmd(endDate);
      const day = today();
      if (!start) errors.push({ field: 'inicio', message: 'Informe a data de início.' });
      else if (!approval && start < day) errors.push({ field: 'inicio', message: 'O início não pode ser antes de hoje.' });
      // revisão: aprovada depois do fim, a procuração já nasceria terminada — recusa (o RH reprova e o gestor pede de novo)
      if (approval && end && end < day) errors.push({ field: 'fim', message: 'O período desta procuração já terminou: peça de novo.' });
      if (!end) errors.push({ field: 'fim', message: 'Informe a data de fim.' });
      else if (start && end < start) errors.push({ field: 'fim', message: 'O fim não pode ser antes do início.' });
      if (errors.length === 0) {
        const open = await openOf(managerUserId, day, id);
        if (open) {
          errors.push({
            field: 'gestor',
            message: `Este gestor já tem uma procuração ${DELEGATION_STATUS[statusOf(open, day)].toLowerCase()} (de ${formatYmd(open.startDate)} a ${formatYmd(open.endDate)}). Encerre-a antes de pedir outra.`,
          });
        }
      }

      if (errors.length > 0) throw new ValidationError('invalid-delegation', errors[0].message, { field: errors[0].field, errors });
      const delegationId = id ?? newId();
      const record = {
        id: delegationId,
        managerUserId,
        managerLogin: await users.loginOf(managerUserId),
        delegateUserId,
        delegateLogin: await users.loginOf(delegateUserId),
        startDate: start,
        endDate: end,
        cancelled: false,
        endedEarly: false,
        requestedByLogin: identity.login ?? (await users.loginOf(identity.userId)),
        version: 1,
      };
      const after = snapshot(record, statusOf(record, day));
      return write(
        identity,
        {
          operation: 'create',
          entityId: delegationId,
          correlationId,
          approval,
          proposal: {
            label: `Procuração de ${record.managerLogin} para ${record.delegateLogin} (${after.start} a ${after.end})`,
            lockKey: lockKey(managerUserId),
            before: null,
            after,
            routing: { steps: [{ kind: 'hr' }] }, // P3-Q3: o RH aprova; se o RH pediu, outra pessoa do RH (D51)
            replay: {
              action: 'create',
              args: { input: { managerUserId, delegateUserId, startDate: start, endDate: end }, id: delegationId },
            },
          },
        },
        async () => {
          await store.insert({ ...record, approvedRequestId: approval?.requestId ?? null });
          return { before: null, after, result: record };
        },
      );
    },

    /**
     * Encerrar antes (P-5): vai à fila e o RH aprova. Vigente → o fim passa a ser hoje; futura → cancelada (fim antes do
     * início não existe). Na aprovação, se ela já terminou sozinha, nada muda (o pedido é aprovado sem efeito e libera o gestor).
     */
    async end(identity, id, expectedVersion, correlationId, { approval } = {}) {
      if (!identity?.userId) throw new AccessDeniedError();
      const delegation = await requireDelegation(identity, id);
      if (!(await canRequestFor(identity, delegation.managerUserId))) throw new AccessDeniedError();
      const day = today();
      const status = statusOf(delegation, day);
      if (approval && !['vigente', 'futura'].includes(status)) return delegation; // revisão: já terminou — nada a encerrar
      if (!['vigente', 'futura'].includes(status)) {
        throw new ValidationError('already-ended', 'Esta procuração já terminou: não há o que encerrar.');
      }

      if (delegation.version !== expectedVersion) throw new ConcurrencyError();
      const updated =
        status === 'futura'
          ? { ...delegation, cancelled: true, version: delegation.version + 1 }
          : { ...delegation, endDate: day, endedEarly: true, version: delegation.version + 1 };
      const before = snapshot(delegation, status);
      const after = snapshot(updated, statusOf(updated, day));
      return write(
        identity,
        {
          operation: 'update',
          entityId: delegation.id,
          correlationId,
          approval,
          proposal: {
            label: `Procuração de ${delegation.managerLogin} para ${delegation.delegateLogin} (${status === 'futura' ? 'cancelar' : 'encerrar antes'})`,
            lockKey: lockKey(delegation.managerUserId),
            before,
            after,
            routing: { steps: [{ kind: 'hr' }] }, // P3-Q3
            replay: { action: 'end', args: { id: delegation.id, expectedVersion } },
          },
        },
        async () => {
          await store.update(updated, delegation.version);
          return { before, after, result: updated };
        },
      );
    },
  });
}

/** Executor da fila: reaplica o pedido aprovado como quem gerou. */
export const managerDelegationExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { action, args } = request.replay;
  if (action === 'create') return service.create(identity, args.input, request.correlationId, { approval, id: args.id });
  if (action === 'end') return service.end(identity, args.id, args.expectedVersion, request.correlationId, { approval });
  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};
