// Onda 2 / B3 (04; 9.1 "Férias e afastamentos: Gestor (folga abonada) ou RH → DP; férias só com saldo") — Pedido de ausência
// feito por quem cuida do colaborador e aprovado na Central (nenhuma tela de aprovação própria, regra de 14/10).
//
// - Quem pede, por enquanto: quem tem "Férias e ausências × criar" (todos) ou "… da minha equipe × criar" (só os centros de
//   custo de que é gestor). O pedido pelo próprio colaborador espera a P-158. [ASSUNÇÃO FUNCIONAL TEMPORÁRIA]
// - Etapas: a primeira é a que o TIPO diz (gestor do centro de custo do colaborador ou RH, ON2-8); depois, sempre o DP. Sem
//   gestor (ou o gestor é quem pediu), a primeira etapa cai no RH, para manter a dupla checagem antes do DP.
// - A avaliação (motor do B1) roda no envio e de novo na aprovação: tipo ativo, período, contagem com feriados (43) e dias
//   emendados aprovados (45), sobreposição com as ausências aprovadas E com os pedidos ainda na fila, saldo de férias (B4) e
//   anexo. Feriado e dia emendado no período só avisam (ON2-4).
// - Anexo: enviado antes, em separado (bytes, até 10 MB, PDF/JPG/PNG pelo conteúdo); o nome do arquivo não é guardado. Pode ser
//   atestado (dado de saúde, LGPD art. 11). Tadeu, 10/12 (ON2-9): abrir o anexo exige "Ver CID e anexo do atestado" (só RH e
//   DP, exceção provisória [A CONFIRMAR COM O TADEU]). Bruno, 14/12: o próprio colaborador (titular) abre o atestado dele, sem
//   a permissão (direito de acesso, LGPD art. 18, II); o gestor continua sem abrir. Toda abertura do anexo, de qualquer pessoa,
//   fica na trilha de acesso a dado restrito (tela LGPD), sem o conteúdo; sem o registro, sem arquivo. Não há campo de CID: o
//   CID só existe dentro do anexo. Retenção: ver ON2-9.
import { randomUUID } from 'node:crypto';
import { createRestrictedAccessLog } from '../lgpd/restricted-access.js';
import { applyChange } from '../shared/apply-change.js';
import { AccessDeniedError, NotFoundError, ValidationError } from '../shared/errors.js';
import { caseInsensitiveKey } from '../shared/values.js';
import { ABSENCE_TYPE_REGISTER, COUNT_MODES, FIRST_APPROVERS, requireActiveType } from './absence-types.js';
import { approvedBridgeDays, collaboratorScope, holidaysForScope } from './absence-calendar.js';
import { MAX_ATTACHMENT_BYTES, checkAttachment, evaluateAbsence } from './absence-engine.js';
import { ABSENCE_GRID, ABSENCE_SITUATION, gridPage } from './absence-grids.js';

export const ABSENCE_MODULE = 'absences';
export const ABSENCE_TEAM_MODULE = 'absences-team';
/** CID e anexo do atestado (Tadeu, 10/12; exceção provisória [A CONFIRMAR COM O TADEU]): só RH e DP. */
export const ABSENCE_MEDICAL_MODULE = 'absence-medical';
export const ABSENCE_ENTITY = 'absence';
export const ABSENCE_STATUS = Object.freeze({ approved: 'approved' });
const ID = /^[A-Za-z0-9-]{1,64}$/;

const br = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const sizeText = (bytes) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * @param {{ store: object, hrRecords: { list: (register: string) => Promise<object[]> },
 *   collaborators: { findById: (id: string) => Promise<object|null>, list: () => Promise<object[]> },
 *   costCenters: () => Promise<object[]>, bridge: { listCampaigns: () => Promise<object[]>, listForms: () => Promise<object[]> },
 *   teamCostCenters: (userId: string) => Promise<string[]>, pendingRequests: () => Promise<object[]>,
 *   balances: { availableFor: (collaboratorId: string, options?: object) => Promise<number|null> },
 *   canViewRequest?: (identity: object, requestId: string) => Promise<boolean>,
 *   collaboratorOfUser?: (userId: string) => Promise<string|null>,
 *   restrictedAccess?: { record(identity: object, access: object): Promise<unknown> },
 *   authorizer: object, gate: object, audit: object, transaction?: Function, clock?: () => Date, newId?: () => string }} deps
 */
export function createAbsenceService({
  store,
  hrRecords,
  collaborators,
  costCenters,
  bridge,
  teamCostCenters,
  pendingRequests,
  balances,
  canViewRequest = async () => false,
  collaboratorOfUser = async () => null,
  authorizer,
  gate,
  audit,
  restrictedAccess = createRestrictedAccessLog({ audit }),
  transaction,
  clock = () => new Date(),
  newId = randomUUID,
}) {
  /** null = todos; Set = só os centros de custo da equipe (P4: escopo pela identidade, nunca pelo navegador). */
  async function scopeOf(identity, action) {
    if (await authorizer.can(identity, ABSENCE_MODULE, action)) return null;
    await authorizer.ensure(identity, ABSENCE_TEAM_MODULE, action);
    return new Set((await teamCostCenters(identity.userId)).map((code) => caseInsensitiveKey(code)));
  }

  const inScope = (scope, collaborator) =>
    scope === null || (Boolean(collaborator?.costCenter) && scope.has(caseInsensitiveKey(collaborator.costCenter)));

  async function collaboratorInScope(scope, collaboratorId) {
    const collaborator =
      typeof collaboratorId === 'string' && ID.test(collaboratorId) ? await collaborators.findById(collaboratorId) : null;
    // fora do escopo = não existe para quem pede (não revela que o id existe)
    if (!collaborator || !inScope(scope, collaborator)) throw new NotFoundError();
    return collaborator;
  }

  async function typeOf(typeId) {
    const types = await hrRecords.list(ABSENCE_TYPE_REGISTER);
    return types.find((record) => record.id === typeId) ?? null;
  }

  /** Pedidos ainda na fila (sem o próprio, na aprovação). */
  async function pendingOf(collaboratorId, ignoreId) {
    return (await pendingRequests())
      .filter((request) => request.replay?.args?.input?.collaboratorId === collaboratorId && request.replay.args.id !== ignoreId)
      .map((request) => ({
        id: request.replay.args.id,
        requestId: request.id,
        collaboratorId,
        from: request.replay.args.input.from,
        to: request.replay.args.input.to,
        typeName: request.after?.tipo ?? null,
        days: request.replay.args.days ?? 0,
        usesBalance: request.replay.args.usesBalance === true,
      }));
  }

  async function evaluate(collaborator, input, ignoreId) {
    const type = await typeOf(input.typeId);
    const centers = await costCenters();
    const center = centers.find((item) => caseInsensitiveKey(item.code) === caseInsensitiveKey(collaborator.costCenter ?? '')) ?? null;
    const holidays = holidaysForScope(await hrRecords.list('holidays'), collaboratorScope(center));
    const bridgeDays = approvedBridgeDays(await bridge.listCampaigns(), await bridge.listForms(), collaborator.id);
    const approved = (await store.listAbsences({ collaboratorId: collaborator.id })).filter(
      (item) => item.status === ABSENCE_STATUS.approved,
    );
    const typeNames = new Map((await hrRecords.list(ABSENCE_TYPE_REGISTER)).map((record) => [record.id, record.name]));
    const pending = await pendingOf(collaborator.id, ignoreId);
    const existing = [...approved.map((item) => ({ ...item, typeName: typeNames.get(item.typeId) ?? null })), ...pending];
    const attachment = input.attachmentId ? await store.getAttachment(input.attachmentId) : null;
    const balanceDays = type?.data?.usesVacationBalance ? await balances.availableFor(collaborator.id, { ignoreId }) : null;
    const result = evaluateAbsence({
      collaboratorId: collaborator.id,
      from: input.from,
      to: input.to,
      ignoreId,
      type: type ?? { active: false },
      holidays,
      bridgeDays,
      existing,
      attachment: attachment ? { bytes: attachment.bytes } : null,
      balanceDays,
      policy: { maxAttachmentBytes: MAX_ATTACHMENT_BYTES },
    });
    return { result, type, attachment, balanceDays };
  }

  function readInput(raw) {
    const text = (value) => (typeof value === 'string' ? value.trim() : '');
    const attachmentId = text(raw?.attachmentId);
    if (attachmentId !== '' && !ID.test(attachmentId))
      throw new ValidationError('invalid-attachment', 'Anexo inválido.', { field: 'anexo' });
    return {
      collaboratorId: text(raw?.collaboratorId),
      typeId: text(raw?.typeId),
      from: text(raw?.from),
      to: text(raw?.to),
      attachmentId: attachmentId === '' ? null : attachmentId,
    };
  }

  function presentRequest(collaborator, type, input, result, attachment, balanceDays) {
    return {
      colaborador: collaborator.name,
      centroCusto: collaborator.costCenter ?? '—',
      tipo: type.name,
      periodo: `${br(input.from)} a ${br(input.to)}`,
      dias: `${result.days} (${COUNT_MODES[type.data.countMode] ?? '—'})`,
      feriados:
        result.breakdown.holidayDays + result.breakdown.bridgeDays > 0
          ? `${result.breakdown.holidayDays} feriado(s), ${result.breakdown.bridgeDays} dia(s) emendado(s)`
          : 'Nenhum',
      saldo: type.data.usesVacationBalance ? `${balanceDays} dias antes do pedido` : 'Não usa o saldo de férias',
      anexo: attachment ? `${attachment.extension.toUpperCase()}, ${sizeText(attachment.size)}` : 'Sem anexo',
    };
  }

  /** Primeira etapa pelo tipo (ON2-8) e o DP depois. */
  function routingOf(type, collaborator) {
    const first =
      type.data.firstApprover === 'gestor'
        ? { kind: 'manager', costCenter: collaborator.costCenter ?? null, fallback: 'hr' }
        : { kind: 'hr' };
    return { steps: [first, { kind: 'dp' }] };
  }

  return Object.freeze({
    /** O que a tela precisa: tipos ativos e os colaboradores que quem pede alcança (só os ativos e afastados). */
    async options(identity) {
      const scope = await scopeOf(identity, 'create');
      const types = (await hrRecords.list(ABSENCE_TYPE_REGISTER)).filter((record) => record.active === true);
      const people = (await collaborators.list()).filter((item) => item.status !== 'terminated' && inScope(scope, item));
      return {
        types: types
          .map((record) => ({
            id: record.id,
            name: record.name,
            requiresAttachment: record.data.requiresAttachment === true,
            usesVacationBalance: record.data.usesVacationBalance === true,
            countMode: COUNT_MODES[record.data.countMode] ?? '—',
            firstApprover: FIRST_APPROVERS[record.data.firstApprover] ?? '—',
          }))
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
        collaborators: people
          .map((item) => ({ id: item.id, name: item.name, costCenter: item.costCenter ?? null }))
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
        maxAttachmentBytes: MAX_ATTACHMENT_BYTES,
      };
    },

    /** Ausências aprovadas e pedidos na fila de quem está no escopo. */
    async list(identity) {
      const scope = await scopeOf(identity, 'view');
      const people = new Map((await collaborators.list()).filter((item) => inScope(scope, item)).map((item) => [item.id, item]));
      const typeNames = new Map((await hrRecords.list(ABSENCE_TYPE_REGISTER)).map((record) => [record.id, record.name]));
      const approved = (await store.listAbsences({})).filter((item) => people.has(item.collaboratorId));
      const pending = (await pendingRequests()).filter((request) => people.has(request.replay?.args?.input?.collaboratorId));
      const row = (id, collaboratorId, typeName, from, to, days, status, requestId) => ({
        id,
        collaborator: people.get(collaboratorId).name,
        costCenter: people.get(collaboratorId).costCenter ?? null,
        collaboratorId,
        type: typeName ?? '(tipo removido)',
        from,
        to,
        period: `${br(from)} a ${br(to)}`,
        days,
        status,
        requestId,
      });
      return [
        ...pending.map((request) => {
          const { input, days } = request.replay.args;
          return row(
            request.id,
            input.collaboratorId,
            request.after?.tipo,
            input.from,
            input.to,
            days ?? null,
            ABSENCE_SITUATION.pending,
            request.id,
          );
        }),
        ...approved.map((item) =>
          row(
            item.requestId ?? item.id,
            item.collaboratorId,
            typeNames.get(item.typeId),
            item.from,
            item.to,
            item.days,
            ABSENCE_SITUATION.approved,
            item.requestId ?? null,
          ),
        ),
      ].sort((a, b) => b.from.localeCompare(a.from) || a.collaborator.localeCompare(b.collaborator, 'pt-BR'));
    },

    /**
     * Calendário de ausências do mês (C3: "calendário de ausências e painel do gestor (30), para saber quem não é esperado no
     * dia"): quem do escopo tem ausência aprovada, pedido na fila ou dia emendado no mês, e os feriados que alcançam o escopo.
     * @param {string} month aaaa-mm
     */
    async calendar(identity, month) {
      if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
        throw new ValidationError('invalid-month', 'Informe o mês.', { field: 'mes' });
      }

      const scope = await scopeOf(identity, 'view');
      const from = `${month}-01`;
      const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
      const to = `${month}-${String(last).padStart(2, '0')}`;
      const people = (await collaborators.list()).filter((item) => item.status !== 'terminated' && inScope(scope, item));
      const rows = (await this.list(identity)).filter((row) => row.from <= to && row.to >= from);
      const centers = await costCenters();
      const allHolidays = await hrRecords.list('holidays');
      const [campaigns, forms] = [await bridge.listCampaigns(), await bridge.listForms()];
      const holidays = new Map();
      const result = [];
      for (const person of people) {
        const center = centers.find((item) => caseInsensitiveKey(item.code) === caseInsensitiveKey(person.costCenter ?? '')) ?? null;
        for (const [date, names] of holidaysForScope(allHolidays, collaboratorScope(center))) {
          if (date >= from && date <= to) holidays.set(date, [...new Set([...(holidays.get(date) ?? []), ...names])]);
        }

        const entries = rows
          .filter((row) => row.collaboratorId === person.id)
          .map((row) => ({
            from: row.from < from ? from : row.from,
            to: row.to > to ? to : row.to,
            kind: row.status === ABSENCE_SITUATION.approved ? 'ausencia' : 'fila',
            label: row.type,
          }));
        for (const [date, bridged] of approvedBridgeDays(campaigns, forms, person.id)) {
          if (date >= from && date <= to)
            entries.push({ from: date, to: date, kind: 'emenda', label: bridged.effectType?.name ?? 'Dia emendado' });
        }

        if (entries.length > 0) {
          result.push({
            id: person.id,
            name: person.name,
            costCenter: person.costCenter ?? null,
            entries: entries.sort((a, b) => a.from.localeCompare(b.from)),
          });
        }
      }

      return {
        month,
        from,
        to,
        inScope: people.length,
        holidays: [...holidays.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, names]) => ({ date, names })),
        people: result.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
      };
    },

    /** A lista no grid padrão (F38): página, ordem, busca e filtros sobre as linhas do escopo. */
    async grid(identity, entries) {
      return gridPage(ABSENCE_GRID, await this.list(identity), entries);
    },

    /** Prévia (nada é gravado): dias contados, avisos, erros e saldo. */
    async preview(identity, raw) {
      const scope = await scopeOf(identity, 'create');
      const input = readInput(raw);
      const collaborator = await collaboratorInScope(scope, input.collaboratorId);
      await requireOwnAttachment(identity, input.attachmentId);
      const { result, balanceDays } = await evaluate(collaborator, input, null);
      return {
        ok: result.ok,
        errors: result.errors.map(({ field, code, message }) => ({ field, code, message })),
        notices: result.notices.map(({ code, message }) => ({ code, message })),
        days: result.days,
        breakdown: result.breakdown
          ? {
              calendarDays: result.breakdown.calendarDays,
              weekendDays: result.breakdown.weekendDays,
              holidayDays: result.breakdown.holidayDays,
              bridgeDays: result.breakdown.bridgeDays,
              businessDays: result.breakdown.businessDays,
            }
          : null,
        balanceDays,
      };
    },

    /** Anexo enviado antes do pedido (bytes). Só quem pode pedir; o nome original não é guardado. */
    async uploadAttachment(identity, bytes) {
      await scopeOf(identity, 'create');
      const checked = checkAttachment({ requiresAttachment: true }, { bytes }, { maxBytes: MAX_ATTACHMENT_BYTES });
      if (!checked.ok) throw new ValidationError(checked.error.code, checked.error.message, { field: 'anexo' });
      const id = newId();
      await store.stageAttachment({
        id,
        ...checked.file,
        bytes: Uint8Array.from(bytes),
        uploadedBy: identity.userId,
        uploadedAt: clock(),
        absenceId: null,
      });
      return { id, mediaType: checked.file.mediaType, size: checked.file.size };
    },

    /**
     * Envia o pedido para a Central. Sem `approval`: valida e vira pedido (PendingApprovalError). Com `approval` (o executor):
     * valida de novo e grava a ausência aprovada com o mesmo id.
     */
    async submit(identity, raw, correlationId, { approval = null, id = null } = {}) {
      const scope = await scopeOf(identity, 'create');
      const input = readInput(raw);
      const collaborator = await collaboratorInScope(scope, input.collaboratorId);
      await requireOwnAttachment(identity, input.attachmentId, approval === null);
      const absenceId = id ?? newId();
      const { result, type, attachment, balanceDays } = await evaluate(collaborator, input, absenceId);
      if (!result.ok) {
        const [first] = result.errors;
        throw new ValidationError(first.code, first.message, {
          field: first.field,
          errors: result.errors.map(({ field, code, message }) => ({ field, code, message })),
        });
      }

      requireActiveType(type);
      const after = presentRequest(collaborator, type, input, result, attachment, balanceDays);
      return applyChange(
        { gate, audit, transaction },
        {
          actorUserId: identity.userId,
          actorLogin: identity.login,
          module: ABSENCE_MODULE,
          operation: 'create',
          entityType: ABSENCE_ENTITY,
          entityId: absenceId,
          correlationId,
          approval,
          proposal: {
            label: `${type.name}: ${collaborator.name}, ${after.periodo}`,
            lockKey: `absence:${absenceId}`,
            before: null,
            after,
            routing: routingOf(type, collaborator),
            replay: {
              action: 'submit',
              args: { id: absenceId, input, days: result.days, usesBalance: type.data.usesVacationBalance === true },
            },
          },
        },
        async () => {
          const record = {
            id: absenceId,
            collaboratorId: collaborator.id,
            typeId: type.id,
            from: input.from,
            to: input.to,
            days: result.days,
            status: ABSENCE_STATUS.approved,
            usesBalance: type.data.usesVacationBalance === true,
            attachmentId: attachment?.id ?? null,
            requestId: approval?.requestId ?? null,
            requestedBy: identity.userId,
            approvedAt: clock(),
          };
          await store.insertAbsence(record);
          if (attachment) await store.linkAttachment(attachment.id, absenceId);
          return { before: null, after, result: record };
        },
      );
    },

    /**
     * Bytes do anexo (pode ser atestado, com o CID). Tadeu, 10/12 (ON2-9), exceção provisória [A CONFIRMAR COM O TADEU]: só
     * quem tem "Ver CID e anexo do atestado" (RH e DP), sempre — nem quem enviou nem o gestor da equipe abrem sem ela. Com a
     * permissão, ainda é preciso alcançar a ausência (escopo de "Férias e ausências") ou o pedido na Central.
     */
    /**
     * Abrir o anexo. Titular (o colaborador ligado ao usuário, L8): sempre o dele. Os demais: "Ver CID e anexo do atestado" E
     * alcance (quem enviou; quem vê as ausências daquele colaborador; na fila, quem vê o pedido). Fora disso, 404.
     */
    async attachment(identity, attachmentId, correlationId = null) {
      const file = typeof attachmentId === 'string' && ID.test(attachmentId) ? await store.getAttachment(attachmentId) : null;
      if (!file) throw new NotFoundError();
      const absence = file.absenceId ? await store.getAbsence(file.absenceId) : null;
      const request = file.absenceId
        ? null
        : (await pendingRequests()).find((item) => item.replay?.args?.input?.attachmentId === attachmentId);
      const ownerId = absence?.collaboratorId ?? request?.replay?.args?.input?.collaboratorId ?? null;
      const owner = ownerId ? await collaborators.findById(ownerId) : null;
      const opened = async () => {
        await restrictedAccess.record(identity, {
          data: 'medical',
          where: 'Ausências — anexo',
          entityId: file.absenceId ?? attachmentId,
          label: owner?.registration ? `Matrícula ${owner.registration}` : null,
          correlationId: correlationId ?? randomUUID(),
        });
        return file;
      };

      const own = await collaboratorOfUser(identity.userId);
      if (own && ownerId && own === ownerId) return opened();
      if (!(await authorizer.can(identity, ABSENCE_MEDICAL_MODULE, 'view'))) throw new NotFoundError();
      if (file.uploadedBy === identity.userId) return opened();
      if (absence) {
        const scope = await scopeOf(identity, 'view').catch(() => undefined);
        if (scope !== undefined && owner && inScope(scope, owner)) return opened();
      } else if (request && (await canViewRequest(identity, request.id))) {
        return opened(); // na fila: quem pode ver o pedido na Central (as etapas dele)
      }

      throw new NotFoundError();
    },
  });

  /** O anexo do pedido é de quem pede e ainda não está em outra ausência. Na aprovação, só que continue existindo. */
  async function requireOwnAttachment(identity, attachmentId, strict = true) {
    if (!attachmentId) return;
    const file = await store.getAttachment(attachmentId);
    if (!file) throw new ValidationError('attachment-not-found', 'O anexo não foi encontrado: envie de novo.', { field: 'anexo' });
    if (strict && (file.uploadedBy !== identity.userId || file.absenceId !== null)) {
      throw new AccessDeniedError('Este anexo não pode ser usado neste pedido.');
    }
  }
}

/** Executor da fila: refaz o pedido aprovado como quem pediu, com o mesmo id. */
export const absenceExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { id, input } = request.replay.args;
  return service.submit(identity, input, request.correlationId, { approval, id });
};
