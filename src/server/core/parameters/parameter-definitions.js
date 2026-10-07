// F36 — Definições de parâmetro (catálogo em código) e validação de valores no servidor.
// Valor e situação (ativo/inativo) são dados; o histórico vem da auditoria (F37).
import { ValidationError } from '../shared/errors.js';
import { MAX_TEXT_LENGTH, normalizeText } from '../shared/values.js';

export const PARAMETER_TYPES = Object.freeze(['integer', 'decimal', 'boolean', 'text']);
const KEY = /^[a-z][a-z0-9]*(\.[a-z][a-z0-9-]*)+$/;

/**
 * Catálogo da entrega 1.0: VAZIO de propósito. Os parâmetros citados na baseline pertencem a outras entregas
 * (procuração 1.1, férias 1.2, modelo de IA 2.1, audiências 2.4). Nenhum parâmetro da 1.0 identificado (P-42).
 * Cada definição futura cita a origem na especificação.
 */
export const PARAMETER_CATALOG = Object.freeze([]);

/**
 * @typedef {{ key: string, label: string, type: 'integer'|'decimal'|'boolean'|'text', origin: string,
 *             initialValue: unknown, min?: number, max?: number, maxLength?: number, options?: string[], sensitive?: boolean }} ParameterDefinition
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

    validateParameterValue(definition, definition.initialValue);
    keys.add(definition.key);
  }

  return Object.freeze(new Map(definitions.map((definition) => [definition.key, Object.freeze({ ...definition })])));
}
