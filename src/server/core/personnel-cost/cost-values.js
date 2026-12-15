// 1.2-esocial-custo — Como os valores INDIVIDUAIS são gravados.
// - Dado real embaralhado (P-112, ambientes de teste fora de produção): valores sintéticos, mesma lógica HMAC da
//   1.1-mascara-salario (scrambler.salary(CPF) = R$ 1.500–15.000), aplicada como fator PROPORCIONAL a todas as verbas da linha;
//   o real nunca é gravado (só os totais reais por empresa, à parte, para a conferência).
// - Nos demais casos, inclusive a homologação com a máscara do salário ligada (P-161, Bruno, 23/11: a AA-17 vale só para o
//   salário do cadastro): os valores reais, cifrados em repouso (AES-256-GCM, chave PF_COST_KEY fora do banco e do Git).
// [DECISÃO TÉCNICA DE SEGURANÇA]
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { ROW_AMOUNTS } from './cost-package.js';

export const MIN_COST_KEY_LENGTH = 32;
const ALGORITHM = 'aes-256-gcm';
const PREFIX = 'v1';

/** @param {string} key segredo do servidor (PF_COST_KEY); a chave AES é o SHA-256 dele (32 bytes). */
export function createSealer(key) {
  if (typeof key !== 'string' || key.length < MIN_COST_KEY_LENGTH) {
    throw new TypeError(`A chave do custo de pessoal precisa de pelo menos ${MIN_COST_KEY_LENGTH} caracteres.`);
  }

  const secret = createHash('sha256').update(key, 'utf8').digest();
  return Object.freeze({
    /** @param {object} value → "v1:iv:tag:dados" (base64url) */
    seal(value) {
      const iv = randomBytes(12);
      const cipher = createCipheriv(ALGORITHM, secret, iv);
      const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
      return [PREFIX, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join(':');
    },
    open(text) {
      const [prefix, iv, tag, data] = String(text).split(':');
      if (prefix !== PREFIX || !iv || !tag || !data) throw new TypeError('Valor cifrado em formato desconhecido.');
      const decipher = createDecipheriv(ALGORITHM, secret, Buffer.from(iv, 'base64url'));
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8'));
    },
  });
}

/**
 * Valores sintéticos da linha: o total de proventos vira o valor HMAC do CPF; as demais verbas mantêm a proporção com ele.
 * Sem proventos, a referência é a primeira base com valor (FGTS, INSS, descontos). Nenhum valor diferente de zero fica igual
 * ao real: se o fator der 1, o sintético ganha 1 centavo.
 * @param {Record<string, number>} amounts centavos reais
 * @param {string} cpf CPF original (só os dígitos)
 * @param {{ salary(cpf: string): number }} scrambler
 */
export function maskAmounts(amounts, cpf, scrambler) {
  const reference = [amounts.earnings, amounts.fgtsBase, amounts.inssBase, amounts.deductions].find((value) => value > 0) ?? 0;
  const out = Object.fromEntries(ROW_AMOUNTS.map((name) => [name, 0]));
  if (reference === 0) return out;
  let synthetic = Math.round(scrambler.salary(cpf) * 100);
  if (synthetic === reference) synthetic += 1;
  const factor = synthetic / reference;
  for (const name of ROW_AMOUNTS) {
    let value = Math.round((amounts[name] ?? 0) * factor);
    if (value !== 0 && value === amounts[name]) value += 1; // nunca igual ao real (arredondamento)
    out[name] = value;
  }

  out.earnings = ['base', 'overtime', 'night', 'unhealthy', 'hazard', 'dsr', 'otherEarnings', 'rescission'].reduce(
    (sum, name) => sum + out[name],
    0,
  );
  out.totalEsocial = out.earnings + out.fgts;
  return out;
}
