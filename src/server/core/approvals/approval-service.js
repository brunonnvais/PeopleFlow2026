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
// 1.1-C4.1 (9.1; D40 provisório: esta fila é o adaptador da Central): etapas em SEQUÊNCIA (só a etapa atual é decidida);
// questionar (pergunta em texto a qualquer usuário ativo, sem tirar da fila); revisar (devolve ao solicitante: encerra e
// libera o registro); reprovar encerrando ou voltando a uma etapa anterior (aprovações desfeitas); "visto"; prazo da etapa.
// 1.1-C4 parte 3 (47; 6.9 A5; P3-Q1): a etapa do gestor de quem tem procuração vigente HOJE é decidida pelo procurador —
// conferido na hora (vale para os pedidos já abertos e acaba sozinho no fim do período). A etapa gravada continua do gestor.
import { randomUUID } from 'node:crypto';
import { AccessDeniedError, ConcurrencyError, NotFoundError, PendingChangeExistsError, ValidationError } from '../shared/errors.js';
import { caseInsensitiveKey, normalizeText } from '../shared/values.js';
import { dueDate, isOverdue, localDate } from './business-days.js';
import { SALARY_PERMISSION, SALARY_WAITING } from '../job-titles/job-title-definitions.js';

/** Permissão que decide cada tipo de etapa (o gestor decide pelo registro de gestores, sem permissão). */
export const STEP_PERMISSIONS = Object.freeze({
  hr: Object.freeze({ module: 'approvals-hr', action: 'approve' }),
  dp: Object.freeze({ module: 'approvals-dp', action: 'approve' }), // 1.1-A1 (T-11): o cadastro do RH é aprovado pelo DP
  access: Object.freeze({ module: 'approvals-access', action: 'approve' }),
  load: Object.freeze({ module: 'imports', action: 'approve' }),
  lgpd: Object.freeze({ module: 'lgpd', action: 'approve' }),
  // 1.1-C4.2 (45, passo 5; Q-C4-1): o "diretor" da emenda é o grupo Diretoria — quem tem "Aprovações (Diretoria) × aprovar"
  board: Object.freeze({ module: 'approvals-board', action: 'approve' }),
  // 1.1-F1 (AA-15): a lista "Aguardando" — outra pessoa com "Lista Aguardando × aprovar" (no seed, ADMIN e DIRETORIA)
  awaiting: Object.freeze({ module: 'awaiting-items', action: 'approve' }),
  // 1.2-esocial-custo (AA-18): "Aprovar e liberar" a competência e o de/para de rubricas — "Custo × aprovar" (no seed, o DP)
  cost: Object.freeze({ module: 'personnel-cost', action: 'approve' }),
});

export const STEP_LABELS = Object.freeze({
  hr: 'RH',
  dp: 'DP',
  access: 'Aprovação de acesso sensível',
  load: 'Conferência e aprovação da carga',
  lgpd: 'Confirmação do encarregado (LGPD)',
  board: 'Diretoria',
  awaiting: 'Aprovação da lista "Aguardando"',
  cost: 'Aprovação do custo de pessoal',
});
export const STATUS_LABELS = Object.freeze({
  pending: 'Pendente',
  approved: 'Aprovada',
  rejected: 'Reprovada',
  returned: 'Devolvida para revisão', // 1.1-C4.1 (9.1 "revisar")
});
export const MAX_REASON_LENGTH = 500;
/** 1.1-C4.1: pergunta e resposta em texto (Q-C4-3: sem anexo na 1.1). */
export const MAX_QUESTION_LENGTH = 1000;
/** Revisão da C4.1: limite de perguntas por pedido (o pedido guarda as perguntas no próprio registro). */
export const MAX_QUESTIONS = 20;
/** Índice da etapa atual (a primeira ainda sem decisão), ou -1. */
export const currentStepIndex = (request) => request.steps.findIndex((step) => step.decision === null);
/** 1.1-C4 parte 4: autor do escalonamento automático na trilha (37). */
export const ESCALATION_ACTOR = 'sistema-escalonamento';
export const ESCALATION_LOGIN = 'sistema (escalonamento)';
/** P3-Q5 (Bruno, 26/10; regra da F8b): etapa com salário e procurador sem "Salário × ver" → o RH decide. */
export const DELEGATE_SALARY_NOTICE = 'Esta etapa envolve salário e o procurador não tem permissão para ver salário; o RH decide.';
const ddmm = (ymd) => ymd.split('-').reverse().slice(0, 2).join('/');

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
  deadlineDays = async () => null, // 1.1-C4.1 (X-3): prazo da etapa em dias úteis (parâmetro); null = sem prazo
  // 1.1-C4 parte 3: procuração vigente do gestor num momento ({ id, delegateUserId, delegateLogin, endDate } ou null)
  delegations = { activeFor: async () => null },
  // P3-Q5: o pedido tem salário (além da etapa com a permissão a mais)? Ex.: cadastro de colaborador com salário.
  salaryInvolved = () => false,
  // 1.1-C4 parte 4 (9.1): a matriz de aprovadores troca as etapas padrão das partes com processo (ao criar o pedido)
  matrix = { resolve: async (routing) => routing },
  // 1.1-C4 parte 4 (P-78; ⚠️ 5): o "nível acima" de um usuário — o gestor do centro de custo em que ele está como colaborador
  hierarchy = { managerAbove: async () => null },
  // NSI-364: aviso por e-mail de pendência na Central (core/email/central-notice.js); null = sem aviso (sem envio de e-mail)
  notifier = null,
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
        fallback, // 1.1-C4 parte 3: a área de reserva, se o procurador for quem gerou ou estiver inativo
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

  /** Etapa sem decisão (1.1-C4.1: também sem "visto"). */
  const UNDECIDED = Object.freeze({
    decision: null,
    decidedBy: null,
    decidedByLogin: null,
    decidedAt: null,
    seenBy: null,
    seenByLogin: null,
    seenAt: null,
  });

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
      if (!steps.some(sameAs)) steps.push({ ...step, ...UNDECIDED });
    }

    if (steps.length === 0) steps.push({ kind: 'hr', label: STEP_LABELS.hr, ...UNDECIDED });

    return steps;
  }

  /**
   * 1.1-C4 parte 3: a etapa como vale AGORA. Etapa do gestor (sem decisão) com procuração vigente hoje → quem decide é o
   * procurador (P3-Q1). Etapa com salário e procurador sem "Salário × ver" → o RH (P3-Q5, regra da F8b). Procurador = quem
   * gerou (D51) ou inativo → a área de reserva da etapa, como "o gestor é quem gerou"/"gestor inativo" [ASSUNÇÃO FUNCIONAL
   * TEMPORÁRIA]. `delegation` diz de quem é a procuração (o gestor continua vendo o pedido, sem decidir).
   */
  async function effectiveStep(request, step, memo) {
    if (step.kind !== 'manager' || step.decision !== null) return step;
    if (!memo.has(step.approverUserId)) memo.set(step.approverUserId, await delegations.activeFor(step.approverUserId, clock()));
    const delegation = memo.get(step.approverUserId);
    if (!delegation) return step;
    const label = `${step.label} — procuração para ${delegation.delegateLogin} até ${ddmm(delegation.endDate)}`;
    const via = {
      managerUserId: step.approverUserId,
      managerLogin: step.approverLogin,
      delegationId: delegation.id,
      delegateLogin: delegation.delegateLogin,
      until: delegation.endDate,
    };
    const salary = Boolean(step.requires) || salaryInvolved(request);
    // o procurador não é gestor do centro de custo: o alcance de equipe não vale para ele, só o total (P3-Q5)
    const salaryRequirement = salary ? { requires: { ...SALARY_PERMISSION, waiting: SALARY_WAITING } } : {};
    const withoutApprover = ({ approverUserId: _id, approverLogin: _login, requires: _requires, ...rest }) => rest;
    const toArea = (kind, why, notice = null) => {
      return {
        ...withoutApprover(step),
        kind,
        label: `${STEP_LABELS[kind] ?? kind} (${label}: ${why})`,
        delegation: { ...via, ...(notice ? { notice } : {}) },
        ...salaryRequirement,
      };
    };
    if (delegation.delegateUserId === request.requestedBy) return toArea(step.fallback ?? 'hr', 'o procurador é quem gerou');
    if (!(await users.isActive(delegation.delegateUserId))) return toArea(step.fallback ?? 'hr', 'procurador inativo');
    if (salary && !(await authorizer.can({ userId: delegation.delegateUserId }, SALARY_PERMISSION.module, SALARY_PERMISSION.action))) {
      return toArea('hr', 'envolve salário', DELEGATE_SALARY_NOTICE);
    }

    return {
      ...step,
      approverUserId: delegation.delegateUserId,
      approverLogin: delegation.delegateLogin,
      label,
      delegation: via,
      ...salaryRequirement,
    };
  }

  /** O pedido com as etapas como valem agora — para conferir e mostrar, nunca para gravar. `memo`: uma consulta por gestor. */
  async function viewOf(request, memo = new Map()) {
    const steps = [];
    for (const step of request.steps) steps.push(await effectiveStep(request, step, memo));
    return { ...request, steps };
  }

  /**
   * 1.1-C4 parte 4 (9.1; P-78; ⚠️ 5 a 7): para onde sobe a etapa vencida. Gestor → o gestor do centro de custo em que ele está
   * como colaborador, subindo enquanto o de cima for quem gerou, já tiver decidido outra etapa (D51, E-Q6) ou estiver inativo;
   * sem ninguém → Diretoria. RH/DP → Diretoria. Diretoria e as etapas fixas (acesso, carga, LGPD, lista "Aguardando") não sobem (null).
   */
  async function escalationTarget(request, step) {
    // revisão: se a Diretoria já decidiu uma etapa deste pedido, outra etapa da Diretoria exigiria outra pessoa (E-Q6) e poderia
    // nunca ser decidida — a etapa não sobe (fica "Prazo vencido") ⚠️ 7
    const boardDecided = request.steps.some((item) => item.kind === 'board' && item.decision !== null);
    const board = boardDecided ? null : { kind: 'board' };
    if (step.kind === 'hr' || step.kind === 'dp') return board;
    if (step.kind !== 'manager') return null;
    // revisão (regra da F8b, como na procuração P3-Q5): etapa com salário só sobe para um gestor com "Salário × ver" (o alcance
    // de equipe não vale: a equipe não é dele); sem isso, vai à Diretoria ⚠️ 11
    const salary = Boolean(step.requires) || salaryInvolved(request);
    const deciders = new Set(request.steps.map((item) => item.decidedBy).filter(Boolean));
    const seen = new Set([step.approverUserId]);
    let current = step.approverUserId;
    for (let level = 0; level < 20; level += 1) {
      const above = await hierarchy.managerAbove(current);
      if (!above || seen.has(above.userId)) break;
      seen.add(above.userId);
      if (above.userId !== request.requestedBy && !deciders.has(above.userId) && (await users.isActive(above.userId))) {
        if (salary && !(await authorizer.can({ userId: above.userId }, SALARY_PERMISSION.module, SALARY_PERMISSION.action))) return board;
        return { kind: 'manager', userId: above.userId, costCenter: above.costCenter, salary };
      }

      current = above.userId;
    }

    return board;
  }

  /** A etapa saiu desta pessoa (gestor) ou da área dela (RH, DP) num escalonamento? Devolve o escalonamento, ou null. */
  async function lostByEscalation(identity, request, steps = request.steps) {
    for (const step of steps) {
      for (const item of step.escalations ?? []) {
        if (item.fromUserId && item.fromUserId === identity.userId) return item;
        // escalonamento gravado antes do QA da parte 4 não tem a área: sai do rótulo da etapa ("RH …", "DP …")
        const kind = item.fromKind ?? (/^RH\b/.test(item.from ?? '') ? 'hr' : /^DP\b/.test(item.from ?? '') ? 'dp' : null);
        const permission = !item.fromUserId && kind && kind !== 'manager' ? STEP_PERMISSIONS[kind] : null;
        if (permission && (await authorizer.can(identity, permission.module, permission.action))) return item;
      }
    }

    return null;
  }

  /** Avisos da etapa atual: o salário que vai ao RH (P3-Q5) e, para o gestor, que quem decide agora é o procurador. */
  async function noticesOf(identity, view) {
    const step = view.status === 'pending' ? view.steps[currentStepIndex(view)] : null;
    // QA da parte 4 (M7): quem tinha a etapa e a perdeu no escalonamento vê por quê (como o aviso da procuração)
    const lost = step ? await lostByEscalation(identity, view, [step]) : null;
    const escalated =
      lost && !(await canDecideStep(identity, step))
        ? [
            // escalonamento gravado antes do QA da parte 4 não tem o "para quem": sai do rótulo da etapa, sem o "(escalonado: …)"
            `Esta etapa foi escalonada por prazo vencido para ${lost.to ?? step.label.replace(/ \(escalonado: prazo vencido\)$/, '')} em ${ddmm(localDate(lost.at))}; você acompanha sem decidir.`,
          ]
        : [];
    if (!step?.delegation) return escalated;
    const notices = [...escalated, ...(step.delegation.notice ? [step.delegation.notice] : [])];
    if (step.delegation.managerUserId === identity.userId) {
      const { delegateLogin, until } = step.delegation;
      notices.push(
        step.kind === 'manager'
          ? `Você deu procuração a ${delegateLogin} até ${ddmm(until)}: durante o período, quem decide esta etapa é ${delegateLogin}.`
          : `Você deu procuração a ${delegateLogin} até ${ddmm(until)}: durante o período, não é você quem decide esta etapa.`,
      );
    }

    return notices;
  }

  /** Tem a permissão do tipo de etapa (sem contar a permissão a mais)? Basta para VER o pedido. */
  async function isEligible(identity, step) {
    if (step.kind === 'manager') return step.approverUserId === identity.userId;
    const permission = STEP_PERMISSIONS[step.kind];
    return permission ? authorizer.can(identity, permission.module, permission.action) : false;
  }

  /**
   * P-169 (AL-1; Bruno, 26/11): a quem se pergunta. Só quem participa do pedido — quem pediu, quem decidiu uma etapa, quem
   * perguntou ou foi perguntado — ou quem pode decidir ALGUMA etapa dele (com a permissão a mais da etapa, P-132). Quem não
   * veria o pedido não recebe pergunta. A lista da tela e o servidor usam a mesma regra.
   */
  async function canBeAsked(userId, request) {
    if (request.requestedBy === userId) return true;
    if (request.steps.some((step) => step.decidedBy === userId)) return true;
    if ((request.questions ?? []).some((question) => question.askedBy === userId || question.toUserId === userId)) return true;
    const identity = { userId };
    for (const step of request.steps) {
      if (await canDecideStep(identity, { ...step, decision: null })) return true;
    }

    return false;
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
  /** QA da C4.1: quem decide uma etapa seguinte (ainda não chegou) — "Esta etapa ainda não chegou: aguarda <etapa atual>." */
  /** E-Q6 (Bruno, 22/10): cada etapa de um mesmo pedido exige uma pessoa diferente (toda a Central). */
  const decidedAnotherStep = (identity, request) =>
    request.steps.some((step) => step.decision !== null && step.decidedBy === identity.userId);

  /** Por que esta identidade não decide agora: já decidiu outra etapa (E-Q6) ou a etapa dela ainda não chegou. */
  async function denialMessage(identity, request) {
    if (decidedAnotherStep(identity, request)) {
      for (const step of request.steps) {
        if (step.decision === null && (await canDecideStep(identity, step))) return 'Você já decidiu outra etapa deste pedido.';
      }
    }

    return notYetMessage(identity, request);
  }

  async function notYetMessage(identity, request) {
    const index = currentStepIndex(request);
    if (index < 0 || (await canDecideStep(identity, request.steps[index]))) return null;
    for (const step of request.steps.slice(index + 1)) {
      if (step.decision === null && (await canDecideStep(identity, step))) {
        return `Esta etapa ainda não chegou: aguarda ${request.steps[index].label}.`;
      }
    }

    return null;
  }

  async function waitingNotes(identity, request) {
    if (request.status !== 'pending' || request.requestedBy === identity.userId) return [];
    const notYet = await denialMessage(identity, request);
    if (notYet) return [notYet];
    const step = request.steps[currentStepIndex(request)];
    if (step && step.requires && (await isEligible(identity, step)) && !(await canDecideStep(identity, step)))
      return [step.requires.waiting];
    return [];
  }

  /** Etapas pendentes que a identidade pode decidir (nenhuma se foi ela quem gerou — D51). */
  async function decidableSteps(identity, request) {
    if (!identity?.userId || request.status !== 'pending' || request.requestedBy === identity.userId) return [];
    if (decidedAnotherStep(identity, request)) return []; // E-Q6: quem decidiu uma etapa não decide outra do mesmo pedido
    // 1.1-C4.1 ("avanço de etapa", 9.1): só a etapa atual; as seguintes esperam a anterior.
    const step = request.steps[currentStepIndex(request)];
    return step && (await canDecideStep(identity, step)) ? [step] : [];
  }

  const fromStored = (stored) => {
    const request = { ...stored, ...stored.payload, payload: undefined };
    // 1.1-C4.1: pedidos de antes não têm perguntas, eventos nem o início da etapa atual (vale a última decisão ou o pedido).
    const lastDecision =
      request.steps
        .map((step) => step.decidedAt)
        .filter(Boolean)
        .sort()
        .at(-1) ?? null;
    return { questions: [], events: [], ...request, currentSince: request.currentSince ?? lastDecision ?? request.requestedAt };
  };
  const toStored = (request) => {
    const { before, after, replay, steps, result, questions, events, currentSince, ...rest } = request;
    return {
      ...rest,
      payload: { before, after, replay, steps, result: result ?? null, questions: questions ?? [], events: events ?? [], currentSince },
    };
  };

  /** 1.1-C4.1 (X-3): prazo da etapa atual — último dia útil e se venceu (null sem prazo ou fora de "pendente"). */
  async function deadlineOf(request, days) {
    if (request.status !== 'pending') return null;
    if (days === undefined) days = await deadlineDays(); // a lista lê o parâmetro uma vez e passa
    if (!days) return null;
    return { days, due: dueDate(request.currentSince, days), overdue: isOverdue(request.currentSince, days, clock()) };
  }

  /** Trilha de uma ação do pedido (pergunta, resposta, devolução, visto…), com o resumo de antes e depois. */
  const recordAction = (identity, login, before, after, correlationId, action) =>
    audit.record({
      actorUserId: identity.userId,
      operation: 'update',
      entityType: 'approval-request',
      entityId: before.id,
      before: auditSummary(before),
      after: { ...auditSummary(after), action },
      correlationId,
      context: { gate: 'approval-queue', action, ...(login ? { actorLogin: login } : {}) },
    });

  async function requireRequest(id) {
    const stored = typeof id === 'string' ? await store.get(id) : null;
    if (!stored) throw new NotFoundError();
    return fromStored(stored);
  }

  /** Quem pode ver o pedido: quem gerou, quem pode decidir agora e quem já decidiu. Os demais recebem "não encontrado". */
  async function canSee(identity, request) {
    if (request.requestedBy === identity.userId) return true;
    if (request.steps.some((step) => step.decidedBy === identity.userId)) return true;
    if ((request.questions ?? []).some((question) => question.toUserId === identity.userId)) return true; // 1.1-C4.1
    // 1.1-C4 parte 3: o gestor que deu procuração continua vendo os pedidos da etapa dele (não decide)
    if (request.steps.some((step) => step.delegation?.managerUserId === identity.userId)) return true;
    // 1.1-C4 parte 4 (revisão; QA M2): quem perdeu a etapa no escalonamento — o gestor ou a área (RH, DP) — continua vendo
    if (await lostByEscalation(identity, request)) return true;
    for (const step of request.steps) {
      // P-132: quem é da etapa sem a permissão a mais VÊ o pedido (com o aviso), mas não decide.
      if (await isEligible(identity, step)) {
        return true;
      }
    }

    // QA da parte 3 (F3): quem o módulo diz que acompanha o pedido só para leitura (ex.: o dono do formulário da emenda que o
    // procurador enviou) — vê, sem decidir nem perguntar
    const canView = hooks.get(request.module)?.canView;
    return canView ? (await canView(request, identity)) === true : false;
  }

  /** Texto livre de pergunta/resposta/motivo: obrigatório e com limite. */
  function cleanText(text, field, emptyMessage, max) {
    const value = typeof text === 'string' ? String(normalizeText(text)) : '';
    if (value === '') throw new ValidationError('text-required', emptyMessage, { field });
    if (value.length > max) throw new ValidationError('too-long', `O texto pode ter no máximo ${max} caracteres.`, { field });
    return value;
  }

  /**
   * Pedido pendente, que esta identidade vê, na versão aberta por ela (D51: quem gerou não age, salvo responder).
   * Devolve o gravado (`request`, para gravar) e como vale agora (`view`, para conferir — procuração).
   */
  async function requireForAction(identity, id, expectedVersion, { allowRequester = false } = {}) {
    if (!identity?.userId) throw new AccessDeniedError();
    const request = await requireRequest(id);
    const view = await viewOf(request);
    if (!(await canSee(identity, view))) throw new NotFoundError();
    if (request.status !== 'pending') throw new ValidationError('already-decided', 'Este pedido já foi decidido.');
    if (!allowRequester && request.requestedBy === identity.userId)
      throw new AccessDeniedError('Quem gerou o pedido não pode aprová-lo (D51).');
    if (request.version !== expectedVersion) {
      throw new ValidationError('stale-request', 'O pedido mudou desde que você abriu. Recarregue e decida de novo.', { field: 'versao' });
    }

    return { request, view };
  }

  /**
   * NSI-364: avisa por e-mail quem pode decidir a etapa atual — as mesmas pessoas que a veem em "Para eu decidir" (o procurador
   * no lugar do gestor; nunca quem gerou, D51, nem quem já decidiu outra etapa, E-Q6). Chamado DEPOIS da gravação confirmada:
   * uma falha aqui não desfaz a decisão (vai para o log pelo notificador).
   */
  async function notifyCurrentStep(request) {
    if (!notifier || request.status !== 'pending') return;
    try {
      const view = await viewOf(request);
      const step = view.steps[currentStepIndex(view)];
      if (!step) return;
      const recipients = [];
      for (const user of await users.listActive()) {
        if ((await decidableSteps({ userId: user.userId }, view)).length > 0) recipients.push(user.login);
      }

      // só o tipo da etapa (o rótulo completo pode ter centro de custo ou o login do procurador)
      await notifier.stepPending({ recipients, stepLabel: STEP_LABELS[step.kind] ?? 'Gestor do centro de custo' });
    } catch (error) {
      notifier.reportError?.(error);
    }
  }

  /** Grava a ação no pedido e na trilha (mesma transação). */
  async function save(identity, login, before, after, correlationId, action) {
    await transaction(async () => {
      await store.update(toStored(after), before.version);
      await recordAction(identity, login, before, after, correlationId, action);
    });
    return after;
  }

  const auditSummary = (request) => ({
    module: request.module,
    operation: request.operation,
    label: request.label,
    status: request.status,
    steps: request.steps.map(({ kind, label, decision, decidedByLogin, decidedAs }) => ({
      kind,
      label: decidedAs?.label ?? label,
      decision,
      decidedByLogin,
      // 1.1-C4 parte 3 (P-7): decidida pelo procurador — de quem é a procuração
      ...(decidedAs?.delegation ? { onBehalfOf: decidedAs.delegation.managerLogin } : {}),
    })),
    ...(request.reason ? { reason: request.reason } : {}),
    ...((request.questions ?? []).length > 0 ? { questions: request.questions.length } : {}),
  });

  return Object.freeze({
    /**
     * Executor de um módulo: `(request, approval) => Promise<any>` — reexecuta o caso de uso como quem gerou, passando
     * `approval` (o portão confere que o pedido está sendo executado por esta fila).
     */
    registerExecutor(module, execute, { beforeApprove, onReject, canView } = {}) {
      executors.set(module, execute);
      hooks.set(module, { beforeApprove, onReject, canView });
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
        steps: await resolveSteps(await matrix.resolve(proposal.routing), request.actorUserId), // 1.1-C4 parte 4
        result: null,
        questions: [],
        events: [],
      };
      record.currentSince = record.requestedAt;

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
      await notifyCurrentStep(record); // NSI-364
      return record.id;
    },

    /** Pedidos pendentes que a identidade pode decidir ("Para eu decidir"). */
    async listForDecision(identity) {
      const result = [];
      const memo = new Map();
      for (const stored of await store.list({ status: 'pending' })) {
        const request = await viewOf(fromStored(stored), memo); // 1.1-C4 parte 3: o procurador vê as do gestor
        if ((await decidableSteps(identity, request)).length > 0) result.push(request);
      }

      return result;
    },

    /** 1.1-C4.1 (revisão): pedidos pendentes com pergunta sem resposta para esta identidade ("Perguntas para mim"). */
    async listQuestionsFor(identity) {
      if (!identity?.userId) throw new AccessDeniedError();
      const memo = new Map();
      const asked = (await store.list({ status: 'pending' }))
        .map(fromStored)
        .filter((request) => request.questions.some((question) => question.toUserId === identity.userId && question.answer === null));
      const result = [];
      for (const request of asked) result.push(await viewOf(request, memo));
      return result;
    },

    /** Lê o prazo uma vez (para as listas). */
    deadlineDays,

    /** Pedidos que a identidade gerou, em qualquer situação ("Minhas solicitações"). */
    async listMine(identity) {
      if (!identity?.userId) throw new AccessDeniedError();
      const memo = new Map();
      const result = [];
      for (const stored of await store.list({ requestedBy: identity.userId })) result.push(await viewOf(fromStored(stored), memo));
      return result;
    },

    /** Detalhe, com o que esta identidade pode fazer. Quem não tem relação com o pedido recebe "não encontrado". */
    async get(identity, id, { markSeen = false, correlationId = null } = {}) {
      if (!identity?.userId) throw new AccessDeniedError();
      let request = await requireRequest(id);
      let view = await viewOf(request);
      if (!(await canSee(identity, view))) throw new NotFoundError();
      const canDecide = (await decidableSteps(identity, view)).length > 0;
      const index = currentStepIndex(request);
      // 1.1-C4.1 ("visto", 9.1): quem pode decidir a etapa atual abriu o pedido. Não muda a versão (quem já está com o
      // pedido aberto continua podendo decidir); a trilha registra.
      if (markSeen && canDecide && !request.steps[index].seenAt) {
        const login = identity.login ?? (await users.loginOf(identity.userId));
        const seen = {
          ...request,
          steps: request.steps.map((step, position) =>
            position === index ? { ...step, seenBy: identity.userId, seenByLogin: login, seenAt: clock().toISOString() } : step,
          ),
        };
        try {
          await transaction(async () => {
            await store.update(toStored(seen), request.version);
            await recordAction(identity, login, request, seen, correlationId ?? `visto-${request.id}`, 'seen');
          });
          request = seen;
        } catch (error) {
          // outra pessoa mexeu no pedido ao mesmo tempo: mostra o que está gravado; o "visto" fica para a próxima abertura
          if (!(error instanceof ConcurrencyError)) throw error;
          request = await requireRequest(id);
        }

        view = await viewOf(request);
      }

      return {
        request: view,
        canDecide,
        isRequester: request.requestedBy === identity.userId,
        waiting: await waitingNotes(identity, view),
        notices: await noticesOf(identity, view), // 1.1-C4 parte 3; parte 4 (QA M7)
        currentStep: index,
        // etapas anteriores já aprovadas, para onde quem decide pode voltar ao reprovar (C4.1-4)
        backOptions: canDecide
          ? request.steps.flatMap((step, position) => (position < index && step.decision === 'approved' ? [position] : []))
          : [],
        deadline: await deadlineOf(request),
        // 1.1-C4.1: perguntar = quem pode decidir a etapa atual; responder = quem foi perguntado (pergunta sem resposta)
        canAsk: canDecide,
        canAnswer:
          request.status === 'pending'
            ? request.questions
                .filter((question) => question.toUserId === identity.userId && question.answer === null)
                .map((question) => question.id)
            : [],
      };
    },

    /**
     * 1.1-C4.1: para quem perguntar (só para quem pode perguntar). P-169: usuários ativos, menos quem pergunta, que participam
     * do pedido ou podem decidir alguma etapa dele.
     */
    async askCandidates(identity, id) {
      if (!identity?.userId) throw new AccessDeniedError();
      const request = await viewOf(await requireRequest(id));
      if (!(await canSee(identity, request))) throw new NotFoundError();
      if ((await decidableSteps(identity, request)).length === 0) throw new AccessDeniedError();
      const candidates = [];
      for (const user of await users.listActive()) {
        if (user.userId !== identity.userId && (await canBeAsked(user.userId, request))) candidates.push(user);
      }

      return candidates;
    },

    /** 1.1-C4.1 (X-3): prazo da etapa atual de um pedido (para a lista). */
    deadlineOf,

    /**
     * 1.1-C4 parte 4 (9.1: "escalonamento ao nível acima quando vencido"; P-78; ⚠️ 5 a 8): a etapa atual com prazo vencido sobe
     * um nível e passa para quem está acima (⚠️ 6: transfere — o anterior deixa de decidir); o prazo recomeça e, vencendo de
     * novo, sobe de novo (⚠️ 8). Rodada automática (index.js); `force` só nas Ferramentas de teste (considera vencido).
     * Um pedido com erro não para a rodada (fica em `failed`; o index.js registra no log).
     * @returns {Promise<{ escalated: number, failed: number }>}
     */
    async escalateOverdue({ force = false } = {}) {
      const days = await deadlineDays();
      if (!days && !force) return { escalated: 0, failed: 0 };
      let escalated = 0;
      let failed = 0;
      for (const stored of await store.list({ status: 'pending' })) {
        try {
          const request = fromStored(stored);
          if (!force && !isOverdue(request.currentSince, days, clock())) continue;
          const index = currentStepIndex(request);
          const step = index >= 0 ? request.steps[index] : null;
          const target = step ? await escalationTarget(request, step) : null;
          if (!target) continue;
          const now = clock().toISOString();
          const from = step.label;
          const withoutApprover = ({ approverUserId: _id, approverLogin: _login, fallback: _fallback, ...kept }) => kept;
          const rest = withoutApprover({ ...step, ...UNDECIDED });
          const moved =
            target.kind === 'manager'
              ? {
                  ...rest,
                  kind: 'manager',
                  approverUserId: target.userId,
                  approverLogin: await users.loginOf(target.userId),
                  fallback: step.fallback,
                  label: `Gestor do centro de custo ${target.costCenter} (escalonado: prazo vencido)`,
                  // o gestor acima não é gestor da equipe do pedido: com salário, vale só o alcance total
                  ...(target.salary ? { requires: { ...SALARY_PERMISSION, waiting: SALARY_WAITING } } : {}),
                }
              : { ...rest, kind: 'board', label: `${STEP_LABELS.board} (escalonado: prazo vencido)` };
          // revisão: quem perdeu a etapa continua vendo o pedido (só não decide)
          moved.escalations = [
            ...(step.escalations ?? []),
            // QA da parte 4 (M2): de quem saiu — a pessoa (gestor) ou a área (RH, DP) —, que continua vendo o pedido
            {
              from,
              fromUserId: step.kind === 'manager' ? (step.approverUserId ?? null) : null,
              fromKind: step.kind,
              // para quem foi, sem o "(escalonado: …)" do rótulo (o aviso de quem perdeu a etapa o mostra)
              to: target.kind === 'manager' ? `o Gestor do centro de custo ${target.costCenter}` : 'a Diretoria',
              at: now,
            },
          ];
          const after = {
            ...request,
            steps: request.steps.map((item, position) => (position === index ? moved : item)),
            version: request.version + 1,
            currentSince: now, // o prazo recomeça
            events: [
              ...request.events,
              { type: 'escalate', by: null, byLogin: ESCALATION_LOGIN, at: now, step: index, from, to: moved.label },
            ],
          };
          try {
            await transaction(async () => {
              await store.update(toStored(after), request.version);
              await audit.record({
                actorUserId: ESCALATION_ACTOR,
                operation: 'update',
                entityType: 'approval-request',
                entityId: request.id,
                before: auditSummary(request),
                after: { ...auditSummary(after), action: 'escalate' },
                correlationId: `escalonamento-${request.id}-${request.version}`,
                context: { gate: 'approval-queue', action: 'escalate', actorLogin: ESCALATION_LOGIN },
              });
            });
            escalated += 1;
            await notifyCurrentStep(after); // NSI-364: quem recebeu a etapa escalonada
          } catch (error) {
            // alguém decidiu o pedido no mesmo instante: fica para a próxima rodada (se ainda estiver vencido)
            if (!(error instanceof ConcurrencyError)) throw error;
          }
        } catch (error) {
          if (!(error instanceof ConcurrencyError)) failed += 1; // revisão: um pedido com erro não para a rodada
        }
      }

      return { escalated, failed };
    },

    /**
     * 1.1-C4.1 (9.1 "questionar"; Q-C4-3): quem pode decidir a etapa atual pergunta, em texto, a qualquer usuário ativo, sem
     * tirar o item da fila. A pessoa perguntada passa a ver o pedido e responde. Não muda as etapas nem o prazo.
     */
    async ask(identity, id, { toUserId, text, expectedVersion }, correlationId) {
      const { request, view } = await requireForAction(identity, id, expectedVersion, { allowRequester: true });
      if (request.requestedBy === identity.userId)
        throw new AccessDeniedError('Quem gerou o pedido não pergunta nele: outra pessoa decide (D51).');
      if ((await decidableSteps(identity, view)).length === 0) {
        throw new AccessDeniedError((await denialMessage(identity, view)) ?? undefined);
      }

      if (request.questions.length >= MAX_QUESTIONS) {
        throw new ValidationError('too-many-questions', `Este pedido já tem ${MAX_QUESTIONS} perguntas. Decida ou devolva para revisão.`, {
          field: 'texto',
        });
      }

      const question = cleanText(text, 'texto', 'Escreva a pergunta.', MAX_QUESTION_LENGTH);
      const toLogin = typeof toUserId === 'string' ? await users.loginOf(toUserId) : null;
      if (typeof toUserId !== 'string' || toUserId === identity.userId || !toLogin || !(await users.isActive(toUserId))) {
        throw new ValidationError('invalid-recipient', 'Escolha para quem é a pergunta (um usuário ativo, que não seja você).', {
          field: 'para',
        });
      }

      // P-169: só quem participa do pedido ou pode decidir alguma etapa dele (a mesma regra da lista da tela)
      if (!(await canBeAsked(toUserId, view))) {
        throw new ValidationError(
          'recipient-outside-request',
          'Essa pessoa não participa deste pedido nem decide nenhuma etapa dele. Escolha alguém da lista.',
          { field: 'para' },
        );
      }

      const login = identity.login ?? (await users.loginOf(identity.userId));
      const now = clock().toISOString();
      const after = {
        ...request,
        version: request.version + 1,
        questions: [
          ...request.questions,
          {
            id: newId(),
            askedBy: identity.userId,
            askedByLogin: login,
            toUserId,
            toLogin,
            text: question,
            askedAt: now,
            answer: null,
            answeredAt: null,
          },
        ],
      };
      const saved = await save(identity, login, request, after, correlationId, 'question');
      if (notifier) await notifier.questionAsked({ recipient: toLogin }); // NSI-364 (nunca lança)
      return saved;
    },

    /** 1.1-C4.1: quem foi perguntado responde (uma vez), em texto; o pedido continua na fila. */
    async answer(identity, id, questionId, { text, expectedVersion }, correlationId) {
      const { request } = await requireForAction(identity, id, expectedVersion, { allowRequester: true });
      const question = request.questions.find((item) => item.id === questionId);
      if (!question || question.toUserId !== identity.userId) throw new AccessDeniedError();
      if (question.answer !== null) throw new ValidationError('already-answered', 'Esta pergunta já foi respondida.');
      const answer = cleanText(text, 'texto', 'Escreva a resposta.', MAX_QUESTION_LENGTH);
      const login = identity.login ?? (await users.loginOf(identity.userId));
      const after = {
        ...request,
        version: request.version + 1,
        questions: request.questions.map((item) =>
          item.id === questionId ? { ...item, answer, answeredAt: clock().toISOString() } : item,
        ),
      };
      return save(identity, login, request, after, correlationId, 'answer');
    },

    /** Pendência de um registro (para avisar na tela do registro). */
    /** Pedidos pendentes de um módulo (1.1-C4.2, E-Q5: as campanhas da emenda ainda em aprovação). */
    /**
     * 1.2-esocial-custo: o caso de uso encerra um pedido pendente que deixou de valer (ex.: a competência foi importada de novo).
     * Fica "reprovado", com o motivo e um evento "cancelado" (quem causou o cancelamento), e na trilha (37). Sem permissão
     * de etapa: quem chama é o caso de uso, que já conferiu a sua permissão.
     * @param {string} id
     * @param {{ actorUserId: string, actorLogin?: string|null, reason: string, correlationId: string }} input
     */
    async cancelPending(id, { actorUserId, actorLogin = null, reason, correlationId }) {
      const request = await requireRequest(id);
      if (request.status !== 'pending') return null;
      const now = clock().toISOString();
      const text = String(normalizeText(reason)).slice(0, MAX_REASON_LENGTH);
      const after = {
        ...request,
        status: 'rejected',
        pendingLock: null,
        decidedAt: now,
        reason: text,
        version: request.version + 1,
        events: [...request.events, { type: 'cancelled', by: actorUserId, byLogin: actorLogin, at: now, reason: text }],
      };
      return transaction(async () => {
        await store.update(toStored(after), request.version);
        await audit.record({
          actorUserId,
          operation: 'update',
          entityType: 'approval-request',
          entityId: request.id,
          before: auditSummary(request),
          after: auditSummary(after),
          correlationId,
          context: { gate: 'approval-queue', cancelled: true, ...(actorLogin ? { actorLogin } : {}) },
        });
        return after;
      });
    },

    async pendingOfModule(module) {
      return (await store.list({ status: 'pending' })).map(fromStored).filter((request) => request.module === module);
    },

    async pendingFor(lockKey) {
      const stored = await store.findPendingByLock(caseInsensitiveKey(lockKey));
      return stored ? viewOf(fromStored(stored)) : null; // 1.1-C4 parte 3: a etapa atual como vale agora (procuração)
    },

    /**
     * Decidir a etapa atual. Aprovar: a próxima etapa vira a atual; aprovada a última, a alteração é aplicada NA MESMA
     * transação (se o caso de uso recusar, nada muda e o pedido segue pendente). Reprovar (motivo obrigatório): encerra, ou
     * — com `backToStep` (1.1-C4.1) — volta a uma etapa anterior já aprovada, desfazendo as aprovações dali em diante.
     * Revisar ('return', 1.1-C4.1): devolve ao solicitante (motivo obrigatório); o pedido encerra e o registro fica livre.
     * @param {{ decision: 'approve'|'reject'|'return', reason?: string, expectedVersion: number, backToStep?: number }} input
     */
    async decide(identity, id, { decision, reason, expectedVersion, backToStep = null }, correlationId) {
      if (!identity?.userId) throw new AccessDeniedError();
      const request = await requireRequest(id);
      if (request.status !== 'pending') {
        throw new ValidationError('already-decided', 'Este pedido já foi decidido.');
      }

      // D51: quem gerou não aprova nem reprova o próprio pedido — 403, mesmo pela API, com o motivo (QA do F8b).
      if (request.requestedBy === identity.userId) throw new AccessDeniedError('Quem gerou o pedido não pode aprová-lo (D51).');
      const view = await viewOf(request); // 1.1-C4 parte 3: a procuração é conferida na hora de decidir (P3-Q1)
      const mine = await decidableSteps(identity, view);
      if (mine.length === 0) throw new AccessDeniedError((await denialMessage(identity, view)) ?? undefined);
      if (!['approve', 'reject', 'return'].includes(decision)) {
        throw new ValidationError('invalid-decision', 'Decisão inválida (aprovar, reprovar ou revisar).', { field: 'decisao' });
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

      if (decision === 'return' && text === '') {
        throw new ValidationError('reason-required', 'Informe o motivo da devolução para revisão.', { field: 'motivo' });
      }

      const index = currentStepIndex(request);
      const goingBack = decision === 'reject' && backToStep !== null && backToStep !== undefined;
      if (
        goingBack &&
        (!Number.isInteger(backToStep) || backToStep < 0 || backToStep >= index || request.steps[backToStep].decision !== 'approved')
      ) {
        throw new ValidationError('invalid-step', 'Escolha uma etapa anterior já aprovada (ou encerre o pedido).', { field: 'voltarPara' });
      }

      if (text.length > MAX_REASON_LENGTH) {
        throw new ValidationError('too-long', `O motivo pode ter no máximo ${MAX_REASON_LENGTH} caracteres.`, { field: 'motivo' });
      }

      const now = clock().toISOString();
      const login = identity.login ?? (await users.loginOf(identity.userId));
      const acting = view.steps[index]; // a etapa atual como vale agora (só ela é decidida)
      const decided = {
        decidedBy: identity.userId,
        decidedByLogin: login,
        decidedAt: now,
        // 1.1-C4 parte 3 (P-7): decidida pelo procurador, ou pela área por causa da procuração — fica no pedido
        ...(acting.delegation ? { decidedAs: { label: acting.label, delegation: acting.delegation } } : {}),
      };
      const undecided = ({ decidedAs: _decidedAs, ...step }) => ({ ...step, ...UNDECIDED });
      // revisão: a etapa do gestor que virou área (procurador = quem gerou ou inativo) e a etapa seguinte da MESMA área são
      // decididas juntas, como "etapas iguais viram uma só" na criação do pedido (sem procuração, bastaria uma pessoa)
      const next = view.steps[index + 1];
      const absorbs =
        (Boolean(acting.delegation) || (acting.escalations ?? []).length > 0) && // revisão da parte 4: também a escalonada
        acting.kind !== 'manager' &&
        next?.decision === null &&
        next.kind === acting.kind &&
        JSON.stringify(next.requires ?? null) === JSON.stringify(acting.requires ?? null);
      const verdict = decision === 'approve' ? 'approved' : decision === 'return' ? 'returned' : 'rejected';
      const steps = goingBack
        ? // volta à etapa escolhida: as aprovações dali em diante são desfeitas (a etapa volta a ser a atual)
          request.steps.map((step, position) => (position >= backToStep ? undecided(step) : step))
        : request.steps.map((step, position) =>
            position === index
              ? { ...step, decision: verdict, ...decided }
              : position === index + 1 && absorbs && decision === 'approve'
                ? { ...step, decision: verdict, decidedBy: identity.userId, decidedByLogin: login, decidedAt: now }
                : step,
          );
      const allApproved = steps.every((step) => step.decision === 'approved');
      const status = goingBack
        ? 'pending'
        : decision === 'reject'
          ? 'rejected'
          : decision === 'return'
            ? 'returned'
            : allApproved
              ? 'approved'
              : 'pending';
      const event = {
        type: goingBack ? 'back-to-step' : decision,
        by: identity.userId,
        byLogin: login,
        at: now,
        step: index,
        ...(goingBack ? { toStep: backToStep } : {}),
        ...(text ? { reason: text } : {}),
      };
      const after = {
        ...request,
        steps,
        status,
        pendingLock: status === 'pending' ? request.lockKey : null,
        decidedAt: status === 'pending' ? null : now,
        // a volta de etapa não encerra: o motivo fica no evento (o pedido aprovado depois não mostra "motivo da reprovação")
        reason: !goingBack && (decision === 'reject' || decision === 'return') ? text : request.reason,
        version: request.version + 1,
        events: [...request.events, event],
        currentSince: status === 'pending' ? now : request.currentSince, // a etapa atual mudou: o prazo recomeça
      };

      const saved = await transaction(async () => {
        const hook = hooks.get(request.module) ?? {};
        // b4: aprovação que depende de um trabalho anterior (ex.: a conferência da carga) — recusada, nada muda.
        if (decision === 'approve' && hook.beforeApprove) await hook.beforeApprove(request, identity);
        // Revisar (devolvido) tem, para o caso de uso, o mesmo efeito da reprovação (ex.: a carga pode ser enviada de novo).
        if ((status === 'rejected' || status === 'returned') && hook.onReject) await hook.onReject(after, identity); // o pedido já decidido (com o motivo)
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
      // NSI-364: etapa seguinte (ou a etapa para onde voltou) ficou pendente — avisa quem decide agora
      if (saved.status === 'pending') await notifyCurrentStep(saved);
      return saved;
    },
  });
}
