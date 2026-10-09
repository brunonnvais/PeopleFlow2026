// F39 — Modelo mínimo do colaborador. F39 [DEF]: "matrícula, admissão, função, vínculo e unidade"; situações "ativo, afastado, desligado".
// Nenhum outro campo (nome, CPF, empresa: P-17). Texto gravado como está, normalizado só nos espaços (D24).
import { PendingDecisionError, ValidationError } from '../shared/errors.js';
import { normalizeText, parseDate, MAX_TEXT_LENGTH } from '../shared/values.js';

/** Situações oficiais (F39 [DEF]) com rótulo pt-BR. */
export const COLLABORATOR_STATUS = Object.freeze({ active: 'ativo', 'on-leave': 'afastado', terminated: 'desligado' });

/** Campos do cadastro mínimo (rótulos pt-BR usados nas mensagens). */
export const COLLABORATOR_FIELDS = Object.freeze({
  registration: 'matrícula',
  admissionDate: 'admissão',
  jobFunction: 'função',
  employmentType: 'vínculo',
  unit: 'unidade',
  status: 'situação',
});

/** Mensagens em linguagem simples, pelo rótulo do campo (QA de 09/10/2026). Nunca repetem o valor recebido (P4). */
const MESSAGES = Object.freeze({
  registration: { required: 'Informe a matrícula.', tooLong: 'A matrícula pode ter no máximo 200 caracteres.' },
  admissionDate: { required: 'Informe a data de admissão.', invalid: 'A data de admissão não é válida (use dd/mm/aaaa).' },
  jobFunction: { required: 'Informe a função.', tooLong: 'A função pode ter no máximo 200 caracteres.' },
  employmentType: { required: 'Informe o vínculo.', tooLong: 'O vínculo pode ter no máximo 200 caracteres.' },
  unit: { required: 'Informe a unidade.', tooLong: 'A unidade pode ter no máximo 200 caracteres.' },
  status: { invalid: 'Situação inválida (use ativo, afastado ou desligado).' },
});

/**
 * Valida e normaliza os dados do cadastro mínimo. Confere TODOS os campos e, se houver erro, lança um ValidationError
 * com o primeiro erro (code/message/field, como antes) e a lista completa em details.errors — a tela mostra todos de uma vez.
 * @param {Record<string, unknown>} input
 * @param {{ unitRequired: boolean }} policy unidade obrigatória ou pendente (P-33, P-34)
 */
export function buildCollaboratorData(input, { unitRequired }) {
  for (const field of Object.keys(input)) {
    if (!Object.hasOwn(COLLABORATOR_FIELDS, field)) {
      // Campo fora do cadastro mínimo (ex.: nome, CPF): não é aceito nem gravado (P-17).
      throw new ValidationError('unknown-field', 'Campo não pertence ao cadastro de colaboradores.', { field });
    }
  }

  const errors = [];
  const fail = (key, code, message) => errors.push({ field: COLLABORATOR_FIELDS[key], code, message });

  const text = (key, { required }) => {
    const value = normalizeText(input[key] ?? '');
    if (typeof value !== 'string' || value === '') {
      if (required || typeof value !== 'string') fail(key, 'required', MESSAGES[key].required);
      return null;
    }

    if (value.length > MAX_TEXT_LENGTH) {
      fail(key, 'too-long', MESSAGES[key].tooLong);
      return null;
    }

    return value;
  };

  const registration = text('registration', { required: true });
  const rawDate = typeof input.admissionDate === 'string' ? input.admissionDate.trim() : input.admissionDate;
  let admissionDate = null;
  if (rawDate === undefined || rawDate === null || rawDate === '') {
    fail('admissionDate', 'required', MESSAGES.admissionDate.required);
  } else {
    admissionDate = parseDate(rawDate);
    if (!admissionDate) fail('admissionDate', 'invalid-date', MESSAGES.admissionDate.invalid);
  }

  const jobFunction = text('jobFunction', { required: true });
  const employmentType = text('employmentType', { required: true });
  const unit = text('unit', { required: unitRequired });
  const status = input.status ?? 'active';
  if (typeof status !== 'string' || !Object.hasOwn(COLLABORATOR_STATUS, status)) {
    fail('status', 'invalid-status', MESSAGES.status.invalid);
  }

  if (errors.length > 0) {
    const [first] = errors;
    throw new ValidationError(first.code, first.message, { field: first.field, errors });
  }

  return { registration, admissionDate, jobFunction, employmentType, unit, status };
}

/** Situação inicial do cadastro: ativo ou afastado. Cadastro já desligado depende de P-37. */
export function assertInitialStatus(status) {
  if (status === 'terminated') {
    throw new PendingDecisionError('initial-terminated-pending', 'Cadastro já como desligado depende de decisão (P-37).', 'P-37');
  }
}

/**
 * Transições de situação pela edição.
 * - ativo ↔ afastado: [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (P-37).
 * - → desligado: só pelo caso de uso "desligar" (F39 [DEF]).
 * - desligado → outra situação (readmissão): pendente (P-37).
 */
export function assertEditTransition(from, to) {
  if (from === to) {
    return;
  }

  if (from === 'terminated') {
    throw new PendingDecisionError(
      'readmission-pending',
      'Alterar a situação de um colaborador desligado depende de decisão (P-37).',
      'P-37',
    );
  }

  if (to === 'terminated') {
    throw new ValidationError('use-terminate', 'Use a ação "desligar" para desligar o colaborador.', { field: 'situação' });
  }
}
