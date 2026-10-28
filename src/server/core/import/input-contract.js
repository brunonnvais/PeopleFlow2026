// F40 — Contrato do estágio de entrada. O importador recebe um ARQUIVO ESTRUTURADO JÁ CONVERTIDO.
// A conversão PDF → IA → CSV (D38) NÃO faz parte do PeopleFlow nesta etapa: ferramenta, contrato, retenção e LGPD pendentes (P-25, P-26).
import { PendingDecisionError, ValidationError } from '../shared/errors.js';

/** [DECISÃO TÉCNICA DE SEGURANÇA] limite técnico de tamanho do conteúdo (caracteres). */
export const MAX_SOURCE_LENGTH = 5_000_000;

/**
 * Origem declarada do arquivo. Enquanto não houver o registro LGPD completo (b7/D56), só dados sintéticos entram; as
 * origens com dado real (realData) só com o registro. 1.1-E (AA-Q1): "Planilha do RH" é a origem da carga real (sem IA);
 * a "Planilha do DP" continua fora da tela e da API.
 */
export const SOURCE_ORIGINS = Object.freeze({
  synthetic: { label: 'Dados sintéticos de teste', shortLabel: 'Dados fictícios', realData: false },
  'hr-spreadsheet': { label: 'Planilha do RH', shortLabel: 'Planilha do RH', realData: true },
  'alterdata-ai-conversion': {
    label: 'Relatório do Alterdata convertido por IA',
    shortLabel: 'Alterdata convertido por IA',
    realData: true,
  },
  'dp-spreadsheet': { label: 'Planilha do DP', shortLabel: 'Planilha do DP', realData: true },
});

/** b8 (QA do b7): rótulo curto da origem para as telas (prévia, conferência, pedido, histórico). */
export const originLabel = (origin) => SOURCE_ORIGINS[origin]?.shortLabel ?? origin ?? '—';

/** [DECISÃO TÉCNICA DE SEGURANÇA] tamanho máximo do nome do arquivo guardado, exibido e registrado no log. */
export const MAX_FILE_NAME_LENGTH = 120;

/**
 * Nome do arquivo é texto NÃO CONFIÁVEL (vem do navegador): fica só o nome (sem caminho), sem caracteres de controle ou
 * de formatação invisíveis, espaços colapsados, até 120 caracteres. A tela o mostra sempre como texto (escapado).
 * @param {unknown} raw
 */
export function safeFileName(raw) {
  if (typeof raw !== 'string') return '';
  const base = raw.split(/[\\/]/).pop() ?? '';
  const clean = base
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(clean).slice(0, MAX_FILE_NAME_LENGTH).join('').trim();
}

/**
 * @typedef {{ fileName: string, format: 'csv'|'xlsx', origin: keyof typeof SOURCE_ORIGINS, content: string|Uint8Array }} ImportSource
 * content: texto (CSV) ou os bytes da planilha (b3: Excel .xlsx).
 * @param {ImportSource} source
 * @param {{ allowRealData?: boolean }} [options] b7: dados reais só com o registro LGPD completo (quem chama confere).
 */
export function acceptImportSource(source, { allowRealData = false } = {}) {
  const { format, origin, content } = source ?? {};
  const fileName = safeFileName(source?.fileName);
  if (fileName === '') {
    throw new ValidationError('invalid-file-name', 'Informe o nome do arquivo.', { field: 'arquivo' });
  }

  if (format !== 'csv' && format !== 'xlsx') {
    throw new ValidationError('unsupported-format', 'Formato não suportado (use Excel .xlsx ou CSV).', { field: 'formato' });
  }

  if (!Object.hasOwn(SOURCE_ORIGINS, origin ?? '')) {
    throw new ValidationError('unknown-origin', 'Informe a origem do arquivo.', { field: 'origem' });
  }

  if (SOURCE_ORIGINS[origin].realData && !allowRealData) {
    throw new PendingDecisionError('real-data-lgpd-pending', 'Dados reais só depois do registro LGPD da carga (P-25, P-26).', 'P-26');
  }

  const expected = format === 'csv' ? typeof content === 'string' : content instanceof Uint8Array;
  if (!expected || content.length === 0) {
    throw new ValidationError('empty-file', 'O arquivo está vazio.', { field: 'arquivo' });
  }

  if (content.length > MAX_SOURCE_LENGTH) {
    throw new ValidationError('file-too-large', 'O arquivo excede o tamanho máximo.', { field: 'arquivo' });
  }

  return Object.freeze({ fileName, format, origin, content });
}
