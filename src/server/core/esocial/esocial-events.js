// F41 / D39 — Leitura dos eventos do eSocial baixados do portal pelo DP: S-2200 (admissão), S-2299 (desligamento), S-1200 (remuneração).
// Só os campos usados na checagem. Erros dizem qual elemento falta, nunca o valor. Assinatura não verificada (P-29).
import { childAt, childrenNamed, findFirst, findFirstWhere, parseXml, textAt } from './xml-reader.js';
import { ValidationError } from '../shared/errors.js';
import { parseDate } from '../shared/values.js';

/** Elemento do evento → código do evento. */
export const SUPPORTED_EVENTS = Object.freeze({ evtAdmissao: 'S-2200', evtDeslig: 'S-2299', evtRemun: 'S-1200' });

const incomplete = (element) =>
  new ValidationError('event-incomplete', `Evento do eSocial sem o elemento obrigatório "${element}".`, { field: element });

function required(node, path) {
  const value = textAt(node, path);
  if (value === null) {
    throw incomplete(path.split('/').at(-1));
  }

  return value;
}

function requiredDate(node, path) {
  const date = parseDate(required(node, path));
  if (!date) {
    throw new ValidationError('event-invalid-date', `Data inválida no elemento "${path.split('/').at(-1)}".`, { field: path });
  }

  return date;
}

function optionalAmount(node, path) {
  const value = textAt(node, path);
  if (value === null) {
    return null;
  }

  const amount = Number(value);
  if (!Number.isFinite(amount)) {
    throw new ValidationError('event-invalid-amount', `Valor inválido no elemento "${path.split('/').at(-1)}".`, { field: path });
  }

  return amount;
}

function readAdmission(event) {
  return {
    cpf: required(event, 'trabalhador/cpfTrab'),
    registration: required(event, 'vinculo/matricula'),
    admissionDate: requiredDate(event, 'vinculo/infoRegimeTrab/infoCeletista/dtAdm'),
    jobTitle: textAt(event, 'vinculo/infoContrato/nmCargo'),
    cbo: textAt(event, 'vinculo/infoContrato/CBOCargo'),
    fixedSalary: optionalAmount(event, 'vinculo/infoContrato/remuneracao/vrSalFx'),
  };
}

function readTermination(event) {
  return {
    cpf: required(event, 'ideVinculo/cpfTrab'),
    registration: required(event, 'ideVinculo/matricula'),
    terminationDate: requiredDate(event, 'infoDeslig/dtDeslig'),
    reasonCode: textAt(event, 'infoDeslig/mtvDeslig'),
  };
}

function readRemuneration(event) {
  const period = required(event, 'ideEvento/perApur');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
    throw new ValidationError('event-invalid-period', 'Período de apuração inválido.', { field: 'perApur' });
  }

  const items = [];
  for (const demonstrative of childrenNamed(event, 'dmDev')) {
    for (const establishment of childrenNamed(childAt(demonstrative, 'infoPerApur'), 'ideEstabLot')) {
      for (const remuneration of childrenNamed(establishment, 'remunPerApur')) {
        const registration = required(remuneration, 'matricula');
        for (const item of childrenNamed(remuneration, 'itensRemun')) {
          const amount = optionalAmount(item, 'vrRubr');
          if (amount === null) {
            throw incomplete('vrRubr');
          }

          items.push({ registration, rubric: required(item, 'codRubr'), rubricTable: textAt(item, 'ideTabRubr'), amount });
        }
      }
    }
  }

  return { cpf: required(event, 'ideTrabalhador/cpfTrab'), period, items };
}

/**
 * @returns {{ type: 'S-2200'|'S-2299'|'S-1200', eventId: string, employer: string|null, hasSignature: boolean, signatureVerified: false } & object}
 */
export function parseEsocialEvent(xml) {
  const root = parseXml(xml);
  // O XML do portal traz o evento dentro de <eSocial>; o primeiro elemento "evt*" é o evento.
  const event = findFirstWhere(root, (node) => node.name.startsWith('evt'));
  const type = event && Object.hasOwn(SUPPORTED_EVENTS, event.name) ? SUPPORTED_EVENTS[event.name] : undefined;
  if (!type) {
    throw new ValidationError('event-unsupported', 'Evento do eSocial não suportado (use S-2200, S-2299 ou S-1200).', { field: 'evento' });
  }

  const eventId = event.attributes.Id;
  if (!eventId) {
    throw incomplete('Id');
  }

  const readers = { 'S-2200': readAdmission, 'S-2299': readTermination, 'S-1200': readRemuneration };
  return {
    type,
    eventId,
    employer: textAt(event, 'ideEmpregador/nrInsc'),
    hasSignature: findFirst(root, 'Signature') !== null,
    signatureVerified: false,
    ...readers[type](event),
  };
}

/** Referências de vínculo do evento (para a correspondência com o cadastro). S-1200 pode ter mais de uma matrícula. */
export function eventReferences(event) {
  if (event.type === 'S-1200') {
    const registrations = [...new Set(event.items.map((item) => item.registration))];
    return registrations.map((registration) => ({ cpf: event.cpf, registration, employer: event.employer }));
  }

  return [{ cpf: event.cpf, registration: event.registration, employer: event.employer }];
}
