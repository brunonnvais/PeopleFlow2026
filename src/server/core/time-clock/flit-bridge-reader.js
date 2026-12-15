// Onda 2 / B6 (05; D28) — Ponte do FLIT: leitor do CSV que a ponte produz (PDF do FLIT → IA → CSV, com prévia e validação).
// Só a ESTRUTURA: a etapa de IA não existe aqui. Com dado real ela depende do registro LGPD do ponto (P-151) e do uso de IA
// com dado real (D52/D56); até lá só entra CSV fictício (origem "ficticio"), pelo mesmo importador do AFD/AEJ (B2).
//
// [PROPOSTA TÉCNICA] Modelo do CSV (é a saída da ponte, então o modelo é nosso): UTF-8 ou latin1, separador ";", primeira
// linha "cpf;data;hora", uma marcação por linha: CPF (com ou sem pontuação), dia dd/mm/aaaa e hora hh:mm (horário de Brasília).
// O CSV não traz o empregador: a empresa do grupo é escolhida na tela (diferente do AFD, que traz o CNPJ no cabeçalho).
// O fim da convivência com o FLIT (P-152) é o parâmetro "Ponto — último dia aceito do FLIT", sem valor: sem valor, não corta.
// Erros dizem a linha e o motivo, nunca o conteúdo (P4).
import { isValidCpf } from '../shared/values.js';

export const FLIT_HEADER = 'cpf;data;hora';
const MAX_ERRORS = 200;
const DAY = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const CPF = /^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/;
const NEWLINE = /\r?\n/;
/** Brasília sem horário de verão desde 2019: -03:00. */
const OFFSET = '-03:00';

/** BOM do UTF-8 lido como latin1 (o arquivo chega em latin1 pela rota): os três bytes EF BB BF. */
const UTF8_BOM_AS_LATIN1 = String.fromCharCode(0xef, 0xbb, 0xbf);

/** Tira a marca de ordem de bytes (BOM) do começo do texto, lida como UTF-8 ou como latin1. */
function withoutBom(input) {
  const text = String(input);
  if (text.charCodeAt(0) === 0xfeff) return text.slice(1);
  return text.startsWith(UTF8_BOM_AS_LATIN1) ? text.slice(3) : text;
}

/** O texto começa com o cabeçalho do modelo da ponte (sem diferença de maiúsculas; ignora BOM e espaços). */
export function isFlitBridgeCsv(text) {
  const first = withoutBom(text).split(NEWLINE, 1)[0] ?? '';
  return first.replace(/\s+/g, '').toLowerCase() === FLIT_HEADER;
}

/** "dd/mm/aaaa" → "aaaa-mm-dd" (dia que existe), ou null. */
export function isoOfBrazilianDay(value) {
  const match = DAY.exec(value);
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const date = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

/**
 * Lê o CSV da ponte. Mesmo formato de saída dos leitores AFD/AEJ (`kind`, `header`, `punches`, `errors`, `notices`), com
 * `header.employer = null` (a empresa vem da tela).
 */
export function readFlitBridge(text) {
  const errors = [];
  const notices = [];
  const punches = [];
  const fail = (line, code, message) => {
    if (errors.length < MAX_ERRORS) errors.push({ line, code, message });
  };

  const lines = withoutBom(text).split(NEWLINE);
  while (lines.length > 0 && lines.at(-1).trim() === '') lines.pop();
  if (lines.length === 0 || !isFlitBridgeCsv(lines[0])) {
    fail(1, 'missing-header', `A primeira linha deve ser "${FLIT_HEADER}".`);
    return Object.freeze({ kind: 'flit', header: null, punches, errors, notices });
  }

  let blank = 0;
  for (let index = 1; index < lines.length; index += 1) {
    const number = index + 1;
    const line = lines[index];
    if (line.trim() === '') {
      blank += 1;
      continue;
    }

    const fields = line.split(';').map((field) => field.trim());
    if (fields.length !== 3) {
      fail(number, 'invalid-columns', 'A linha deve ter três colunas: CPF, dia e hora.');
      continue;
    }

    const [rawCpf, rawDay, rawTime] = fields;
    const digits = CPF.test(rawCpf) ? rawCpf.replace(/\D/g, '') : null;
    const cpf = digits && isValidCpf(digits) ? digits : null;
    if (!cpf) fail(number, 'invalid-cpf', 'CPF inválido.');
    const day = isoOfBrazilianDay(rawDay);
    if (!day) fail(number, 'invalid-date', 'Dia fora do formato dd/mm/aaaa.');
    const time = TIME.exec(rawTime);
    if (!time) fail(number, 'invalid-time', 'Hora fora do formato hh:mm.');
    if (!cpf || !day || !time) continue;
    punches.push(Object.freeze({ cpf, localDate: day, occurredAt: new Date(`${day}T${time[1]}:${time[2]}:00${OFFSET}`), line: number }));
  }

  if (blank > 0) notices.push({ code: 'blank-lines', message: `O arquivo tem ${blank} linha(s) em branco, ignorada(s).` });
  return Object.freeze({ kind: 'flit', header: { employer: null }, punches, errors, notices });
}

/** Marcações depois do último dia aceito do FLIT (P-152). Sem valor no parâmetro: nada é cortado. */
export function flitCutoffErrors(punches, lastDay) {
  if (!lastDay) return [];
  return punches
    .filter((punch) => punch.localDate > lastDay)
    .slice(0, MAX_ERRORS)
    .map((punch) => ({
      line: punch.line,
      code: 'flit-after-last-day',
      message: 'Marcação depois do último dia aceito do FLIT (o ponto já vem do ControlID).',
    }));
}
