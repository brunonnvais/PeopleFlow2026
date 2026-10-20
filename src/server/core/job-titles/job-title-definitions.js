// 1.1-F8 (02) — Cargo: departamento, cargo, nível (opcional, P-115), salário praticado (restrito, P-122/S1) e média de mercado
// (digitada até a fonte da D3). Validação no servidor e a apresentação legível (tela, pedido, trilha). O salário só é mostrado
// a quem tem "Salário × ver"; para os demais, "valor restrito" (nunca o número).
import { ValidationError } from '../shared/errors.js';
import { caseInsensitiveKey, normalizeText } from '../shared/values.js';
import { MASK } from '../audit/audit-trail.js';

export const JOB_TITLE_REGISTER = 'job-titles';
export const JOB_TITLE_ENTITY = 'job-title';
export const JOB_TITLE_MODULE = 'job-titles';
export const SALARY_PERMISSION = Object.freeze({ module: 'salary', action: 'view' });
/** P-115 (assunção do Bruno, 19/10): nível é campo opcional do cargo. */
export const JOB_LEVELS = Object.freeze(['Júnior', 'Pleno', 'Sênior']);
export const NO_LEVEL = 'Sem nível';
export const RESTRICTED = 'valor restrito';
/** Aviso de quem veria o pedido mas não pode decidir por não ver salário (F8b; 1.1-S1: também a carga com salário). */
export const SALARY_WAITING = 'Aguarda decisão de quem pode ver salário.';
/** P-132: a etapa de RH de um pedido que inclui ou altera o salário exige também "Salário × ver". */
export const SALARY_STEP = Object.freeze({
  kind: 'hr',
  label: 'RH com "Salário × ver"',
  requires: Object.freeze({ ...SALARY_PERMISSION, waiting: SALARY_WAITING }),
});

const MAX_TEXT = 200;
const MAX_MONEY = 10_000_000;
const EMPTY = '—';
const MONEY = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Valor em reais: aceita número ou texto ("4.500,00", "4500.5", "R$ 4.500"); vazio = sem valor. */
export function parseMoney(raw, field, label, errors) {
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) return null;
  let value = raw;
  if (typeof raw === 'string') {
    let text = raw.replace(/R\$/i, '').replace(/\s/g, '');
    if (text.includes(',')) text = text.replaceAll('.', '').replace(',', '.');
    value = /^\d+(\.\d{1,2})?$/.test(text) ? Number(text) : Number.NaN;
  }

  // Até 2 casas, com tolerância de ponto flutuante (9070.47 × 100 = 907046.99…; antes, 0,07 ou 1,12 eram recusados).
  const cents = typeof value === 'number' ? Math.round(value * 100) : Number.NaN;
  if (!Number.isFinite(value) || value < 0 || value > MAX_MONEY || Math.abs(value * 100 - cents) > 1e-6) {
    errors.push({ field, message: `${label}: informe um valor em reais, com até 2 casas decimais (ex.: 4.500,00).` });
    return null;
  }

  return cents / 100;
}

/** R$ 4.500,00 (com espaço comum: o Intl usa o espaço sem quebra). */
export const formatMoney = (value) => (value === null || value === undefined ? EMPTY : MONEY.format(value).replace(/\u00a0/g, ' '));

function requiredText(raw, field, label, errors) {
  const value = normalizeText(String(raw ?? ''));
  if (value === '') errors.push({ field, message: `Informe ${label}.` });
  else if (value.length > MAX_TEXT)
    errors.push({ field, message: `${label.charAt(0).toUpperCase()}${label.slice(1)} tem até ${MAX_TEXT} caracteres.` });
  return value;
}

/**
 * Lê o formulário. `salaryAllowed`: quem tem "Salário × ver" (F8-b, P-131). Sem a permissão, mandar o salário é recusado;
 * sem o campo, o salário fica como estava (`keepSalary`).
 */
export function parseJobTitle(input, { salaryAllowed, keepSalary = null }) {
  const errors = [];
  const department = requiredText(input.departamento, 'departamento', 'o departamento', errors);
  const name = requiredText(input.cargo, 'cargo', 'o cargo', errors);
  const levelText = normalizeText(String(input.nivel ?? ''));
  const level =
    levelText === '' ? null : (JOB_LEVELS.find((option) => caseInsensitiveKey(option) === caseInsensitiveKey(levelText)) ?? undefined);
  if (level === undefined) errors.push({ field: 'nivel', message: `Nível: escolha ${JOB_LEVELS.join(', ')} ou deixe em branco.` });
  const marketAverage = parseMoney(input.mediaMercado, 'mediaMercado', 'Média de mercado', errors);
  let salary = keepSalary;
  if (input.salario !== undefined) {
    if (!salaryAllowed) {
      errors.push({ field: 'salario', message: 'Para informar o salário praticado é preciso a permissão "Salário × ver".' });
    } else {
      salary = parseMoney(input.salario, 'salario', 'Salário praticado', errors);
    }
  }

  if (errors.length > 0) {
    throw new ValidationError('invalid-job-title', errors[0].message, { field: errors[0].field, errors });
  }

  return { name, data: { department, level: level ?? null, salary, marketAverage } };
}

/** Único por departamento + cargo + nível (F8-d, P-131). */
export const jobTitleKey = (record) =>
  [caseInsensitiveKey(record.data.department), caseInsensitiveKey(record.name), caseInsensitiveKey(record.data.level ?? '')].join('|');

/** Retrato canônico (pedido e trilha): o salário vai como número e é mascarado na leitura de quem não vê. */
export const jobTitleSnapshot = (record) => ({
  department: record.data.department,
  name: record.name,
  level: record.data.level ?? null,
  salary: record.data.salary ?? null,
  marketAverage: record.data.marketAverage ?? null,
  active: record.active,
});

const salaryText = (value, canSeeSalary) => {
  if (value === null || value === undefined) return EMPTY;
  if (!canSeeSalary || value === MASK) return RESTRICTED;
  return formatMoney(value);
};

/**
 * Mudanças "campo: de → para" (pedido e histórico); no cadastro, os valores iniciais. `raw`: o registro sem máscara, para
 * decidir o que mudou quando o salário vem mascarado ("valor restrito → valor restrito" ainda é uma mudança).
 */
export function presentJobTitleChanges(before, after, { canSeeSalary }, raw = null) {
  const changedBefore = raw ? (raw.before ?? null) : before;
  const changedAfter = raw ? (raw.after ?? null) : after;
  const fields = [
    ['department', 'Departamento', (value) => (value ? String(value) : EMPTY)],
    ['name', 'Cargo', (value) => (value ? String(value) : EMPTY)],
    ['level', 'Nível', (value) => value ?? NO_LEVEL],
    ['salary', 'Salário praticado', (value) => salaryText(value, canSeeSalary)],
    ['marketAverage', 'Média de mercado', formatMoney],
    ['active', 'Situação', (value) => (value === true ? 'Ativo' : value === false ? 'Inativo' : EMPTY)],
  ];
  return fields
    .filter(([field]) => changedBefore === null || (changedBefore?.[field] ?? null) !== (changedAfter?.[field] ?? null))
    .map(([field, label, format]) => ({
      campo: label,
      antes: before === null ? null : format(before?.[field] ?? null),
      depois: format(after?.[field] ?? null),
    }));
}

/** O salário apareceu (com o número) nestas mudanças? (para registrar a visualização, P-105) */
export const salaryShownIn = (changes) =>
  changes.some(
    (change) =>
      ['Salário praticado', 'Salário'].includes(change.campo) && // 1.1-A6: também o salário do colaborador
      [change.antes, change.depois].some((value) => typeof value === 'string' && value.startsWith('R$')),
  );
