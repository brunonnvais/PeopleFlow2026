// Onda 3 / O3-2 (30 [DEF]: "Tempo real, com toda a hierarquia abaixo do gestor: vagas, pessoas por vínculo, ausências,
// desligamentos") — Painel do gestor, só com dados que já existem no PeopleFlow.
//
// - Hierarquia: a regra já decidida (P-78, C4.4-5: o nível acima de um usuário é o gestor do centro de custo em que ele está
//   como colaborador, vínculo L8), lida ao contrário: os centros de que o gestor é gestor → as pessoas desses centros → os
//   usuários ligados a elas (L8) → os centros de que ELES são gestores, e assim por diante (sem repetir; ciclos param).
// - Tempo real: calculado a cada abertura (nada guardado).
// - Pessoas por vínculo: ativos e afastados por regime (CLT ou a etiqueta do RH, 46).
// - Ausências: quem está ausente hoje (aprovadas), as dos próximos 7 dias e os pedidos ainda na fila.
// - Desligamentos: os desligados da hierarquia, com a data da trilha (F37), os mais recentes primeiro.
// - Vagas: o quadro aprovado de posições ainda é fictício (organograma, P-78; posições na 2.1) → sem número, com aviso (ON3-2).
// - "Quem trabalha fora do local" ([AAV]) depende do P2P (D27) e da regra de privacidade: fora deste bloco (ON3-3).
// - Quem vê: "Painel do gestor × ver", sempre a hierarquia da própria identidade (P4), nunca escolhida pelo navegador.
import { caseInsensitiveKey } from '../shared/values.js';
import { CLT } from '../collaborators/collaborator.js';
import { ABSENCE_STATUS } from '../absences/absence-service.js';
import { ABSENCE_TYPE_REGISTER } from '../absences/absence-types.js';
import { addDays, localDateTime } from '../time-clock/timeline.js';

export const MANAGER_PANEL_MODULE = 'manager-panel';
export const UPCOMING_DAYS = 7;
export const MAX_TERMINATIONS = 10;

/**
 * Centros de custo da hierarquia abaixo de um usuário. `depth` 1 = gerido diretamente por ele.
 * @param {string} userId
 * @param {{ managers: { costCenter: string, userId: string }[], users: { id: string, collaboratorId?: string|null }[],
 *           people: { id: string, costCenter: string|null }[] }} data
 * @returns {Map<string, { code: string, depth: number, managerUserId: string }>} chave = código sem diferença de maiúsculas
 */
export function hierarchyBelow(userId, { managers, users, people }) {
  const centersOf = new Map();
  for (const entry of managers) centersOf.set(entry.userId, [...(centersOf.get(entry.userId) ?? []), entry.costCenter]);
  const usersOfPerson = new Map();
  for (const user of users) {
    if (user.collaboratorId) usersOfPerson.set(user.collaboratorId, [...(usersOfPerson.get(user.collaboratorId) ?? []), user.id]);
  }

  const peopleOf = new Map();
  for (const person of people) {
    if (!person.costCenter) continue;
    const key = caseInsensitiveKey(person.costCenter);
    peopleOf.set(key, [...(peopleOf.get(key) ?? []), person]);
  }

  const result = new Map();
  const visitedUsers = new Set([userId]);
  let frontier = [{ userId, depth: 1 }];
  while (frontier.length > 0) {
    const next = [];
    for (const { userId: manager, depth } of frontier) {
      for (const code of centersOf.get(manager) ?? []) {
        const key = caseInsensitiveKey(code);
        if (result.has(key)) continue;
        result.set(key, { code, depth, managerUserId: manager });
        for (const person of peopleOf.get(key) ?? []) {
          for (const below of usersOfPerson.get(person.id) ?? []) {
            if (visitedUsers.has(below)) continue;
            visitedUsers.add(below);
            next.push({ userId: below, depth: depth + 1 });
          }
        }
      }
    }

    frontier = next;
  }

  return result;
}

/**
 * @param {{ authorizer: object, managers: () => Promise<object[]>, users: () => Promise<object[]>,
 *   collaborators: { list: () => Promise<object[]> }, absenceStore: { listAbsences: Function },
 *   hrRecords: { list: (register: string) => Promise<object[]> }, pendingAbsences: () => Promise<object[]>,
 *   audit: { list: Function }, clock?: () => Date }} deps
 */
export function createManagerPanelService({
  authorizer,
  managers,
  users,
  collaborators,
  absenceStore,
  hrRecords,
  pendingAbsences,
  audit,
  clock = () => new Date(),
}) {
  async function terminationDate(personId) {
    const entries = await audit.list({ entityType: 'collaborator', entityId: personId });
    const last = entries.filter((entry) => entry.after?.status === 'terminated').at(-1);
    return last ? localDateTime(last.occurredAt).date : null;
  }

  return Object.freeze({
    async panel(identity) {
      await authorizer.ensure(identity, MANAGER_PANEL_MODULE, 'view');
      const today = localDateTime(clock()).date;
      const until = addDays(today, UPCOMING_DAYS);
      const [allManagers, allUsers, people] = await Promise.all([managers(), users(), collaborators.list()]);
      const centers = hierarchyBelow(identity.userId, { managers: allManagers, users: allUsers, people });
      const inScope = (person) => Boolean(person.costCenter) && centers.has(caseInsensitiveKey(person.costCenter));
      const team = people.filter(inScope);
      const current = team.filter((person) => person.status !== 'terminated');
      const ids = new Set(current.map((person) => person.id));
      const byId = new Map(team.map((person) => [person.id, person]));

      const regimes = new Map();
      for (const person of current) {
        const regime = person.employmentType || CLT;
        const row = regimes.get(regime) ?? { regime, active: 0, onLeave: 0 };
        if (person.status === 'on-leave') row.onLeave += 1;
        else row.active += 1;
        regimes.set(regime, row);
      }

      const [absences, types, pending] = await Promise.all([
        absenceStore.listAbsences({}),
        hrRecords.list(ABSENCE_TYPE_REGISTER),
        pendingAbsences(),
      ]);
      const typeName = new Map(types.map((record) => [record.id, record.name]));
      const approved = absences.filter((item) => item.status === ABSENCE_STATUS.approved && ids.has(item.collaboratorId));
      const present = (item) => ({
        collaboratorId: item.collaboratorId,
        name: byId.get(item.collaboratorId)?.name ?? '—',
        costCenter: byId.get(item.collaboratorId)?.costCenter ?? null,
        type: typeName.get(item.typeId) ?? '(tipo removido)',
        from: item.from,
        to: item.to,
      });
      const byName = (a, b) => a.name.localeCompare(b.name, 'pt-BR');
      const absentToday = approved
        .filter((item) => item.from <= today && today <= item.to)
        .map(present)
        .sort(byName);
      const upcoming = approved
        .filter((item) => item.from > today && item.from <= until)
        .map(present)
        .sort((a, b) => a.from.localeCompare(b.from) || byName(a, b));
      const queued = pending
        .map((request) => request.replay?.args?.input ?? {})
        .filter((input) => ids.has(input.collaboratorId))
        .map((input) => present(input))
        .sort((a, b) => a.from.localeCompare(b.from) || byName(a, b));

      const terminated = team.filter((person) => person.status === 'terminated');
      const terminations = (
        await Promise.all(
          terminated.map(async (person) => ({
            collaboratorId: person.id,
            name: person.name,
            costCenter: person.costCenter ?? null,
            date: await terminationDate(person.id),
          })),
        )
      )
        .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || byName(a, b))
        .slice(0, MAX_TERMINATIONS);

      const headcount = (code) => current.filter((person) => caseInsensitiveKey(person.costCenter) === caseInsensitiveKey(code)).length;
      return {
        today,
        until,
        centers: [...centers.values()]
          .map((center) => ({ code: center.code, direct: center.depth === 1, depth: center.depth, people: headcount(center.code) }))
          .sort((a, b) => a.depth - b.depth || a.code.localeCompare(b.code)),
        totals: {
          people: current.length,
          active: current.filter((person) => person.status !== 'on-leave').length,
          onLeave: current.filter((person) => person.status === 'on-leave').length,
          absentToday: absentToday.length,
          queued: queued.length,
          terminated: terminated.length,
        },
        regimes: [...regimes.values()].sort((a, b) => (a.regime === CLT ? -1 : b.regime === CLT ? 1 : a.regime.localeCompare(b.regime))),
        absentToday,
        upcoming,
        queued,
        terminations,
        vacancies: null, // quadro aprovado ainda fictício (ON3-2)
      };
    },
  });
}
