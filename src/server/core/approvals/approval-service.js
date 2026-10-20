// b1 — Fila de aprovação (D10 [DEF]: "qualquer alteração exige dupla checagem e aprovação"; D51; v2.4 6.9).
// Uma gravação vira PEDIDO (o portão da fila chama submit); nada muda no dado até o pedido ser aprovado. Aprovar
// reexecuta o MESMO caso de uso (as mesmas validações, de novo) com a referência do pedido; a trilha registra quem gerou
// (ator) e quem aprovou. Reprovar exige motivo e não muda nada. Desenhado para virar a Central (32) na 1.1: o pedido já
// tem tipo, etapas, aprovador e resultado, como um item da Central.
//
// Quem aprova (etapas), pela rota que o caso de uso declara na proposta:
//   - manager: gestor do centro de custo (A2 — desligamento, cargo, centro de custo). Sem gestor no registro (P-89), gestor
//     inativo ou gestor = quem gerou → a etapa vai para o RH (A3 [PROPOSTA], provisória).
//   - hr: quem tem "Aprovações (RH) × aprovar" (A2: "o resto").
//   - access: quem tem "Aprovações de acesso sensível × aprovar" (S5, S9; P-93).
//   - load: quem tem "Importador × aprovar" (b4: carga inicial, C6/C7; 1.1-A1: o RH envia, o DP confere e aprova).
// Quem gerou NUNCA aprova (D51), nem pela API. Uma pendência por registro (P-92): a segunda espera a decisão da primeira.
import { randomUUID } from 'node:crypto';
import { AccessDeniedError, NotFoundError, PendingChangeExistsError, ValidationError } from '../shared/errors.js';
import { caseInsensitiveKey, normalizeText } from '../shared/values.js';

/** Permissão que decide cada tipo de etapa (o gestor decide pelo registro de gestores, sem permissão). */
export const STEP_PERMISSIONS = Object.freeze({
  hr: Object.freeze({ module: 'approvals-hr', action: 'approve' }),
  dp: Object.freeze({ module: 'approvals-dp', action: 'approve' }), // 1.1-A1 (T-11): o cadastro do RH é aprovado pelo DP
  access: Object.freeze({ module: 'approvals-access', action: 'approve' }),
  load: Object.freeze({ module: 'imports', action: 'approve' }),
  lgpd: Object.freeze({ module: 'lgpd', action: 'approve' }),
});

export const STEP_LABELS = Object.freeze({
  hr: 'RH',
  dp: 'DP',
  access: 'Aprovação de acesso sensível',
  load: 'Conferência e aprovação da carga',
  lgpd: 'Confirmação do encarregado (LGPD)',
});
export const STATUS_LABELS = Object.freeze({ pending: 'Pendente', approved: 'Aprovada', rejected: 'Reprovada' });
export const MAX_REASON_LENGTH = 500;

/**
 * @param {{
 *   store: { insert(request: object): Promise<void>, get(id: string): Promise<object|null>, update(request: object, expectedVersion: number): Promise<void>,
 *            findPendingByLock(lockKey: string): Promise<object|null>, list(filter?: { status?: string, requestedBy?: string }): Promise<object[]> },
 *   managers: { find(costCenter: string): Promise<{ costCenter: string, userId: string }|null> },
 *   users: { isActive(userId: string): Promise<boolean>, loginOf(userId: string): Promise<string|null> },
 *   authorizer: object, audit: object, transaction?: Function, clock?: () => Date, newId?: () => string,
 * }} deps
 */
export function createApprovalService({
  store,
  managers,
  users,
  authorizer,
  audit,
  transaction = (work) => work(),
  clock = () => new Date(),
  newId = randomUUID,
}) {
  /** Executores por módulo: reexecutam o caso de uso aprovado. Registrados na composição (evita dependência circular). */
  const executors = new Map();
  /** Ganchos por módulo (b4): conferir antes de aprovar (ex.: conferência da carga completa) e efeito da reprovação. */
  const hooks = new Map();
  /** Pedidos sendo aplicados agora (o portão só aceita `approval` de um pedido que esta fila está executando). */
  const executing = new Set();

  /**
   * Etapa do gestor do centro de custo, ou da outra área quando não há gestor utilizável (A3: o RH; 1.1-A1, P-134: o DP
   * quando quem gerou foi o RH). `fallback`: tipo de etapa de reserva (padrão "hr").
   */
  async function managerStep(costCenter, requestedBy, fallback = 'hr', { requires = null, fallbackRequires = null } = {}) {
    const text = typeof costCenter === 'string' ? normalizeText(costCenter) : '';
    const found = text ? await managers.find(text) : null;
    if (found && found.userId !== requestedBy && (await users.isActive(found.userId))) {
      return {
        kind: 'manager',
        costCenter: text,
        approverUserId: found.userId,
        approverLogin: await users.loginOf(found.userId),
        label: `Gestor do centro de custo ${text}`,
        // 1.1-S1 (T-16): etapa de salário do gestor — exige o alcance de equipe (ou o total).
        ...(requires ? { requires: { ...requires } } : {}),
      };
    }

    const why = !found ? 'centro de custo sem gestor' : found.userId === requestedBy ? 'o gestor é quem gerou' : 'gestor inativo';
    return {
      kind: fallback,
      costCenter: text || null,
      label: `${STEP_LABELS[fallback] ?? fallback} (${why}${text ? `: ${text}` : ''})`,
      ...(fallbackRequires ? { requires: { ...fallbackRequires } } : {}),
    };
  }

  /** Etapas a partir da rota declarada pelo caso de uso; etapas iguais (ex.: dois "RH") viram uma só. */
  async function resolveSteps(routing, requestedBy) {
    const steps = [];
    for (const wanted of routing?.steps ?? []) {
      const step =
        wanted.kind === 'manager'
          ? await managerStep(wanted.costCenter, requestedBy, wanted.fallback, wanted)
          : {
              kind: wanted.kind,
              label: wanted.label ?? STEP_LABELS[wanted.kind] ?? wanted.kind,
              // 1.1-F8b (P-132): permissão a mais para decidir a etapa (ex.: "Salário × ver" na mudança de salário).
              ...(wanted.requires ? { requires: { ...wanted.requires } } : {}),
            };
      const sameAs = (other) =>
        other.kind === step.kind &&
        (step.kind !== 'manager' || other.approverUserId === step.approverUserId) &&
        JSON.stringify(other.requires ?? null) === JSON.stringify(step.requires ?? null);
      if (!steps.some(sameAs)) steps.push({ ...step, decision: null, decidedBy: null, decidedByLogin: null, decidedAt: null });
    }

    if (steps.length === 0) {
      steps.push({ kind: 'hr', label: STEP_LABELS.hr, decision: null, decidedBy: null, decidedByLogin: null, decidedAt: null });
    }

    return steps;
  }

  /** Tem a permissão do tipo de etapa (sem contar a permissão a mais)? Basta para VER o pedido. */
  async function isEligible(identity, step) {
    if (step.kind === 'manager') return step.approverUserId === identity.userId;
    const permission = STEP_PERMISSIONS[step.kind];
    return permission ? authorizer.can(identity, permission.module, permission.action) : false;
  }

  /** Esta identidade pode decidir esta etapa agora? (inclui a permissão a mais da etapa, P-132) */
  async function canDecideStep(identity, step) {
    if (step.decision !== null) return false;
    if (!(await isEligible(identity, step))) return false;
    if (!step.requires) return true;
    // 1.1-S1 (T-16): a permissão a mais pode ter alternativas (ex.: o gestor com o alcance de equipe OU o total).
    for (const permission of [step.requires, ...(step.requires.alternatives ?? [])]) {
      if (await authorizer.can(identity, permission.module, permission.action)) return true;
    }

    return false;
  }

  /** Avisos das etapas pendentes que a identidade veria decidir, mas não pode por falta da permissão a mais. */
  async function waitingNotes(identity, request) {
    if (request.status !== 'pending' || request.requestedBy === identity.userId) return [];
    const notes = [];
    for (const step of request.steps) {
      if (step.decision === null && step.requires && (await isEligible(identity, step)) && !(await canDecideStep(identity, step))) {
        notes.push(step.requires.waiting);
      }
    }

    return notes;
  }

  /** Etapas pendentes que a identidade pode decidir (nenhuma se foi ela quem gerou — D51). */
  async function decidableSteps(identity, request) {
    if (!identity?.userId || request.status !== 'pending' || request.requestedBy === identity.userId) return [];
    const result = [];
    for (const step of request.steps) {
      if (await canDecideStep(identity, step)) result.push(step);
    }

    return result;
  }

  const fromStored = (stored) => ({ ...stored, ...stored.payload, payload: undefined });
  const toStored = (request) => {
    const { before, after, replay, steps, result, ...rest } = request;
    return { ...rest, payload: { before, after, replay, steps, result: result ?? null } };
  };

  async function requireRequest(id) {
    const stored = typeof id === 'string' ? await store.get(id) : null;
    if (!stored) throw new NotFoundError();
    return fromStored(stored);
  }

  /** Quem pode ver o pedido: quem gerou, quem pode decidir agora e quem já decidiu. Os demais recebem "não encontrado". */
  async function canSee(identity, request) {
    if (request.requestedBy === identity.userId) return true;
    if (request.steps.some((step) => step.decidedBy === identity.userId)) return true;
    for (const step of request.steps) {
      // P-132: quem é da etapa sem a permissão a mais VÊ o pedido (com o aviso), mas não decide.
      if (await isEligible(identity, step)) {
        return true;
      }
    }

    return false;
  }

  const auditSummary = (request) => ({
    module: request.module,
    operation: request.operation,
    label: request.label,
    status: request.status,
    steps: request.steps.map(({ kind, label, decision, decidedByLogin }) => ({ kind, label, decision, decidedByLogin })),
    ...(request.reason ? { reason: request.reason } : {}),
  });

  return Object.freeze({
    /**
     * Executor de um módulo: `(request, approval) => Promise<any>` — reexecuta o caso de uso como quem gerou, passando
     * `approval` (o portão confere que o pedido está sendo executado por esta fila).
     */
    registerExecutor(module, execute, { beforeApprove, onReject } = {}) {
      executors.set(module, execute);
      hooks.set(module, { beforeApprove, onReject });
    },

    /** O portão só deixa passar `approval` de um pedido que esta fila está aplicando agora. */
    isExecuting: (requestId) => executing.has(requestId),

    /**
     * Grava o pedido (chamado pelo portão da fila). Uma pendência por registro (P-92).
     * @returns {Promise<string>} id do pedido
     */
    async submit(request) {
      const { proposal } = request;
      if (!proposal?.lockKey || !proposal.replay?.action || !executors.has(request.module)) {
        // Erro de programação: todo caso de uso que grava declara a proposta, e todo módulo tem executor.
        throw new TypeError(`Alteração sem proposta de aprovação (${request.module}/${request.operation}).`);
      }

      const lockKey = caseInsensitiveKey(proposal.lockKey);
      const pending = await store.findPendingByLock(lockKey);
      if (pending) throw new PendingChangeExistsError(pending.id);

      const record = {
        id: newId(),
        module: request.module,
        entityType: request.entityType,
        entityId: request.entityId ?? null,
        operation: request.operation,
        lockKey,
        pendingLock: lockKey,
        label: String(proposal.label).slice(0, 300),
        status: 'pending',
        requestedBy: request.actorUserId,
        requestedByLogin: request.actorLogin ?? (await users.loginOf(request.actorUserId)),
        requestedAt: clock().toISOString(),
        decidedAt: null,
        reason: null,
        correlationId: request.correlationId,
        version: 1,
        before: proposal.before ?? null,
        after: proposal.after ?? null,
        replay: proposal.replay,
        steps: await resolveSteps(proposal.routing, request.actorUserId),
        result: null,
      };

      await transaction(async () => {
        await store.insert(toStored(record)); // índice único em pending_lock: corrida entre dois envios → um só passa
        await audit.record({
          actorUserId: record.requestedBy,
          operation: 'create',
          entityType: 'approval-request',
          entityId: record.id,
          after: auditSummary(record),
          correlationId: record.correlationId,
          context: { gate: 'approval-queue', ...(record.requestedByLogin ? { actorLogin: record.requestedByLogin } : {}) },
        });
      });
      return record.id;
    },

    /** Pedidos pendentes que a identidade pode decidir ("Para eu decidir"). */
    async listForDecision(identity) {
      const result = [];
      for (const stored of await store.list({ status: 'pending' })) {
        const request = fromStored(stored);
        if ((await decidableSteps(identity, request)).length > 0) result.push(request);
      }

      return result;
    },

    /** Pedidos que a identidade gerou, em qualquer situação ("Minhas solicitações"). */
    async listMine(identity) {
      if (!identity?.userId) throw new AccessDeniedError();
      return (await store.list({ requestedBy: identity.userId })).map(fromStored);
    },

    /** Detalhe, com o que esta identidade pode fazer. Quem não tem relação com o pedido recebe "não encontrado". */
    async get(identity, id) {
      if (!identity?.userId) throw new AccessDeniedError();
      const request = await requireRequest(id);
      if (!(await canSee(identity, request))) throw new NotFoundError();
      return {
        request,
        canDecide: (await decidableSteps(identity, request)).length > 0,
        isRequester: request.requestedBy === identity.userId,
        waiting: await waitingNotes(identity, request),
      };
    },

    /** Pendência de um registro (para avisar na tela do registro). */
    async pendingFor(lockKey) {
      const stored = await store.findPendingByLock(caseInsensitiveKey(lockKey));
      return stored ? fromStored(stored) : null;
    },

    /**
     * Aprovar ou reprovar as etapas que esta identidade pode decidir. Reprovar exige motivo. Quando todas as etapas estão
     * aprovadas, a alteração é aplicada NA MESMA transação (se o caso de uso recusar, nada muda e o pedido segue pendente).
     * @param {{ decision: 'approve'|'reject', reason?: string, expectedVersion: number }} input
     */
    async decide(identity, id, { decision, reason, expectedVersion }, correlationId) {
      if (!identity?.userId) throw new AccessDeniedError();
      const request = await requireRequest(id);
      if (request.status !== 'pending') {
        throw new ValidationError('already-decided', 'Este pedido já foi decidido.');
      }

      // D51: quem gerou não aprova nem reprova o próprio pedido — 403, mesmo pela API, com o motivo (QA do F8b).
      if (request.requestedBy === identity.userId) throw new AccessDeniedError('Quem gerou o pedido não pode aprová-lo (D51).');
      const mine = await decidableSteps(identity, request);
      if (mine.length === 0) throw new AccessDeniedError();
      if (decision !== 'approve' && decision !== 'reject') {
        throw new ValidationError('invalid-decision', 'Decisão inválida (aprovar ou reprovar).', { field: 'decisao' });
      }

      if (request.version !== expectedVersion) {
        throw new ValidationError('stale-request', 'O pedido mudou desde que você abriu. Recarregue e decida de novo.', {
          field: 'versao',
        });
      }

      const text = typeof reason === 'string' ? String(normalizeText(reason)) : '';
      if (decision === 'reject' && text === '') {
        throw new ValidationError('reason-required', 'Informe o motivo da reprovação.', { field: 'motivo' });
      }

      if (text.length > MAX_REASON_LENGTH) {
        throw new ValidationError('too-long', `O motivo pode ter no máximo ${MAX_REASON_LENGTH} caracteres.`, { field: 'motivo' });
      }

      const now = clock().toISOString();
      const login = identity.login ?? (await users.loginOf(identity.userId));
      const decidedSteps = new Set(mine);
      const steps = request.steps.map((step) =>
        decidedSteps.has(step)
          ? {
              ...step,
              decision: decision === 'approve' ? 'approved' : 'rejected',
              decidedBy: identity.userId,
              decidedByLogin: login,
              decidedAt: now,
            }
          : step,
      );
      const allApproved = steps.every((step) => step.decision === 'approved');
      const status = decision === 'reject' ? 'rejected' : allApproved ? 'approved' : 'pending';
      const after = {
        ...request,
        steps,
        status,
        pendingLock: status === 'pending' ? request.lockKey : null,
        decidedAt: status === 'pending' ? null : now,
        reason: decision === 'reject' ? text : request.reason,
        version: request.version + 1,
      };

      return transaction(async () => {
        const hook = hooks.get(request.module) ?? {};
        // b4: aprovação que depende de um trabalho anterior (ex.: a conferência da carga) — recusada, nada muda.
        if (decision === 'approve' && hook.beforeApprove) await hook.beforeApprove(request, identity);
        if (status === 'rejected' && hook.onReject) await hook.onReject(request, identity);
        if (status === 'approved') {
          const approvedBy = [...new Set(steps.map((step) => step.decidedByLogin).filter(Boolean))].join(', ');
          executing.add(request.id);
          try {
            const result = await executors.get(request.module)(request, { requestId: request.id, approvedBy });
            after.result = { entityId: result?.id ?? result?.profile?.id ?? request.entityId ?? null };
          } finally {
            executing.delete(request.id);
          }
        }

        await store.update(toStored(after), request.version);
        await audit.record({
          actorUserId: identity.userId,
          operation: 'update',
          entityType: 'approval-request',
          entityId: request.id,
          before: auditSummary(request),
          after: auditSummary(after),
          correlationId,
          context: { gate: 'approval-queue', ...(login ? { actorLogin: login } : {}) },
        });
        return after;
      });
    },
  });
}
