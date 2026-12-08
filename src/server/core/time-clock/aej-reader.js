// Onda 2 / B2 (05; v2.4: "o alvo é o layout AEJ da Portaria MTP 671/2021") — Leitor do AEJ (Arquivo Eletrônico de
// Jornada), Portaria 671, Anexo VI: campos separados por "|", registros 01 a 08 e o trailer 99, e a linha da assinatura.
//
//   01 cabeçalho   tipo|tpIdtEmpregador|idtEmpregador|caepf|cno|razão|dataInicial|dataFinal|dataHoraGeração|versão
//   02 REP         tipo|idRepAej|tpRep|nrRep
//   03 vínculo     tipo|idtVinculoAej|cpf|nome            (o NOME é descartado aqui — minimização)
//   04 horário     tipo|codHorContratual|durJornada|entrada|saída|...   (só contado nesta etapa)
//   05 marcação    tipo|idtVinculoAej|dataHoraMarc|idRepAej|tpMarc|seqEntSaida|fonteMarc|codHorContratual|motivo
//   06 matrícula   tipo|idtVinculoAej|matEsocial|matFolha
//   07 ausência    tipo|idtVinculoAej|tipoAusenOuComp|data|qtMinutos|tipoMovBH
//   08 programa    tipo|nomeProg|versão|...               (só contado)
//   99 trailer     tipo|qt01|qt02|qt03|qt04|qt05|qt06|qt07|qt08
//
// Conferido com os exemplos de 04 e 06/11 (só totais, seção AE das decisões): "|", tipos 01 a 08 e 99, trailer que confere,
// leiautes 001 (FLIT) e 002 (RHiD). [PENDÊNCIA TÉCNICA] AEJ3: a ordem exata dos campos acima é a leitura da norma; conferir
// com o texto da Portaria e com os exemplos (script de conferência só com totais) antes do primeiro arquivo real.
// O que cada código de 07 (tipoAusenOuComp, tipoMovBH) significa não é interpretado aqui: entra como veio (B5).
// O MOTIVO da marcação (05) é texto livre e pode trazer dado pessoal: aqui só vira "tem motivo" (P-151 decide quem vê).
import { parseNormDateTime } from './afd-reader.js';
import { isValidCpf } from '../shared/values.js';

const MAX_ERRORS = 200;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TYPES = Object.freeze(['01', '02', '03', '04', '05', '06', '07', '08']);
export const AEJ_MARK_KINDS = Object.freeze({ E: 'entrada', S: 'saída', D: 'desconsiderada' });
export const AEJ_MARK_SOURCES = Object.freeze({
  O: 'original',
  I: 'incluída por ajuste',
  P: 'pré-assinalada',
  X: 'por exceção',
  T: 'outras',
});
export const AEJ_REP_TYPES = Object.freeze({ 1: 'REP-C', 2: 'REP-A', 3: 'REP-P' });

const validDate = (value) => DATE.test(value) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
/** Data e hora do AEJ: a da norma (±hhmm) ou com dois-pontos no fuso (±hh:mm). */
const dateTimeOf = (value) => parseNormDateTime(String(value ?? '').replace(/([+-]\d{2}):(\d{2})$/, '$1$2'));
const cpfOf = (value) => {
  const digits = String(value ?? '').trim();
  return /^\d{11}$/.test(digits) && isValidCpf(digits) ? digits : null;
};

/** @param {string|Uint8Array} input */
export function readAej(input) {
  const text = typeof input === 'string' ? input : Buffer.from(input.buffer, input.byteOffset, input.byteLength).toString('latin1');
  const lines = text.split(/\r?\n/);
  while (lines.length > 0 && lines.at(-1) === '') lines.pop();

  const errors = [];
  const notices = [];
  const fail = (line, code, message) => {
    if (errors.length < MAX_ERRORS) errors.push({ line, code, message });
  };

  const counts = Object.fromEntries(TYPES.map((type) => [type, 0]));
  const reps = new Map(); // idRepAej → { repType, repNumber }
  const bonds = new Map(); // idtVinculoAej → cpf
  const registrations = new Map(); // idtVinculoAej → { esocial, payroll }
  const rawPunches = [];
  const absences = [];
  let header = null;
  let trailer = null;
  let signature = false;

  lines.forEach((line, index) => {
    const number = index + 1;
    if (trailer !== null) {
      if (signature) fail(number, 'after-signature', 'Há linhas depois da assinatura digital.');
      else if (/^[\x20-\x7e]{1,4096}$/.test(line) && !line.includes('|')) signature = true;
      else fail(number, 'invalid-signature-line', 'Linha da assinatura digital fora do formato.');
      return;
    }

    const fields = line.split('|');
    const type = fields[0];
    if (index === 0 && type !== '01') {
      fail(number, 'missing-header', 'A primeira linha não é o cabeçalho do AEJ (registro 01).');
      return;
    }

    if (type === '99') {
      trailer = { line: number, fields };
      return;
    }

    if (!TYPES.includes(type)) {
      fail(number, 'unknown-record', 'Registro desconhecido (tipo fora da norma).');
      return;
    }

    counts[type] += 1;
    if (type === '01') {
      if (index !== 0) fail(number, 'repeated-header', 'Cabeçalho repetido.');
      else header = readHeader(fields, number, fail);
    } else if (type === '02') {
      if (fields.length !== 4 || !/^\d{1,9}$/.test(fields[1]) || !Object.hasOwn(AEJ_REP_TYPES, fields[2]) || fields[3].trim() === '') {
        fail(number, 'invalid-rep', 'Registro de REP fora do formato.');
      } else if (reps.has(fields[1])) fail(number, 'repeated-rep', 'Identificador de REP repetido.');
      else reps.set(fields[1], { repType: AEJ_REP_TYPES[fields[2]], repNumber: fields[3].trim().slice(0, 30) });
    } else if (type === '03') {
      const cpf = cpfOf(fields[2]);
      if (fields.length < 3 || !/^\d{1,9}$/.test(fields[1]) || !cpf)
        fail(number, 'invalid-bond', 'Vínculo fora do formato ou CPF inválido.');
      else if (bonds.has(fields[1])) fail(number, 'repeated-bond', 'Identificador de vínculo repetido.');
      else bonds.set(fields[1], cpf);
    } else if (type === '05') {
      rawPunches.push({ number, fields });
    } else if (type === '06') {
      if (fields.length < 4) fail(number, 'invalid-registration', 'Registro de matrícula fora do formato.');
      else registrations.set(fields[1], { esocial: fields[2].trim().slice(0, 30) || null, payroll: fields[3].trim().slice(0, 30) || null });
    } else if (type === '07') {
      const date = fields[3];
      const minutes = fields[4] === undefined || fields[4] === '' ? null : Number(fields[4]);
      if (fields.length < 4 || !/^\d{1,9}$/.test(fields[1]) || fields[2].trim() === '' || !validDate(date)) {
        fail(number, 'invalid-absence', 'Registro de ausência ou banco de horas fora do formato.');
      } else if (minutes !== null && (!Number.isInteger(minutes) || minutes < 0)) {
        fail(number, 'invalid-absence', 'Minutos da ausência fora do formato.');
      } else {
        absences.push(
          Object.freeze({
            bondId: fields[1],
            code: fields[2].trim().slice(0, 4),
            date,
            minutes,
            bankType: (fields[5] ?? '').trim().slice(0, 4) || null,
            line: number,
          }),
        );
      }
    }
  });

  // marcações depois de ler tudo: o vínculo e o REP podem vir depois na ordem do arquivo
  const punches = [];
  for (const { number, fields } of rawPunches) {
    const punch = readPunch(fields, number, { bonds, reps }, fail);
    if (punch) punches.push(punch);
  }

  for (const absence of absences) {
    if (!bonds.has(absence.bondId)) fail(absence.line, 'unknown-bond', 'Ausência de um vínculo que não está no arquivo.');
  }

  if (header === null && lines.length === 0) fail(1, 'missing-header', 'O arquivo está vazio.');
  if (trailer === null) fail(lines.length, 'missing-trailer', 'Falta o trailer (registro 99).');
  else if (trailer.fields.length !== 9 || trailer.fields.slice(1).some((value) => !/^\d{1,9}$/.test(value))) {
    fail(trailer.line, 'invalid-trailer', 'Trailer fora do formato.');
  } else {
    TYPES.forEach((type, position) => {
      if (Number(trailer.fields[position + 1]) !== counts[type]) {
        fail(trailer.line, 'trailer-mismatch', `O trailer declara outro total de registros do tipo ${type}.`);
      }
    });
  }

  if (trailer !== null && !signature)
    notices.push({ code: 'no-signature-line', message: 'O arquivo não tem a linha da assinatura digital.' });
  if (header?.period && punches.some((punch) => punch.localDate < header.period.from || punch.localDate > header.period.to)) {
    notices.push({ code: 'outside-declared-period', message: 'Há marcações fora do período declarado no cabeçalho.' });
  }

  return Object.freeze({
    kind: 'aej',
    header,
    punches,
    absences: absences.map(({ line: _line, ...rest }) => ({ ...rest, cpf: bonds.get(rest.bondId) ?? null })),
    registrations: Object.fromEntries(registrations),
    counts: Object.freeze({ ...counts }),
    signature,
    errors,
    notices,
  });
}

function readHeader(fields, number, fail) {
  if (fields.length < 10) {
    fail(number, 'invalid-header', 'Cabeçalho do AEJ fora do formato.');
    return null;
  }

  const idType = fields[1];
  const id = fields[2].trim().toUpperCase();
  const employer =
    idType === '1' && /^[0-9A-Z]{12}\d{2}$/.test(id)
      ? { idType: 'cnpj', id }
      : idType === '2' && /^\d{11}$/.test(id)
        ? { idType: 'cpf', id }
        : null;
  if (!employer) fail(number, 'invalid-employer', 'CNPJ ou CPF do empregador fora do formato.');
  const [from, to] = [fields[6], fields[7]];
  const period = validDate(from) && validDate(to) && from <= to ? { from, to } : null;
  if (!period) fail(number, 'invalid-period', 'Período do cabeçalho fora do formato.');
  const generatedAt = dateTimeOf(fields[8]);
  if (!generatedAt) fail(number, 'invalid-generated-at', 'Data e hora da geração fora do formato.');
  const layoutVersion = fields[9];
  if (!/^\d{3}$/.test(layoutVersion)) fail(number, 'invalid-layout-version', 'Versão do leiaute fora do formato.');
  return Object.freeze({ employer, period, generatedAt, layoutVersion });
}

function readPunch(fields, number, { bonds, reps }, fail) {
  if (fields.length < 7) {
    fail(number, 'invalid-punch', 'Marcação fora do formato.');
    return null;
  }

  const [, bondId, when, repId, kind, sequence, source, scheduleCode = '', reason = ''] = fields;
  const cpf = bonds.get(bondId);
  if (!cpf) {
    fail(number, 'unknown-bond', 'Marcação de um vínculo que não está no arquivo.');
    return null;
  }

  const rep = reps.get(repId);
  if (!rep) {
    fail(number, 'unknown-rep', 'Marcação de um REP que não está no arquivo.');
    return null;
  }

  const occurredAt = dateTimeOf(when);
  if (!occurredAt) {
    fail(number, 'invalid-date-time', 'Data e hora da marcação fora do formato.');
    return null;
  }

  if (!Object.hasOwn(AEJ_MARK_KINDS, kind)) fail(number, 'invalid-mark-kind', 'Tipo da marcação fora da norma (E, S ou D).');
  if (!Object.hasOwn(AEJ_MARK_SOURCES, source)) fail(number, 'invalid-mark-source', 'Fonte da marcação fora da norma.');
  if (sequence !== '' && !/^\d{1,3}$/.test(sequence)) fail(number, 'invalid-sequence', 'Sequência de entrada e saída fora do formato.');
  return Object.freeze({
    bondId,
    cpf,
    occurredAt,
    localDate: when.slice(0, 10),
    repNumber: rep.repNumber,
    repType: rep.repType,
    kind,
    sequence: sequence === '' ? null : Number(sequence),
    source,
    scheduleCode: scheduleCode.trim().slice(0, 30) || null,
    hasReason: reason.trim() !== '',
    line: number,
  });
}
