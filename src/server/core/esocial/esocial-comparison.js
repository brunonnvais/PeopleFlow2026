// F41 — Comparação do cadastro (F39) com os eventos do eSocial. F41 [DEF]: "admitido sem S-2200, desligado sem S-2299, função, data ou
// salário diferentes". Detecta depois do evento; não impede e não altera o cadastro.
// Correspondência XML × cadastro (P-45) e referência salarial (P-28) são políticas injetadas: o código não escolhe.
import { eventReferences } from './esocial-event-model.js';
import { requirePolicy } from '../shared/errors.js';
import { comparableText } from '../shared/values.js';

export const DIVERGENCES = Object.freeze({
  'admitted-without-s2200': 'Admitido sem S-2200',
  'terminated-without-s2299': 'Desligado sem S-2299',
  'job-function-mismatch': 'Função diferente',
  'admission-date-mismatch': 'Data de admissão diferente',
  'salary-mismatch': 'Salário diferente',
});

/**
 * @param {{ collaborators: object[], events: object[],
 *           matchKey: { ofCollaborator(c: object): string, ofReference(ref: { cpf: string, registration: string, employer: string|null }): string },
 *           salaryPolicy?: { referenceOf(c: object): number|null, rubrics: string[] } }} input
 */
export function compareRegistryWithEsocial({ collaborators, events, matchKey, salaryPolicy }) {
  requirePolicy(matchKey, 'correspondência entre XML e cadastro', 'P-45');
  const index = new Map();
  const entryOf = (key) => {
    if (!index.has(key)) index.set(key, { admissions: [], terminations: [], remunerations: [] });
    return index.get(key);
  };

  const withoutReference = [];
  for (const event of events) {
    const references = eventReferences(event);
    if (references.length === 0) {
      withoutReference.push(event); // ex.: S-1200 sem itens de remuneração: não tem vínculo para comparar, mas não é descartado
    }

    for (const reference of references) {
      const entry = entryOf(matchKey.ofReference(reference));
      if (event.type === 'S-2200') entry.admissions.push(event);
      if (event.type === 'S-2299') entry.terminations.push(event);
      if (event.type === 'S-1200') {
        entry.remunerations.push({ event, items: event.items.filter((item) => item.registration === reference.registration) });
      }
    }
  }

  const divergences = [];
  const pendingClassification = [];
  const matchedKeys = new Set();
  const push = (type, collaborator, details = {}) =>
    divergences.push({
      type,
      label: DIVERGENCES[type],
      collaboratorId: collaborator.id,
      registration: collaborator.registration,
      ...details,
    });

  for (const collaborator of collaborators) {
    const key = matchKey.ofCollaborator(collaborator);
    matchedKeys.add(key);
    const entry = index.get(key) ?? { admissions: [], terminations: [], remunerations: [] };

    const [admission] = entry.admissions;
    if (!admission) {
      push('admitted-without-s2200', collaborator);
    } else {
      if (admission.jobTitle !== null && comparableText(admission.jobTitle) !== comparableText(collaborator.jobFunction)) {
        push('job-function-mismatch', collaborator, {
          registry: collaborator.jobFunction,
          esocial: admission.jobTitle,
          eventId: admission.eventId,
        });
      }

      if (admission.admissionDate !== collaborator.admissionDate) {
        push('admission-date-mismatch', collaborator, {
          registry: collaborator.admissionDate,
          esocial: admission.admissionDate,
          eventId: admission.eventId,
        });
      }
    }

    if (collaborator.status === 'terminated' && entry.terminations.length === 0) {
      push('terminated-without-s2299', collaborator);
    }

    if (collaborator.status !== 'terminated') {
      // S-2299 para quem está ativo/afastado no cadastro: a baseline não classifica (P-46). Não é divergência; não é descartado.
      for (const termination of entry.terminations) {
        pendingClassification.push({ type: 'S-2299', eventId: termination.eventId, collaboratorId: collaborator.id, question: 'P-46' });
      }
    }

    const reference = salaryPolicy ? salaryPolicy.referenceOf(collaborator) : null;
    if (reference !== null && reference !== undefined) {
      for (const { event, items } of entry.remunerations) {
        const salaryItems = items.filter((item) => salaryPolicy.rubrics.includes(item.rubric));
        const amount = Math.round(salaryItems.reduce((sum, item) => sum + item.amount, 0) * 100) / 100;
        if (salaryItems.length > 0 && Math.abs(amount - reference) >= 0.01) {
          push('salary-mismatch', collaborator, {
            period: event.period,
            registry: reference,
            esocial: amount,
            eventId: event.eventId,
            sensitive: true,
          });
        }
      }
    }
  }

  const unmatched = new Map();
  for (const event of [
    ...withoutReference,
    ...[...index.entries()]
      .filter(([key]) => !matchedKeys.has(key))
      .flatMap(([, entry]) => [...entry.admissions, ...entry.terminations, ...entry.remunerations.map((r) => r.event)]),
  ]) {
    unmatched.set(event.eventId, { type: event.type, eventId: event.eventId, question: 'P-46' });
  }

  const unmatchedEvents = [...unmatched.values()];

  const pending = [
    { topic: 'Data de desligamento (o cadastro não guarda a data)', question: 'P-38' },
    { topic: 'Assinatura digital do XML não verificada', question: 'P-29' },
    ...(salaryPolicy ? [] : [{ topic: 'Comparação salarial (referência e rubricas não definidas)', question: 'P-28' }]),
  ];

  return { divergences, unmatchedEvents, pendingClassification, pending };
}
