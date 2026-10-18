// Geradores de dados SINTÉTICOS para testes. Nenhum dado real (CLAUDE.md, LGPD).
import { FICTITIOUS_COST_CENTERS } from '../../scripts/lib/fictitious-cost-centers.js';

/** CPF com dígitos verificadores corretos, gerado a partir de 9 dígitos de teste (nunca um CPF real conhecido). */
export function syntheticCpf(base9) {
  const digits = String(base9).padStart(9, '0').split('').map(Number);
  for (const length of [9, 10]) {
    let sum = 0;
    for (let index = 0; index < length; index += 1) {
      sum += digits[index] * (length + 1 - index);
    }

    const rest = (sum * 10) % 11;
    digits.push(rest === 10 ? 0 : rest);
  }

  return digits.join('');
}

/** Relógio fixo para testes determinísticos. */
export const fixedClock = () => new Date('2026-10-07T12:00:00Z');

/** 1.1-B (46): etiquetas de regime FICTÍCIAS usadas pelas massas de teste (CLT é o padrão e não tem etiqueta). */
export const TEST_REGIME_TAGS = Object.freeze([
  { id: 'tag-clt-teste', name: 'CLT (teste)' },
  { id: 'tag-pj', name: 'PJ' },
  { id: 'tag-terceiro', name: 'Terceiro' },
  { id: 'tag-estagio', name: 'Estágio' },
]);
export const testRegimeTags = Object.freeze({ activeTags: async () => TEST_REGIME_TAGS.map((tag) => ({ ...tag })) });

/** Cópia FICTÍCIA dos centros de custo (1.1-A) para os testes em memória do gestor por centro de custo (1.1-C). */
export const TEST_COST_CENTERS = Object.freeze(
  [
    ['FIC.01.001', 'ATIVO', 'Administração (fictícia)'],
    ['FIC.02.001', 'ATIVO', 'Operação (fictícia)'],
    ['FIC.03.001', 'ATIVO', 'Tecnologia (fictícia)'],
    ['FIC.09.999', 'INATIVO', 'Encerrado (fictício)'],
    // Os 10 ativos do cadastro inicial do simulador (o seed e as amostras da carga usam estes; o padrão das fixtures é o 1º).
    ...FICTITIOUS_COST_CENTERS.map((code) => [code, 'ATIVO', 'Atividade do simulador (fictícia)']),
  ].map(([code, status, activityName]) =>
    Object.freeze({ code, status, branchName: 'Filial Fictícia', locationName: 'Sede Fictícia', activityName }),
  ),
);
export const testCostCenters = async () => TEST_COST_CENTERS.map((record) => ({ ...record }));

/** Gerador sequencial de ids. */
export function sequentialIds(prefix = 'id') {
  let sequence = 0;
  return () => `${prefix}-${(sequence += 1)}`;
}
