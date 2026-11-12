// 1.2-esocial-custo — Regras do custo de pessoal pelo eSocial (pedido do Bruno, 12/11; AA-18). Classificação das verbas pela
// natureza (natRubr, Tabela 03 do eSocial) e pelo tipo (tpRubr) da rubrica; incidências (codIncCP, codIncFGTS) para a
// conferência com os retornos. [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] o mapa natureza → coluna abaixo (o DP corrige pelo de/para).

/** Colunas de verba da tabela por funcionário, na ordem da tela. */
export const COST_CLASSES = Object.freeze({
  base: 'Salário base',
  overtime: 'Horas extras',
  night: 'Adicional noturno',
  unhealthy: 'Insalubridade',
  hazard: 'Periculosidade',
  dsr: 'DSR',
  otherEarnings: 'Outros proventos',
  deductions: 'Descontos',
  informative: 'Informativas',
});
/** Classes que somam no total de proventos. */
export const EARNING_CLASSES = Object.freeze(['base', 'overtime', 'night', 'unhealthy', 'hazard', 'dsr', 'otherEarnings']);

/** natRubr → classe (só as colunas próprias; o resto vai pelo tipo). */
const BY_NATURE = Object.freeze({
  1000: 'base', // salário, vencimento, soldo
  1002: 'dsr', // descanso semanal remunerado e feriados
  1003: 'overtime', // horas extraordinárias
  1004: 'overtime', // horas extraordinárias — indenização de banco de horas
  1202: 'unhealthy', // adicional de insalubridade
  1203: 'hazard', // adicional de periculosidade
  1205: 'night', // adicional noturno
});
/** tpRubr → classe: 1 vencimento (provento), 2 desconto, 3 informativa, 4 informativa dedutora. */
const BY_TYPE = Object.freeze({ 1: 'otherEarnings', 2: 'deductions', 3: 'informative', 4: 'informative' });

/**
 * @param {{ nature?: string|null, type?: string|null }|null} rubric
 * @param {string|null} [override] classe escolhida no de/para (vale sobre a automática)
 * @returns {string|null} null = sem classificação (bloqueia a aprovação)
 */
export function classify(rubric, override = null) {
  if (override && Object.hasOwn(COST_CLASSES, override)) return override;
  if (!rubric?.type || !Object.hasOwn(BY_TYPE, rubric.type)) return null;
  // natureza de provento só vale para vencimento (tpRubr 1); um desconto de natureza 1000 continua desconto
  if (rubric.type === '1' && Object.hasOwn(BY_NATURE, rubric.nature)) return BY_NATURE[rubric.nature];
  return BY_TYPE[rubric.type];
}

/** Sinal da rubrica nas bases: vencimento soma, desconto subtrai, informativa não entra. */
export const signOf = (rubric) => (rubric?.type === '1' ? 1 : rubric?.type === '2' ? -1 : 0);

/**
 * codIncCP que formam a base do INSS do segurado (Tabela 21): 11 mensal, 12 13º, 21 salário-maternidade mensal, 22 13º.
 * [ASSUNÇÃO TÉCNICA TEMPORÁRIA] conferida com o pacote real de agosto/2026 (só a diferença agregada).
 */
export const CP_BASE_INCIDENCES = Object.freeze(new Set(['11', '12', '21', '22']));
/** codIncCP da contribuição descontada do segurado: 31 mensal, 32 13º. */
export const CP_DISCOUNT_INCIDENCES = Object.freeze(new Set(['31', '32']));
/** codIncFGTS que formam a base do FGTS (Tabela 23): 11 mensal, 12 13º, 21 aviso prévio indenizado. */
export const FGTS_BASE_INCIDENCES = Object.freeze(new Set(['11', '12', '21']));
/** tpValor do S-5001 (infoBaseCS) da base do segurado: 11 normal; 12, 13, 14 aposentadoria especial; 32 salário-maternidade
 * (do lado das rubricas, codIncCP 21/22). Conferido com o pacote real de agosto/2026: resíduo de 0,2% (só a diferença agregada). */
export const S5001_BASE_TYPES = Object.freeze(new Set(['11', '12', '13', '14', '32']));
/** Alíquota do FGTS (Lei 8.036/90, art. 15): 8%; aprendiz (categoria 103), 2%. */
export const fgtsRateOf = (category) => (category === '103' ? 0.02 : 0.08);

/**
 * Matrícula para casar o eSocial com o cadastro: sem espaços e, se for só número, sem zeros à esquerda ("000123" = "123").
 * [ASSUNÇÃO TÉCNICA TEMPORÁRIA] (a folha e o eSocial podem formatar diferente).
 */
export function registrationKey(value) {
  const text = String(value ?? '')
    .trim()
    .replace(/\s+/g, '');
  return /^\d+$/.test(text) ? text.replace(/^0+(?=\d)/, '') : text.toUpperCase();
}

/** Diferença que aparece em destaque na conferência (R$ 0,01). */
export const TOLERANCE_CENTS = 1;
