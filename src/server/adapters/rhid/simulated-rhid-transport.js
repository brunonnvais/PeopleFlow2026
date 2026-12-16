// Onda 2 / B2b — SIMULADOR da API do RHiD. Dados 100% FICTÍCIOS (empregador, equipamentos, CPFs gerados com dígitos válidos a
// partir de bases de teste, horários inventados). Não é a integração: é a origem dos testes e do desenvolvimento até a
// credencial própria da Control iD. Entra no adaptador real como "transporte", para exercitar o mesmo caminho.
// De propósito, o funcionário traz NOME, PIS, foto, templates, senha, RFID, código de barras e isAdmin: o adaptador tem de
// descartá-los. A rota /person/withtemplates existe aqui (como na API) para provar que o adaptador nunca a chama.
// Escritas (PUT, PATCH, DELETE e POST fora do login e da leitura das justificativas) respondem 405 e ficam registradas.
import { createHash } from 'node:crypto';
import { RHID_FIELDS } from '../../core/rhid/rhid-contract.js';
import { SIMULATED_DAY_DEVICE } from './simulated-rhid-day.js';

export const SIMULATED_RHID_CNPJ = '91000000000147';
export const SIMULATED_DEVICES = Object.freeze([
  Object.freeze({ id: 7001, serial: 'REPSIMRHID000001', timezone: 'America/Sao_Paulo' }),
  Object.freeze({ id: 7002, serial: 'REPSIMRHID000002', timezone: 'America/Sao_Paulo' }),
]);

/** CPF fictício com dígitos verificadores corretos a partir de 9 dígitos de teste. */
function fictitiousCpf(base9) {
  const digits = base9.split('').map(Number);
  for (const length of [9, 10]) {
    let sum = 0;
    for (let index = 0; index < length; index += 1) sum += digits[index] * (length + 1 - index);
    const rest = (sum * 10) % 11;
    digits.push(rest === 10 ? 0 : rest);
  }

  return digits.join('');
}

export const SIMULATED_CPFS = Object.freeze(['080000001', '080000002', '980000003'].map(fictitiousCpf));
const pad = (value, size) => String(value).padEnd(size, ' ').slice(0, size);
const nsr = (value) => String(value).padStart(9, '0');

/** [NSR, dispositivo, horário (-0300), índice do CPF] */
const PUNCHES = [
  [1, 7001, '2027-03-08T07:58:00-0300', 0],
  [2, 7001, '2027-03-08T12:01:00-0300', 0],
  [3, 7001, '2027-03-08T08:10:00-0300', 1],
  [4, 7001, '2027-03-08T17:30:00-0300', 1],
  [5, 7001, '2027-03-09T07:55:00-0300', 2], // pessoa que não está no cadastro fictício
  [1, 7002, '2027-03-08T08:00:00-0300', 0],
  [2, 7002, '2027-03-08T18:00:00-0300', 0],
];

/** AFD de um equipamento: [NSR, horário, CPF], com o CNPJ do empregador e o período do cabeçalho. */
function afdText(device, punches, { cnpj, from, to }) {
  const lines = punches.map(
    ([n, at, cpf]) => nsr(n) + '7' + at + `0${cpf}` + at + '04' + '0' + createHash('sha256').update(`${device.id}|${n}`).digest('hex'),
  );
  const header =
    '0000000001' +
    '1' +
    pad(cnpj, 14) +
    pad('', 14) +
    pad('EMPRESA FICTICIA DO SIMULADOR', 150) +
    pad(device.serial, 17) +
    from +
    to +
    '2027-04-01T08:00:00-0300' +
    '004' +
    '1' +
    pad('99000000000199', 14) +
    pad('REP-P SIMULADO', 30) +
    'ABCD';
  const trailer = `999999999${nsr(0)}${nsr(0)}${nsr(0)}${nsr(0)}${nsr(0)}${nsr(lines.length)}9`;
  return [header, ...lines, trailer, 'ASSINATURA_DIGITAL_EM_ARQUIVO_P7S'].join('\r\n') + '\r\n';
}

function afdOf(deviceId, fromNsr) {
  const device = SIMULATED_DEVICES.find((item) => item.id === Number(deviceId));
  const punches = PUNCHES.filter(([n, d]) => d === device.id && n >= fromNsr).map(([n, , at, who]) => [n, at, SIMULATED_CPFS[who]]);
  return afdText(device, punches, { cnpj: SIMULATED_RHID_CNPJ, from: '2027-03-01', to: '2027-03-31' });
}

/** NSI-12: o equipamento do "dia fictício" (só desenvolvimento e teste; ver simulated-rhid-day.js). */
function dayAfdOf(day, fromNsr) {
  const punches = day.punches.filter((punch) => punch.nsr >= fromNsr).map((punch) => [punch.nsr, punch.at, punch.cpf]);
  const dates = day.punches.map((punch) => punch.at.slice(0, 10)).sort();
  return afdText(SIMULATED_DAY_DEVICE, punches, {
    cnpj: day.establishment,
    from: dates[0] ?? '2026-01-01',
    to: dates[dates.length - 1] ?? '2026-01-01',
  });
}

const FICTITIOUS_REP_PIN = 'pin-ficticio-do-rep'; // campo que a API devolve e o adaptador descarta
const PERSONS = SIMULATED_CPFS.map((cpf, index) => ({
  id: 501 + index,
  cpf: Number(cpf), // a API manda número (perde o zero à esquerda)
  pis: 12000000000 + index,
  registration: `MAT-FICT-${index + 1}`,
  status: index === 2 ? 2 : 1,
  name: `PESSOA FICTICIA ${index + 1}`,
  photo: 'FOTO-FICTICIA-BASE64',
  templates: ['TEMPLATE-FICTICIO'],
  numberOfTemplates: 1,
  password: FICTITIOUS_REP_PIN,
  rfid: 123456,
  barCode: 'COD-FICT',
  isAdmin: false,
}));

const JUSTIFICATIONS = [
  {
    id: 9001,
    idPerson: 501,
    idJustificationType: 1,
    inicio: '2027-03-09T00:00:00',
    fim: '2027-03-09T23:59:59',
    approvalStatus: 'approved',
    excluded: false,
    note: 'TEXTO FICTICIO',
  },
  {
    id: 9002,
    idPerson: 502,
    idJustificationType: 2,
    inicio: '2027-03-10T08:00:00',
    fim: '2027-03-10T12:00:00',
    approvalStatus: 'pending',
    excluded: true,
  },
];

/**
 * @param {{ email: string, password: string, now?: () => number, perMinute?: number,
 *   extraDay?: (() => Promise<{ establishment: string, punches: { nsr: number, at: string, cpf: string }[] } | null>) | null }} options
 *   credencial FICTÍCIA que o simulador aceita (gerada no teste ou no desenvolvimento; nunca a real). extraDay (NSI-12): o
 *   "dia fictício" do cadastro de desenvolvimento, num terceiro equipamento (só desenvolvimento e teste).
 */
export function createSimulatedRhidTransport({ email, password, now = () => Date.now(), perMinute = 60, extraDay = null }) {
  const calls = [];
  const writes = [];
  let issued = 0;
  let valid = new Set();
  let unavailable = false;
  let expireNext = false;

  const reply = (status, body, retryAfter = null) => ({
    status,
    retryAfter,
    contentType: typeof body === 'string' ? 'text/plain' : 'application/json',
    text: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const wrap = (items) => ({ [RHID_FIELDS.list]: items, totalRecords: items.length });

  function rateLimited() {
    const time = now();
    const recent = calls.filter((call) => call.at > time - 60_000);
    if (recent.length <= perMinute) return null;
    return reply(429, { error: 'Limite de chamadas.' }, '30');
  }

  async function transport(options) {
    const url = new URL(options.path, 'http://simulador.invalid');
    const route = url.pathname.replace(/^\/(v2\/api\.svc\/)?/, '').replace(/^.*api\.svc\//, '');
    calls.push({ at: now(), method: options.method, route }); // nunca o corpo nem o header
    if (unavailable) return reply(503, { error: 'Simulador fora do ar.' });
    const limited = rateLimited();
    if (limited) return limited;

    const isRead = options.method === 'GET' || (options.method === 'POST' && (route === 'login' || route === 'justifications'));
    if (!isRead) {
      writes.push({ method: options.method, route });
      return reply(405, { error: 'Escrita recusada pelo simulador.' });
    }

    if (route === 'login') {
      const body = JSON.parse(options.body ?? '{}');
      const f = RHID_FIELDS.login;
      if (body[f.email] !== email || body[f.password] !== password) return reply(401, { error: 'Credencial inválida.' });
      issued += 1;
      const token = `jwt-ficticio-${issued}-${createHash('sha256').update(String(issued)).digest('hex').slice(0, 16)}`;
      valid = new Set([token]);
      return reply(200, { [f.token]: token, expiresIn: 3600 });
    }

    const auth = String(options.headers?.authorization ?? '');
    if (expireNext) {
      expireNext = false;
      valid = new Set();
    }

    if (!valid.has(auth.replace(/^Bearer /, ''))) return reply(401, { error: 'Token ausente ou vencido.' });
    if (route === 'device') {
      const devices = extraDay ? [SIMULATED_DAY_DEVICE] : SIMULATED_DEVICES; // o dia fictício usa só o cadastro de desenvolvimento
      return reply(200, wrap(devices.map((d) => ({ id: d.id, serialNumber: d.serial, timezone: d.timezone }))));
    }

    if (route === 'person') return reply(200, wrap(PERSONS));
    if (route === 'person/withtemplates') return reply(200, wrap(PERSONS)); // existe na API; o adaptador nunca chama
    if (route === 'justificationstype')
      return reply(
        200,
        wrap([
          { id: 1, name: 'ABONO FICTICIO' },
          { id: 2, name: 'ATESTADO FICTICIO' },
        ]),
      );
    if (route === 'justifications') {
      const body = JSON.parse(options.body ?? '{}');
      const f = RHID_FIELDS.justification;
      const from = String(body[f.start] ?? '');
      const to = String(body[f.end] ?? '');
      return reply(200, wrap(JUSTIFICATIONS.filter((item) => item.inicio.slice(0, 10) >= from && item.inicio.slice(0, 10) <= to)));
    }

    if (route === 'report/afd/download671') {
      const f = RHID_FIELDS.afd;
      const device = url.searchParams.get(f.device);
      if (extraDay && device === String(SIMULATED_DAY_DEVICE.id)) {
        const day = await extraDay();
        if (!day) return reply(200, dayAfdOf({ establishment: SIMULATED_RHID_CNPJ, punches: [] }, 1));
        return reply(200, dayAfdOf(day, Number(url.searchParams.get(f.nsr) ?? 1)));
      }

      if (!SIMULATED_DEVICES.some((d) => String(d.id) === device)) return reply(404, { error: 'Equipamento inexistente.' });
      return reply(200, afdOf(device, Number(url.searchParams.get(f.nsr) ?? 1)));
    }

    return reply(404, { error: 'Rota inexistente.' });
  }

  return Object.freeze({
    kind: 'simulador',
    transport,
    calls: () => calls.map((call) => ({ ...call })),
    writes: () => writes.map((write) => ({ ...write })),
    setUnavailable(value) {
      unavailable = Boolean(value);
    },
    /** O token atual vence antes da próxima chamada (testa o novo login). */
    expireToken() {
      expireNext = true;
    },
  });
}
