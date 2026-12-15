// Onda 2 / B2b (05; D28 = ControlID/RHiD) — Contrato da API do RHiD visto pelo núcleo, no padrão do P2P (AK-4): a porta da
// ORIGEM (API real ou simulador), a lista do que a leitura pode chamar e a conferência de cada item recebido.
//
// Fonte: resumo do Swagger "RHiD API" (build 26.11.24) em docs/planos/1.2.10-e-onda-2-plano-07-12.md. A Control iD não publica o
// Swagger (o endereço base responde "metadata publishing disabled", 08/12). [PENDÊNCIA TÉCNICA] os nomes de campo que o resumo
// não traz estão TODOS em RHID_FIELDS, para conferir num lugar só quando a Control iD responder (perguntas do plano).
//
// [DECISÃO TÉCNICA DE SEGURANÇA]
// - Somente leitura: a lista abaixo é tudo o que o adaptador chama. Qualquer outra rota ou método é recusado ANTES da rede.
// - Proibidos: GET /person/withtemplates e getpicture=true (biometria e foto, P4).
// - Do funcionário só entram id, CPF, matrícula e situação. Nome, PIS, foto, templates, senha, RFID, código de barras,
//   quantidade de templates, "isAdmin" e qualquer outro campo são descartados aqui (minimização).
// - Erros dizem a rota e o motivo, nunca o corpo nem a senha.
import { DomainError } from '../shared/errors.js';
import { isValidCpf } from '../shared/values.js';

/** Janela máxima de uma consulta (AFD e justificativas: até 90 dias). */
export const RHID_MAX_WINDOW_DAYS = 90;
/** O AFD vem por equipamento, a partir de um NSR, com até 50.000 linhas por chamada. */
export const RHID_MAX_AFD_LINES = 50_000;

/** Tudo o que a leitura pode chamar. `body`: só o login e a leitura das justificativas (POST usado como consulta). */
export const RHID_ALLOWED = Object.freeze([
  Object.freeze({ method: 'POST', route: 'login', body: true }),
  Object.freeze({ method: 'GET', route: 'device' }),
  Object.freeze({ method: 'GET', route: 'person' }),
  Object.freeze({ method: 'GET', route: 'justificationstype' }),
  Object.freeze({ method: 'POST', route: 'justifications', body: true }),
  Object.freeze({ method: 'GET', route: 'report/afd/download671' }),
]);
/** Campos do funcionário que NUNCA entram (além de tudo o que não está na lista de RHID_FIELDS.person). */
export const RHID_FORBIDDEN_FIELDS = Object.freeze(['templates', 'photo', 'password', 'rfid', 'barCode', 'numberOfTemplates', 'isAdmin']);

/**
 * [PENDÊNCIA TÉCNICA] nomes de campo a conferir com a Control iD. Os que vêm do resumo do plano: cpf, pis, registration, status,
 * inicio, fim, excluded, nsrInicial, getpicture, templates, photo, password, rfid, barCode, numberOfTemplates, isAdmin.
 * Os demais são a leitura mais provável e estão marcados com "?".
 */
// nomes de campo do login (não são valores)
const LOGIN_SECRET_FIELD = 'password';
const LOGIN_ACCESS_TOKEN_FIELD = 'accessToken';
export const RHID_FIELDS = Object.freeze({
  login: Object.freeze({ email: 'email', password: LOGIN_SECRET_FIELD, domain: 'domain', token: LOGIN_ACCESS_TOKEN_FIELD }), // ? body e token
  list: 'records', // ? lista dentro do objeto (também aceita a lista pura)
  device: Object.freeze({ id: 'id', serial: 'serialNumber', timezone: 'timezone' }), // ? serialNumber, timezone
  person: Object.freeze({ id: 'id', cpf: 'cpf', registration: 'registration', status: 'status' }),
  justification: Object.freeze({
    id: 'id', // ?
    person: 'idPerson', // ?
    type: 'idJustificationType', // ?
    start: 'inicio',
    end: 'fim',
    approval: 'approvalStatus', // ?
    excluded: 'excluded',
  }),
  justificationType: Object.freeze({ id: 'id', name: 'name' }), // ?
  afd: Object.freeze({ device: 'idDevice', nsr: 'nsrInicial', from: 'dataInicial', to: 'dataFinal' }), // ? idDevice, datas
});

/** A origem não respondeu, recusou a credencial ou a configuração está indisponível. A próxima leitura tenta de novo. */
export class RhidSourceUnavailableError extends DomainError {
  constructor(message = 'O RHiD não respondeu.', details = {}) {
    super('rhid-source-unavailable', message, details);
  }
}

/** A origem pediu para esperar (HTTP 429). */
export class RhidRateLimitedError extends DomainError {
  constructor(retryAfterSeconds) {
    super('rhid-rate-limited', `O RHiD pediu para esperar ${retryAfterSeconds} s.`, { retryAfterSeconds });
  }
}

/** Chamada fora da lista (escrita, biometria, foto, rota desconhecida). Nunca chega à rede. */
export class RhidForbiddenCallError extends DomainError {
  constructor(method, route) {
    super('rhid-forbidden-call', `Chamada ao RHiD fora da lista de leitura: ${method} ${route}.`, { method, route });
  }
}

/**
 * Confere se a chamada está na lista. `route` sem barra inicial; a consulta não pode pedir foto.
 * @throws {RhidForbiddenCallError}
 */
export function assertAllowedCall(method, route, query = {}, hasBody = false) {
  const normalized = String(route ?? '').replace(/^\/+|\/+$/g, '');
  const allowed = RHID_ALLOWED.find((item) => item.method === method && item.route === normalized);
  if (!allowed || /withtemplates/i.test(normalized) || (hasBody && !allowed.body)) throw new RhidForbiddenCallError(method, normalized);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (/^getpicture$/i.test(key)) {
      if (String(value).toLowerCase() !== 'false') throw new RhidForbiddenCallError(method, `${normalized}?${key}`);
    } else if (/template|photo|picture/i.test(key)) throw new RhidForbiddenCallError(method, `${normalized}?${key}`);
  }

  return normalized;
}

/** CPF que a API manda como NÚMERO (perde o zero à esquerda): volta a 11 dígitos. */
export function cpfOfNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const text =
    typeof value === 'number' ? (Number.isSafeInteger(value) && value > 0 ? String(value) : '') : String(value).replace(/\D/g, '');
  if (text === '' || text.length > 11) return null;
  const cpf = text.padStart(11, '0');
  return isValidCpf(cpf) ? cpf : null;
}

const optionalText = (value, max) =>
  value === null || value === undefined || String(value).trim() === '' ? null : String(value).trim().slice(0, max);
const ISO_LIKE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,7})?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

/** Lista da resposta: a pura ou dentro de RHID_FIELDS.list. Outra forma: indisponível (não adivinha). */
export function listOf(json, label) {
  if (Array.isArray(json)) return json;
  if (json && Array.isArray(json[RHID_FIELDS.list])) return json[RHID_FIELDS.list];
  throw new RhidSourceUnavailableError(`RHiD: a resposta de ${label} não trouxe a lista.`);
}

/**
 * Funcionário: só id, CPF, matrícula e situação (nada de nome, PIS, foto, biometria).
 * @returns {{ ok: true, record: object } | { ok: false, personId: string|null, reason: string }}
 */
export function parsePerson(item) {
  const f = RHID_FIELDS.person;
  const id = item && typeof item === 'object' && !Array.isArray(item) ? optionalText(item[f.id], 40) : null;
  if (!id) return { ok: false, personId: null, reason: 'Funcionário sem id.' };
  const cpf = cpfOfNumber(item[f.cpf]);
  if (item[f.cpf] !== null && item[f.cpf] !== undefined && item[f.cpf] !== '' && !cpf)
    return { ok: false, personId: id, reason: 'CPF inválido.' };
  return {
    ok: true,
    record: Object.freeze({
      personId: id,
      cpf,
      registration: optionalText(item[f.registration], 30),
      status: optionalText(item[f.status], 20),
    }),
  };
}

/** Justificativa (o mais próximo de "afastamento" que a API tem). Datas como vieram (o fuso é a pergunta 5). */
export function parseJustification(item) {
  const f = RHID_FIELDS.justification;
  const id = item && typeof item === 'object' && !Array.isArray(item) ? optionalText(item[f.id], 40) : null;
  if (!id) return { ok: false, justificationId: null, reason: 'Justificativa sem id.' };
  const personId = optionalText(item[f.person], 40);
  if (!personId) return { ok: false, justificationId: id, reason: 'Justificativa sem funcionário.' };
  const start = optionalText(item[f.start], 40);
  const end = optionalText(item[f.end], 40);
  if (!start || !ISO_LIKE.test(start) || (end !== null && !ISO_LIKE.test(end)))
    return { ok: false, justificationId: id, reason: 'Início ou fim fora do formato.' };
  return {
    ok: true,
    record: Object.freeze({
      justificationId: id,
      personId,
      typeId: optionalText(item[f.type], 40),
      start,
      end,
      approval: optionalText(item[f.approval], 20),
      excluded: item[f.excluded] === true,
    }),
  };
}

/** Janelas de até 90 dias (datas aaaa-mm-dd inclusivas). */
export function splitDays(from, to, maxDays = RHID_MAX_WINDOW_DAYS) {
  const day = 86_400_000;
  const start = Date.parse(`${from}T12:00:00Z`);
  const end = Date.parse(`${to}T12:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start)
    throw new DomainError('invalid-window', 'A janela de leitura do RHiD precisa ter o fim depois do início.');
  const windows = [];
  for (let cursor = start; cursor <= end; cursor += maxDays * day) {
    windows.push({
      from: new Date(cursor).toISOString().slice(0, 10),
      to: new Date(Math.min(cursor + (maxDays - 1) * day, end)).toISOString().slice(0, 10),
    });
  }

  return windows;
}
