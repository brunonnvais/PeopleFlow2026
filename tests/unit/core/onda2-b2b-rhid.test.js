// Onda 2 / B2b — Adaptador do RHiD SOMENTE LEITURA, com simulador (padrão do P2P). Dados 100% FICTÍCIOS: a credencial abaixo é
// gerada no teste e só o simulador a aceita.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { loadConfig } from '../../../src/server/config.js';
import { parseRhid } from '../../../src/server/config-rhid.js';
import {
  RHID_FIELDS,
  RhidForbiddenCallError,
  RhidRateLimitedError,
  RhidSourceUnavailableError,
  assertAllowedCall,
  cpfOfNumber,
  parseJustification,
  parsePerson,
  splitDays,
} from '../../../src/server/core/rhid/rhid-contract.js';
import { createRhidApiSource } from '../../../src/server/adapters/rhid/rhid-api-source.js';
import {
  SIMULATED_CPFS,
  SIMULATED_DEVICES,
  SIMULATED_RHID_CNPJ,
  createSimulatedRhidTransport,
} from '../../../src/server/adapters/rhid/simulated-rhid-transport.js';
import { readRhid } from '../../../src/server/core/rhid/rhid-reader.js';
import { createMemoryTimePunchStore } from '../../../src/server/adapters/memory/memory-time-punch-store.js';
import { createMemoryRhidStore } from '../../../src/server/adapters/memory/memory-rhid-store.js';

const EMAIL = 'operador.ficticio@exemplo.invalid';
const SECRET = `ficticia-${randomBytes(12).toString('hex')}`;
const COMPANIES = [{ code: '91', employerCpf: null, establishmentType: 'cnpj', establishment: SIMULATED_RHID_CNPJ }];
const COLLABORATORS = [
  { id: 'col-a', cpf: SIMULATED_CPFS[0], companyCode: '91' },
  { id: 'col-b', cpf: SIMULATED_CPFS[1], companyCode: '91' },
];

function setup({ perMinute = 1000, onCall } = {}) {
  let time = 0;
  const now = () => time;
  const sleep = async (ms) => {
    time += ms;
  };
  const sim = createSimulatedRhidTransport({ email: EMAIL, password: SECRET, now, perMinute });
  const events = [];
  const source = createRhidApiSource({
    baseUrl: 'https://simulador.invalid/v2/api.svc',
    email: EMAIL,
    password: SECRET,
    transport: sim.transport,
    now,
    sleep,
    kind: 'simulador',
    onCall: onCall ?? ((event) => events.push(event)),
  });
  return { sim, source, events, now, sleep, tick: (ms) => (time += ms) };
}

async function read(env, extra = {}) {
  const punches = extra.punches ?? createMemoryTimePunchStore();
  const store = extra.store ?? createMemoryRhidStore();
  let n = 0;
  const run = await readRhid({
    source: env.source,
    punches,
    store,
    companies: async () => COMPANIES,
    collaborators: async () => COLLABORATORS,
    from: '2027-03-01',
    to: '2027-03-31',
    newId: () => `leitura-${++n}-${Math.random().toString(16).slice(2, 8)}`,
    sleep: env.sleep,
    ...extra.options,
  });
  return { run, punches, store };
}

test('RHID-TC-001 config: desligada por padrão; simulador fora de produção; api exige URL https, e-mail e senha; erro nunca mostra o valor', () => {
  assert.equal(parseRhid('development', {}), null);
  assert.equal(parseRhid('production', { PF_RHID_SOURCE: 'nenhuma' }), null);
  assert.equal(parseRhid('test', { PF_RHID_SOURCE: 'simulador' }).source, 'simulador');
  assert.throws(() => parseRhid('production', { PF_RHID_SOURCE: 'simulador' }), /não é permitido em produção/);
  assert.throws(() => parseRhid('test', { PF_RHID_SOURCE: 'outra' }), /PF_RHID_SOURCE inválida/);
  const base = {
    PF_RHID_SOURCE: 'api',
    PF_RHID_URL: 'https://rhid.exemplo.invalid/v2/api.svc/',
    PF_RHID_EMAIL: EMAIL,
    PF_RHID_SENHA: SECRET,
  };
  const ok = parseRhid('production', base);
  assert.deepEqual([ok.baseUrl, ok.email, ok.domain], ['https://rhid.exemplo.invalid/v2/api.svc', EMAIL, null]);
  assert.ok(Object.isFrozen(ok));
  assert.throws(() => parseRhid('production', { ...base, PF_RHID_URL: 'http://rhid.exemplo.invalid/v2' }), /precisa ser https/);
  assert.throws(
    () => parseRhid('production', { ...base, PF_RHID_URL: `https://u:${SECRET}@rhid.exemplo.invalid/` }),
    (error) => !error.message.includes(SECRET),
  );
  assert.throws(
    () => parseRhid('production', { ...base, PF_RHID_URL: 'https://rhid.exemplo.invalid/?token=x' }),
    /não pode ter usuário, senha nem parâmetros/,
  );
  assert.throws(() => parseRhid('production', { ...base, PF_RHID_EMAIL: '' }), /PF_RHID_EMAIL/);
  assert.throws(() => parseRhid('production', { ...base, PF_RHID_SENHA: '' }), /PF_RHID_SENHA/);
  assert.throws(
    () => parseRhid('production', { ...base, PF_RHID_SENHA: `${SECRET}\n` }),
    (error) => /PF_RHID_SENHA inválida/.test(error.message) && !error.message.includes(SECRET),
  );
  assert.equal(loadConfig({ PF_ENV: 'test', PF_DB_NAME: 'pf_test_config', PF_RHID_SOURCE: 'simulador' }).rhid.source, 'simulador');
  assert.equal(loadConfig({ PF_ENV: 'test', PF_DB_NAME: 'pf_test_config' }).rhid, null);
});

test('RHID-TC-002 contrato: só a lista de leitura passa; escrita, biometria e foto são recusadas antes da rede', () => {
  assert.equal(assertAllowedCall('GET', '/device'), 'device');
  assert.equal(assertAllowedCall('GET', 'person', { getpicture: 'false' }), 'person');
  assert.equal(assertAllowedCall('POST', 'justifications', {}, true), 'justifications');
  for (const [method, route, query, body] of [
    ['PUT', 'person', {}, true],
    ['DELETE', 'device', {}, false],
    ['POST', 'person', {}, true],
    ['GET', 'person/withtemplates', {}, false],
    ['GET', 'person', { getpicture: 'true' }, false],
    ['GET', 'person', { withTemplates: 'false' }, false],
    ['GET', 'device', { photo: '1' }, false],
    ['GET', 'device', {}, true],
    ['GET', 'qualquer', {}, false],
  ]) {
    assert.throws(() => assertAllowedCall(method, route, query, body), RhidForbiddenCallError, `${method} ${route}`);
  }
});

test('RHID-TC-003 contrato: funcionário só com id, CPF (número completado com zeros), matrícula e situação; justificativa conferida', () => {
  assert.equal(SIMULATED_CPFS[0][0], '0');
  assert.equal(cpfOfNumber(Number(SIMULATED_CPFS[0])), SIMULATED_CPFS[0]);
  assert.equal(cpfOfNumber(12345678900), null);
  assert.equal(cpfOfNumber(''), null);
  const person = parsePerson({
    id: 501,
    cpf: Number(SIMULATED_CPFS[0]),
    registration: 'MAT-1',
    status: 1,
    name: 'X',
    photo: 'Y',
    templates: ['Z'],
    password: 'W',
    pis: 1,
  });
  assert.ok(person.ok);
  assert.deepEqual(Object.keys(person.record).sort(), ['cpf', 'personId', 'registration', 'status']);
  assert.equal(parsePerson({ id: 9, cpf: 11111111111 }).reason, 'CPF inválido.');
  assert.equal(parsePerson({ cpf: 1 }).ok, false);
  const f = RHID_FIELDS.justification;
  assert.ok(parseJustification({ [f.id]: 1, [f.person]: 2, [f.start]: '2027-03-09T00:00:00', [f.end]: null }).ok);
  assert.equal(parseJustification({ [f.id]: 1, [f.person]: 2, [f.start]: '09/03/2027' }).ok, false);
  assert.equal(parseJustification({ [f.id]: 1, [f.start]: '2027-03-09' }).ok, false);
  assert.deepEqual(
    splitDays('2027-01-01', '2027-04-15').map((w) => [w.from, w.to]),
    [
      ['2027-01-01', '2027-03-31'],
      ['2027-04-01', '2027-04-15'],
    ],
  );
  assert.throws(() => splitDays('2027-02-01', '2027-01-01'), /fim depois do início/);
});

test('RHID-TC-004 adaptador: login preguiçoso, persons sem foto e sem campos proibidos depois do parse; trilha sem senha nem token', async () => {
  const env = setup();
  const devices = await env.source.devices();
  assert.deepEqual(
    devices.map((d) => d.serial),
    SIMULATED_DEVICES.map((d) => d.serial),
  );
  const persons = (await env.source.persons()).map(parsePerson);
  assert.ok(persons.every((p) => p.ok));
  assert.deepEqual(
    persons.map((p) => p.record.cpf),
    SIMULATED_CPFS,
  );
  const calls = env.sim.calls();
  assert.deepEqual(
    calls.map((c) => `${c.method} ${c.route}`),
    ['POST login', 'GET device', 'GET person'],
  );
  assert.ok(!calls.some((c) => /withtemplates/.test(c.route)));
  assert.equal(env.sim.writes().length, 0);
  const trail = JSON.stringify(env.events);
  assert.ok(!trail.includes(SECRET) && !trail.includes('jwt-ficticio') && !trail.includes('getpicture'));
  assert.deepEqual(Object.keys(env.events[0]).sort(), ['method', 'ms', 'route', 'status']);
});

test('RHID-TC-005 adaptador: token vencido → um novo login; senha errada → indisponível sem mostrar a senha; fora do ar → indisponível', async () => {
  const env = setup();
  await env.source.devices();
  env.sim.expireToken();
  await env.source.devices();
  assert.deepEqual(
    env.sim.calls().map((c) => c.route),
    ['login', 'device', 'device', 'login', 'device'],
  );

  const wrong = createRhidApiSource({
    baseUrl: 'https://simulador.invalid/v2/api.svc',
    email: EMAIL,
    password: `${SECRET}-errada`,
    transport: env.sim.transport,
    now: env.now,
    sleep: env.sleep,
  });
  await assert.rejects(
    () => wrong.devices(),
    (error) => error instanceof RhidSourceUnavailableError && /PF_RHID_SENHA/.test(error.message) && !error.message.includes(SECRET),
  );

  env.sim.setUnavailable(true);
  await assert.rejects(
    () => env.source.devices(),
    (error) => error instanceof RhidSourceUnavailableError && /HTTP 503/.test(error.message),
  );
});

test('RHID-TC-006 adaptador: chamadas espaçadas; 429 vira espera com Retry-After; o transporte nunca vê escrita', async () => {
  const env = setup({ perMinute: 3 });
  const gaps = [];
  let last = null;
  const spy = createRhidApiSource({
    baseUrl: 'https://simulador.invalid/v2/api.svc',
    email: EMAIL,
    password: SECRET,
    transport: async (options) => {
      if (last !== null) gaps.push(env.now() - last);
      last = env.now();
      return env.sim.transport(options);
    },
    now: env.now,
    sleep: env.sleep,
  });
  await spy.devices();
  await spy.justificationTypes();
  assert.ok(
    gaps.every((gap) => gap >= 1100),
    String(gaps),
  );
  await assert.rejects(
    () => spy.devices(),
    (error) => error instanceof RhidRateLimitedError && error.details.retryAfterSeconds === 30,
  );
  assert.equal(env.sim.writes().length, 0);
});

test('RHID-TC-007 leitor: lê os dois equipamentos, liga por CPF + empresa, grava justificativas e a trilha; releitura não duplica', async () => {
  const env = setup();
  const { run, punches, store } = await read(env);
  assert.equal(run.status, 'ok', JSON.stringify(run.events));
  assert.deepEqual(
    [run.counts.devices, run.counts.punchesRead, run.counts.punchesInserted, run.counts.notLinked, run.counts.justificationsSaved],
    [2, 7, 7, 1, 2],
  );
  assert.equal(await punches.maxNsr(SIMULATED_DEVICES[0].serial), 5);
  assert.equal(await punches.maxNsr(SIMULATED_DEVICES[1].serial), 2);
  const saved = await store.getRun(run.id);
  assert.deepEqual(
    saved.events.map((e) => e.step),
    ['equipamentos', 'marcacoes', 'marcacoes', 'justificativas'],
  );
  const text = JSON.stringify(saved) + JSON.stringify(await store.listJustifications());
  for (const cpf of SIMULATED_CPFS) assert.ok(!text.includes(cpf));
  assert.ok(!text.includes(SECRET) && !/FICTICIA|TEXTO FICTICIO|TEMPLATE|FOTO/.test(text));

  const again = await read(env, { punches, store });
  assert.equal(again.run.status, 'ok', JSON.stringify(again.run.events));
  assert.deepEqual([again.run.counts.punchesInserted, again.run.counts.justificationsSaved], [0, 0]);
  const afdCalls = env.sim.calls().filter((c) => c.route === 'report/afd/download671');
  assert.equal(afdCalls.length, 4);
  assert.ok(!env.sim.calls().some((c) => /withtemplates/.test(c.route)));
  assert.equal(env.sim.writes().length, 0);
});

test('RHID-TC-008 leitor: origem real sem o registro LGPD (P-151) nem começa; falha de um passo vira leitura parcial', async () => {
  const env = setup();
  const real = { ...env.source, kind: 'api' };
  const { run } = await read({ ...env, source: real });
  assert.equal(run.status, 'failed');
  assert.equal(run.events.at(-1).code, 'real-data-lgpd-pending');
  assert.equal(env.sim.calls().length, 0);

  const broken = {
    ...env.source,
    async afd(input) {
      if (input.deviceId === String(SIMULATED_DEVICES[1].id)) return 'LINHA QUEBRADA\r\n';
      return env.source.afd(input);
    },
  };
  const partial = await read({ ...env, source: broken });
  assert.equal(partial.run.status, 'partial');
  assert.equal(partial.run.counts.punchesInserted, 5);
  assert.equal(partial.run.counts.invalid, 1);
  assert.ok(partial.run.events.some((e) => e.status === 'erro' && e.device === SIMULATED_DEVICES[1].serial));
});

test('RHID-TC-009 leitor: 429 espera o Retry-After e tenta de novo', async () => {
  const env = setup();
  let limited = 1;
  const flaky = {
    ...env.source,
    async devices() {
      if (limited-- > 0) throw new RhidRateLimitedError(30);
      return env.source.devices();
    },
  };
  const { run } = await read({ ...env, source: flaky });
  assert.equal(run.status, 'ok');
  assert.equal(run.counts.waits, 1);
});
