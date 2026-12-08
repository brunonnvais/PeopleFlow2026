// Onda 2 / B1 (04; v2.4 §6 Grupo B) — Motor de ausências, só regras (sem tela, tabela nem fila; a solicitação e a aprovação
// na Central vêm no B3). O que a v2.4 diz [DEF]: anexo obrigatório; checagem de sobreposição; férias só com saldo; limite
// parametrizável de dias acumulados; feriados (43) e dias emendados aprovados (45) entram na contagem e na sobreposição.
// Onde a v2.4 não diz COMO, a regra é [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] com pergunta (ON2-1 a ON2-5), sempre reversível:
//  - a forma de contar (corridos ou úteis) vem do tipo (ON2-1); feriado e dia emendado não contam nos úteis;
//  - sobrepor outra ausência do mesmo colaborador bloqueia; cair em feriado ou dia emendado só avisa (ON2-4);
//  - o limite de acúmulo e o tamanho do anexo são políticas obrigatórias (sem valor no código; ON2-5, AG-2 não cobre).
import { createHash } from 'node:crypto';
import { ValidationError, requirePolicy } from '../shared/errors.js';

const DAY_MS = 86_400_000;
/** Período máximo de uma ausência: proteção da conta, não regra de negócio. [DECISÃO TÉCNICA] */
export const MAX_PERIOD_DAYS = 366;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const toMs = (ymd) => Date.parse(`${ymd}T12:00:00.000Z`);
const fromMs = (ms) => new Date(ms).toISOString().slice(0, 10);
const weekday = (ymd) => new Date(toMs(ymd)).getUTCDay(); // 0 = domingo, 6 = sábado

export function isIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false;
  const ms = toMs(value);
  return Number.isFinite(ms) && fromMs(ms) === value;
}

/** Confere o período (datas inclusivas, aaaa-mm-dd). Devolve os erros (nunca o valor recebido). */
export function periodErrors(from, to) {
  const errors = [];
  if (!isIsoDate(from)) errors.push({ field: 'inicio', code: 'invalid-date', message: 'Informe uma data de início válida.' });
  if (!isIsoDate(to)) errors.push({ field: 'fim', code: 'invalid-date', message: 'Informe uma data de fim válida.' });
  if (errors.length > 0) return errors;
  if (to < from) errors.push({ field: 'fim', code: 'end-before-start', message: 'O fim não pode ser antes do início.' });
  else if ((toMs(to) - toMs(from)) / DAY_MS + 1 > MAX_PERIOD_DAYS) {
    errors.push({ field: 'fim', code: 'period-too-long', message: `O período tem no máximo ${MAX_PERIOD_DAYS} dias.` });
  }

  return errors;
}

/** Todas as datas do período, inclusivas. */
export function datesOf(from, to) {
  const dates = [];
  for (let ms = toMs(from); ms <= toMs(to); ms += DAY_MS) dates.push(fromMs(ms));
  return dates;
}

/**
 * Contagem detalhada do período. Cada dia cai em UMA classe, nesta ordem: fim de semana, feriado, emendado, útil.
 * @param {{ from: string, to: string, holidays?: Map<string, string[]>, bridgeDays?: Map<string, object> }} input
 */
export function countDays({ from, to, holidays = new Map(), bridgeDays = new Map() }) {
  const dates = datesOf(from, to);
  const weekend = [];
  const holiday = [];
  const bridge = [];
  const business = [];
  for (const date of dates) {
    const day = weekday(date);
    if (day === 0 || day === 6) weekend.push(date);
    else if (holidays.has(date)) holiday.push(date);
    else if (bridgeDays.has(date)) bridge.push(date);
    else business.push(date);
  }

  return Object.freeze({
    calendarDays: dates.length,
    weekendDays: weekend.length,
    holidayDays: holiday.length,
    bridgeDays: bridge.length,
    businessDays: business.length,
    holidayDates: Object.freeze(holiday),
    bridgeDates: Object.freeze(bridge),
  });
}

/** Os dias que valem para o tipo (ON2-1): corridos = todos; úteis = sem fim de semana, feriado e dia emendado. */
export function countedDays(type, breakdown) {
  if (type.data.countMode === 'corridos') return breakdown.calendarDays;
  if (type.data.countMode === 'uteis') return breakdown.businessDays;
  throw new ValidationError('absence-type-without-count', 'O tipo de ausência não diz como contar os dias.', { field: 'tipo' });
}

/**
 * Ausências do MESMO colaborador que se cruzam com o período (datas inclusivas). `existing` = as que ainda valem (pendentes
 * ou aprovadas; quem chama tira as recusadas e canceladas). `ignoreId`: a própria, ao alterar.
 * @returns {{ id: string, from: string, to: string, typeName: string|null }[]}
 */
export function findOverlaps({ collaboratorId, from, to, ignoreId = null }, existing) {
  return existing
    .filter((item) => item.collaboratorId === collaboratorId && item.id !== ignoreId && item.from <= to && item.to >= from)
    .map((item) => ({ id: item.id, from: item.from, to: item.to, typeName: item.typeName ?? null }))
    .sort((a, b) => a.from.localeCompare(b.from));
}

/** Tamanho máximo do anexo: 10 MB. [DEF] decisão do Bruno em 08/12 (ON2-2, parte do tamanho). */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** Anexo: PDF, JPEG ou PNG, conferidos pelo conteúdo (não pelo nome). [ASSUNÇÃO TÉCNICA TEMPORÁRIA] lista a confirmar (ON2-2). */
export const ATTACHMENT_KINDS = Object.freeze({
  'application/pdf': { extension: 'pdf', magic: [0x25, 0x50, 0x44, 0x46, 0x2d] }, // %PDF-
  'image/jpeg': { extension: 'jpg', magic: [0xff, 0xd8, 0xff] },
  'image/png': { extension: 'png', magic: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
});

export function sniffAttachment(bytes) {
  for (const [mediaType, kind] of Object.entries(ATTACHMENT_KINDS)) {
    if (bytes.length >= kind.magic.length && kind.magic.every((value, index) => bytes[index] === value)) return mediaType;
  }

  return null;
}

/**
 * Confere o anexo. Devolve os metadados que podem ser guardados e mostrados (tipo, tamanho, sha256); o nome original NÃO é
 * guardado (pode trazer nome de pessoa ou diagnóstico: minimização, P4). [DECISÃO TÉCNICA DE SEGURANÇA]
 * @param {{ requiresAttachment: boolean }} typeData
 * @param {{ bytes: Uint8Array }|null} attachment
 * @param {{ maxBytes?: number }} [policy] sem maxBytes vale MAX_ATTACHMENT_BYTES (10 MB, ON2-2)
 */
export function checkAttachment(typeData, attachment, policy = {}) {
  const maxBytes = policy?.maxBytes ?? MAX_ATTACHMENT_BYTES;
  if (!attachment) {
    return typeData.requiresAttachment
      ? { ok: false, error: { field: 'anexo', code: 'attachment-required', message: 'Este tipo de ausência exige anexo.' } }
      : { ok: true, file: null };
  }

  const bytes = attachment.bytes;
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) {
    return { ok: false, error: { field: 'anexo', code: 'attachment-empty', message: 'O anexo está vazio.' } };
  }

  if (bytes.length > maxBytes) {
    const mb = Math.floor((maxBytes / (1024 * 1024)) * 10) / 10;
    return { ok: false, error: { field: 'anexo', code: 'attachment-too-large', message: `O anexo passa de ${mb} MB.` } };
  }

  const mediaType = sniffAttachment(bytes);
  if (mediaType === null) {
    return { ok: false, error: { field: 'anexo', code: 'attachment-kind', message: 'O anexo precisa ser PDF, JPG ou PNG.' } };
  }

  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return { ok: true, file: Object.freeze({ mediaType, extension: ATTACHMENT_KINDS[mediaType].extension, size: bytes.length, sha256 }) };
}

/**
 * Férias só com saldo [DEF]. Sem saldo carregado (a planilha do DP chega no B4), o tipo que usa o saldo é recusado: não há
 * saldo, então não há férias — nunca "sem saldo = liberado".
 * @param {number|null} balanceDays saldo disponível do colaborador, ou null se ainda não há saldo carregado
 */
export function checkVacationBalance(typeData, requestedDays, balanceDays) {
  if (!typeData.usesVacationBalance) return null;
  if (balanceDays === null || balanceDays === undefined) {
    return { field: 'saldo', code: 'no-vacation-balance', message: 'Não há saldo de férias carregado para este colaborador.' };
  }

  if (requestedDays > balanceDays) {
    return {
      field: 'saldo',
      code: 'insufficient-vacation-balance',
      message: `O pedido tem ${requestedDays} dias e o saldo é de ${balanceDays}.`,
    };
  }

  return null;
}

/**
 * Limite parametrizável de dias acumulados [DEF]; o valor é do RH/DP (ON2-5, Aguardando terceiros) — sem ele, a conta não
 * roda (requirePolicy), nunca um número no código.
 * @returns {{ accruedDays: number, limitDays: number, overLimit: boolean, excessDays: number }}
 */
export function accumulationStatus(accruedDays, policy) {
  const limitDays = requirePolicy(policy?.limitDays, 'limite de dias de férias acumulados', 'ON2-5');
  if (!Number.isInteger(limitDays) || limitDays < 1) {
    throw new ValidationError('invalid-accumulation-limit', 'O limite de dias acumulados precisa ser um inteiro positivo.');
  }

  const excessDays = Math.max(0, accruedDays - limitDays);
  return Object.freeze({ accruedDays, limitDays, overLimit: excessDays > 0, excessDays });
}

/**
 * Avalia um pedido de ausência sem gravar nada. Os erros bloqueiam; os avisos só informam.
 * @param {{
 *   collaboratorId: string, from: string, to: string, ignoreId?: string|null,
 *   type: { name: string, active: boolean, register: string, data: object },
 *   holidays: Map<string, string[]>, bridgeDays: Map<string, object>,
 *   existing: object[], attachment: { bytes: Uint8Array }|null, balanceDays: number|null,
 *   policy?: { maxAttachmentBytes?: number },
 * }} input
 * @returns {{ ok: boolean, errors: object[], notices: object[], breakdown: object|null, days: number|null, file: object|null }}
 */
export function evaluateAbsence(input) {
  const errors = [];
  const notices = [];
  if (!input.type || input.type.active !== true) {
    errors.push({ field: 'tipo', code: 'inactive-absence-type', message: 'Escolha um tipo de ausência ativo.' });
  }

  errors.push(...periodErrors(input.from, input.to));
  if (errors.length > 0) return { ok: false, errors, notices, breakdown: null, days: null, file: null };

  const breakdown = countDays({ from: input.from, to: input.to, holidays: input.holidays, bridgeDays: input.bridgeDays });
  const days = countedDays(input.type, breakdown);
  if (days === 0) {
    errors.push({ field: 'inicio', code: 'no-counted-days', message: 'O período não tem nenhum dia que conte para este tipo.' });
  }

  for (const overlap of findOverlaps(input, input.existing)) {
    errors.push({
      field: 'inicio',
      code: 'absence-overlap',
      message: `Já existe ${overlap.typeName ? `"${overlap.typeName}"` : 'uma ausência'} de ${br(overlap.from)} a ${br(overlap.to)} neste período.`,
      overlapId: overlap.id,
    });
  }

  // ON2-4: feriado e dia emendado no período não bloqueiam; viram aviso (e nos úteis já não contam).
  for (const date of breakdown.holidayDates) {
    notices.push({ code: 'holiday-in-period', date, message: `${br(date)} é feriado (${input.holidays.get(date).join(', ')}).` });
  }

  for (const date of breakdown.bridgeDates) {
    notices.push({ code: 'bridge-day-in-period', date, message: `${br(date)} é dia emendado aprovado para este colaborador.` });
  }

  const balanceError = checkVacationBalance(input.type.data, days, input.balanceDays);
  if (balanceError) errors.push(balanceError);

  const attachment = checkAttachment(input.type.data, input.attachment, { maxBytes: input.policy?.maxAttachmentBytes });
  if (!attachment.ok) errors.push(attachment.error);

  return { ok: errors.length === 0, errors, notices, breakdown, days, file: attachment.ok ? attachment.file : null };
}

/** Como evaluateAbsence, mas lança ValidationError com o primeiro erro (e todos em details.errors). */
export function assertAbsence(input) {
  const result = evaluateAbsence(input);
  if (!result.ok) {
    const [first] = result.errors;
    throw new ValidationError(first.code, first.message, {
      field: first.field,
      errors: result.errors.map(({ field, code }) => ({ field, code })),
    });
  }

  return result;
}

const br = (ymd) => ymd.split('-').reverse().join('/');
