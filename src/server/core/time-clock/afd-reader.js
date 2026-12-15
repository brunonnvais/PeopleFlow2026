// Onda 2 / B2 (05; D28 = ControlID/RHiD) — Leitor do AFD (Arquivo Fonte de Dados) da Portaria MTP nº 671/2021, Anexo V.
// Posições fixas, um registro por linha. Usado pelas DUAS fontes: o arquivo enviado pela tela e o AFD que a API do RHiD
// devolve (`/report/afd/download671`, B2b).
//
// O que entra no PeopleFlow: só a MARCAÇÃO (tipo 3 — REP-C/REP-A; tipo 7 — REP-P): NSR, data e hora, CPF e, no tipo 7,
// coletor, on-line/off-line e o hash. Os demais registros (2 empresa, 4 ajuste do relógio, 5 empregado, 6 eventos sensíveis)
// são só CONTADOS: o tipo 5 traz o NOME do empregado e nunca sai deste arquivo (minimização). [DECISÃO TÉCNICA DE SEGURANÇA]
//
// Tamanhos conferidos com os arquivos de exemplo de 03 e 04/11 (só totais, docs/decisoes-em-aberto.md seção AE):
// cabeçalho 302 e marcação tipo 7 de 137 (hash de 64). [PENDÊNCIA TÉCNICA] AEJ3: conferir com a norma e com os exemplos o
// tamanho do tipo 3 (50, ou 46 sem o CRC), o do trailer (64 pela leitura da norma; a validação de 04/11 anotou 81), o
// algoritmo do CRC-16 e a composição do hash encadeado do tipo 7. Até lá, o leitor NÃO confere o valor do CRC nem do hash
// (só o formato) e aceita um trailer maior, usando os seis primeiros totais (tipos 2 a 7).
// Erros dizem a linha e o motivo, nunca o conteúdo (P4).
import { isValidCpf } from '../shared/values.js';

const LENGTHS = Object.freeze({ 1: [302], 2: [331], 3: [50, 46], 4: [73], 5: [118], 6: [36], 7: [137] });
const TRAILER_NSR = '999999999';
const MAX_ERRORS = 200;
/** Data e hora da norma: AAAA-MM-ddThh:mm:ss±hhmm (24 posições). */
const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})([+-])(\d{2})(\d{2})$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const AFD_COLLECTORS = Object.freeze({
  '01': 'aplicativo mobile',
  '02': 'navegador',
  '03': 'aplicativo desktop',
  '04': 'dispositivo eletrônico',
  '05': 'outro',
});

/** Texto do arquivo. Bytes são lidos como latin1: um byte = uma posição, como a norma conta. */
export function afdText(input) {
  if (typeof input === 'string') return input;
  if (input instanceof Uint8Array) return Buffer.from(input.buffer, input.byteOffset, input.byteLength).toString('latin1');
  throw new TypeError('AFD: conteúdo deve ser texto ou bytes.');
}

/** "2026-10-16T07:58:00-0300" → Date, ou null. */
export function parseNormDateTime(value) {
  const match = DATE_TIME.exec(value);
  if (!match) return null;
  const [, y, mo, d, h, mi, s, sign, oh, om] = match;
  const iso = `${y}-${mo}-${d}T${h}:${mi}:${s}${sign}${oh}:${om}`;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  // confere que o dia existe (o Date aceitaria 2026-02-30)
  const back = new Date(date.getTime() + (sign === '-' ? -1 : 1) * (Number(oh) * 60 + Number(om)) * 60_000);
  return back.toISOString().slice(0, 10) === `${y}-${mo}-${d}` ? date : null;
}

const validDate = (value) => DATE.test(value) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;

/** CPF do campo de 12 posições: 12 dígitos com zero à esquerda, ou 11 dígitos e um espaço (visto no exemplo de 03/11). */
export function cpfOfField(field) {
  const text = field.trim();
  const digits = /^\d{12}$/.test(text) && text.startsWith('0') ? text.slice(1) : text;
  return /^\d{11}$/.test(digits) && isValidCpf(digits) ? digits : null;
}

/** Empregador do cabeçalho: tipo (1 = CNPJ, 2 = CPF) e o número, só letras e dígitos (CNPJ alfanumérico, A15). */
function employerOf(type, field) {
  const chars = field.trim().toUpperCase();
  if (type === '1' && /^[0-9A-Z]{12}\d{2}$/.test(chars)) return { idType: 'cnpj', id: chars };
  if (type === '2' && /^\d{11,14}$/.test(chars)) {
    const digits = chars.replace(/^0+(?=\d{11}$)/, '');
    return digits.length === 11 ? { idType: 'cpf', id: digits } : null;
  }

  return null;
}

/**
 * Lê o AFD inteiro. Nunca lança por conteúdo: devolve `errors` (estrutura) e `notices` (informação). Quem importa aplica o
 * tudo ou nada: com qualquer erro, nada entra.
 * @param {string|Uint8Array} input
 */
export function readAfd(input) {
  const lines = afdText(input).split(/\r?\n/);
  while (lines.length > 0 && lines.at(-1) === '') lines.pop();

  const errors = [];
  const notices = [];
  const fail = (line, code, message) => {
    if (errors.length < MAX_ERRORS) errors.push({ line, code, message });
  };

  const counts = { 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
  const punches = [];
  let header = null;
  let trailer = null;
  let signature = false;
  let lastNsr = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const number = index + 1;
    const line = lines[index];
    if (index === 0) {
      header = readHeader(line, number, fail);
      continue;
    }

    if (trailer !== null) {
      // depois do trailer só pode vir a linha da assinatura digital (uma)
      if (signature) fail(number, 'after-signature', 'Há linhas depois da assinatura digital.');
      else if (/^[\x20-\x7e]{1,4096}$/.test(line)) signature = true;
      else fail(number, 'invalid-signature-line', 'Linha da assinatura digital fora do formato.');
      continue;
    }

    if (line.startsWith(TRAILER_NSR)) {
      trailer = readTrailer(line, number, fail);
      continue;
    }

    const nsrText = line.slice(0, 9);
    const type = line.charAt(9);
    if (!/^\d{9}$/.test(nsrText) || !Object.hasOwn(LENGTHS, type) || type === '1') {
      fail(number, 'unknown-record', 'Registro desconhecido (NSR ou tipo fora da norma).');
      continue;
    }

    if (!LENGTHS[type].includes(line.length)) {
      fail(number, 'invalid-length', `Registro do tipo ${type} com tamanho fora da norma.`);
      continue;
    }

    const nsr = Number(nsrText);
    if (nsr <= lastNsr) fail(number, 'nsr-out-of-order', 'NSR repetido ou fora de ordem.');
    lastNsr = Math.max(lastNsr, nsr);
    counts[type] += 1;
    if (type === '3' || type === '7') {
      const punch = readPunch(type, line, number, nsr, fail);
      if (punch) punches.push(punch);
    }
  }

  if (header === null) fail(1, 'missing-header', 'O arquivo está vazio.');
  if (trailer === null) fail(lines.length, 'missing-trailer', 'Falta o trailer (registro 999999999).');
  else {
    for (const type of ['2', '3', '4', '5', '6', '7']) {
      if (trailer.counts[type] !== counts[type]) {
        fail(trailer.line, 'trailer-mismatch', `O trailer declara outro total de registros do tipo ${type}.`);
      }
    }
  }

  if (trailer !== null && !signature)
    notices.push({ code: 'no-signature-line', message: 'O arquivo não tem a linha da assinatura digital.' });
  if (header?.period && punches.some((punch) => punch.localDate < header.period.from || punch.localDate > header.period.to)) {
    notices.push({ code: 'outside-declared-period', message: 'Há marcações fora do período declarado no cabeçalho.' });
  }

  return Object.freeze({
    kind: 'afd',
    header,
    punches,
    counts: Object.freeze({ ...counts }),
    signature,
    errors,
    notices,
  });
}

function readHeader(line, number, fail) {
  if (!line.startsWith('0000000001')) {
    fail(number, 'missing-header', 'A primeira linha não é o cabeçalho do AFD (tipo 1).');
    return null;
  }

  if (line.length !== 302) {
    fail(number, 'invalid-length', 'Cabeçalho com tamanho fora da norma.');
    return null;
  }

  const employer = employerOf(line.charAt(10), line.slice(11, 25));
  if (!employer) fail(number, 'invalid-employer', 'CNPJ ou CPF do empregador fora do formato.');
  const repNumber = line.slice(189, 206).trim();
  if (!/^[\x21-\x7e]{1,17}$/.test(repNumber)) fail(number, 'invalid-rep', 'Número do REP ausente.');
  const from = line.slice(206, 216);
  const to = line.slice(216, 226);
  const period = validDate(from) && validDate(to) && from <= to ? { from, to } : null;
  if (!period) fail(number, 'invalid-period', 'Período do cabeçalho fora do formato.');
  const generatedAt = parseNormDateTime(line.slice(226, 250));
  if (!generatedAt) fail(number, 'invalid-generated-at', 'Data e hora da geração fora do formato.');
  const layoutVersion = line.slice(250, 253);
  if (!/^\d{3}$/.test(layoutVersion)) fail(number, 'invalid-layout-version', 'Versão do leiaute fora do formato.');
  return Object.freeze({ employer, repNumber, period, generatedAt, layoutVersion });
}

function readTrailer(line, number, fail) {
  // 999999999 + totais de 9 dígitos (tipos 2 a 7) + "9"; aceita campos a mais (PENDÊNCIA TÉCNICA acima)
  const body = line.slice(9);
  if (!/^\d+$/.test(body) || body.length < 55 || !body.endsWith('9')) {
    fail(number, 'invalid-trailer', 'Trailer fora do formato.');
    return { line: number, counts: {} };
  }

  const counts = {};
  ['2', '3', '4', '5', '6', '7'].forEach((type, position) => {
    counts[type] = Number(body.slice(position * 9, position * 9 + 9));
  });
  return { line: number, counts };
}

function readPunch(type, line, number, nsr, fail) {
  const occurredAt = parseNormDateTime(line.slice(10, 34));
  if (!occurredAt) {
    fail(number, 'invalid-date-time', 'Data e hora da marcação fora do formato.');
    return null;
  }

  const cpf = cpfOfField(line.slice(34, 46));
  if (!cpf) {
    fail(number, 'invalid-cpf', 'CPF da marcação inválido.');
    return null;
  }

  const localDate = line.slice(10, 20);
  if (type === '3') {
    if (line.length === 50 && !/^[0-9A-Fa-f]{4}$/.test(line.slice(46, 50))) fail(number, 'invalid-crc', 'CRC-16 fora do formato.');
    return Object.freeze({ nsr, occurredAt, localDate, cpf, recordType: 3, collector: null, online: null, hash: null, line: number });
  }

  const recordedAt = parseNormDateTime(line.slice(46, 70));
  const collector = line.slice(70, 72);
  const online = line.charAt(72);
  const hash = line.slice(73, 137);
  if (!recordedAt) fail(number, 'invalid-date-time', 'Data e hora da gravação fora do formato.');
  if (!Object.hasOwn(AFD_COLLECTORS, collector)) fail(number, 'invalid-collector', 'Identificador do coletor fora da norma.');
  if (online !== '0' && online !== '1') fail(number, 'invalid-online-flag', 'Indicador on-line/off-line fora da norma.');
  if (!/^[0-9A-Fa-f]{64}$/.test(hash)) fail(number, 'invalid-hash', 'Hash da marcação fora do formato.');
  return Object.freeze({
    nsr,
    occurredAt,
    localDate,
    cpf,
    recordType: 7,
    collector,
    online: online === '0',
    hash: hash.toLowerCase(),
    line: number,
  });
}
