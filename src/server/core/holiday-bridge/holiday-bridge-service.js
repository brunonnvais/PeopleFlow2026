// 1.1-C4.2 (45; 6.4) — Emenda de feriados: campanha do RH (pela fila, E-Q1), um formulário por gestor do escopo (E9/P-78;
// sem gestor → RH, E-Q2), envio do gestor seguindo RH → Diretoria na Central provisória (o envio vale como a etapa do gestor,
// 9.1), revisar/reprovar devolve o formulário (E-Q3), andamento por gestor e o resumo só com totais (E-Q4). Regras no
// servidor; dados fictícios nos testes.
import { randomUUID } from 'node:crypto';
import { applyChange } from '../shared/apply-change.js';
import { AccessDeniedError, NotFoundError, ValidationError } from '../shared/errors.js';
import { caseInsensitiveKey, normalizeText } from '../shared/values.js';
import { formatIsoDate, presentEffect, weekdayOf } from '../hr-registers/hr-register-definitions.js';
import { isBusinessDay, suggestBridgeDate, today } from './bridge-dates.js';

export const CAMPAIGN_MODULE = 'holiday-bridge';
export const FORM_MODULE = 'holiday-bridge-forms';
const ACTIVE_COST_CENTER = 'ATIVO';
const NO_COST_CENTER = 'Sem centro de custo';
const INACTIVE_COST_CENTER = 'Centro de custo inativo';
/** Etapas do formulário depois do envio do gestor (cadeia fixa até a matriz da parte 4). */
/** Padrão do sistema da cadeia do formulário (45 passo 5: gestor → RH → Diretor; o envio é a etapa do gestor). */
const FORM_STEPS = Object.freeze([Object.freeze({ kind: 'hr' }), Object.freeze({ kind: 'board' })]);
export const FORM_STATUS = Object.freeze({ toFill: 'to-fill', returned: 'returned', approved: 'approved' });

const formLock = (formId) => `holiday-bridge-form:${formId}`;
const campaignLock = (holidayId, scopeKey) => `holiday-bridge:${holidayId}|${scopeKey}`;
const scopeKeyOf = (scope) => `${scope.locationCode ?? '*'}|${scope.activityCode ?? '*'}`;
/** Local e Atividade de um centro de custo da cópia (o código; a cópia fictícia dos testes só tem o nome). */
const locationOf = (center) => ({ code: center.locationCode ?? center.locationName ?? null, name: center.locationName ?? null });
const activityOf = (center) => ({ code: center.activityCode ?? center.activityName ?? null, name: center.activityName ?? null });
const centerKey = (code) => caseInsensitiveKey(String(normalizeText(code ?? '')));
/** aaaa-mm-dd que existe no calendário (revisão: 2026-02-31 não vira 03/03). */
const validYmd = (value) => {
  const text = String(value ?? '');
  return /^\d{4}-\d{2}-\d{2}$/.test(text) &&
    !Number.isNaN(Date.parse(`${text}T12:00:00Z`)) &&
    new Date(`${text}T12:00:00Z`).toISOString().slice(0, 10) === text
    ? text
    : null;
};
/** Escopo (com os nomes) a partir dos códigos do pedido, pela cópia dos centros de custo. */
const scopeOfCodes = (input, centers) => {
  const location = input.locationCode ? centers.map(locationOf).find((item) => item.code === input.locationCode) : null;
  const activity = input.activityCode ? centers.map(activityOf).find((item) => item.code === input.activityCode) : null;
  return {
    locationCode: input.locationCode || null,
    locationName: location?.name ?? null,
    activityCode: input.activityCode || null,
    activityName: activity?.name ?? null,
  };
};
const percent = (part, total) => (total === 0 ? 0 : Math.round((part / total) * 1000) / 10);

/** Totais do formulário (passo 4). A verificação (total − trabalharão − emendarão) é do servidor e não aparece. */
export function totalsOf(rows, answers = null) {
  const value = (row) => (answers ? answers[row.collaboratorId] : row.bridge);
  const total = rows.length;
  const bridging = rows.filter((row) => value(row) === true).length;
  const working = rows.filter((row) => value(row) === false).length;
  return {
    total,
    working,
    bridging,
    workingPercent: percent(working, total),
    bridgingPercent: percent(bridging, total),
    check: total - working - bridging,
  };
}

/**
 * @param {{ store: object, hrRecords: { list(register: string): Promise<object[]> }, costCenters: () => Promise<object[]>,
 *           managers: { list(): Promise<object[]> }, collaborators: { list(): Promise<object[]> },
 *           users: { isActive(id: string): Promise<boolean>, loginOf(id: string): Promise<string|null> },
 *           collaboratorOfUser: (userId: string) => Promise<string|null>, pendingFor: (lockKey: string) => Promise<object|null>,
 *           authorizer: object, gate: object, audit: object, transaction?: Function, clock?: () => Date, newId?: () => string }} deps
 */
export function createHolidayBridgeService({
  store,
  hrRecords,
  costCenters,
  managers,
  collaborators,
  users,
  collaboratorOfUser,
  pendingFor,
  pendingCampaigns = async () => [], // E-Q5: campanhas ainda em aprovação (pedidos pendentes do módulo)
  // 1.1-C4 parte 3 (P3-Q2): procuração vigente do gestor num momento — o formulário passa ao procurador
  delegations = { activeFor: async () => null, byId: async () => null },
  authorizer,
  gate,
  audit,
  transaction,
  clock = () => new Date(),
  newId = randomUUID,
}) {
  const deps = { gate, audit, transaction };
  // QA da B2 (coerente com Pendências): o centro marcado como ausente do Vértice na conciliação não conta como ativo da cópia
  const activeCenters = async () =>
    (await costCenters()).filter((center) => center.status === ACTIVE_COST_CENTER && !center.absentFromSource);

  /** Opções da campanha: feriados ativos (com a data sugerida), tipos de efeito ativos, Locais e Atividades da cópia. */
  async function options(identity) {
    await authorizer.ensure(identity, CAMPAIGN_MODULE, 'create');
    const types = new Map((await hrRecords.list('holiday-types')).map((type) => [type.id, type.name]));
    const holidays = (await hrRecords.list('holidays'))
      .filter((holiday) => holiday.active)
      .sort((a, b) => (a.data.date < b.data.date ? -1 : 1))
      .map((holiday) => ({
        id: holiday.id,
        name: holiday.name,
        date: holiday.data.date,
        weekday: weekdayOf(holiday.data.date),
        type: types.get(holiday.data.typeId) ?? '—',
        suggested: suggestBridgeDate(holiday.data.date),
      }));
    const effectTypes = (await hrRecords.list('effect-types')).filter((type) => type.active).map(({ id, name }) => ({ id, name }));
    const centers = await activeCenters();
    const distinct = (pick) =>
      [...new Map(centers.map((center) => [pick(center).code, pick(center)])).values()]
        .filter((item) => item.code)
        .sort((a, b) => String(a.name ?? a.code).localeCompare(String(b.name ?? b.code), 'pt-BR'));
    return { holidays, effectTypes, locations: distinct(locationOf), activities: distinct(activityOf) };
  }

  /** Confere a entrada da campanha (passo 1). Devolve a campanha pronta (com as cópias do feriado e do tipo, T4). */
  /** E-Q5 (Bruno, 22/10): escopos se sobrepõem quando cada parte (Local, Atividade) é igual ou "todos" em um dos dois. */
  const overlaps = (a, b) =>
    (!a.locationCode || !b.locationCode || a.locationCode === b.locationCode) &&
    (!a.activityCode || !b.activityCode || a.activityCode === b.activityCode);

  async function validateCampaign(input, { approving = false, id = null } = {}) {
    const errors = [];
    const holiday = (await hrRecords.list('holidays')).find((item) => item.id === input.holidayId && item.active);
    if (!holiday) errors.push({ field: 'feriado', message: 'Escolha um feriado ativo do calendário.' });
    const effect = (await hrRecords.list('effect-types')).find((item) => item.id === input.effectTypeId && item.active);
    if (!effect) errors.push({ field: 'tipoEfeito', message: 'Escolha um tipo de efeito ativo.' });
    const date = validYmd(input.bridgeDate);
    if (!date) {
      errors.push({ field: 'dataEmenda', message: 'Informe a data a emendar.' });
    } else if (!isBusinessDay(date)) {
      errors.push({ field: 'dataEmenda', message: 'A data a emendar precisa ser dia útil (segunda a sexta).' });
    } else if (holiday && date === holiday.data.date) {
      errors.push({ field: 'dataEmenda', message: 'A data a emendar não pode ser o próprio feriado.' });
    }

    const deadline = validYmd(input.deadline);
    if (!deadline) errors.push({ field: 'prazo', message: 'Informe o prazo de resposta dos gestores.' });
    // revisão: na aprovação (tardia) o prazo não é conferido de novo — quem abriu já conferiu; o andamento mostra "vencido"
    else if (!approving && deadline < today(clock()))
      errors.push({ field: 'prazo', message: 'O prazo de resposta não pode ser antes de hoje.' });

    const centers = await activeCenters();
    const location = input.locationCode ? centers.map(locationOf).find((item) => item.code === input.locationCode) : null;
    const activity = input.activityCode ? centers.map(activityOf).find((item) => item.code === input.activityCode) : null;
    if (input.locationCode && !location)
      errors.push({ field: 'local', message: 'Escolha um Local da cópia dos centros de custo (ou todos).' });
    if (input.activityCode && !activity)
      errors.push({ field: 'atividade', message: 'Escolha uma Atividade da cópia dos centros de custo (ou todas).' });
    const scope = {
      locationCode: location?.code ?? null,
      locationName: location?.name ?? null,
      activityCode: activity?.code ?? null,
      activityName: activity?.name ?? null,
    };
    if (errors.length === 0) {
      // E-Q5: as campanhas abertas e as que ainda estão em aprovação (menos o próprio pedido, na aprovação)
      const pending = (await pendingCampaigns())
        .filter((request) => request.replay?.args?.id !== id)
        .map((request) => ({ holidayId: request.replay.args.input.holidayId, scope: scopeOfCodes(request.replay.args.input, centers) }));
      const clash = [...(await store.listCampaigns()), ...pending].find(
        (campaign) => campaign.holidayId === holiday.id && overlaps(campaign.scope, scope),
      );
      if (clash) errors.push({ field: 'feriado', message: `Já existe uma campanha deste feriado para ${scopeLabel(clash.scope)}.` });
    }

    if (errors.length > 0) throw new ValidationError('invalid-campaign', errors[0].message, { field: errors[0].field, errors });
    const types = new Map((await hrRecords.list('holiday-types')).map((type) => [type.id, type.name]));
    return {
      holidayId: holiday.id,
      holiday: { name: holiday.name, date: holiday.data.date, type: types.get(holiday.data.typeId) ?? '—' },
      bridgeDate: date,
      effectTypeId: effect.id,
      effectType: { name: effect.name, description: effect.data.description ?? '', ...presentEffect(effect.data) },
      scope,
      deadline,
    };
  }

  const scopeLabel = (scope) =>
    [
      scope.locationName ?? (scope.locationCode ? scope.locationCode : 'Todos os Locais'),
      scope.activityName ?? (scope.activityCode ? scope.activityCode : 'todas as Atividades'),
    ].join(' · ');

  /** Formulários do disparo (passo 2): um por gestor do escopo; centros de custo sem gestor → um formulário do RH. */
  async function dispatch(campaign) {
    const inScope = (await activeCenters()).filter(
      (center) =>
        (!campaign.scope.locationCode || locationOf(center).code === campaign.scope.locationCode) &&
        (!campaign.scope.activityCode || activityOf(center).code === campaign.scope.activityCode),
    );
    const centerByKey = new Map((await costCenters()).map((center) => [centerKey(center.code), center]));
    const managerByCenter = new Map((await managers.list()).map((entry) => [centerKey(entry.costCenter), entry.userId]));
    const people = (await collaborators.list()).filter((person) => person.status !== 'terminated');
    const rowOf = (person) => {
      const found = centerByKey.get(centerKey(person.costCenter));
      // QA da B2: ausente do Vértice na conciliação conta como fora da cópia (mesma regra de Pendências)
      const center = found && !(found.absentFromSource && found.status === ACTIVE_COST_CENTER) ? found : null;
      return {
        collaboratorId: person.id,
        name: person.name ?? person.registration,
        jobFunction: person.jobFunction,
        // E-Q7 (Bruno, 22/10): o afastado entra na lista com a marca "Afastado" (pode voltar antes da data)
        onLeave: person.status === 'on-leave',
        costCenter: person.costCenter ?? null,
        locationName: center ? (locationOf(center).name ?? locationOf(center).code) : NO_COST_CENTER,
        activityName: center ? (activityOf(center).name ?? activityOf(center).code) : '—',
        // QA da C4.2 (Bruno, 22/10): sem centro de custo (vazio ou fora da cópia do Vértice) ou com ele inativo na cópia
        ...(!center
          ? { costCenterMark: NO_COST_CENTER }
          : center.status !== ACTIVE_COST_CENTER
            ? { costCenterMark: INACTIVE_COST_CENTER }
            : {}),
        bridge: null,
      };
    };
    // quem não está num centro de custo ativo da cópia (vazio, fora da cópia ou inativo): na carga real, quem não casa no DE → PARA
    const activeKeys = new Set((await activeCenters()).map((center) => centerKey(center.code)));
    const unplaced = people.filter((person) => !activeKeys.has(centerKey(person.costCenter)));
    const wholeGroup = !campaign.scope.locationCode && !campaign.scope.activityCode;

    const groups = new Map(); // dono (id do gestor ou "rh") → { centers, rows }
    for (const center of inScope) {
      const managerId = managerByCenter.get(centerKey(center.code));
      const owner = managerId && (await users.isActive(managerId)) ? managerId : 'rh';
      const group = groups.get(owner) ?? { centers: [], rows: [] };
      group.centers.push(center.code);
      for (const person of people.filter((item) => centerKey(item.costCenter) === centerKey(center.code))) {
        group.rows.push(rowOf(person));
      }

      groups.set(owner, group);
    }

    // QA da C4.2 (Bruno, 22/10): com escopo Todos/Todas, essas pessoas entram no formulário "sem gestor" (o RH preenche), com a
    // marca; com escopo restrito, ficam fora e a campanha avisa quantas (completar em Pendências).
    if (wholeGroup && unplaced.length > 0) {
      const group = groups.get('rh') ?? { centers: [], rows: [] };
      for (const person of unplaced) group.rows.push(rowOf(person));
      groups.set('rh', group);
    }

    const forms = [];
    const listed = new Set([...groups.values()].flatMap((group) => group.rows.map((row) => row.collaboratorId)));
    for (const [owner, group] of groups) {
      // 6.4 passo 3: "o gestor consta na própria lista, como no modelo do AAV" (o colaborador ligado ao usuário dele, L8).
      // Revisão: se ele já está na lista de outro gestor do escopo (o do centro de custo dele), fica só lá — nunca em duas
      // listas (contaria duas vezes no resumo) [ASSUNÇÃO FUNCIONAL TEMPORÁRIA].
      if (owner !== 'rh') {
        const ownCollaborator = await collaboratorOfUser(owner);
        const own = ownCollaborator ? people.find((person) => person.id === ownCollaborator) : null;
        if (own && !listed.has(own.id)) {
          group.rows.unshift(rowOf(own));
          listed.add(own.id);
        }
      }

      if (group.rows.length === 0) continue;
      group.rows.sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR'));
      forms.push({
        id: newId(),
        campaignId: campaign.id,
        ownerUserId: owner === 'rh' ? null : owner,
        ownerLogin: owner === 'rh' ? null : await users.loginOf(owner),
        costCenters: group.centers,
        rows: group.rows,
        status: FORM_STATUS.toFill,
        returnReason: null,
        approvedAt: null,
        version: 1,
      });
    }

    return { forms, outside: wholeGroup ? 0 : unplaced.length };
  }

  /**
   * Procuração vigente do dono do formulário no momento `at` (1.1-C4 parte 3), se o procurador estiver ativo. Procurador
   * inativo: o formulário fica com o gestor (ninguém mais poderia enviá-lo) [ASSUNÇÃO FUNCIONAL TEMPORÁRIA].
   */
  async function delegationOf(form, at = clock()) {
    if (!form.ownerUserId) return null;
    const delegation = await delegations.activeFor(form.ownerUserId, at);
    return delegation && (await users.isActive(delegation.delegateUserId)) ? delegation : null;
  }

  /** Na aprovação: quem enviou era o dono, ou o procurador da procuração gravada no envio (do dono deste formulário). */
  async function filledBy(identity, form, asDelegate) {
    if (!form.ownerUserId) return canFill(identity, form);
    if (!asDelegate) return form.ownerUserId === identity.userId;
    const delegation = await delegations.byId(asDelegate);
    return delegation?.delegateUserId === identity.userId && delegation.managerUserId === form.ownerUserId;
  }

  /** Roteamento do formulário: o processo da matriz com os pares (Local, Atividade) dos centros de custo dele. */
  async function formRouting(form) {
    const byKey = new Map((await costCenters()).map((center) => [centerKey(center.code), center]));
    const pairs = (form.costCenters ?? [])
      .map((code) => byKey.get(centerKey(code)))
      .filter(Boolean)
      .map((center) => ({ locationCode: locationOf(center).code ?? null, activityCode: activityOf(center).code ?? null }));
    return { steps: [...FORM_STEPS], parts: [{ process: 'holiday-bridge-form', pairs, steps: [...FORM_STEPS] }] };
  }

  /** Quem preenche: o gestor dono (ou o procurador, no período); o formulário "sem gestor", quem abre campanhas (o RH, E-Q2). */
  async function canFill(identity, form, at = clock()) {
    // revisão: o registro de gestores é quem dá o formulário (como a etapa do gestor na Central); o gestor registrado preenche
    // mesmo sem o grupo GESTOR (ex.: Gestor de área) — senão o formulário ficaria parado e a campanha sem resumo
    if (form.ownerUserId) {
      // P3-Q1/P3-Q2: na procuração, só o procurador preenche e envia (sem permissão a mais: a procuração aprovada é a autorização)
      const delegation = await delegationOf(form, at);
      return (delegation?.delegateUserId ?? form.ownerUserId) === identity.userId;
    }

    return authorizer.can(identity, CAMPAIGN_MODULE, 'create');
  }

  async function requireCampaign(id) {
    const campaign = typeof id === 'string' ? await store.getCampaign(id) : null;
    if (!campaign) throw new NotFoundError();
    return campaign;
  }

  async function requireForm(id) {
    const form = typeof id === 'string' ? await store.getForm(id) : null;
    if (!form) throw new NotFoundError();
    return form;
  }

  /** Situação do formulário para a tela: aprovado, em aprovação (etapa atual), devolvido, a preencher; prazo vencido. */
  async function progressOf(form, campaign) {
    const pending = form.status === FORM_STATUS.approved ? null : await pendingFor(formLock(form.id));
    const current = pending?.steps?.find((step) => step.decision === null) ?? null;
    const state =
      form.status === FORM_STATUS.approved
        ? 'aprovado'
        : pending
          ? 'em-aprovacao'
          : form.status === FORM_STATUS.returned
            ? 'devolvido'
            : 'a-preencher';
    return {
      state,
      stage: current?.label ?? null,
      requestId: pending?.id ?? form.lastRequestId ?? null, // QA da C4.2: o link também depois de aprovado ou devolvido
      overdue: state !== 'aprovado' && today(clock()) > campaign.deadline,
    };
  }

  /** Resumo (passo 6; E-Q4): só totais por Local e Atividade e do Grupo; só com todos os formulários aprovados. */
  function summaryOf(forms) {
    const groups = new Map();
    for (const row of forms.flatMap((form) => form.rows)) {
      const key = `${row.locationName ?? '—'}|${row.activityName ?? '—'}`;
      const group = groups.get(key) ?? { location: row.locationName ?? '—', activity: row.activityName ?? '—', rows: [] };
      group.rows.push(row);
      groups.set(key, group);
    }

    const line = (rows) => {
      const { total, working, bridging, workingPercent, bridgingPercent } = totalsOf(rows);
      return { total, working, bridging, workingPercent, bridgingPercent };
    };
    return {
      lines: [...groups.values()]
        .sort((a, b) => a.location.localeCompare(b.location, 'pt-BR') || a.activity.localeCompare(b.activity, 'pt-BR'))
        .map((group) => ({ location: group.location, activity: group.activity, ...line(group.rows) })),
      group: line(forms.flatMap((form) => form.rows)),
    };
  }

  return Object.freeze({
    options,

    /** Abre a campanha (passo 1): vira pedido; outra pessoa do RH aprova (E-Q1, P-94) e o disparo acontece na aprovação. */
    async open(identity, input, correlationId, { approval, id = null } = {}) {
      await authorizer.ensure(identity, CAMPAIGN_MODULE, 'create');
      const campaign = await validateCampaign(input, { approving: Boolean(approval), id });
      const campaignId = id ?? newId();
      const label = `Emenda: ${campaign.holiday.name} (${formatIsoDate(campaign.holiday.date)}) — ${scopeLabel(campaign.scope)}`;
      return applyChange(
        deps,
        {
          actorUserId: identity.userId,
          actorLogin: identity.login,
          module: CAMPAIGN_MODULE,
          operation: 'create',
          entityType: 'holiday-bridge-campaign',
          entityId: campaignId,
          correlationId,
          approval,
          proposal: {
            label,
            lockKey: campaignLock(campaign.holidayId, scopeKeyOf(campaign.scope)),
            before: null,
            after: {
              holiday: `${campaign.holiday.name} — ${formatIsoDate(campaign.holiday.date)} (${weekdayOf(campaign.holiday.date)})`,
              bridgeDate: `${formatIsoDate(campaign.bridgeDate)} (${weekdayOf(campaign.bridgeDate)})`,
              effectType: campaign.effectType.name,
              scope: scopeLabel(campaign.scope),
              deadline: formatIsoDate(campaign.deadline),
            },
            routing: { steps: [{ kind: 'hr' }] },
            replay: { action: 'open', args: { input, id: campaignId } },
          },
        },
        async () => {
          const record = {
            id: campaignId,
            ...campaign,
            openedBy: identity.userId,
            openedByLogin: identity.login ?? (await users.loginOf(identity.userId)),
            openedAt: clock().toISOString(),
            version: 1,
          };
          const { forms, outside } = await dispatch(record);
          record.outsideScope = outside; // escopo restrito: quantos sem centro de custo ficaram fora (aviso na campanha)
          await store.insertCampaign(record);
          for (const form of forms) await store.insertForm(form);
          return {
            before: null,
            after: { ...record, forms: forms.map((form) => ({ owner: form.ownerLogin ?? 'RH (sem gestor)', people: form.rows.length })) },
            result: record,
          };
        },
      );
    },

    /** Campanhas (quem vê a emenda: RH, Diretoria, ADMIN), com o andamento resumido. */
    async listCampaigns(identity) {
      await authorizer.ensure(identity, CAMPAIGN_MODULE, 'view');
      const result = [];
      for (const campaign of await store.listCampaigns()) {
        const forms = await store.listForms({ campaignId: campaign.id });
        const approved = forms.filter((form) => form.status === FORM_STATUS.approved).length;
        result.push({ campaign, forms: forms.length, approved, done: forms.length > 0 && approved === forms.length });
      }

      return result.sort((a, b) => (a.campaign.openedAt < b.campaign.openedAt ? 1 : -1));
    },

    /** Detalhe da campanha: andamento por gestor (passo 6) e, com tudo aprovado, o resumo só com totais (E-Q4). */
    async getCampaign(identity, id) {
      await authorizer.ensure(identity, CAMPAIGN_MODULE, 'view');
      const campaign = await requireCampaign(id);
      const forms = await store.listForms({ campaignId: id });
      const progress = [];
      for (const form of forms) progress.push({ form, totals: totalsOf(form.rows), ...(await progressOf(form, campaign)) });
      const done = forms.length > 0 && forms.every((form) => form.status === FORM_STATUS.approved);
      return {
        campaign,
        progress,
        done,
        summary: done ? summaryOf(forms) : null,
        // 6.2 / passo 8: dias emendados = quem foi aprovado com Emendar = Sim (o efeito no ponto/férias/VA-VT é da 1.2, T2)
        bridgedDays: forms
          .filter((form) => form.status === FORM_STATUS.approved)
          .reduce((sum, form) => sum + totalsOf(form.rows).bridging, 0),
        canExport: await authorizer.can(identity, CAMPAIGN_MODULE, 'export'),
      };
    },

    /**
     * Formulários desta pessoa (gestor dono; o RH também vê os "sem gestor"), para a aba da Central. 1.1-C4 parte 3: o
     * procurador vê os do gestor (e preenche); o gestor continua vendo os dele no período, sem preencher (`fill`).
     */
    async myForms(identity) {
      if (!identity?.userId) throw new AccessDeniedError();
      const result = [];
      for (const form of await store.listForms()) {
        const fill = await canFill(identity, form);
        if (!fill && form.ownerUserId !== identity.userId) continue;
        const campaign = await store.getCampaign(form.campaignId);
        result.push({ form, campaign, fill, delegation: await delegationOf(form), ...(await progressOf(form, campaign)) });
      }

      return result;
    },

    /** Um formulário: quem preenche, o gestor dono ou quem vê a emenda. Com as respostas da última devolução, para corrigir. */
    async getForm(identity, id) {
      if (!identity?.userId) throw new AccessDeniedError();
      const form = await requireForm(id);
      const fill = await canFill(identity, form);
      const owner = form.ownerUserId !== null && form.ownerUserId === identity.userId;
      if (!fill && !owner && !(await authorizer.can(identity, CAMPAIGN_MODULE, 'view'))) throw new NotFoundError();
      const campaign = await store.getCampaign(form.campaignId);
      const progress = await progressOf(form, campaign);
      const pendingAnswers = progress.requestId ? ((await pendingFor(formLock(form.id)))?.after?.answers ?? null) : null;
      return {
        form,
        campaign,
        ...progress,
        pendingAnswers,
        delegation: await delegationOf(form), // 1.1-C4 parte 3: "procuração para X até dd/mm"
        canSubmit: fill && (progress.state === 'a-preencher' || progress.state === 'devolvido'),
      };
    },

    /**
     * Envio do formulário (passos 3 a 5): todos com Sim ou Não; a verificação dos totais bloqueia se não fechar. Vira pedido
     * RH → Diretoria (o envio é a etapa do gestor, 9.1); aprovado, grava as respostas (dias emendados de quem tem Sim).
     */
    async submit(identity, id, { answers, expectedVersion, asDelegate = null }, correlationId, { approval } = {}) {
      if (!identity?.userId) throw new AccessDeniedError();
      const form = await requireForm(id);
      // 1.1-C4 parte 3 (revisão): no envio, confere quem preenche agora; na aprovação, vale o que foi gravado no envio — o dono,
      // ou o procurador daquela procuração (ela pode ter acabado ou sido encerrada antes depois do envio)
      const delegation = approval ? null : await delegationOf(form);
      if (!(approval ? await filledBy(identity, form, asDelegate) : await canFill(identity, form)))
        throw new AccessDeniedError('Só quem recebeu o formulário pode preenchê-lo.');
      if (form.status === FORM_STATUS.approved) throw new ValidationError('already-approved', 'Este formulário já foi aprovado.');
      if (form.version !== expectedVersion) {
        throw new ValidationError('stale-form', 'O formulário mudou desde que você abriu. Recarregue e envie de novo.', {
          field: 'versao',
        });
      }

      const given = answers && typeof answers === 'object' && !Array.isArray(answers) ? answers : {};
      const missing = form.rows.filter((row) => given[row.collaboratorId] !== true && given[row.collaboratorId] !== false);
      if (missing.length > 0) {
        throw new ValidationError('answers-required', `Marque Sim ou Não para todos (faltam ${missing.length}).`, { field: 'respostas' });
      }

      const clean = Object.fromEntries(form.rows.map((row) => [row.collaboratorId, given[row.collaboratorId]]));
      const totals = totalsOf(form.rows, clean);
      if (totals.check !== 0)
        throw new ValidationError('totals-mismatch', 'Os totais não fecham. Recarregue o formulário e marque de novo.');
      const campaign = await store.getCampaign(form.campaignId);
      const owner = form.ownerLogin ?? 'RH (sem gestor)';
      return applyChange(
        deps,
        {
          actorUserId: identity.userId,
          actorLogin: identity.login,
          module: FORM_MODULE,
          operation: 'update',
          entityType: 'holiday-bridge-form',
          entityId: form.id,
          correlationId,
          approval,
          proposal: {
            label: `Emenda: ${campaign.holiday.name} (${formatIsoDate(campaign.holiday.date)}) — formulário de ${owner}`,
            lockKey: formLock(form.id),
            before: null,
            after: {
              owner,
              bridgeDate: `${formatIsoDate(campaign.bridgeDate)} (${weekdayOf(campaign.bridgeDate)})`,
              effectType: campaign.effectType.name,
              totals: { total: totals.total, working: totals.working, bridging: totals.bridging },
              rows: form.rows.map((row) => ({
                name: row.name,
                jobFunction: row.jobFunction,
                onLeave: row.onLeave === true,
                costCenterMark: row.costCenterMark ?? null,
                bridge: clean[row.collaboratorId],
              })),
              answers: clean,
            },
            // 1.1-C4 parte 4 (45 passo 5; ⚠️ 4): a cadeia sai da matriz pelos Locais e Atividades dos centros de custo do formulário
            routing: await formRouting(form),
            replay: { action: 'submit', args: { id: form.id, answers: clean, expectedVersion, asDelegate: delegation?.id ?? null } },
          },
        },
        async () => {
          const after = {
            ...form,
            rows: form.rows.map((row) => ({ ...row, bridge: clean[row.collaboratorId] })),
            status: FORM_STATUS.approved,
            returnReason: null,
            lastRequestId: approval?.requestId ?? form.lastRequestId ?? null,
            approvedAt: clock().toISOString(),
            version: form.version + 1,
          };
          await store.updateForm(after, form.version);
          return {
            before: { status: form.status },
            after: {
              status: after.status,
              totals: { total: totals.total, working: totals.working, bridging: totals.bridging },
              // E-9 (revisão): quem emenda e quem trabalha, pessoa a pessoa, na trilha do formulário aprovado
              rows: after.rows.map((row) => ({ collaboratorId: row.collaboratorId, name: row.name, bridge: row.bridge })),
            },
            result: after,
          };
        },
      );
    },

    /** QA da parte 3 (F3): o dono do formulário acompanha, só para leitura, o pedido que o procurador enviou por ele. */
    async isFormOwner(request, identity) {
      const form = typeof request.entityId === 'string' ? await store.getForm(request.entityId) : null;
      return Boolean(form?.ownerUserId) && form.ownerUserId === identity?.userId;
    },

    /** Revisar ou reprovar o pedido do formulário (E-Q3): o formulário volta ao gestor com o motivo e as respostas enviadas. */
    async returnForm(request) {
      const form = await store.getForm(request.entityId);
      if (!form || form.status === FORM_STATUS.approved) return;
      await store.updateForm(
        {
          ...form,
          status: FORM_STATUS.returned,
          returnReason: request.reason ?? null,
          lastAnswers: request.after?.answers ?? null,
          lastRequestId: request.id,
          version: form.version + 1,
        },
        form.version,
      );
    },

    /** CSV do resumo (só totais, E-Q4; divulgação fora do sistema, X-4). */
    async summaryCsv(identity, id) {
      await authorizer.ensure(identity, CAMPAIGN_MODULE, 'export');
      const { campaign, done, summary } = await this.getCampaign(identity, id);
      if (!done) throw new ValidationError('not-done', 'O resumo sai quando todos os formulários estiverem aprovados.');
      return { campaign, summary };
    },
  });
}

/** Executores da fila: reaplicam a campanha (com o disparo) e o envio aprovado, como quem gerou. */
export const holidayBridgeExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { input, id } = request.replay.args;
  return service.open(identity, input, request.correlationId, { approval, id });
};

export const holidayBridgeFormExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { id, answers, expectedVersion, asDelegate = null } = request.replay.args;
  return service.submit(identity, id, { answers, expectedVersion, asDelegate }, request.correlationId, { approval });
};
