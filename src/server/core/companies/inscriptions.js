// 1.1-A14 (P-141; M-05) — Inscrições como no eSocial: EMPREGADOR (ideEmpregador: tpInsc 1 = CNPJ, nrInsc = raiz de 8
// dígitos; tpInsc 2 = CPF) e ESTABELECIMENTO (localTrabGeral: tpInsc 1 = CNPJ completo de 14 dígitos; tpInsc 3 = CAEPF).
// Dígitos verificadores de CNPJ, CPF e CAEPF; formatação para a tela (o CPF do empregador pessoa física sempre mascarado);
// e o casamento de um evento com o código da empresa: pelo estabelecimento; sem ele, pelo empregador — e, se o empregador
// tiver mais de um código, "empresa ambígua", sem chutar.
import { cpfDigits, isValidCpf, maskCpf } from '../shared/values.js';

const onlyDigits = (value) => String(value ?? '').replace(/\D/g, '');
const repeated = (chars) => /^(.)\1+$/.test(chars);
/**
 * 1.1-A15 (P-146; IN RFB 2.229/2024): CNPJ alfanumérico — maiúsculas, sem pontuação (. / -) nem espaços. Os 12 primeiros
 * caracteres podem ser letras ou números; os 2 últimos (dígitos verificadores) são números.
 */
export const cnpjChars = (value) =>
  String(value ?? '')
    .replace(/[^\p{L}\p{N}]/gu, '') // separadores de qualquer tipo saem; letras e números ficam (acentuadas reprovam no padrão)
    .replace(/[a-z]/g, (char) => char.toUpperCase());
/** Revisão da A15: o padrão do CNPJ alfanumérico (também o da cópia dos centros de custo, F03). */
export const CNPJ_PATTERN = /^[0-9A-Z]{12}\d{2}$/;
const CNPJ_ROOT_PATTERN = /^[0-9A-Z]{8}$/;
/** Valor do caractere no cálculo do dígito: código ASCII − 48 (0–9 → 0–9; A → 17 … Z → 42). Para os números, o próprio dígito. */
const charValue = (char) => char.charCodeAt(0) - 48;

/** Dígito do módulo 11 com os pesos dados (resto < 2 → 0). */
function mod11(digits, weights) {
  const sum = weights.reduce((total, weight, index) => total + charValue(digits[index]) * weight, 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

const CNPJ_WEIGHTS_1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const CNPJ_WEIGHTS_2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

/** Os 2 dígitos verificadores do CNPJ para uma base de 12 caracteres (números ou, desde a A15, letras maiúsculas). */
export function cnpjCheckDigits(base12) {
  const first = mod11(base12, CNPJ_WEIGHTS_1);
  return `${first}${mod11(`${base12}${first}`, CNPJ_WEIGHTS_2)}`;
}

export function isValidCnpj(value) {
  const chars = cnpjChars(value);
  return CNPJ_PATTERN.test(chars) && !repeated(chars) && chars.slice(12) === cnpjCheckDigits(chars.slice(0, 12));
}

/**
 * CAEPF (14 dígitos). [ASSUNÇÃO TÉCNICA TEMPORÁRIA] cálculo descrito pela Receita como "o do CNPJ, somando 12 ao
 * resultado": os 2 dígitos do CNPJ sobre os 12 primeiros, mais 12, módulo 100. Conferir com um CAEPF real (P-142).
 */
export function caepfCheckDigits(base12) {
  // CAEPF continua só números (é do CPF do titular); o cálculo de base é o do CNPJ.
  return String((Number(cnpjCheckDigits(base12)) + 12) % 100).padStart(2, '0');
}

export function isValidCaepf(value) {
  const digits = onlyDigits(value);
  return digits.length === 14 && !repeated(digits) && digits.slice(12) === caepfCheckDigits(digits.slice(0, 12));
}

export { isValidCpf };

export const formatCnpjRoot = (root) => (root ? `${root.slice(0, 2)}.${root.slice(2, 5)}.${root.slice(5, 8)}` : null);
export const formatCnpj = (cnpj) =>
  cnpj ? `${cnpj.slice(0, 2)}.${cnpj.slice(2, 5)}.${cnpj.slice(5, 8)}/${cnpj.slice(8, 12)}-${cnpj.slice(12)}` : null;
export const formatCaepf = (caepf) =>
  caepf ? `${caepf.slice(0, 3)}.${caepf.slice(3, 6)}.${caepf.slice(6, 9)}/${caepf.slice(9, 12)}-${caepf.slice(12)}` : null;
/**
 * Revisão da A14: o CAEPF começa pela base do CPF do titular (pessoa física) — mostrado por inteiro, revelaria o CPF. Na tela,
 * só o miolo, como o CPF: ***.xxx.xxx/xxx-**.
 */
export const maskCaepf = (caepf) => (caepf ? `***.${caepf.slice(3, 6)}.${caepf.slice(6, 9)}/${caepf.slice(9, 12)}-**` : null);

/**
 * Empresa normalizada (inclui os registros de antes da A14: só código + raiz → empregador CNPJ sem estabelecimento,
 * "completar o estabelecimento").
 * @returns {{ code: string, name: string, cnpjRoot: string|null, employerCpf: string|null,
 *             establishmentType: 'cnpj'|'caepf'|null, establishment: string|null }}
 */
export const normalizeCompany = (company) => ({
  code: company.code,
  name: company.name,
  cnpjRoot: company.cnpjRoot ?? null,
  employerCpf: company.employerCpf ?? null,
  establishmentType: company.establishmentType ?? null,
  establishment: company.establishment ?? null,
});

/** Empregador e estabelecimento para a tela: raiz do CNPJ ou CPF MASCARADO; CNPJ completo, CAEPF ou "sem estabelecimento". */
export function describeCompany(company) {
  const normalized = normalizeCompany(company);
  const employer = normalized.employerCpf
    ? `CPF ${maskCpf(normalized.employerCpf)}`
    : normalized.cnpjRoot
      ? `CNPJ ${formatCnpjRoot(normalized.cnpjRoot)}`
      : '—';
  const establishment =
    normalized.establishmentType === 'cnpj'
      ? `CNPJ ${formatCnpj(normalized.establishment)}`
      : normalized.establishmentType === 'caepf'
        ? `CAEPF ${maskCaepf(normalized.establishment)}`
        : 'Sem estabelecimento';
  // Empregador CNPJ sem o CNPJ completo do estabelecimento: registro de antes da A14, a completar.
  const complete = normalized.employerCpf !== null || normalized.establishmentType === 'cnpj';
  return { employer, establishment, status: complete ? 'Completa' : 'Completar o estabelecimento' };
}

/** Empregador do evento: CNPJ (raiz) ou CPF. Sem tpInsc, pelo tamanho do número (8 ou 14 dígitos = CNPJ). */
export function eventEmployer(event) {
  const digits = onlyDigits(event.employer);
  const type = String(event.employerType ?? '').trim();
  if (type === '2') return digits.length === 11 ? { type: 'cpf', number: cpfDigits(digits) } : null;
  if (type === '1' || type === '') {
    // 1.1-A15: a raiz (8) ou o CNPJ completo (14) podem ter letras
    const chars = cnpjChars(event.employer);
    return CNPJ_ROOT_PATTERN.test(chars) || CNPJ_PATTERN.test(chars) ? { type: 'cnpj', number: chars.slice(0, 8) } : null;
  }

  return null;
}

/** Estabelecimento do evento (localTrabGeral do S-2200; estabelecimento do S-1200): CNPJ completo ou CAEPF. */
export function eventEstablishment(event) {
  const type = String(event.establishmentType ?? '').trim();
  if (type === '1') {
    const chars = cnpjChars(event.establishment); // 1.1-A15: CNPJ alfanumérico
    return CNPJ_PATTERN.test(chars) ? { type: 'cnpj', number: chars } : null;
  }

  const digits = onlyDigits(event.establishment);
  if (type === '3' && digits.length === 14) return { type: 'caepf', number: digits };
  return null;
}

/**
 * Código da empresa de um evento.
 * @returns {{ code: string } | { problem: 'unknown-employer'|'unknown-establishment'|'ambiguous'|'inconsistent',
 *            employer: object|null, establishment: object|null }}
 */
export function matchCompany(companies, event) {
  const employer = eventEmployer(event);
  const establishment = eventEstablishment(event);
  const all = companies.map(normalizeCompany);
  if (establishment) {
    const exact = all.find((company) => company.establishmentType === establishment.type && company.establishment === establishment.number);
    if (exact) {
      // Revisão: o estabelecimento tem de ser do empregador do XML (CNPJ: mesma raiz; CAEPF: o mesmo CPF); senão, erro.
      const sameEmployer =
        employer?.type === 'cnpj' ? exact.cnpjRoot === employer.number : employer?.type === 'cpf' && exact.employerCpf === employer.number;
      return sameEmployer ? { code: exact.code } : { problem: 'inconsistent', employer, establishment };
    }
  }

  const sameEmployer = employer
    ? all.filter((company) => (employer.type === 'cpf' ? company.employerCpf === employer.number : company.cnpjRoot === employer.number))
    : [];
  if (sameEmployer.length === 0) return { problem: 'unknown-employer', employer, establishment };
  if (establishment) {
    // Estabelecimento que não está em nenhum código: só casa com um código do empregador ainda sem estabelecimento.
    const incomplete = sameEmployer.filter((company) => company.establishment === null);
    if (incomplete.length === 1) return { code: incomplete[0].code };
    return incomplete.length > 1
      ? { problem: 'ambiguous', employer, establishment, candidates: incomplete.map((company) => company.code) }
      : { problem: 'unknown-establishment', employer, establishment };
  }

  if (sameEmployer.length === 1) return { code: sameEmployer[0].code };
  // candidates: os códigos do empregador (P-144: o S-2299 ainda pode casar por CPF + matrícula entre eles).
  return { problem: 'ambiguous', employer, establishment, candidates: sameEmployer.map((company) => company.code) };
}
