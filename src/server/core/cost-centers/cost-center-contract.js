// 1.1-A (03; v2.4 7.1 [PROPOSTA]; P5) — Contrato v1 da API de centros de custo (docs/contratos/centros-de-custo-v1.md),
// visto pelo núcleo: a porta da ORIGEM (Vértice real ou simulador) e a conferência de cada item recebido. Item inválido
// não entra na cópia: vira falha no registro da sincronização, com o código e o motivo (centro de custo não é dado pessoal).
import { CNPJ_PATTERN } from '../companies/inscriptions.js';
import { DomainError } from '../shared/errors.js';

export const COST_CENTER_STATUS = Object.freeze({ active: 'ATIVO', inactive: 'INATIVO' });
const STATUSES = new Set(Object.values(COST_CENTER_STATUS));
const MAX_CODE = 64;
const MAX_PART = 20;
const MAX_NAME = 200;

/** A origem não respondeu ou recusou (fora do ar, credencial, limite). A próxima execução tenta de novo. */
export class SourceUnavailableError extends DomainError {
  constructor(message = 'A origem dos centros de custo não respondeu.') {
    super('source-unavailable', message);
  }
}

/**
 * Porta da origem (o adaptador implementa):
 *   list({ since: string|null, page: number, pageSize: number }) → Promise<{ items: object[], total: number }>
 * since = "alterados desde" (ISO, inclusive) ou null para a lista completa; ordem: alteradoEm e código crescentes.
 * Lança SourceUnavailableError quando a origem não responde.
 */

const text = (value) => (typeof value === 'string' ? value.trim() : '');

function part(item, key, label, { cnpj = false } = {}) {
  const value = item?.[key];
  if (value === null || typeof value !== 'object') return { error: `${label} ausente.` };
  const code = text(value.codigo);
  const name = text(value.nome);
  if (code === '' || code.length > MAX_PART) return { error: `${label}: código ausente ou com mais de ${MAX_PART} caracteres.` };
  if (name === '' || name.length > MAX_NAME) return { error: `${label}: nome ausente ou com mais de ${MAX_NAME} caracteres.` };
  if (!cnpj) return { code, name };
  const digits = text(value.cnpj);
  // 1.1-A15 (P-146): o CNPJ da filial pode ter letras nos 12 primeiros caracteres (IN RFB 2.229/2024)
  if (!CNPJ_PATTERN.test(digits)) {
    return {
      error: `${label}: CNPJ ausente ou fora do formato (14 caracteres, letras maiúsculas ou números, os 2 últimos números, sem pontuação).`,
    };
  }
  return { code, name, cnpj: digits };
}

/**
 * Confere e normaliza um item do contrato.
 * @returns {{ ok: true, record: object } | { ok: false, code: string|null, reason: string }}
 */
export function parseCostCenter(item) {
  const rawCode = text(item?.codigo);
  const reportCode = rawCode === '' ? null : rawCode.slice(0, MAX_CODE);
  const fail = (reason) => ({ ok: false, code: reportCode, reason });
  if (item === null || typeof item !== 'object' || Array.isArray(item)) return fail('Item que não é um objeto.');
  if (rawCode === '' || rawCode.length > MAX_CODE) return fail(`Código ausente ou com mais de ${MAX_CODE} caracteres.`);

  const company = part(item, 'empresa', 'Empresa');
  const branch = part(item, 'filial', 'Filial', { cnpj: true });
  const location = part(item, 'local', 'Local');
  const activity = part(item, 'atividade', 'Atividade');
  const firstError = [company, branch, location, activity].find((value) => value.error);
  if (firstError) return fail(firstError.error);

  // 1.1-B2 (D26): formato real do Vértice, ex.: 01.02.03.04 — quatro partes só com dígitos (1 ou mais em cada)
  const pieces = rawCode.split('.');
  if (pieces.length !== 4 || pieces.some((piece) => !/^\d+$/.test(piece))) {
    return fail('Código fora do formato Empresa.Filial.Local.Atividade (só dígitos, ex.: 01.02.03.04).');
  }

  if (pieces.join('|') !== [company.code, branch.code, location.code, activity.code].join('|')) {
    return fail('O código não bate com os códigos de Empresa, Filial, Local e Atividade.');
  }

  const status = text(item.situacao);
  if (!STATUSES.has(status)) return fail('Situação diferente de ativo ou inativo.');
  // 1.1-B2 (D26): o centro sem data de alteração vem só na lista completa — aceito, sem data (fica fora do checkpoint)
  const updated = typeof item.alteradoEm === 'string' ? new Date(item.alteradoEm) : null;
  if (item.alteradoEm !== null && item.alteradoEm !== undefined && (!updated || Number.isNaN(updated.getTime()))) {
    return fail('Data da última alteração inválida.');
  }

  return {
    ok: true,
    record: Object.freeze({
      code: rawCode,
      companyCode: company.code,
      companyName: company.name,
      branchCode: branch.code,
      branchName: branch.name,
      branchCnpj: branch.cnpj,
      locationCode: location.code,
      locationName: location.name,
      activityCode: activity.code,
      activityName: activity.name,
      status,
      sourceUpdatedAt: updated ? updated.toISOString() : null,
    }),
  };
}

/** Campos que vêm da origem (o que a cópia guarda e compara). */
export const SOURCE_FIELDS = Object.freeze([
  'companyCode',
  'companyName',
  'branchCode',
  'branchName',
  'branchCnpj',
  'locationCode',
  'locationName',
  'activityCode',
  'activityName',
  'status',
  'sourceUpdatedAt',
]);

/** Retrato do centro de custo para a trilha (só os campos da origem, sem os internos). */
export const snapshotOf = (record) => Object.fromEntries([['code', record.code], ...SOURCE_FIELDS.map((field) => [field, record[field]])]);

const CONTENT_FIELDS = SOURCE_FIELDS.filter((field) => field !== 'sourceUpdatedAt');

/**
 * Mesmo conteúdo (nomes, CNPJ, situação). Só a data da última alteração diferente não conta como alteração: a cópia guarda a
 * data nova (avança a sincronização), sem registro na trilha.
 */
export const sameContent = (left, right) => CONTENT_FIELDS.every((field) => left[field] === right[field]);
