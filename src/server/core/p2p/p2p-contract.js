// AK-4 (Bruno, 26/11) — Contrato da API do P2P (v1, entregue pelo Jefferson; D27), visto pelo núcleo: a porta da ORIGEM (API
// real ou simulador) e a conferência de cada item recebido. Só o evento de ACESSO entra (P4): nunca imagem facial, modelo ou
// vetor biométrico, e a API não manda CPF, nome nem foto. Por minimização, a placa do veículo também não entra: a leitura
// nunca pede include_vehicle e o item conferido não tem campo de placa. [DECISÃO TÉCNICA DE SEGURANÇA]
// Item inválido não entra: vira falha contada, com o event_id e o motivo (nunca o valor recebido).
import { DomainError } from '../shared/errors.js';

/** Janela máxima de uma consulta (a API responde 422 acima disso). */
export const P2P_MAX_WINDOW_DAYS = 7;
export const P2P_DIRECTIONS = Object.freeze(['entry', 'exit', 'unknown']);
export const P2P_RESULTS = Object.freeze(['granted', 'denied', 'unknown']);
export const P2P_PASSAGES = Object.freeze(['pedestrian', 'vehicle', 'unknown']);
/** Situação da ligação do evento com o cadastro (AK-5). A ligação em si vem depois do aceite da Onda 1. */
export const P2P_LINK_STATUS = Object.freeze({ pending: 'pending', linked: 'linked', ambiguous: 'ambiguous', notFound: 'not-found' });

const MAX_ID = 64;
const MAX_REGISTRATION = 30;
const MAX_UNIT = 20;
const MAX_LOCAL = 100;
const MAX_NAME = 200;
const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/;
const EVENT_ID = /^(resident|invite)-[0-9A-Za-z_-]{1,50}$/;
const POINT_ID = /^(fx|eq|local)-[0-9A-Za-z_.-]{1,50}$/;
const PERSON_ID = /^(person|invite)-[0-9A-Za-z_-]{1,30}$/;

/** A origem não respondeu, recusou a chave ou a configuração dela está indisponível. A próxima leitura tenta de novo. */
export class P2pSourceUnavailableError extends DomainError {
  constructor(message = 'O P2P não respondeu.', details = {}) {
    super('p2p-source-unavailable', message, details);
  }
}

/** A origem pediu para esperar (HTTP 429). retryAfterSeconds vem do header Retry-After. */
export class P2pRateLimitedError extends DomainError {
  constructor(retryAfterSeconds) {
    super('p2p-rate-limited', `O P2P pediu para esperar ${retryAfterSeconds} s (limite de chamadas por minuto).`, { retryAfterSeconds });
  }
}

/**
 * Porta da origem (o adaptador implementa):
 *   health() → Promise<boolean>
 *   units() → Promise<{ unitId, code, name }[]>
 *   accessPoints() → Promise<object[]>                       (itens crus; conferir com parseAccessPoint)
 *   accessEventsPage({ from, to, cursor, limit }) → Promise<{ items: object[], nextCursor: string|null, hasMore: boolean }>
 * from/to: instantes (Date), fim exclusivo, janela de até P2P_MAX_WINDOW_DAYS. Lança P2pSourceUnavailableError ou
 * P2pRateLimitedError.
 */

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const optional = (value) => (value === null || value === undefined ? null : text(String(value)));

/** Janelas de até 7 dias que cobrem [from, to). */
export function splitWindow(from, to) {
  const start = from.getTime();
  const end = to.getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    throw new DomainError('invalid-window', 'A janela de leitura do P2P precisa ter o fim depois do início.');
  }

  const step = P2P_MAX_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const windows = [];
  for (let cursor = start; cursor < end; cursor += step) {
    windows.push({ from: new Date(cursor), to: new Date(Math.min(cursor + step, end)) });
  }

  return windows;
}

/**
 * Confere e normaliza um evento de acesso. A matrícula (external_employee_id) vem sem empresa: a ligação com o cadastro é
 * feita depois, pela matrícula e pela unidade/local da passagem (AK-5); aqui o evento nasce "pending".
 * @returns {{ ok: true, record: object } | { ok: false, eventId: string|null, reason: string }}
 */
export function parseAccessEvent(item) {
  const rawId = text(item?.event_id);
  const fail = (reason) => ({ ok: false, eventId: rawId === '' ? null : rawId.slice(0, MAX_ID), reason });
  if (item === null || typeof item !== 'object' || Array.isArray(item)) return fail('Item que não é um objeto.');
  if (!EVENT_ID.test(rawId)) return fail('event_id ausente ou fora do formato (resident-… ou invite-…).');

  const occurred = text(item.occurred_at);
  const occurredAt = ISO_WITH_OFFSET.test(occurred) ? new Date(occurred) : null;
  if (occurredAt === null || Number.isNaN(occurredAt.getTime())) return fail('occurred_at ausente ou sem fuso (ISO 8601 com offset).');

  const person = item.person;
  if (person !== null && person !== undefined && (typeof person !== 'object' || Array.isArray(person))) {
    return fail('person fora do formato.');
  }

  const personId = optional(person?.p2p_person_id);
  if (personId !== null && !PERSON_ID.test(personId)) return fail('p2p_person_id fora do formato.');
  const registration = optional(person?.external_employee_id);
  if (registration !== null && (registration === '' || registration.length > MAX_REGISTRATION)) {
    return fail(`external_employee_id vazio ou com mais de ${MAX_REGISTRATION} caracteres.`);
  }

  const isInvite = rawId.startsWith('invite-');
  if (isInvite && registration !== null) return fail('Convite com matrícula (a API manda sempre nula no convite).');

  const unitId = text(item.unit_id);
  if (unitId === '' || unitId.length > MAX_UNIT) return fail('unit_id ausente.');
  const local = optional(item.local);
  if (local !== null && local.length > MAX_LOCAL) return fail(`local com mais de ${MAX_LOCAL} caracteres.`);
  const accessPointId = optional(item.access_point_id);
  if (accessPointId !== null && !POINT_ID.test(accessPointId)) return fail('access_point_id fora do formato.');

  const direction = text(item.direction);
  if (!P2P_DIRECTIONS.includes(direction)) return fail('direction fora da lista (entry, exit, unknown).');
  const result = text(item.result);
  if (!P2P_RESULTS.includes(result)) return fail('result fora da lista (granted, denied, unknown).');
  const passage = text(item.passage) || 'unknown';
  if (!P2P_PASSAGES.includes(passage)) return fail('passage fora da lista (pedestrian, vehicle).');

  // Só os campos acima entram. Qualquer outro campo do item (inclusive vehicle.plate) é descartado aqui.
  return {
    ok: true,
    record: Object.freeze({
      eventId: rawId,
      kind: isInvite ? 'invite' : 'resident',
      occurredAt,
      p2pPersonId: personId,
      externalEmployeeId: registration,
      unitId,
      local,
      accessPointId,
      direction,
      result,
      passage,
    }),
  };
}

/**
 * Confere e normaliza um ponto de acesso (faixa).
 * @returns {{ ok: true, record: object } | { ok: false, accessPointId: string|null, reason: string }}
 */
export function parseAccessPoint(item) {
  const rawId = text(item?.access_point_id);
  const fail = (reason) => ({ ok: false, accessPointId: rawId === '' ? null : rawId.slice(0, MAX_ID), reason });
  if (item === null || typeof item !== 'object' || Array.isArray(item)) return fail('Item que não é um objeto.');
  if (!POINT_ID.test(rawId)) return fail('access_point_id ausente ou fora do formato.');
  const name = text(item.name);
  if (name === '' || name.length > MAX_NAME) return fail(`name ausente ou com mais de ${MAX_NAME} caracteres.`);
  const code = text(item.code) || name;
  if (code.length > MAX_NAME) return fail(`code com mais de ${MAX_NAME} caracteres.`);
  const unitId = text(item.unit_id);
  if (unitId === '' || unitId.length > MAX_UNIT) return fail('unit_id ausente.');
  const direction = text(item.direction) || 'unknown';
  if (!P2P_DIRECTIONS.includes(direction)) return fail('direction fora da lista (entry, exit, unknown).');
  const passage = text(item.passage) || 'unknown';
  if (!P2P_PASSAGES.includes(passage)) return fail('passage fora da lista (pedestrian, vehicle).');
  return { ok: true, record: Object.freeze({ accessPointId: rawId, code, name, unitId, direction, passage }) };
}
