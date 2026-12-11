// Onda 2 / B5 e B7 — Leitura da linha do tempo de um ou mais colaboradores (marcações + ausências aprovadas + feriados e dias
// emendados + justificativas). SEM autorização: quem chama já conferiu o escopo (ponto, B5; relatório de benefícios ×
// presença, B7). Assim os dois contam os dias com a mesma regra.
import { caseInsensitiveKey } from '../shared/values.js';
import { ABSENCE_TYPE_REGISTER } from '../absences/absence-types.js';
import { approvedBridgeDays, collaboratorScope, holidaysForScope } from '../absences/absence-calendar.js';
import { ABSENCE_STATUS } from '../absences/absence-service.js';
import { addDays, buildTimeline, localDateTime } from './timeline.js';
import { isTimeClockExempt } from '../collaborators/collaborator.js';

/**
 * @param {{ store: object, absenceStore: object, hrRecords: { list: (register: string) => Promise<object[]> },
 *   costCenters: () => Promise<object[]>, bridge: { listCampaigns: Function, listForms: Function },
 *   policy: () => Promise<object>, clock?: () => Date }} deps
 */
export function createTimelineReader({ store, absenceStore, hrRecords, costCenters, bridge, policy, clock = () => new Date() }) {
  const today = () => localDateTime(clock()).date;

  /** O que é igual para todos os colaboradores de uma consulta (lido uma vez). */
  async function context() {
    const [centers, holidays, campaigns, forms, types, currentPolicy] = await Promise.all([
      costCenters(),
      hrRecords.list('holidays'),
      bridge.listCampaigns(),
      bridge.listForms(),
      hrRecords.list(ABSENCE_TYPE_REGISTER),
      policy(),
    ]);
    return {
      centers: new Map(centers.map((center) => [caseInsensitiveKey(center.code), center])),
      holidays,
      campaigns,
      forms,
      typeNames: new Map(types.map((record) => [record.id, record.name])),
      policy: currentPolicy,
      coverage: new Map(),
    };
  }

  async function coverageOf(ctx, companyCode) {
    if (!companyCode) return null;
    if (!ctx.coverage.has(companyCode)) {
      const found = await store.coverage(companyCode);
      ctx.coverage.set(companyCode, found ? { from: localDateTime(found.from).date, to: localDateTime(found.to).date } : null);
    }

    return ctx.coverage.get(companyCode);
  }

  function justifiedMap(justifications) {
    const map = new Map();
    for (const item of justifications) map.set(item.date, new Set([...(map.get(item.date) ?? []), item.kind]));
    return map;
  }

  /** P-150: horário do dia (AEJ 04) e registros 07 em mapas por data. */
  function aejMaps(days, aejAbsences) {
    const journal = new Map(days.map((day) => [day.date, day]));
    const codes = new Map();
    for (const item of aejAbsences) codes.set(item.date, [...(codes.get(item.date) ?? []), item.code]);
    return { journal, aejAbsences: codes };
  }

  /** `aej` = { days, absences } já lidos (consulta de várias pessoas); sem ele, lê os do colaborador no período. */
  async function timelineOf(ctx, collaborator, from, to, punches, absences, justifications, aej = null) {
    const { days, absences: aejAbsences } = aej ?? {
      days: await store.listJournalDays({ collaboratorId: collaborator.id, from, to }),
      absences: await store.listAejAbsences({ collaboratorId: collaborator.id, from, to }),
    };
    const center = ctx.centers.get(caseInsensitiveKey(collaborator.costCenter ?? '')) ?? null;
    return buildTimeline({
      from,
      to,
      today: today(),
      punches,
      absences: absences
        .filter((item) => item.status === ABSENCE_STATUS.approved)
        .map((item) => ({ from: item.from, to: item.to, typeName: ctx.typeNames.get(item.typeId) ?? '(tipo removido)' })),
      holidays: holidaysForScope(ctx.holidays, collaboratorScope(center)),
      bridgeDays: approvedBridgeDays(ctx.campaigns, ctx.forms, collaborator.id),
      coverage: await coverageOf(ctx, collaborator.companyCode),
      ...aejMaps(days, aejAbsences),
      justified: justifiedMap(justifications),
      exempt: isTimeClockExempt(collaborator), // ponto (Bruno, 11/12)
      policy: ctx.policy,
    });
  }

  /** Instantes que cobrem os dias locais [from, to] (Brasília, -03:00, com folga de um dia para cada lado). */
  const instantsOf = (from, to) => ({ fromInstant: `${addDays(from, -1)}T00:00:00.000Z`, toInstant: `${addDays(to, 1)}T23:59:59.999Z` });

  /** Linha do tempo de várias pessoas no período, lendo cada fonte uma vez. Devolve o contexto e um mapa id → dias. */
  async function timelinesFor(people, from, to) {
    const ctx = await context();
    const ids = new Set(people.map((item) => item.id));
    const [punches, absences, justifications, journalDays, aejAbsences] = await Promise.all([
      store.listPunches(instantsOf(from, to)),
      absenceStore.listAbsences({}),
      store.listJustifications({}),
      store.listJournalDays({ from, to }),
      store.listAejAbsences({ from, to }),
    ]);
    const group = (list) => {
      const map = new Map();
      for (const item of list) {
        if (ids.has(item.collaboratorId)) map.set(item.collaboratorId, [...(map.get(item.collaboratorId) ?? []), item]);
      }

      return map;
    };

    const [punchesOf, absencesOf, justifiedOf, daysOf, aejOf] = [
      group(punches),
      group(absences),
      group(justifications),
      group(journalDays),
      group(aejAbsences),
    ];
    const timelines = new Map();
    for (const person of people) {
      timelines.set(
        person.id,
        await timelineOf(
          ctx,
          person,
          from,
          to,
          punchesOf.get(person.id) ?? [],
          absencesOf.get(person.id) ?? [],
          justifiedOf.get(person.id) ?? [],
          { days: daysOf.get(person.id) ?? [], absences: aejOf.get(person.id) ?? [] },
        ),
      );
    }

    return { ctx, timelines };
  }

  return Object.freeze({ today, context, timelineOf, instantsOf, timelinesFor });
}
