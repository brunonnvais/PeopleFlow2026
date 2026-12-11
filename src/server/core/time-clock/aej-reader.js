// Onda 2 / B2 (05; v2.4: "o alvo é o layout AEJ da Portaria MTP 671/2021") — Leitor do AEJ (Arquivo Eletrônico de
// Jornada), Portaria 671, Anexo VI: campos separados por "|", registros 01 a 08 e o trailer 99, e a linha da assinatura.
//
//   01 cabeçalho   tipo|tpIdtEmpregador|idtEmpregador|caepf|cno|razão|dataInicial|dataFinal|dataHoraGeração|versão
//   02 REP         tipo|idRepAej|tpRep|nrRep
//   03 vínculo     tipo|idtVinculoAej|cpf|nome            (o NOME é descartado aqui — minimização)
//   04 horário     tipo|codHorContratual|durJornada|hrEntrada01|hrSaida01|hrEntrada02|hrSaida02|...  (hhmm; minutos)
//   05 marcação    tipo|idtVinculoAej|dataHoraMarc|idRepAej|tpMarc|seqEntSaida|fonteMarc|codHorContratual|motivo
//   06 matrícula   tipo|idtVinculoAej|matEsocial[|matFolha]  (a norma tem 3 campos; o 4º é aceito se vier)
//   07 ausência    tipo|idtVinculoAej|tipoAusenOuComp|data|qtMinutos|tipoMovBH
//   08 programa    tipo|nomeProg|versão|...               (só contado)
//   99 trailer     tipo|qt01|qt02|qt03|qt04|qt05|qt06|qt07|qt08
//
// Conferido (10/12) com o leiaute do AEJ publicado pelo MTE (gov.br, "leiaute do arquivo eletrônico de jornada") e, só em
// totais, com o AEJ real do RHiD de 06/11 (P-150a): tipos 01, 02, 03, 04, 05, 07, 08 e 99; 04 com um ou dois pares.
// 04 → horários contratuais (a jornada vem daqui, não de parâmetro; P-150, Bruno 10/12). A marcação de primeira entrada (05,
//      tpMarc "E" e seqEntSaida 1) traz o codHorContratual do dia: é assim que cada dia de cada vínculo ganha o seu horário.
// 07 → tipoAusenOuComp da norma: 1 DSR, 2 falta não justificada, 3 movimento no banco de horas (qtMinutos e tipoMovBH
//      obrigatórios; tipoMovBH 1 inclusão, 2 compensação), 4 folga compensatória de feriado.
// REP: o RHiD real cita nas marcações REPs que não estão no registro 02, e o AEJ de 16 a 30/11 nem traz o 02. Confirmado
// (Bruno, 10/12): a marcação entra (com o REP identificado pelo código do arquivo) e a prévia avisa; não é erro. Na
// importação, o REP é procurado no AFD já importado (mesmo CPF e mesmo instante).
// 03 → vínculos do período, com ou sem marcação: vínculo sem marcação é só "sem marcação no período", nunca falta (a falta
//      vem só do 07). Vínculo com CPF de dígito errado e sem marcação vira aviso e as ausências dele ficam de fora
//      ([DECISÃO TÉCNICA]); com marcação, é erro (a marcação não teria a quem ligar).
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
/** REP citado na marcação e ausente do registro 02: identificado pelo código do arquivo até o AFD completar. */
export const AEJ_UNKNOWN_REP_PREFIX = 'AEJ-REP-';
export const AEJ_REP_TYPES = Object.freeze({ 1: 'REP-C', 2: 'REP-A', 3: 'REP-P' });
/** 07 tipoAusenOuComp (leiaute do AEJ). */
export const AEJ_ABSENCE_CODES = Object.freeze({
  1: 'Descanso semanal remunerado (DSR)',
  2: 'Falta não justificada',
  3: 'Movimento no banco de horas',
  4: 'Folga compensatória de feriado',
});
export const AEJ_ABSENCE = Object.freeze({ dsr: '1', absent: '2', hourBank: '3', holidayOff: '4' });
/** 07 tipoMovBH (só com tipoAusenOuComp 3). */
export const AEJ_BANK_MOVES = Object.freeze({ 1: 'inclusão de horas', 2: 'compensação de horas' });
const HHMM = /^([01]\d|2[0-3])[0-5]\d$/;
const hhmm = (value) => `${value.slice(0, 2)}:${value.slice(2, 4)}`;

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
  const invalidCpfBonds = new Set(); // idtVinculoAej com CPF de dígito errado
  const registrations = new Map(); // idtVinculoAej → { esocial, payroll }
  const schedules = new Map(); // codHorContratual → { durationMinutes, pairs: [{ entry, exit }] }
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
      if (fields.length < 3 || !/^\d{1,9}$/.test(fields[1]) || !/^\d{11}$/.test(String(fields[2] ?? '').trim()))
        fail(number, 'invalid-bond', 'Vínculo fora do formato.');
      else if (bonds.has(fields[1]) || invalidCpfBonds.has(fields[1])) fail(number, 'repeated-bond', 'Identificador de vínculo repetido.');
      else if (!cpf) invalidCpfBonds.add(fields[1]);
      else bonds.set(fields[1], cpf);
    } else if (type === '04') {
      const schedule = readSchedule(fields);
      if (!schedule) fail(number, 'invalid-schedule', 'Horário contratual fora do formato.');
      else if (schedules.has(schedule.code)) fail(number, 'repeated-schedule', 'Código de horário contratual repetido.');
      else schedules.set(schedule.code, schedule);
    } else if (type === '05') {
      rawPunches.push({ number, fields });
    } else if (type === '06') {
      if (fields.length < 3) fail(number, 'invalid-registration', 'Registro de matrícula fora do formato.');
      else
        registrations.set(fields[1], {
          esocial: fields[2].trim().slice(0, 30) || null,
          payroll: (fields[3] ?? '').trim().slice(0, 30) || null,
        });
    } else if (type === '07') {
      const date = fields[3];
      const minutes = fields[4] === undefined || fields[4] === '' ? null : Number(fields[4]);
      const code = (fields[2] ?? '').trim();
      const bankMove = (fields[5] ?? '').trim();
      if (fields.length < 4 || !/^\d{1,9}$/.test(fields[1]) || !Object.hasOwn(AEJ_ABSENCE_CODES, code) || !validDate(date)) {
        fail(number, 'invalid-absence', 'Registro de ausência ou banco de horas fora do formato.');
      } else if (minutes !== null && (!Number.isInteger(minutes) || minutes < 0)) {
        fail(number, 'invalid-absence', 'Minutos da ausência fora do formato.');
      } else if (code === AEJ_ABSENCE.hourBank && (minutes === null || !Object.hasOwn(AEJ_BANK_MOVES, bankMove))) {
        fail(number, 'invalid-hour-bank', 'Movimento no banco de horas sem os minutos ou sem o tipo do movimento.');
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
  const unknownReps = { count: 0 };
  for (const { number, fields } of rawPunches) {
    const punch = readPunch(fields, number, { bonds, invalidCpfBonds, reps, unknownReps }, fail);
    if (punch) punches.push(punch);
  }

  // O horário de cada dia: o código da primeira entrada (E, sequência 1) de cada vínculo, no dia local da marcação.
  const days = new Map(); // `${cpf}|${data}` → dia
  for (const punch of punches) {
    if (punch.kind !== 'E' || punch.sequence !== 1 || punch.scheduleCode === null) continue;
    const schedule = schedules.get(punch.scheduleCode);
    if (!schedule) {
      fail(punch.line, 'unknown-schedule', 'Marcação com um horário contratual que não está no arquivo (registro 04).');
      continue;
    }

    const key = `${punch.cpf}|${punch.localDate}`;
    const found = days.get(key);
    if (found && found.scheduleCode !== schedule.code) {
      fail(punch.line, 'conflicting-schedule', 'Dois horários contratuais diferentes para a mesma pessoa no mesmo dia.');
      continue;
    }

    if (!found)
      days.set(
        key,
        Object.freeze({
          cpf: punch.cpf,
          date: punch.localDate,
          scheduleCode: schedule.code,
          durationMinutes: schedule.durationMinutes,
          pairs: schedule.pairs,
        }),
      );
  }

  let droppedAbsences = 0;
  for (const absence of absences) {
    if (invalidCpfBonds.has(absence.bondId)) droppedAbsences += 1;
    else if (!bonds.has(absence.bondId)) fail(absence.line, 'unknown-bond', 'Ausência de um vínculo que não está no arquivo.');
  }

  if (invalidCpfBonds.size > 0) {
    notices.push({
      code: 'invalid-bond-cpf',
      message: `${invalidCpfBonds.size} vínculo(s) com CPF de dígito errado, sem marcação: ficam de fora${droppedAbsences > 0 ? `, com ${droppedAbsences} registro(s) de ausência` : ''}.`,
    });
  }

  const bondsWithPunches = new Set(punches.map((punch) => punch.bondId));
  const bondsWithoutPunches = [...bonds.keys()].filter((id) => !bondsWithPunches.has(id)).length;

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

  if (counts['02'] === 0 && punches.length > 0) {
    notices.push({
      code: 'no-rep-registry',
      message: `O arquivo não tem o registro 02 (REPs): as ${punches.length} marcação(ões) entram com o código do REP do arquivo; o REP é procurado no AFD já importado.`,
    });
  } else if (unknownReps.count > 0) {
    notices.push({
      code: 'unknown-rep',
      message: `${unknownReps.count} marcação(ões) citam um REP que não está no registro 02; entram com o código do arquivo.`,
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
    absences: absences
      .filter((absence) => !invalidCpfBonds.has(absence.bondId))
      .map(({ line: _line, ...rest }) => ({ ...rest, cpf: bonds.get(rest.bondId) ?? null })),
    // 03: vínculos do período; sem marcação = "sem marcação no período" (nunca falta automática)
    bonds: Object.freeze({ total: bonds.size, withoutPunches: bondsWithoutPunches, invalidCpf: invalidCpfBonds.size }),
    bondCpfs: Object.freeze([...new Set(bonds.values())]), // CPFs do 03 (com ou sem marcação)
    registrations: Object.fromEntries(registrations),
    schedules: Object.freeze([...schedules.values()]),
    days: Object.freeze([...days.values()]),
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

/** 04: código, duração em minutos e um ou mais pares entrada/saída em hhmm (o 2º par pode vir vazio). Inválido: null. */
function readSchedule(fields) {
  const code = (fields[1] ?? '').trim();
  const duration = fields[2] ?? '';
  const times = fields.slice(3);
  while (times.length > 0 && times.at(-1) === '') times.pop();
  if (code === '' || code.length > 30 || !/^\d{1,12}$/.test(duration) || times.length < 2 || times.length % 2 !== 0) return null;
  if (times.some((value) => !HHMM.test(value))) return null;
  const pairs = [];
  for (let index = 0; index < times.length; index += 2) {
    pairs.push(Object.freeze({ entry: hhmm(times[index]), exit: hhmm(times[index + 1]) }));
  }

  return Object.freeze({ code, durationMinutes: Number(duration), pairs: Object.freeze(pairs) });
}

function readPunch(fields, number, { bonds, invalidCpfBonds, reps, unknownReps }, fail) {
  if (fields.length < 7) {
    fail(number, 'invalid-punch', 'Marcação fora do formato.');
    return null;
  }

  const [, bondId, when, repId, kind, sequence, source, scheduleCode = '', reason = ''] = fields;
  const cpf = bonds.get(bondId);
  if (!cpf && invalidCpfBonds.has(bondId)) {
    fail(number, 'invalid-bond-cpf', 'Marcação de um vínculo com CPF inválido.');
    return null;
  }

  if (!cpf) {
    fail(number, 'unknown-bond', 'Marcação de um vínculo que não está no arquivo.');
    return null;
  }

  // REP fora do registro 02 (o RHiD real faz isso): a marcação entra com o código do arquivo; a prévia avisa.
  let rep = reps.get(repId);
  if (!rep) {
    if (!/^\d{1,9}$/.test(repId ?? '')) {
      fail(number, 'invalid-rep-reference', 'Identificador do REP da marcação fora do formato.');
      return null;
    }

    unknownReps.count += 1;
    rep = { repType: null, repNumber: `${AEJ_UNKNOWN_REP_PREFIX}${repId}` };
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
