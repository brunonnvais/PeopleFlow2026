// F39 — Modelo mínimo do colaborador. F39 [DEF]: "matrícula, admissão, função, vínculo e unidade"; situações "ativo, afastado, desligado".
// Nenhum outro campo (nome, CPF, empresa: P-17). Texto gravado como está, normalizado só nos espaços (D24).
import { PendingDecisionError, ValidationError } from '../shared/errors.js';
import { normalizeText, requireDate, requireText, MAX_TEXT_LENGTH } from '../shared/values.js';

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

function requireStatus(status) {
  if (typeof status !== 'string' || !Object.hasOwn(COLLABORATOR_STATUS, status)) {
    throw new ValidationError('invalid-status', 'Situação inválida (use ativo, afastado ou desligado).', { field: 'situação' });
  }

  return status;
}

/**
 * Valida e normaliza os dados do cadastro mínimo.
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

  const unit = normalizeText(input.unit ?? '');
  if (unitRequired && unit === '') {
    throw new ValidationError('required', 'Informe o campo "unidade".', { field: 'unidade' });
  }

  if (typeof unit !== 'string' || unit.length > MAX_TEXT_LENGTH) {
    throw new ValidationError('too-long', 'O campo "unidade" é inválido.', { field: 'unidade' });
  }

  return {
    registration: requireText(input.registration, COLLABORATOR_FIELDS.registration),
    admissionDate: requireDate(input.admissionDate, COLLABORATOR_FIELDS.admissionDate),
    jobFunction: requireText(input.jobFunction, COLLABORATOR_FIELDS.jobFunction),
    employmentType: requireText(input.employmentType, COLLABORATOR_FIELDS.employmentType),
    unit: unit === '' ? null : unit,
    status: requireStatus(input.status ?? 'active'),
  };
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
