// 1.1-C4 parte 4 — Matriz de aprovadores (9.1: "cadastro parametrizável por processo × centro de custo × faixa de valor, com a
// ordem de aprovação. Sem depender de desenvolvimento para mudar quem aprova"; 45 passo 5: a cadeia da emenda "configurável na
// matriz por Local e Atividade"). Faixa de valor: D29 em aberto (nenhum processo da 1.1 tem valor) — só aparece como "—".
// O aprovador padrão é o gestor do centro de custo do colaborador (P-78, Tadeu 19/10); sem gestor, a área de reserva (P-134).
// A matriz NÃO muda D51 (quem gerou não aprova), E-Q6, o salário (F8b/S1), o acesso sensível (S5/S9) nem a procuração.
// ⚠️ Decisões do Tadeu (09/11), com a proposta usada aqui: processos na matriz (1), só papéis (2), quem aprova a mudança (3),
// Local/Atividade do formulário (4) e "vale para pedidos novos" (10). Ver docs/planos/1.1-c4-4-matriz-escalonamento.md.
import { randomUUID } from 'node:crypto';
import { applyChange } from '../shared/apply-change.js';
import { CSV_MAX_ROWS, csvFileName, csvHeader, csvRow } from '../grid/csv.js';
import { ExportTooLargeError, defineGrid, parseGridQuery, projectRow } from '../grid/grid.js';
import { countMatching, pageOf } from '../grid/in-memory.js';
import { AccessDeniedError, ConcurrencyError, NotFoundError, ValidationError } from '../shared/errors.js';
import { caseInsensitiveKey } from '../shared/values.js';
import { describeCostCenter } from './cost-center-manager-service.js';

export const MATRIX_MODULE = 'approval-matrix';
export const MATRIX_ENTITY = 'approval-matrix-row';
export const MAX_MATRIX_STEPS = 5;
const ALL = '*';
const ACTIVE = 'ATIVO';

/** Aprovadores que a matriz oferece (⚠️ 2: papéis, nunca uma pessoa). */
export const MATRIX_APPROVERS = Object.freeze({
  manager: 'Gestor do centro de custo (aprovador padrão)',
  hr: 'RH',
  dp: 'DP',
  board: 'Diretoria',
});

/**
 * Processos da 1.1 na matriz (⚠️ 1). dimension: 'cost-center' (processo × centro de custo do colaborador) ou
 * 'location-activity' (formulário da emenda). fallback: área de reserva da etapa do gestor sem gestor (P-134).
 * defaultSteps: o padrão do sistema (o de antes da matriz), mostrado na tela e usado quando nenhuma linha vale.
 */
export const MATRIX_PROCESSES = Object.freeze({
  'collaborator-create': Object.freeze({
    label: 'Cadastro de colaborador',
    dimension: 'cost-center',
    fallback: 'dp',
    approvers: Object.freeze(['manager', 'hr', 'dp', 'board']),
    defaultSteps: Object.freeze(['manager', 'dp']), // A2; T-11
  }),
  'collaborator-management': Object.freeze({
    label: 'Alteração de cargo, nível ou centro de custo',
    dimension: 'cost-center',
    fallback: 'dp',
    approvers: Object.freeze(['manager', 'hr', 'dp', 'board']),
    defaultSteps: Object.freeze(['manager']), // A2; P-134
  }),
  'collaborator-data': Object.freeze({
    label: 'Alteração dos demais dados do colaborador',
    dimension: 'cost-center',
    fallback: 'dp',
    approvers: Object.freeze(['manager', 'hr', 'dp', 'board']),
    defaultSteps: Object.freeze(['dp']), // T-11
  }),
  'collaborator-termination': Object.freeze({
    label: 'Desligamento',
    dimension: 'cost-center',
    fallback: 'hr',
    approvers: Object.freeze(['manager', 'hr', 'dp', 'board']),
    defaultSteps: Object.freeze(['manager', 'hr']), // Q-T1; P-134
  }),
  'holiday-bridge-form': Object.freeze({
    label: 'Formulário da emenda (depois do envio do gestor)',
    dimension: 'location-activity',
    fallback: null,
    approvers: Object.freeze(['hr', 'dp', 'board']),
    defaultSteps: Object.freeze(['hr', 'board']), // 45 passo 5: gestor → RH → Diretor (Q-C4-1)
  }),
});

const sequenceLabel = (steps) => steps.map((kind) => MATRIX_APPROVERS[kind]).join(' → ');
/** QA da parte 4 (M1): o padrão do sistema de um processo, no formato do pedido ("… (padrão do sistema)"). */
export const systemDefaultLabel = (process) => `${sequenceLabel(MATRIX_PROCESSES[process].defaultSteps)} (padrão do sistema)`;
const lockKey = (process, scopeKey) => `approval-matrix:${process}|${scopeKey}`;

/** Chave do escopo: o código do centro de custo (sem maiúsculas) ou "Local|Atividade" ("*" = todos). */
export function scopeKeyOf(process, { costCenter = null, locationCode = null, activityCode = null }) {
  if (MATRIX_PROCESSES[process]?.dimension === 'location-activity') return `${locationCode ?? ALL}|${activityCode ?? ALL}`;
  return costCenter ? caseInsensitiveKey(costCenter) : ALL;
}

export const MATRIX_GRID = defineGrid({
  id: 'matriz-aprovadores',
  columns: [
    // texto (não lista): a lista não quebra linha no celular e os nomes dos processos são longos (QA de 360 px)
    { key: 'processo', label: 'Processo', type: 'text', field: 'processLabel', filter: true, searchable: true, principal: true },
    { key: 'escopo', label: 'Escopo', type: 'text', field: 'scope', filter: true, searchable: true, secondary: true },
    { key: 'sequencia', label: 'Sequência de aprovação', type: 'text', field: 'sequence', filter: true, searchable: true },
    { key: 'faixa', label: 'Faixa de valor', type: 'text', field: 'valueRange' },
    {
      key: 'origem',
      label: 'Origem',
      type: 'list',
      field: 'origin',
      filter: true,
      options: [
        { value: 'matriz', stored: 'matrix', label: 'Matriz' },
        { value: 'padrao', stored: 'default', label: 'Padrão do sistema' },
      ],
    },
  ],
  defaultSort: { key: 'processo', direction: 'asc' },
});

/**
 * @param {{ store: { list(): Promise<object[]>, find(process: string, scopeKey: string): Promise<object|null>,
 *                    save(row: object, expectedVersion: number): Promise<void>, remove(process: string, scopeKey: string, expectedVersion: number): Promise<void> },
 *           costCenters: () => Promise<object[]>, authorizer: object, gate: object, audit: object, transaction?: Function,
 *           pendingFor?: (lockKey: string) => Promise<object|null> }} deps
 *   costCenters: a cópia dos centros de custo (entrega A) — escopo só com centro de custo ativo, Local e Atividade da cópia.
 */
export function createApprovalMatrixService({
  store,
  costCenters,
  authorizer,
  gate,
  audit,
  transaction,
  pendingFor = async () => null,
  newId = randomUUID,
}) {
  // QA da parte 4 (M3): a mesma fonte da tela de Gestores — todo centro de custo ATIVO da cópia (o ausente do Vértice na última
  // conciliação também entra, com a marca, para a matriz não perder uma linha por uma falha de conciliação)
  const activeCenters = async () => (await costCenters()).filter((center) => center.status === ACTIVE);

  /** Texto do escopo para a tela. */
  async function scopeLabel(process, row) {
    if (MATRIX_PROCESSES[process].dimension === 'location-activity') {
      const centers = await costCenters();
      const location = row.locationCode
        ? (centers.find((center) => center.locationCode === row.locationCode)?.locationName ?? row.locationCode)
        : 'Todos os Locais';
      const activity = row.activityCode
        ? (centers.find((center) => center.activityCode === row.activityCode)?.activityName ?? row.activityCode)
        : 'todas as Atividades';
      return `${location} · ${activity}`;
    }

    return row.costCenter ? `Centro de custo ${row.costCenter}` : 'Todos os centros de custo';
  }

  async function rows(identity) {
    await authorizer.ensure(identity, MATRIX_MODULE, 'view');
    const stored = await store.list();
    const result = [];
    for (const [process, entry] of Object.entries(MATRIX_PROCESSES)) {
      const general = stored.find((row) => row.process === process && row.scopeKey === scopeKeyOf(process, {}));
      if (!general) {
        result.push({
          id: `padrao-${process}`,
          process,
          processLabel: entry.label,
          scope: entry.dimension === 'location-activity' ? 'Todos os Locais · todas as Atividades' : 'Todos os centros de custo',
          sequence: sequenceLabel(entry.defaultSteps),
          valueRange: '— (D29)',
          origin: 'default',
          version: 0,
        });
      }
    }

    for (const row of stored) {
      if (!MATRIX_PROCESSES[row.process]) continue;
      result.push({
        id: row.id,
        process: row.process,
        processLabel: MATRIX_PROCESSES[row.process].label,
        scope: await scopeLabel(row.process, row),
        sequence: sequenceLabel(row.steps),
        valueRange: '— (D29)',
        origin: 'matrix',
        version: row.version,
      });
    }

    return result;
  }

  const columns = MATRIX_GRID.columns;
  const fields = columns.map((column) => column.field);

  /** Confere a entrada (processo, escopo, sequência) e devolve a linha pronta. */
  async function validate(input) {
    const errors = [];
    const process = typeof input?.process === 'string' && MATRIX_PROCESSES[input.process] ? input.process : null;
    if (!process) throw new ValidationError('invalid-process', 'Escolha o processo.', { field: 'processo' });
    const entry = MATRIX_PROCESSES[process];
    const centers = await activeCenters();
    const row = { process, costCenter: null, locationCode: null, activityCode: null };
    if (entry.dimension === 'cost-center') {
      if (input.costCenter) {
        const center = centers.find((item) => caseInsensitiveKey(item.code) === caseInsensitiveKey(String(input.costCenter)));
        if (!center) errors.push({ field: 'centroCusto', message: 'Escolha um centro de custo ativo da cópia (ou todos).' });
        else row.costCenter = center.code;
      }
    } else {
      if (input.locationCode) {
        if (!centers.some((center) => center.locationCode === input.locationCode))
          errors.push({ field: 'local', message: 'Escolha um Local da cópia dos centros de custo (ou todos).' });
        else row.locationCode = input.locationCode;
      }

      if (input.activityCode) {
        if (!centers.some((center) => center.activityCode === input.activityCode))
          errors.push({ field: 'atividade', message: 'Escolha uma Atividade da cópia dos centros de custo (ou todas).' });
        else row.activityCode = input.activityCode;
      }
    }

    const steps = Array.isArray(input.steps) ? input.steps.filter((kind) => kind !== '' && kind !== null && kind !== undefined) : [];
    if (steps.length === 0) errors.push({ field: 'etapas', message: 'Informe pelo menos um aprovador.' });
    else if (steps.length > MAX_MATRIX_STEPS)
      errors.push({ field: 'etapas', message: `A sequência pode ter no máximo ${MAX_MATRIX_STEPS} aprovadores.` });
    else if (steps.some((kind) => !entry.approvers.includes(kind)))
      errors.push({
        field: 'etapas',
        message: `Para este processo, os aprovadores são: ${entry.approvers.map((kind) => MATRIX_APPROVERS[kind]).join(', ')}.`,
      });
    else if (new Set(steps).size !== steps.length)
      errors.push({ field: 'etapas', message: 'O mesmo aprovador não pode aparecer duas vezes.' });
    if (errors.length > 0) throw new ValidationError('invalid-matrix-row', errors[0].message, { field: errors[0].field, errors });
    return { ...row, steps, scopeKey: scopeKeyOf(process, row) };
  }

  const snapshot = async (row) =>
    row
      ? { process: MATRIX_PROCESSES[row.process].label, scope: await scopeLabel(row.process, row), sequence: sequenceLabel(row.steps) }
      : null;

  const write = (identity, change, persist) =>
    applyChange(
      { gate, audit, transaction },
      { actorUserId: identity.userId, actorLogin: identity.login, module: MATRIX_MODULE, entityType: MATRIX_ENTITY, ...change },
      persist,
    );

  /** A linha que vale para um processo e um escopo (a mais específica), ou null (padrão do sistema). */
  async function matching(process, candidates) {
    const stored = (await store.list()).filter((row) => row.process === process);
    for (const key of candidates) {
      const row = stored.find((item) => item.scopeKey === key);
      if (row) return row;
    }

    return null;
  }

  /** Candidatos em ordem (M-4): centro de custo > todos; emenda: (L, A) > (L, *) > (*, A) > (*, *) (⚠️ 4: só os únicos). */
  function candidatesOf(process, part) {
    if (MATRIX_PROCESSES[process].dimension === 'cost-center') {
      return [...(part.costCenter ? [caseInsensitiveKey(part.costCenter)] : []), ALL];
    }

    const pairs = part.pairs ?? [];
    const locations = [...new Set(pairs.map((pair) => pair.locationCode).filter(Boolean))];
    const activities = [...new Set(pairs.map((pair) => pair.activityCode).filter(Boolean))];
    const location = locations.length === 1 ? locations[0] : null;
    const activity = activities.length === 1 ? activities[0] : null;
    return [
      ...(location && activity ? [`${location}|${activity}`] : []),
      ...(location ? [`${location}|${ALL}`] : []),
      ...(activity ? [`${ALL}|${activity}`] : []),
      `${ALL}|${ALL}`,
    ];
  }

  /**
   * QA da parte 4 (M1, M4): o que vale hoje para um escopo, sem contar a linha `exceptKey` — a linha menos específica que casa
   * (ex.: a de "todos") ou o padrão do sistema. Texto para o pedido ("antes"/"depois") e para a tela ("Hoje vale: …").
   */
  async function applyingLabel(process, scope, exceptKey = null) {
    const part =
      MATRIX_PROCESSES[process].dimension === 'location-activity'
        ? { pairs: [{ locationCode: scope.locationCode ?? null, activityCode: scope.activityCode ?? null }] }
        : { costCenter: scope.costCenter ?? null };
    const candidates = candidatesOf(process, part).filter((key) => key !== exceptKey);
    const row = await matching(process, candidates);
    if (!row) return systemDefaultLabel(process);
    const general = row.scopeKey === scopeKeyOf(process, {});
    return `${sequenceLabel(row.steps)} (${general ? 'linha de "todos"' : `linha ${await scopeLabel(process, row)}`})`;
  }

  return Object.freeze({
    /**
     * Etapas de um pedido (chamado pela fila ao criar o pedido): cada parte com processo da matriz troca as etapas padrão pela
     * linha que vale. Partes sem processo (e roteamentos sem partes) ficam como vieram.
     */
    async resolve(routing) {
      if (!routing?.parts) return routing;
      const steps = [];
      for (const part of routing.parts) {
        const entry = part.process ? MATRIX_PROCESSES[part.process] : null;
        const row = entry ? await matching(part.process, candidatesOf(part.process, part)) : null;
        if (!row) {
          steps.push(...part.steps);
          continue;
        }

        for (const kind of row.steps) {
          // revisão: a etapa padrão do mesmo tipo empresta o que tem a mais (ex.: a permissão de salário, F8b)
          const template = part.steps.find((step) => step.kind === kind);
          steps.push(
            kind === 'manager'
              ? {
                  ...template,
                  kind: 'manager',
                  costCenter: part.costCenter ?? template?.costCenter ?? null,
                  fallback: template?.fallback ?? entry.fallback,
                }
              : { ...template, kind },
          );
        }
      }

      return { ...routing, steps, matrix: true };
    },

    async listGrid(identity, entries) {
      const all = await rows(identity);
      const query = parseGridQuery(entries, columns, { defaultSort: MATRIX_GRID.defaultSort });
      return {
        columns,
        rows: pageOf(all, { ...query, fields: [...fields, 'id'] }).map((row) => ({ ...projectRow(row, columns), id: row.id })),
        page: query.page,
        pageSize: query.pageSize,
        total: countMatching(all, query),
        sort: { key: query.sort.key, direction: query.sort.direction },
        canEdit: await authorizer.can(identity, MATRIX_MODULE, 'edit'),
        canExport: await authorizer.can(identity, MATRIX_MODULE, 'export'),
      };
    },

    async exportCsv(identity, entries, { now = new Date() } = {}) {
      await authorizer.ensure(identity, MATRIX_MODULE, 'export');
      const all = await rows(identity);
      const query = parseGridQuery(entries, columns, { defaultSort: MATRIX_GRID.defaultSort, paged: false });
      const total = countMatching(all, query);
      if (total > CSV_MAX_ROWS) throw new ExportTooLargeError(total, CSV_MAX_ROWS);
      const page = pageOf(all, { ...query, fields, offset: 0, limit: total });
      return {
        fileName: csvFileName(MATRIX_GRID.id, now),
        total,
        async *chunks() {
          yield csvHeader(columns);
          yield page.map((row) => csvRow(projectRow(row, columns), columns)).join('');
        },
      };
    },

    /** Opções da tela: processos (com os aprovadores e o padrão), centros de custo ativos, Locais e Atividades da cópia. */
    async options(identity) {
      await authorizer.ensure(identity, MATRIX_MODULE, 'edit');
      const centers = await activeCenters();
      const distinct = (code, name) =>
        [...new Map(centers.filter((center) => center[code]).map((center) => [center[code], center[name] ?? center[code]])).entries()]
          .map(([value, label]) => ({ code: value, name: label }))
          .sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR'));
      return {
        processes: Object.entries(MATRIX_PROCESSES).map(([key, entry]) => ({
          key,
          label: entry.label,
          dimension: entry.dimension,
          approvers: entry.approvers.map((kind) => ({ kind, label: MATRIX_APPROVERS[kind] })),
          defaultSequence: sequenceLabel(entry.defaultSteps),
        })),
        // QA da parte 4 (M5): o código com a descrição, como na tela de Gestores de centro de custo
        costCenters: centers
          .map((center) => ({
            code: center.code,
            label: `${[center.code, describeCostCenter(center)].filter(Boolean).join(' · ')}${center.absentFromSource ? ' (ausente do Vértice na última conciliação)' : ''}`,
          }))
          .sort((a, b) => a.code.localeCompare(b.code)),
        locations: distinct('locationCode', 'locationName'),
        activities: distinct('activityCode', 'activityName'),
      };
    },

    /** QA da parte 4 (M4 a): o que vale hoje para um processo e um escopo ("Hoje vale: …"). */
    async applying(identity, input) {
      await authorizer.ensure(identity, MATRIX_MODULE, 'view');
      const process = MATRIX_PROCESSES[input?.process] ? input.process : null;
      if (!process) throw new ValidationError('invalid-process', 'Escolha o processo.', { field: 'processo' });
      const scope = {
        costCenter: input.costCenter || null,
        locationCode: input.locationCode || null,
        activityCode: input.activityCode || null,
      };
      const own = await store.find(process, scopeKeyOf(process, scope));
      return own ? `${sequenceLabel(own.steps)} (esta linha)` : await applyingLabel(process, scope);
    },

    /** Uma linha (da matriz ou o padrão do sistema de um processo), com o pedido pendente. */
    async get(identity, id) {
      await authorizer.ensure(identity, MATRIX_MODULE, 'view');
      const all = await rows(identity);
      const row = all.find((item) => item.id === id);
      if (!row) throw new NotFoundError();
      const stored = row.origin === 'matrix' ? (await store.list()).find((item) => item.id === id) : null;
      const key = stored?.scopeKey ?? scopeKeyOf(row.process, {});
      const request = await pendingFor(lockKey(row.process, key));
      return {
        row,
        stored,
        // QA da parte 4 (M4 b): o que passa a valer se a linha voltar ao padrão
        afterRemove: stored ? await applyingLabel(row.process, stored, stored.scopeKey) : null,
        steps: stored?.steps ?? [...MATRIX_PROCESSES[row.process].defaultSteps],
        pending: request ? { requestId: request.id, requestedAt: request.requestedAt, requestedByLogin: request.requestedByLogin } : null,
        canEdit: await authorizer.can(identity, MATRIX_MODULE, 'edit'),
      };
    },

    /** Define ou troca a sequência de um processo × escopo. Vai à fila (⚠️ 3: outra pessoa do RH aprova). */
    async set(identity, input, expectedVersion, correlationId, { approval } = {}) {
      if (!identity?.userId) throw new AccessDeniedError();
      await authorizer.ensure(identity, MATRIX_MODULE, 'edit');
      // revisão: trocar a sequência de uma linha existente vem com o id — o escopo é o da linha, nunca o do navegador
      const existing = input?.id ? (await store.list()).find((item) => item.id === input.id) : null;
      if (input?.id && !existing && !approval) throw new NotFoundError();
      if (existing) {
        const scope = { costCenter: existing.costCenter, locationCode: existing.locationCode, activityCode: existing.activityCode };
        const check = await validate({
          process: existing.process,
          ...scope,
          steps: [MATRIX_PROCESSES[existing.process].approvers[0]],
        }).catch(() => null);
        if (!check) {
          throw new ValidationError(
            'inactive-scope',
            'O escopo desta linha não está mais ativo na cópia dos centros de custo: só é possível voltar ao padrão.',
            { field: 'etapas' },
          );
        }

        input = { ...input, process: existing.process, ...scope };
      }

      const row = await validate(input);
      const current = await store.find(row.process, row.scopeKey);
      if ((current?.version ?? 0) !== expectedVersion) throw new ConcurrencyError();
      if (current && JSON.stringify(current.steps) === JSON.stringify(row.steps))
        throw new ValidationError('same-sequence', 'A sequência escolhida já é a atual.', { field: 'etapas' });
      const record = { id: current?.id ?? input.id ?? newId(), ...row, version: (current?.version ?? 0) + 1 };
      // QA da parte 4 (M1): sem linha, o "antes" é o que vale hoje para o escopo (a linha de "todos" ou o padrão do sistema)
      const before = current
        ? await snapshot(current)
        : { ...(await snapshot(record)), sequence: await applyingLabel(row.process, row, row.scopeKey) };
      const after = await snapshot(record);
      return write(
        identity,
        {
          operation: current ? 'update' : 'create',
          entityId: record.id,
          correlationId,
          approval,
          proposal: {
            label: `Matriz de aprovadores: ${after.process} — ${after.scope}`,
            lockKey: lockKey(row.process, row.scopeKey),
            before,
            after,
            routing: { steps: [{ kind: 'hr' }] }, // ⚠️ 3: como a parametrização (P-94); se o RH pediu, outra pessoa do RH (D51)
            replay: { action: 'set', args: { input: { ...row, id: record.id }, expectedVersion } },
          },
        },
        async () => {
          await store.save(record, expectedVersion);
          return { before, after, result: record };
        },
      );
    },

    /** Volta ao padrão do sistema (apaga a linha). Vai à fila. */
    async remove(identity, id, expectedVersion, correlationId, { approval } = {}) {
      if (!identity?.userId) throw new AccessDeniedError();
      await authorizer.ensure(identity, MATRIX_MODULE, 'edit');
      const current = (await store.list()).find((row) => row.id === id);
      if (!current) throw new NotFoundError();
      if (current.version !== expectedVersion) throw new ConcurrencyError();
      const before = await snapshot(current);
      // QA da parte 4 (M1): o "depois" é o que passa a valer (a linha de "todos" ou o padrão do sistema)
      const after = { ...before, sequence: await applyingLabel(current.process, current, current.scopeKey) };
      return write(
        identity,
        {
          operation: 'update',
          entityId: current.id,
          correlationId,
          approval,
          proposal: {
            label: `Matriz de aprovadores: ${before.process} — ${before.scope} (voltar ao padrão)`,
            lockKey: lockKey(current.process, current.scopeKey),
            before,
            after,
            routing: { steps: [{ kind: 'hr' }] }, // ⚠️ 3
            replay: { action: 'remove', args: { id: current.id, expectedVersion } },
          },
        },
        async () => {
          await store.remove(current.process, current.scopeKey, expectedVersion);
          return { before, after: null, result: { id: current.id } };
        },
      );
    },
  });
}

/** Executor da fila: reaplica a mudança aprovada como quem gerou. */
export const approvalMatrixExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { action, args } = request.replay;
  if (action === 'set') return service.set(identity, args.input, args.expectedVersion, request.correlationId, { approval });
  if (action === 'remove') return service.remove(identity, args.id, args.expectedVersion, request.correlationId, { approval });
  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};
