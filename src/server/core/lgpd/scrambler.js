// 1.1-A5 (P-112, T-01, Q-T3) — Embaralhamento IRREVERSÍVEL (variante A) do CPF e do salário nas cargas e checagens do
// eSocial com dado real, fora de produção (plano docs/planos/1.1-a5a6-embaralhamento-salario.md). O valor é calculado da
// chave (PF_SCRAMBLE_KEY, só no servidor; nunca no banco, no Git, em log ou em tela) e do CPF original, por HMAC-SHA256:
// a mesma pessoa vira sempre o mesmo CPF e o mesmo salário (chave CPF + empresa, D55; reenvio sem duplicar; eSocial casando
// com o cadastro). Sem a chave não se volta ao original; apagada a chave depois do teste, ninguém volta.
import { createHmac } from 'node:crypto';
import { cpfDigits } from '../shared/values.js';

/** [DECISÃO TÉCNICA DE SEGURANÇA] tamanho mínimo da chave. */
export const MIN_SCRAMBLE_KEY_LENGTH = 32;
/** [ASSUNÇÃO TÉCNICA TEMPORÁRIA] faixa do salário fictício (reais). */
export const SCRAMBLED_SALARY_RANGE = Object.freeze({ min: 1500, max: 15000 });

export const SCRAMBLED_NOTICE = 'CPF e salário embaralhados (P-112): não são os valores do arquivo.';
export const SCRAMBLE_KEY_MISSING = 'Dados reais só entram embaralhados nos testes (P-112): falta a chave de embaralhamento no servidor.';

/** Os 2 dígitos verificadores de uma base de 9 dígitos. */
function withCheckDigits(base) {
  let digits = base;
  for (const length of [9, 10]) {
    let sum = 0;
    for (let index = 0; index < length; index += 1) sum += Number(digits[index]) * (length + 1 - index);
    const rest = (sum * 10) % 11;
    digits += String(rest === 10 ? 0 : rest);
  }

  return digits;
}

/**
 * @param {string} key a chave (pelo menos 32 caracteres); nunca é guardada fora deste fechamento nem exposta
 * @returns {{ cpf(original: string): string, salary(originalCpf: string): number }}
 */
export function createScrambler(key) {
  if (typeof key !== 'string' || key.length < MIN_SCRAMBLE_KEY_LENGTH) {
    throw new TypeError(`A chave de embaralhamento precisa de pelo menos ${MIN_SCRAMBLE_KEY_LENGTH} caracteres.`);
  }

  const mac = (label, value, counter = 0) => createHmac('sha256', key).update(`${label}\u0000${value}\u0000${counter}`).digest();

  return Object.freeze({
    /** CPF válido (dígitos verificadores corretos), nunca de dígitos repetidos nem igual ao original. Só os 11 dígitos. */
    cpf(original) {
      const digits = cpfDigits(original);
      for (let counter = 0; ; counter += 1) {
        const base = String(mac('cpf', digits, counter).readBigUInt64BE(0) % 1_000_000_000n).padStart(9, '0');
        const candidate = withCheckDigits(base);
        if (!/^(\d)\1{10}$/.test(candidate) && candidate !== digits) return candidate;
      }
    },

    /** Salário fictício (em reais, 2 casas) na faixa, calculado do CPF original: sem relação com o valor real. */
    salary(originalCpf) {
      const { min, max } = SCRAMBLED_SALARY_RANGE;
      const span = BigInt((max - min) * 100 + 1);
      const cents = Number(mac('salario', cpfDigits(originalCpf)).readBigUInt64BE(0) % span) + min * 100;
      return cents / 100;
    },
  });
}

/**
 * Política do ambiente: fora de produção, dado real só entra embaralhado (e sem a chave, é recusado); em produção não se
 * embaralha (a chave é recusada na configuração). 1.1-E (AA-2): com PF_EMBARALHAR_DADO_REAL=nao (scrambleRealData false),
 * o dado real entra como está — na carga e na checagem do eSocial, que usam esta mesma política.
 * @param {{ environment: string, scrambleKey: string|null, scrambleRealData?: boolean }} config
 * @returns {{ required: boolean, scrambler: ReturnType<typeof createScrambler>|null }}
 */
export const scramblingFor = ({ environment, scrambleKey, scrambleRealData = true }) =>
  Object.freeze({
    required: environment !== 'production' && scrambleRealData !== false,
    scrambler: scrambleKey ? createScrambler(scrambleKey) : null,
  });
