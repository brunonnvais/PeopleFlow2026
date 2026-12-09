// F36 — Definições de parâmetro (catálogo em código) e validação de valores no servidor.
// Valor e situação (ativo/inativo) são dados; o histórico vem da auditoria (F37).
import { ValidationError } from '../shared/errors.js';
import { MAX_TEXT_LENGTH, normalizeText } from '../shared/values.js';

export const PARAMETER_TYPES = Object.freeze(['integer', 'decimal', 'boolean', 'text']);
const KEY = /^[a-z][a-z0-9]*(\.[a-z][a-z0-9-]*)+$/;

/**
 * Catálogo: a 1.0 não tinha nenhum parâmetro (P-42). Cada definição cita a origem na especificação.
 * 1.1-D (01, G6 [DEF]): o nível de corte da liderança no organograma é configuração do sistema, ajustável pelo RH, sem
 * valor fixo no código; valor inicial sugerido "até coordenador" (4 = 1 presidente, 1.1 diretor, 1.1.1 gerente,
 * 1.1.1.1 coordenador), [PROPOSTA].
 */
export const ORG_CHART_CUT_LEVEL = 'organograma.nivel-corte';
/**
 * 1.1-C4.1 (9.1 "prazo por etapa"; X-3): os valores dos prazos não estão na v2.4. [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] do Bruno
 * (21/10), para o Tadeu confirmar em 09/11: 2 dias úteis por etapa, configurável. Passado o prazo, "Prazo vencido"; o
 * escalonamento ao nível acima entra na parte 4 da C4.
 */
export const CENTRAL_DEADLINE_DAYS = 'central.prazo-dias-uteis';
/**
 * Onda 2 / B4 (04 [DEF]: "limite parametrizável de dias acumulados; alerta dos dias pendentes de gozo"). O valor NÃO está na
 * v2.4: sem valor inicial (null) até a resposta da ON2-5 (Meire e Ivonilda, enviada em 08/12). Sem valor, o alerta não roda.
 */
export const VACATION_ACCUMULATION_LIMIT = 'ferias.limite-acumulo-dias';
/**
 * Onda 2 / B5 (05: faltas no D+1 e atrasos). A jornada não está na v2.4 e o turno da folha é só texto: dias de trabalho,
 * horário de entrada e tolerância ficam sem valor até a ON2-12 (Meire e Ivonilda). Sem eles, falta e atraso não são calculados
 * (as marcações ímpares, sim).
 */
export const PUNCH_WORKDAYS = 'ponto.dias-de-trabalho';
export const PUNCH_ENTRY_TIME = 'ponto.horario-entrada';
export const PUNCH_LATE_TOLERANCE = 'ponto.tolerancia-atraso-minutos';
/** Onda 2 / B6: fim da convivência com o FLIT (P-152). Sem valor: o CSV da ponte não é cortado por data. */
export const PUNCH_FLIT_LAST_DAY = 'ponto.flit-ultimo-dia';
/**
 * Onda 2 / B7 (08, D5, D41): que dias dão direito a VA, refeição e VT no relatório × presença. A regra D5 está em aberto
 * (Ivonilda descreve, o DP revisa): sem valor, o relatório só mostra a contagem de dias, sem a coluna do benefício.
 */
export const BENEFIT_VA_DAYS = 'beneficios.va-dias';
export const BENEFIT_MEAL_DAYS = 'beneficios.refeicao-dias';
export const BENEFIT_VT_DAYS = 'beneficios.vt-dias';
export const BENEFIT_DAY_BASIS = Object.freeze({ [BENEFIT_VA_DAYS]: 'VA', [BENEFIT_MEAL_DAYS]: 'refeição', [BENEFIT_VT_DAYS]: 'VT' });
export const BENEFIT_DAY_BASIS_OPTIONS = Object.freeze(['Dias com marcação', 'Dias de trabalho sem falta nem ausência']);
/**
 * Onda 3 / O3-3 (06 [DEF]: "Regra para registro incompleto"; presença × ponto). A regra não está na v2.4 (ON3-3, Tadeu):
 * - horas sem saída: passado esse tempo da última entrada sem saída, a pessoa sai de "presentes agora" e aparece como
 *   "entrada sem saída". Sem valor, quem entrou e não saiu continua presente no dia.
 * - tolerância: diferença entre a primeira entrada no P2P e a primeira marcação do ponto acima da qual o dia vira
 *   divergência de horário. Sem valor, só "passagem sem marcação" e "marcação sem passagem" são apontadas.
 */
export const PRESENCE_HOURS_WITHOUT_EXIT = 'presenca.horas-sem-saida';
export const PRESENCE_PUNCH_TOLERANCE = 'presenca.tolerancia-minutos';
export const PARAMETER_CATALOG = Object.freeze([
  Object.freeze({
    key: ORG_CHART_CUT_LEVEL,
    label: 'Organograma — nível de corte da liderança',
    type: 'integer',
    origin: '01, G6 [DEF] (configuração ajustável pelo RH); valor inicial 4, até coordenador [PROPOSTA]',
    initialValue: 4,
    min: 1,
    max: 10,
  }),
  Object.freeze({
    key: CENTRAL_DEADLINE_DAYS,
    label: 'Central — prazo de decisão por etapa (dias úteis)',
    type: 'integer',
    origin: '9.1 (prazo por etapa); valor 2 [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] do Bruno, 21/10, a confirmar com o Tadeu (X-3)',
    initialValue: 2,
    min: 1,
    max: 30,
  }),
  Object.freeze({
    key: VACATION_ACCUMULATION_LIMIT,
    label: 'Férias — limite de dias acumulados (alerta)',
    type: 'integer',
    origin: '04 [DEF] (limite parametrizável); valor em aberto (ON2-5): sem valor inicial',
    initialValue: null,
    pendingQuestion: 'ON2-5',
    min: 1,
    max: 365,
  }),
  Object.freeze({
    key: PUNCH_WORKDAYS,
    label: 'Ponto — dias de trabalho (para apontar falta)',
    type: 'text',
    origin: '05 [DEF] (faltas no D+1); jornada em aberto (ON2-12): sem valor inicial',
    initialValue: null,
    pendingQuestion: 'ON2-12',
    options: ['Segunda a sexta', 'Segunda a sábado'],
  }),
  Object.freeze({
    key: PUNCH_ENTRY_TIME,
    label: 'Ponto — horário de entrada (hh:mm, para apontar atraso)',
    type: 'text',
    origin: '05 (atrasos); jornada em aberto (ON2-12): sem valor inicial',
    initialValue: null,
    pendingQuestion: 'ON2-12',
    maxLength: 5,
    pattern: /^([01]\d|2[0-3]):[0-5]\d$/,
    patternHint: 'no formato hh:mm (ex.: 08:00)',
  }),
  Object.freeze({
    key: PUNCH_LATE_TOLERANCE,
    label: 'Ponto — tolerância de atraso (minutos)',
    type: 'integer',
    origin: '05 (atrasos); tolerância em aberto (ON2-12): sem valor inicial',
    initialValue: null,
    pendingQuestion: 'ON2-12',
    min: 0,
    max: 120,
  }),
  Object.freeze({
    key: PUNCH_FLIT_LAST_DAY,
    label: 'Ponto — último dia aceito do FLIT (dd/mm/aaaa)',
    type: 'text',
    origin: '05, D28 (FLIT como ponte até o ControlID); fim da convivência em aberto (P-152): sem valor, não corta',
    initialValue: null,
    pendingQuestion: 'P-152',
    maxLength: 10,
    pattern: /^(0[1-9]|[12]\d|3[01])\/(0[1-9]|1[0-2])\/\d{4}$/,
    patternHint: 'no formato dd/mm/aaaa (ex.: 31/01/2027)',
  }),
  ...Object.entries(BENEFIT_DAY_BASIS).map(([key, benefit]) =>
    Object.freeze({
      key,
      label: `Benefícios — dias que dão direito a ${benefit} (relatório × presença)`,
      type: 'text',
      origin: '08 [AAV] (D5, regra a descrever, ON2-14; D41); opções = [ASSUNÇÃO FUNCIONAL TEMPORÁRIA]: sem valor, o relatório só conta',
      initialValue: null,
      pendingQuestion: 'ON2-14',
      options: BENEFIT_DAY_BASIS_OPTIONS,
    }),
  ),
  Object.freeze({
    key: PRESENCE_HOURS_WITHOUT_EXIT,
    label: 'Presença — horas até considerar uma entrada sem saída',
    type: 'integer',
    origin: '06 [DEF] "regra para registro incompleto"; regra em aberto (ON3-3): sem valor, quem entrou e não saiu segue presente no dia',
    initialValue: null,
    pendingQuestion: 'ON3-3',
    min: 1,
    max: 24,
  }),
  Object.freeze({
    key: PRESENCE_PUNCH_TOLERANCE,
    label: 'Presença × ponto — tolerância entre a entrada no P2P e a marcação (minutos)',
    type: 'integer',
    origin: '06 [DEF] (presença × ponto, CLT); tolerância em aberto (ON3-3): sem valor, a diferença de horário não é apontada',
    initialValue: null,
    pendingQuestion: 'ON3-3',
    min: 0,
    max: 240,
  }),
]);

/**
 * @typedef {{ key: string, label: string, type: 'integer'|'decimal'|'boolean'|'text', origin: string,
 *             initialValue: unknown, pendingQuestion?: string, min?: number, max?: number, maxLength?: number, options?: string[], pattern?: RegExp, patternHint?: string, sensitive?: boolean }} ParameterDefinition
 */

const invalid = (definition, message) => new ValidationError('invalid-parameter-value', message, { field: definition.key });

/** Valida e normaliza o valor conforme a definição. A mensagem nunca repete o valor recebido. */
export function validateParameterValue(definition, raw) {
  switch (definition.type) {
    case 'integer': {
      const value = typeof raw === 'string' && /^-?\d+$/.test(raw.trim()) ? Number(raw.trim()) : raw;
      if (!Number.isSafeInteger(value)) {
        throw invalid(definition, `"${definition.label}" deve ser um número inteiro.`);
      }

      return checkRange(definition, value);
    }

    case 'decimal': {
      const value = typeof raw === 'string' && /^-?\d+([.,]\d+)?$/.test(raw.trim()) ? Number(raw.trim().replace(',', '.')) : raw;
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw invalid(definition, `"${definition.label}" deve ser um número.`);
      }

      return checkRange(definition, value);
    }

    case 'boolean':
      if (typeof raw !== 'boolean') {
        throw invalid(definition, `"${definition.label}" deve ser sim ou não.`);
      }

      return raw;

    case 'text': {
      const value = normalizeText(raw);
      const maxLength = Math.min(definition.maxLength ?? MAX_TEXT_LENGTH, MAX_TEXT_LENGTH);
      if (typeof value !== 'string' || value === '' || value.length > maxLength) {
        throw invalid(definition, `"${definition.label}" deve ter de 1 a ${maxLength} caracteres.`);
      }

      if (definition.pattern && !definition.pattern.test(value)) {
        throw invalid(definition, `"${definition.label}" deve estar ${definition.patternHint ?? 'no formato pedido'}.`);
      }

      if (definition.options && !definition.options.includes(value)) {
        throw invalid(definition, `"${definition.label}" deve ser uma das opções permitidas.`);
      }

      return value;
    }

    default:
      throw new TypeError(`Tipo de parâmetro desconhecido: ${definition.type}`);
  }
}

function checkRange(definition, value) {
  if ((definition.min !== undefined && value < definition.min) || (definition.max !== undefined && value > definition.max)) {
    throw invalid(definition, `"${definition.label}" deve estar entre ${definition.min ?? '-∞'} e ${definition.max ?? '∞'}.`);
  }

  return value;
}

/** Valida o catálogo na montagem: chave única e bem formada, tipo conhecido, origem informada, valor inicial válido. */
export function defineCatalog(definitions) {
  const keys = new Set();
  for (const definition of definitions) {
    if (!KEY.test(definition.key ?? '') || keys.has(definition.key)) {
      throw new TypeError(`Chave de parâmetro inválida ou repetida: ${definition.key}`);
    }

    if (!PARAMETER_TYPES.includes(definition.type) || !definition.label || !definition.origin) {
      throw new TypeError(`Definição incompleta: ${definition.key}`);
    }

    // Onda 2: valor em aberto só com a pergunta que o decide (ex.: ON2-5); sem ela, o valor inicial é obrigatório
    if (!(definition.initialValue === null && /^[A-Z0-9]+-\d+[a-z]?$/.test(definition.pendingQuestion ?? ''))) {
      validateParameterValue(definition, definition.initialValue);
    }

    keys.add(definition.key);
  }

  return Object.freeze(new Map(definitions.map((definition) => [definition.key, Object.freeze({ ...definition })])));
}
