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
/** 1.1-mascara-salario (AA-17): só o salário é trocado; CPF e nome continuam os do arquivo (AA-2). */
export const SALARY_MASKED_NOTICE = 'Salário mascarado (homologação, AA-17): não é o valor do arquivo. CPF e nome são os do arquivo.';

/** Valor em reais (2 casas) na faixa do salário fictício, a partir de um HMAC. */
function inRange(digest) {
  const { min, max } = SCRAMBLED_SALARY_RANGE;
  const span = BigInt((max - min) * 100 + 1);
  return (Number(digest.readBigUInt64BE(0) % span) + min * 100) / 100;
}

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
 * @returns {{ cpf(original: string): string, salary(originalCpf: string): number, jobTitleSalary(jobTitleId: string): number }}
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
      return inRange(mac('salario', cpfDigits(originalCpf)));
    },

    /** 1.2.8 (AA-17 na leitura): "Salário praticado" fictício do cargo, calculado do id do cargo (sempre o mesmo valor). */
    jobTitleSalary(jobTitleId) {
      return inRange(mac('salario-cargo', String(jobTitleId)));
    },
  });
}

/**
 * Política do ambiente: fora de produção, dado real só entra embaralhado (e sem a chave, é recusado); em produção não se
 * embaralha (a chave é recusada na configuração). 1.1-E (AA-2): com PF_EMBARALHAR_DADO_REAL=nao (scrambleRealData false),
 * o dado real entra como está — na carga e na checagem do eSocial, que usam esta mesma política.
 * 1.1-mascara-salario (AA-17): com PF_MASCARAR_SALARIO=sim (maskSalary; só na homologação e com "nao"), só o SALÁRIO é
 * trocado na leitura da carga (o mesmo cálculo da 1.1-A5, a partir do CPF original); CPF e nome continuam os do arquivo.
 * @param {{ environment: string, scrambleKey: string|null, scrambleRealData?: boolean, maskSalary?: boolean }} config
 * @returns {{ required: boolean, salaryOnly: boolean, scrambler: ReturnType<typeof createScrambler>|null }}
 */
export const scramblingFor = ({ environment, scrambleKey, scrambleRealData = true, maskSalary = false }) => {
  const required = environment !== 'production' && scrambleRealData !== false;
  return Object.freeze({
    required,
    // A configuração já recusa as combinações inválidas; aqui, falha fechada: só na homologação e sem o embaralhamento total.
    salaryOnly: !required && environment === 'homologacao' && maskSalary === true,
    scrambler: scrambleKey ? createScrambler(scrambleKey) : null,
  });
};
