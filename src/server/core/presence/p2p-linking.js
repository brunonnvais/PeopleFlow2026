// Onda 3 / O3-3 — Ligação dos eventos do P2P com o cadastro (AK-5, Bruno 26/11): a matrícula do evento
// (external_employee_id) é casada com o cadastro TAMBÉM pela unidade/local da passagem. Quando a matrícula e o local não
// apontam para um único colaborador ativo, o evento fica sem ligação ("ambíguo" ou "não encontrado") e vai para as
// pendências do RH.
//
// [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] como o "local" desempata (a v2.4 e a AK-5 não dizem o campo):
// - candidatos = colaboradores não desligados com a mesma matrícula (sem diferença de maiúsculas e espaços);
// - um só candidato → ligado;
// - mais de um → fica o que tem a "unidade" do cadastro igual à unidade do ponto de acesso cadastrado pelo RH (O3-1, pelo
//   código no P2P) ou ao "local" que veio no evento (comparação sem acento nem maiúsculas); um só → ligado, senão ambíguo.
// Convite (visitante) e evento sem matrícula nunca se ligam a colaborador: ficam "não encontrado".
import { comparableText } from '../shared/values.js';
import { P2P_LINK_STATUS } from '../p2p/p2p-contract.js';
import { ACCESS_POINT_UNITS } from './access-points.js';

export const registrationKey = (value) => comparableText(value).replace(/\s+/g, '');
/** Onda 3 / O3-4: o "local" de uma passagem para a ligação à mão (o local do P2P; sem ele, o ponto). */
export const placeOf = (event) => event.local ?? event.accessPointId ?? '—';
/** Onda 3 / O3-4: as ligações à mão ficam guardadas como itens de cadastro do RH (sem tela de cadastro própria). */
export const P2P_MANUAL_LINK_REGISTER = 'p2p-person-links';
/** Itens ativos do registro de ligações à mão → mapa manualLinkKey → colaborador. */
export const manualLinksOf = (records) =>
  new Map(records.filter((record) => record.active !== false).map((record) => [record.uniqueKey, record.data.collaboratorId]));
/** Chave da ligação à mão: matrícula + local (sem diferença de maiúsculas, acentos e espaços). */
export const manualLinkKey = (registration, place) => `${registrationKey(registration)}|${comparableText(place)}`;

/**
 * Mapa código no P2P → ponto de acesso do cadastro do RH (só os ativos que têm o código).
 * @param {{ active: boolean, name: string, data: { p2pCode: string|null, unit: string, level: string, kind: string } }[]} records
 */
export function pointsByP2pCode(records) {
  const map = new Map();
  for (const record of records) {
    if (record.active === false || !record.data?.p2pCode) continue;
    map.set(record.data.p2pCode, {
      id: record.id,
      name: record.name,
      kind: record.data.kind,
      unit: record.data.unit,
      unitLabel: ACCESS_POINT_UNITS[record.data.unit] ?? null,
      level: record.data.level,
    });
  }

  return map;
}

/**
 * Decide a ligação de cada evento. Devolve só os que mudam (para gravar).
 * @param {object[]} events eventos do repositório (eventId, kind, externalEmployeeId, accessPointId, local, linkStatus, collaboratorId)
 * @param {{ people: object[], points: Map<string, object>, manual?: Map<string, string> }} data people: cadastro (id,
 *   registration, unit, status); manual: Onda 3 / O3-4 — ligações feitas à mão pelo RH (manualLinkKey → colaborador), que
 *   valem antes da regra automática e também para as próximas passagens da matrícula naquele local
 * @returns {{ eventId: string, collaboratorId: string|null, linkStatus: string }[]}
 */
export function linkEvents(events, { people, points, manual = new Map() }) {
  const byRegistration = new Map();
  for (const person of people) {
    if (person.status === 'terminated' || !person.registration) continue;
    const key = registrationKey(person.registration);
    byRegistration.set(key, [...(byRegistration.get(key) ?? []), person]);
  }

  const changes = [];
  for (const event of events) {
    const decision = decide(event, byRegistration, points, manual);
    if (decision.linkStatus !== event.linkStatus || decision.collaboratorId !== (event.collaboratorId ?? null)) {
      changes.push({ eventId: event.eventId, ...decision });
    }
  }

  return changes;
}

function decide(event, byRegistration, points, manual) {
  const none = (linkStatus) => ({ collaboratorId: null, linkStatus });
  if (event.kind === 'invite' || !event.externalEmployeeId) return none(P2P_LINK_STATUS.notFound);
  const candidates = byRegistration.get(registrationKey(event.externalEmployeeId)) ?? [];
  // a ligação à mão só vale enquanto a pessoa escolhida continuar candidata (mesma matrícula, não desligada)
  const chosen = manual.get(manualLinkKey(event.externalEmployeeId, placeOf(event)));
  if (chosen && candidates.some((person) => person.id === chosen)) return { collaboratorId: chosen, linkStatus: P2P_LINK_STATUS.linked };
  if (candidates.length === 0) return none(P2P_LINK_STATUS.notFound);
  if (candidates.length === 1) return { collaboratorId: candidates[0].id, linkStatus: P2P_LINK_STATUS.linked };

  const places = new Set(
    [points.get(event.accessPointId ?? '')?.unitLabel, event.local].filter(Boolean).map((value) => comparableText(value)),
  );
  const matching = candidates.filter((person) => person.unit && places.has(comparableText(person.unit)));
  if (matching.length === 1) return { collaboratorId: matching[0].id, linkStatus: P2P_LINK_STATUS.linked };
  return none(P2P_LINK_STATUS.ambiguous);
}
