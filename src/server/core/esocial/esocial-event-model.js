// F41 — Modelo NORMALIZADO dos eventos do eSocial usados na checagem (independente do formato XML).
// Fronteira: XML → leitor (adaptador) → evento normalizado → núcleo (validação + comparação).
// O núcleo não confia no leitor: valida o formato normalizado antes de gravar ou comparar.
import { ValidationError } from '../shared/errors.js';
import { parseDate } from '../shared/values.js';

/** Eventos suportados (D39). */
export const EVENT_TYPES = Object.freeze(['S-2200', 'S-2299', 'S-1200']);

/**
 * @typedef {{ type: 'S-2200', eventId: string, employer: string|null, signatureVerified: boolean, cpf: string, registration: string,
 *             admissionDate: string, jobTitle: string|null, cbo: string|null, fixedSalary: number|null }} AdmissionEvent
 * @typedef {{ type: 'S-2299', eventId: string, employer: string|null, signatureVerified: boolean, cpf: string, registration: string,
 *             terminationDate: string, reasonCode: string|null }} TerminationEvent
 * @typedef {{ type: 'S-1200', eventId: string, employer: string|null, signatureVerified: boolean, cpf: string, period: string,
 *             items: { registration: string, rubric: string, rubricTable: string|null, amount: number }[] }} RemunerationEvent
 */

const invalid = (field) => new ValidationError('event-invalid', `Evento normalizado inválido no campo "${field}".`, { field });
const text = (value, field) => {
  if (typeof value !== 'string' || value.trim() === '') throw invalid(field);
  return value;
};
const optionalText = (value, field) => {
  if (value !== null && value !== undefined && typeof value !== 'string') throw invalid(field);
  return value ?? null;
};
const date = (value, field) => {
  if (parseDate(value) !== value) throw invalid(field);
  return value;
};
const amount = (value, field) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw invalid(field);
  return value;
};

/** Valida e copia um evento normalizado vindo de qualquer leitor. Campos desconhecidos são descartados. */
export function normalizeEsocialEvent(input) {
  // Cópia simples primeiro: cada propriedade é lida uma única vez (getters/proxies não mudam valores entre leituras).
  let event;
  try {
    event = structuredClone(input);
  } catch {
    throw invalid('evento');
  }

  const type = event?.type;
  if (!EVENT_TYPES.includes(type)) {
    throw invalid('type');
  }

  const base = {
    type,
    eventId: text(event.eventId, 'eventId'),
    employer: optionalText(event.employer, 'employer'),
    // 1.1-A14 (P-141): tipo do empregador e o estabelecimento (S-2200: localTrabGeral; S-1200: ideEstabLot), quando vierem.
    employerType: optionalText(event.employerType, 'employerType'),
    establishmentType: optionalText(event.establishmentType, 'establishmentType'),
    establishment: optionalText(event.establishment, 'establishment'),
    layoutVersion: optionalText(event.layoutVersion, 'layoutVersion'), // b9: versão do leiaute (P-29)
    signatureVerified: event.signatureVerified === true,
    cpf: text(event.cpf, 'cpf'),
  };

  if (type === 'S-2200') {
    return {
      ...base,
      registration: text(event.registration, 'registration'),
      admissionDate: date(event.admissionDate, 'admissionDate'),
      jobTitle: optionalText(event.jobTitle, 'jobTitle'),
      cbo: optionalText(event.cbo, 'cbo'),
      fixedSalary: event.fixedSalary === null || event.fixedSalary === undefined ? null : amount(event.fixedSalary, 'fixedSalary'),
    };
  }

  if (type === 'S-2299') {
    return {
      ...base,
      registration: text(event.registration, 'registration'),
      terminationDate: date(event.terminationDate, 'terminationDate'),
      reasonCode: optionalText(event.reasonCode, 'reasonCode'),
    };
  }

  if (typeof event.period !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(event.period) || !Array.isArray(event.items)) {
    throw invalid('period');
  }

  return {
    ...base,
    period: event.period,
    items: event.items.map((item) => ({
      registration: text(item?.registration, 'items.registration'),
      rubric: text(item?.rubric, 'items.rubric'),
      rubricTable: optionalText(item?.rubricTable, 'items.rubricTable'),
      amount: amount(item?.amount, 'items.amount'),
    })),
  };
}

/** Referências de vínculo do evento (para a correspondência com o cadastro). S-1200 pode ter mais de uma matrícula. */
export function eventReferences(event) {
  if (event.type === 'S-1200') {
    const registrations = [...new Set(event.items.map((item) => item.registration))];
    return registrations.map((registration) => ({
      cpf: event.cpf,
      registration,
      employer: event.employer,
      companyCode: event.companyCode ?? null,
    }));
  }

  // b8 (D55): companyCode = código da empresa do cadastro, achado pela raiz do CNPJ do XML ("Empresas do grupo").
  return [{ cpf: event.cpf, registration: event.registration, employer: event.employer, companyCode: event.companyCode ?? null }];
}

/**
 * Evento SEM valores salariais (P-72): o salário fixo do S-2200 e o valor de cada rubrica do S-1200 são descartados logo
 * depois da leitura. Nesta fase ninguém vê esses valores — nem o DP; a comparação de salário fica pendente (P-28).
 * Quando P-28 e P-48 forem decididas, o acesso virá de uma permissão da matriz, nunca do código do perfil.
 */
export function withoutSalaryValues(event) {
  if (event.type === 'S-2200') {
    const rest = { ...event };
    delete rest.fixedSalary;
    return rest;
  }

  if (event.type === 'S-1200') {
    return {
      ...event,
      items: event.items.map((item) => ({ registration: item.registration, rubric: item.rubric, rubricTable: item.rubricTable })),
    };
  }

  return event;
}
