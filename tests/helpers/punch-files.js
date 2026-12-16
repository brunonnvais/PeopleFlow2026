// Onda 2 / B2 — Gerador de arquivos AFD e AEJ (Portaria 671) 100% FICTÍCIOS para os testes: empregador, REP, CPFs (com
// dígitos verificadores corretos, gerados de bases de teste) e horários inventados. Nunca a partir de um arquivo real.
import { createHash } from 'node:crypto';
import { syntheticCpf } from './synthetic.js';

export const FICT_CNPJ = '91000000000147'; // CNPJ fictício com dígitos válidos (conferido no teste)
export const FICT_REP = 'REPFICT0000000001';
export const FICT_CPFS = Object.freeze([syntheticCpf('900000001'), syntheticCpf('900000002'), syntheticCpf('900000003')]);

const pad = (value, size, char = ' ') => String(value).padEnd(size, char).slice(0, size);
const nsr = (value) => String(value).padStart(9, '0');
const hash = (text) => createHash('sha256').update(text).digest('hex');

/**
 * @param {{ punches?: { nsr: number, at: string, cpf: string, type?: 3|7, cpfField?: string }[], employees?: number,
 *           employer?: string, employerType?: '1'|'2', rep?: string, from?: string, to?: string, version?: string,
 *           trailer?: string, signature?: string|null, eol?: string }} options
 */
export function buildAfd({
  punches = [],
  employees = 0,
  employer = FICT_CNPJ,
  employerType = '1',
  rep = FICT_REP,
  from = '2027-03-01',
  to = '2027-03-31',
  version = '003',
  trailer = null,
  signature = 'ASSINATURA_DIGITAL_EM_ARQUIVO_P7S',
  eol = '\r\n',
} = {}) {
  const header =
    '000000000' +
    '1' +
    employerType +
    pad(employer, 14) +
    pad('', 14) +
    pad('EMPRESA FICTICIA DE TESTE LTDA', 150) +
    pad(rep, 17) +
    from +
    to +
    '2027-04-01T08:00:00-0300' +
    version +
    '1' +
    pad('99000000000199', 14) +
    pad('MODELO FICTICIO', 30) +
    'ABCD';
  const lines = [header];
  const counts = { 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
  let last = 0;
  // empregados (tipo 5): trazem NOME — o leitor só conta
  for (let index = 0; index < employees; index += 1) {
    last += 1;
    lines.push(
      nsr(last) +
        '5' +
        '2027-03-01T07:00:00-0300' +
        'I' +
        '0' +
        FICT_CPFS[0] +
        pad('NOME FICTICIO DE PESSOA', 52) +
        'NNNN' +
        FICT_CPFS[1] +
        '1A2B',
    );
    counts[5] += 1;
  }

  for (const punch of punches) {
    const type = punch.type ?? 7;
    const cpfField = punch.cpfField ?? `0${punch.cpf}`;
    if (type === 3) lines.push(nsr(punch.nsr) + '3' + punch.at + cpfField + 'F00D');
    else lines.push(nsr(punch.nsr) + '7' + punch.at + cpfField + punch.at + '04' + '0' + hash(`${punch.nsr}`));
    counts[type] += 1;
  }

  const body = ['2', '3', '4', '5', '6', '7'].map((type) => nsr(counts[type])).join('');
  lines.push(trailer ?? `999999999${body}9`);
  if (signature !== null) lines.push(signature);
  return lines.join(eol) + eol;
}

/**
 * @param {{ bonds?: { id: string, cpf: string }[], punches?: { bond: string, at: string, kind?: string, source?: string,
 *           reason?: string, rep?: string }[], absences?: { bond: string, code: string, date: string, minutes?: string }[],
 *           trailer?: string|null, employer?: string }} options
 */
/** AEJ fictício. 04 no formato da norma (hhmm); `schedules` troca os horários (padrão: H1, 08:00–12:00 e 13:00–17:00). */
export function buildAej({
  bonds = [],
  punches = [],
  absences = [],
  trailer = null,
  employer = FICT_CNPJ,
  schedules = ['04|H1|480|0800|1200|1300|1700'],
  withoutRepRegistry = false, // como o AEJ real de 16 a 30/11: sem o registro 02
  from = '2027-03-01', // NSI-237: o kit dos pilotos usa o mês do teste
  to = '2027-03-31',
} = {}) {
  const lines = [`01|1|${employer}|||EMPRESA FICTICIA DE TESTE LTDA|${from}|${to}|2027-04-01T08:00:00-0300|002`];
  if (!withoutRepRegistry) lines.push(`02|1|3|${FICT_REP}`);
  for (const bond of bonds) lines.push(`03|${bond.id}|${bond.cpf}|NOME FICTICIO ${bond.id}`);
  lines.push(...schedules);
  for (const punch of punches) {
    lines.push(
      `05|${punch.bond}|${punch.at}|${punch.rep ?? '1'}|${punch.kind ?? 'E'}|${punch.seq ?? 1}|${punch.source ?? 'O'}|${punch.schedule ?? 'H1'}|${punch.reason ?? ''}`,
    );
  }

  for (const absence of absences)
    lines.push(`07|${absence.bond}|${absence.code}|${absence.date}|${absence.minutes ?? ''}|${absence.move ?? ''}`);
  lines.push('08|PROGRAMA FICTICIO|1.0|1|99000000000199|DESENVOLVEDORA FICTICIA|ficticio@example.invalid');
  const counts = {
    '01': 1,
    '02': withoutRepRegistry ? 0 : 1,
    '03': bonds.length,
    '04': schedules.length,
    '05': punches.length,
    '06': 0,
    '07': absences.length,
    '08': 1,
  };
  lines.push(trailer ?? `99|${Object.values(counts).join('|')}`);
  lines.push('ASSINATURA_DIGITAL_EM_ARQUIVO_P7S');
  return lines.join('\r\n') + '\r\n';
}
