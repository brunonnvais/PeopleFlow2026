// Onda 2 / B1 (04; v2.4 §6 Grupo B) — Tipos de ausência como CADASTRO ("Regras em cadastro com status ativa/inativa" [DEF]).
// Sem valores prontos no sistema: férias, afastamento médico, folga abonada, licenças e day off (os exemplos da v2.4) são
// criados pelo RH. B3: entra nos "Cadastros do RH" (hr-register-definitions.js, módulo absence-types).
// Campos além de nome, descrição e situação: [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (ON2-1, ON2-2, ON2-3, ON2-8). Nenhum tem valor
// padrão: o RH escolhe em cada tipo, para o código não decidir pela empresa.
import { ValidationError } from '../shared/errors.js';
import { normalizeText } from '../shared/values.js';

export const ABSENCE_TYPE_REGISTER = 'absence-types';
const MAX_NAME = 100;
const MAX_DESCRIPTION = 500;

/** Forma de contar os dias do período (ON2-1). corridos = todos os dias; uteis = segunda a sexta, menos feriado e dia emendado. */
export const COUNT_MODES = Object.freeze({ corridos: 'Dias corridos', uteis: 'Dias úteis' });
/**
 * Primeira aprovação do pedido (9.1: "Gestor (folga abonada) ou RH → DP"). A v2.4 dá o exemplo da folga abonada, mas não diz
 * quais outros tipos vão ao gestor: o RH marca por tipo (ON2-8). Depois dela, sempre o DP.
 */
export const FIRST_APPROVERS = Object.freeze({ gestor: 'Gestor do centro de custo', rh: 'RH' });

function yesNoRequired(value, field, label, errors) {
  const text = String(value ?? '').trim();
  if (text === 'sim') return true;
  if (text === 'nao') return false;
  errors.push({ field, message: `Escolha Sim ou Não em "${label}".` });
  return null;
}

/**
 * Confere e normaliza a entrada da tela (nomes em português, como os outros cadastros do RH).
 * @param {{ nome?: unknown, descricao?: unknown, exigeAnexo?: unknown, usaSaldoFerias?: unknown, contagem?: unknown,
 *   primeiraAprovacao?: unknown }} input
 * @returns {{ name: string, data: { description: string, requiresAttachment: boolean, usesVacationBalance: boolean,
 *   countMode: 'corridos'|'uteis', firstApprover: 'gestor'|'rh' } }}
 */
export function parseAbsenceType(input = {}) {
  const errors = [];
  const name = normalizeText(String(input.nome ?? ''));
  if (name === '' || name.length > MAX_NAME) errors.push({ field: 'nome', message: `Informe o nome (até ${MAX_NAME} caracteres).` });
  const description = normalizeText(String(input.descricao ?? ''));
  if (description.length > MAX_DESCRIPTION) {
    errors.push({ field: 'descricao', message: `A descrição tem até ${MAX_DESCRIPTION} caracteres.` });
  }

  // v2.4 (04): "anexo obrigatório" — ON2-2: em quais tipos (ex.: só afastamento médico)? O RH marca por tipo.
  const requiresAttachment = yesNoRequired(input.exigeAnexo, 'exigeAnexo', 'Exige anexo', errors);
  // v2.4 (04) [DEF]: "Férias só com saldo" — ON2-3: o tipo que consome o saldo de férias é marcado no cadastro.
  const usesVacationBalance = yesNoRequired(input.usaSaldoFerias, 'usaSaldoFerias', 'Usa o saldo de férias', errors);
  const countMode = String(input.contagem ?? '').trim();
  if (!Object.hasOwn(COUNT_MODES, countMode))
    errors.push({ field: 'contagem', message: 'Escolha como contar os dias: corridos ou úteis.' });
  const firstApprover = String(input.primeiraAprovacao ?? '').trim();
  if (!Object.hasOwn(FIRST_APPROVERS, firstApprover))
    errors.push({ field: 'primeiraAprovacao', message: 'Escolha quem aprova primeiro: o gestor ou o RH.' });
  if (errors.length > 0) throw new ValidationError('invalid-absence-type', errors[0].message, { field: errors[0].field, errors });
  return { name, data: { description, requiresAttachment, usesVacationBalance, countMode, firstApprover } };
}

/** Texto de tela (lista, pedido de aprovação e trilha): sempre legível, nunca ids. */
export const presentAbsenceType = (record) => ({
  name: record.name,
  description: record.data.description || '',
  requiresAttachment: record.data.requiresAttachment ? 'Sim' : 'Não',
  usesVacationBalance: record.data.usesVacationBalance ? 'Sim' : 'Não',
  countMode: COUNT_MODES[record.data.countMode] ?? '—',
  firstApprover: FIRST_APPROVERS[record.data.firstApprover] ?? '—',
  status: record.active ? 'Ativo' : 'Inativo',
});

/** Só tipo ativo recebe solicitação nova (padrão dos cadastros do RH: inativar não apaga o que já existe). */
export function requireActiveType(record) {
  if (!record || record.register !== ABSENCE_TYPE_REGISTER || record.active !== true) {
    throw new ValidationError('inactive-absence-type', 'Escolha um tipo de ausência ativo.', { field: 'tipo' });
  }

  return record;
}

/** Valores do formulário de edição (o que o RH escolheu). */
export const absenceTypeInput = (record) => ({
  descricao: record.data.description ?? '',
  exigeAnexo: record.data.requiresAttachment ? 'sim' : 'nao',
  usaSaldoFerias: record.data.usesVacationBalance ? 'sim' : 'nao',
  contagem: record.data.countMode ?? '',
  primeiraAprovacao: record.data.firstApprover ?? '',
});
