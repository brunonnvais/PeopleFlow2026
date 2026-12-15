// Onda 3 / O3-4 (AK-5, Bruno 26/11: "o que ficar ambíguo vai para Pendências, para o RH ligar à mão") — Passagens do P2P sem
// ligação com o cadastro e a ligação à mão.
//
// - Pendências: as passagens de colaborador (não visitante) sem ligação, agrupadas por matrícula e local. "Ambígua" = a
//   matrícula existe em mais de um colaborador e o local não desempatou; "Não encontrada" = a matrícula não está no cadastro
//   (o caminho é completar o cadastro, não ligar à mão).
// - Ligar à mão: só as ambíguas, e só a um dos colaboradores com aquela matrícula. Vira pedido na fila; outra pessoa do RH
//   aprova (D10, D51; mesma etapa dos cadastros do RH, P-125). Aprovado, liga as passagens daquela matrícula naquele local e
//   vale também para as próximas. [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] a ligação valer para as próximas passagens do mesmo local.
// - Quem vê e liga: "Passagens sem ligação × ver / editar". Nada de visitante, imagem ou dado biométrico.
import { randomUUID } from 'node:crypto';
import { NotFoundError, ValidationError } from '../shared/errors.js';
import { applyChange } from '../shared/apply-change.js';
import { caseInsensitiveKey, normalizeText } from '../shared/values.js';
import { defineGrid } from '../grid/grid.js';
import { gridPage } from '../absences/absence-grids.js';
import { P2P_LINK_STATUS } from '../p2p/p2p-contract.js';
import { localDateTime } from '../time-clock/timeline.js';
import { P2P_MANUAL_LINK_REGISTER, manualLinkKey, placeOf, registrationKey } from './p2p-linking.js';

export const P2P_LINKS_MODULE = 'p2p-links';
export const P2P_LINK_ENTITY = 'p2p-person-link';
const SITUATION = Object.freeze({ ambiguous: 'Ambígua', notFound: 'Não encontrada' });
const MAX_TEXT = 100;

export const PENDING_PASSAGES_GRID = defineGrid({
  id: 'passagens-sem-ligacao',
  columns: [
    { key: 'matricula', label: 'Matrícula', type: 'text', field: 'registration', filter: true, searchable: true, principal: true },
    { key: 'local', label: 'Local', type: 'text', field: 'place', filter: true, searchable: true, secondary: true },
    {
      key: 'situacao',
      label: 'Situação',
      type: 'list',
      field: 'situation',
      filter: true,
      options: [
        { value: 'ambigua', stored: SITUATION.ambiguous, label: SITUATION.ambiguous, tone: 'pendente' },
        { value: 'nao-encontrada', stored: SITUATION.notFound, label: SITUATION.notFound, tone: 'aguardando' },
      ],
    },
    { key: 'passagens', label: 'Passagens', type: 'number', field: 'passages' },
    { key: 'candidatos', label: 'Colaboradores com a matrícula', type: 'number', field: 'candidates' },
    { key: 'primeira', label: 'Primeira', type: 'text', field: 'first', nowrap: true },
    { key: 'ultima', label: 'Última', type: 'text', field: 'last', nowrap: true },
    { key: 'fila', label: 'Pedido', type: 'text', field: 'queued' },
  ],
  defaultSort: { key: 'matricula', direction: 'asc' },
});

const br = ({ date, time }) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)} ${time}`;
const lockKeyOf = (key) => `p2p-link:${key}`;

/**
 * @param {{ p2pStore: object, collaborators: { list: () => Promise<object[]> }, hrRecords: object,
 *   pendingRequests: () => Promise<object[]>, authorizer: object, gate: object, audit: object, transaction?: Function,
 *   newId?: () => string }} deps
 */
export function createP2pLinkService({
  p2pStore,
  collaborators,
  hrRecords,
  pendingRequests,
  authorizer,
  gate,
  audit,
  transaction,
  newId = randomUUID,
}) {
  const activeWith = (people, registration) =>
    people.filter(
      (person) =>
        person.status !== 'terminated' && person.registration && registrationKey(person.registration) === registrationKey(registration),
    );

  /** Grupos matrícula + local das passagens de colaborador sem ligação. */
  async function groups() {
    const [events, people] = await Promise.all([p2pStore.listEvents({ unlinkedOnly: true }), collaborators.list()]);
    const map = new Map();
    for (const event of events) {
      if (event.kind === 'invite' || !event.externalEmployeeId) continue;
      if (event.linkStatus !== P2P_LINK_STATUS.ambiguous && event.linkStatus !== P2P_LINK_STATUS.notFound) continue;
      const place = placeOf(event);
      const key = manualLinkKey(event.externalEmployeeId, place);
      const group = map.get(key) ?? { key, registration: event.externalEmployeeId, place, events: [], ambiguous: false };
      group.events.push(event);
      if (event.linkStatus === P2P_LINK_STATUS.ambiguous) group.ambiguous = true;
      map.set(key, group);
    }

    return { groups: map, people };
  }

  async function findGroup(registration, place) {
    const { groups: map, people } = await groups();
    const group = map.get(manualLinkKey(registration, place));
    if (!group) throw new NotFoundError();
    return { group, candidates: activeWith(people, group.registration) };
  }

  const text = (value, field, label) => {
    const result = normalizeText(String(value ?? ''));
    if (result === '' || result.length > MAX_TEXT) throw new ValidationError('invalid-field', `Informe ${label}.`, { field });
    return result;
  };

  return Object.freeze({
    /** Pendências no grid padrão (F38). */
    async pending(identity, entries) {
      await authorizer.ensure(identity, P2P_LINKS_MODULE, 'view');
      const [{ groups: map, people }, queued] = await Promise.all([groups(), pendingRequests()]);
      const queuedKeys = new Set(queued.map((request) => caseInsensitiveKey(request.lockKey)));
      const rows = [...map.values()].map((group) => {
        const times = group.events.map((event) => event.occurredAt).sort();
        return {
          id: `${group.registration}|${group.place}`,
          registration: group.registration,
          place: group.place,
          situation: group.ambiguous ? SITUATION.ambiguous : SITUATION.notFound,
          passages: group.events.length,
          candidates: activeWith(people, group.registration).length,
          first: br(localDateTime(times[0])),
          last: br(localDateTime(times.at(-1))),
          queued: queuedKeys.has(caseInsensitiveKey(lockKeyOf(group.key))) ? 'Na fila' : '',
        };
      });
      return { ...gridPage(PENDING_PASSAGES_GRID, rows, entries), canLink: await authorizer.can(identity, P2P_LINKS_MODULE, 'edit') };
    },

    /** Os colaboradores que podem receber as passagens de uma matrícula num local (mesma matrícula, não desligados). */
    async candidates(identity, raw) {
      await authorizer.ensure(identity, P2P_LINKS_MODULE, 'edit');
      const { group, candidates } = await findGroup(text(raw.matricula, 'matricula', 'a matrícula'), text(raw.local, 'local', 'o local'));
      return {
        registration: group.registration,
        place: group.place,
        ambiguous: group.ambiguous,
        candidates: candidates.map((person) => ({
          id: person.id,
          name: person.name,
          companyCode: person.companyCode ?? null,
          unit: person.unit ?? null,
          costCenter: person.costCenter ?? null,
        })),
      };
    },

    /** Ligar à mão (vira pedido; outra pessoa do RH aprova). */
    async link(identity, raw, correlationId, { approval = null, recordId = null } = {}) {
      await authorizer.ensure(identity, P2P_LINKS_MODULE, 'edit');
      const registration = text(raw.matricula, 'matricula', 'a matrícula');
      const place = text(raw.local, 'local', 'o local');
      const { group, candidates } = await findGroup(registration, place);
      if (!group.ambiguous) {
        throw new ValidationError(
          'not-ambiguous',
          'Só as passagens ambíguas são ligadas à mão. A matrícula que não está no cadastro se resolve completando o cadastro.',
          { field: 'matricula' },
        );
      }

      const chosen = candidates.find((person) => person.id === raw.colaborador);
      if (!chosen)
        throw new ValidationError('invalid-collaborator', 'Escolha um dos colaboradores com esta matrícula.', { field: 'colaborador' });
      const existing = await hrRecords.findByKey(P2P_MANUAL_LINK_REGISTER, group.key);
      const id = existing?.id ?? recordId ?? newId();
      const args = { matricula: registration, local: place, colaborador: chosen.id };
      return applyChange(
        { gate, audit, transaction },
        {
          actorUserId: identity.userId,
          actorLogin: identity.login,
          module: P2P_LINKS_MODULE,
          entityType: P2P_LINK_ENTITY,
          operation: existing ? 'update' : 'create',
          entityId: id,
          correlationId,
          approval,
          proposal: {
            label: `Ligar à mão as passagens da matrícula ${group.registration} em ${group.place}`,
            lockKey: lockKeyOf(group.key),
            before: { situacao: SITUATION.ambiguous, passagens: group.events.length },
            after: { colaborador: chosen.name, unidade: chosen.unit ?? null, centroCusto: chosen.costCenter ?? null },
            replay: { action: 'link', args: { ...args, recordId: id } },
            routing: { steps: [{ kind: 'hr' }] }, // P-125: outra pessoa do RH aprova
          },
        },
        async () => {
          const record = {
            id,
            register: P2P_MANUAL_LINK_REGISTER,
            name: `${group.registration} · ${group.place}`.slice(0, MAX_TEXT),
            uniqueKey: group.key,
            active: true,
            data: { registration: group.registration, place: group.place, collaboratorId: chosen.id },
            version: (existing?.version ?? 0) + 1,
          };
          await hrRecords.save(record, existing?.version ?? 0);
          await p2pStore.setLinks(
            group.events.map((event) => ({ eventId: event.eventId, collaboratorId: chosen.id, linkStatus: P2P_LINK_STATUS.linked })),
          );
          return {
            before: existing ? { colaborador: existing.data.collaboratorId } : null,
            after: { matricula: group.registration, local: group.place, colaborador: chosen.id, passagens: group.events.length },
            result: { id, linked: group.events.length },
          };
        },
      );
    },
  });
}

export const p2pLinkExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { action, args } = request.replay;
  if (action === 'link') return service.link(identity, args, request.correlationId, { approval, recordId: args.recordId });
  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};
