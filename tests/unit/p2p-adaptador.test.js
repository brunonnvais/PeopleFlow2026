// AK-4 (Bruno, 26/11) — Adaptador da API do P2P v1, simulador e leitura de uma janela, contra o SIMULADOR (dados fictícios) e
// um servidor HTTP local fictício. A chave usada aqui é gerada no teste (nada no Git) e nunca pode aparecer em mensagem.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import {
  P2pRateLimitedError,
  P2pSourceUnavailableError,
  parseAccessEvent,
  parseAccessPoint,
  splitWindow,
} from '../../src/server/core/p2p/p2p-contract.js';
import { readAccessEvents } from '../../src/server/core/p2p/p2p-reader.js';
import { createP2pApiSource, toP2pInstant } from '../../src/server/adapters/p2p/p2p-api-source.js';
import { createSimulatedP2pTransport, SIMULATED_UNIT } from '../../src/server/adapters/p2p/simulated-p2p-transport.js';
import { createMemoryP2pStore } from '../../src/server/adapters/memory/memory-p2p-store.js';
import { defineP2pStoreContracts } from '../contracts/p2p-store-contracts.js';
import { loadConfig } from '../../src/server/config.js';

const TOKEN = `chave-ficticia-${randomBytes(12).toString('base64url')}`;
const FROM = new Date('2026-11-16T03:00:00.000Z'); // 16/11 00:00 em Brasília
const TO = new Date('2026-11-26T03:00:00.000Z'); // 10 dias: duas janelas (7 + 3)

function simulated({ token = TOKEN, unitId = SIMULATED_UNIT, perMinute = 1_000, now } = {}) {
  const simulator = createSimulatedP2pTransport({ token: TOKEN, perMinute, ...(now ? { now } : {}) });
  const source = createP2pApiSource({
    baseUrl: 'https://p2p.invalid/api/peopleflow/v1',
    token,
    unitId,
    transport: simulator.transport,
    minIntervalMs: 0,
    sleep: async () => {},
    ...(now ? { now } : {}),
  });
  return { simulator, source };
}

const validEvent = (overrides = {}) => ({
  event_id: 'resident-900001',
  occurred_at: '2026-11-19T09:15:00-03:00',
  person: { p2p_person_id: 'person-4501', external_employee_id: '9001' },
  unit_id: '90',
  unit_name: 'Unidade Fictícia',
  local: 'LOCAL-FICT-A',
  access_point_id: 'fx-102',
  direction: 'entry',
  result: 'granted',
  passage: 'pedestrian',
  vehicle: null,
  ...overrides,
});

test('P2P-TC-001 contrato: evento válido normalizado; instante com fuso; só os campos do contrato', () => {
  const parsed = parseAccessEvent(validEvent());
  assert.equal(parsed.ok, true);
  assert.deepEqual(Object.keys(parsed.record).sort(), [
    'accessPointId',
    'direction',
    'eventId',
    'externalEmployeeId',
    'kind',
    'local',
    'occurredAt',
    'p2pPersonId',
    'passage',
    'result',
    'unitId',
  ]);
  assert.equal(parsed.record.occurredAt.toISOString(), '2026-11-19T12:15:00.000Z');
  assert.equal(parsed.record.kind, 'resident');
  assert.equal(parsed.record.externalEmployeeId, '9001');
});

test('P2P-TC-002 contrato: a placa e qualquer campo fora do contrato são descartados (minimização, P4)', () => {
  const parsed = parseAccessEvent(
    validEvent({ passage: 'vehicle', vehicle: { plate: 'FIC0A00' }, face_template: 'x', photo: 'y', cpf: '00000000000' }),
  );
  assert.equal(parsed.ok, true);
  assert.equal(parsed.record.passage, 'vehicle');
  const serialized = JSON.stringify(parsed.record);
  for (const forbidden of ['FIC0A00', 'plate', '"vehicle":', 'face', 'photo', 'cpf']) assert.ok(!serialized.includes(forbidden), forbidden);
});

test('P2P-TC-003 contrato: convite sem matrícula; pessoa ausente; recusas com event_id e motivo, sem o valor', () => {
  const invite = parseAccessEvent(
    validEvent({ event_id: 'invite-77', person: { p2p_person_id: 'invite-12', external_employee_id: null } }),
  );
  assert.equal(invite.ok, true);
  assert.equal(invite.record.kind, 'invite');
  assert.equal(invite.record.externalEmployeeId, null);
  assert.equal(parseAccessEvent(validEvent({ person: null })).record.p2pPersonId, null);

  const cases = [
    [validEvent({ event_id: 'P2P-EVT-1' }), /event_id/],
    [validEvent({ occurred_at: '2026-11-19T09:15:00' }), /fuso/],
    [validEvent({ occurred_at: 'ontem' }), /occurred_at/],
    [validEvent({ direction: 'both' }), /direction/],
    [validEvent({ result: 'ok' }), /result/],
    [validEvent({ unit_id: '' }), /unit_id/],
    [validEvent({ access_point_id: 'P2P-AP-102' }), /access_point_id/],
    [validEvent({ event_id: 'invite-1', person: { p2p_person_id: 'invite-1', external_employee_id: '9001' } }), /Convite com matrícula/],
    [validEvent({ person: { p2p_person_id: 'person-1', external_employee_id: '1'.repeat(31) } }), /external_employee_id/],
    ['texto', /objeto/],
  ];
  for (const [item, reason] of cases) {
    const parsed = parseAccessEvent(item);
    assert.equal(parsed.ok, false);
    assert.match(parsed.reason, reason);
    assert.ok(!parsed.reason.includes('9001'), 'o motivo não repete o valor recebido');
  }
});

test('P2P-TC-004 contrato: ponto de acesso; janela dividida em blocos de até 7 dias', () => {
  const point = parseAccessPoint({
    access_point_id: 'fx-9001',
    code: 'A',
    name: 'CATRACA',
    unit_id: '90',
    direction: 'exit',
    passage: 'pedestrian',
  });
  assert.equal(point.ok, true);
  assert.equal(parseAccessPoint({ access_point_id: 'fx-1', name: 'X', unit_id: '90', direction: 'both' }).ok, false);
  assert.equal(parseAccessPoint({ access_point_id: 'fx-1', name: '', unit_id: '90' }).ok, false);

  const windows = splitWindow(FROM, new Date('2026-12-01T03:00:00.000Z'));
  assert.deepEqual(
    windows.map((window) => [window.from.toISOString(), window.to.toISOString()]),
    [
      ['2026-11-16T03:00:00.000Z', '2026-11-23T03:00:00.000Z'],
      ['2026-11-23T03:00:00.000Z', '2026-11-30T03:00:00.000Z'],
      ['2026-11-30T03:00:00.000Z', '2026-12-01T03:00:00.000Z'],
    ],
  );
  assert.throws(() => splitWindow(TO, FROM), /fim depois do início/);
  assert.equal(toP2pInstant(FROM), '2026-11-16T00:00:00-03:00');
});

test('P2P-TC-005 simulador: unidades, pontos e a janela de 10 dias inteira, paginada, sem repetir e sem placa', async () => {
  const { simulator, source } = simulated();
  assert.equal(await source.health(), true);
  assert.deepEqual(await source.units(), [{ unitId: SIMULATED_UNIT, code: SIMULATED_UNIT, name: 'Unidade Fictícia' }]);
  const points = (await source.accessPoints()).map(parseAccessPoint);
  assert.equal(points.length, 4);
  assert.ok(points.every((point) => point.ok));

  const read = await readAccessEvents(source, { from: FROM, to: TO, pageSize: 3 });
  assert.equal(read.events.length, 15);
  assert.deepEqual(read.counts, { pages: 6, received: 15, duplicates: 0, invalid: 0, waits: 0 });
  assert.equal(read.failures.length, 0);
  assert.ok(!JSON.stringify(read.events).includes('FIC0A00'), 'a placa do simulador não passa');
  // AK-5: a mesma matrícula em dois locais chega como dois eventos com o local de cada um (o desempate vem depois)
  const repeated = read.events.filter((item) => item.externalEmployeeId === '9003');
  assert.deepEqual([...new Set(repeated.map((item) => item.local))].sort(), ['LOCAL-FICT-A', 'LOCAL-FICT-B']);

  const eventCalls = simulator.calls().filter((call) => call.route === 'access-events');
  assert.ok(
    eventCalls.every((call) => !call.query.includes('include_vehicle')),
    'nunca pede a placa',
  );
  assert.ok(eventCalls.every((call) => call.query.includes(`unit_id=${SIMULATED_UNIT}`)));
  assert.ok(
    eventCalls.every((call) => call.query.includes('-03%3A00')),
    'horário de Brasília com fuso',
  );
  assert.ok(!JSON.stringify(simulator.calls()).includes(TOKEN), 'a chave não aparece no que o simulador guarda');
});

test('P2P-TC-006 leitura: log gravado atrasado aparece na releitura; o já lido conta como repetido', async () => {
  const { simulator, source } = simulated();
  const first = await readAccessEvents(source, { from: FROM, to: TO });
  assert.equal(first.events.length, 15);
  simulator.addEvent({
    event_id: 'resident-1099',
    occurred_at: '2026-11-16T07:00:00-03:00',
    person: { p2p_person_id: 'person-501', external_employee_id: '9001' },
    local: 'LOCAL-FICT-A',
    access_point_id: 'fx-9001',
    direction: 'entry',
    result: 'granted',
  });
  const second = await readAccessEvents(source, { from: FROM, to: TO });
  assert.equal(second.events.length, 16);

  const store = createMemoryP2pStore();
  assert.equal(await store.insertEvents(first.events, { readRunId: 'r1', receivedAt: new Date() }), 15);
  assert.equal(await store.insertEvents(second.events, { readRunId: 'r2', receivedAt: new Date() }), 1, 'só o atrasado entra');
});

test('P2P-TC-007 leitura: o mesmo event_id em duas páginas conta como repetido; item inválido vira falha', async () => {
  const pages = [
    { items: [validEvent(), validEvent({ event_id: 'resident-2', occurred_at: 'sem-data' })], nextCursor: 'c1', hasMore: true },
    { items: [validEvent()], nextCursor: null, hasMore: false },
  ];
  const requests = [];
  const source = {
    async accessEventsPage(request) {
      requests.push(request);
      return pages[requests.length - 1];
    },
  };
  const read = await readAccessEvents(source, { from: FROM, to: new Date('2026-11-17T03:00:00.000Z') });
  assert.equal(read.events.length, 1);
  assert.deepEqual(read.counts, { pages: 2, received: 3, duplicates: 1, invalid: 1, waits: 0 });
  assert.deepEqual(read.failures, [{ eventId: 'resident-2', reason: 'occurred_at ausente ou sem fuso (ISO 8601 com offset).' }]);
  assert.equal(requests[1].cursor, 'c1', 'a página seguinte manda o cursor');
  assert.equal(requests[1].from, requests[0].from, 'com os mesmos filtros');
});

test('P2P-TC-008 limite: 429 espera o Retry-After e tenta de novo; depois de maxRetries, desiste', async () => {
  const waits = [];
  let failuresLeft = 2;
  const source = {
    async accessEventsPage() {
      if (failuresLeft-- > 0) throw new P2pRateLimitedError(7);
      return { items: [validEvent()], nextCursor: null, hasMore: false };
    },
  };
  const read = await readAccessEvents(source, {
    from: FROM,
    to: new Date('2026-11-17T03:00:00.000Z'),
    sleep: async (ms) => waits.push(ms),
  });
  assert.equal(read.events.length, 1);
  assert.deepEqual(waits, [7000, 7000]);
  assert.equal(read.counts.waits, 2);

  const always = { accessEventsPage: async () => Promise.reject(new P2pRateLimitedError(1)) };
  await assert.rejects(
    readAccessEvents(always, { from: FROM, to: new Date('2026-11-17T03:00:00.000Z'), maxRetries: 1, sleep: async () => {} }),
    P2pRateLimitedError,
  );
});

test('P2P-TC-009 limite: o simulador responde 429 acima de N por minuto e o adaptador traz o Retry-After', async () => {
  let clock = Date.parse('2026-11-26T12:00:00.000Z');
  const { source } = simulated({ perMinute: 2, now: () => clock });
  await source.units();
  await source.units();
  const error = await source.units().catch((caught) => caught);
  assert.ok(error instanceof P2pRateLimitedError);
  assert.equal(error.details.retryAfterSeconds, 60);
  clock += 61_000;
  assert.equal((await source.units()).length, 1, 'passado o minuto, volta a responder');
});

test('P2P-TC-010 ritmo: o adaptador espaça as chamadas (no máximo uma por 1,1 s)', async () => {
  let clock = 0;
  const waits = [];
  const simulator = createSimulatedP2pTransport({ token: TOKEN });
  const source = createP2pApiSource({
    baseUrl: 'https://p2p.invalid/v1',
    token: TOKEN,
    unitId: SIMULATED_UNIT,
    transport: simulator.transport,
    now: () => clock,
    sleep: async (ms) => {
      waits.push(ms);
      clock += ms;
    },
  });
  await source.units();
  clock += 300;
  await source.units();
  await source.units();
  assert.deepEqual(waits, [800, 1100]);
});

test('P2P-TC-011 recusas: chave, unidade, janela, fora do ar — mensagem com a variável, nunca com a chave', async () => {
  const wrongKey = `outra-${randomBytes(8).toString('hex')}`;
  const { source: badKey } = simulated({ token: wrongKey });
  const keyError = await badKey.units().catch((caught) => caught);
  assert.ok(keyError instanceof P2pSourceUnavailableError);
  assert.match(keyError.message, /HTTP 401.*UNAUTHORIZED.*PF_P2P_TOKEN/);
  assert.ok(!keyError.message.includes(wrongKey) && !keyError.message.includes(TOKEN));

  const { source: badUnit } = simulated({ unitId: '27' });
  await assert.rejects(badUnit.accessPoints(), /HTTP 403.*FORBIDDEN_UNIT.*PF_P2P_UNIDADE/);

  const { simulator, source } = simulated();
  simulator.rejectNextWith(422, 'INVALID_DATE_RANGE');
  await assert.rejects(source.accessEventsPage({ from: FROM, to: TO }), /HTTP 422 \(INVALID_DATE_RANGE, pedido req_sim_\d+\)/);
  await assert.rejects(source.accessEventsPage({ from: FROM, to: TO }), /HTTP 422/, 'janela de 10 dias numa página só: a API recusa');
  simulator.setUnavailable(true);
  assert.equal(await source.health(), false);
  await assert.rejects(source.units(), /HTTP 503 \(UNAVAILABLE_DATABASE/);

  const broken = createP2pApiSource({
    baseUrl: 'https://p2p.invalid/v1',
    token: TOKEN,
    unitId: '90',
    minIntervalMs: 0,
    transport: async () => Promise.reject(Object.assign(new Error('x'), { code: 'ECONNREFUSED' })),
  });
  await assert.rejects(broken.units(), /P2P: não respondeu \(ECONNREFUSED\)/);
  const notJson = createP2pApiSource({
    baseUrl: 'https://p2p.invalid/v1',
    token: TOKEN,
    unitId: '90',
    minIntervalMs: 0,
    transport: async () => ({ status: 200, text: '<html>' }),
  });
  await assert.rejects(notJson.units(), /não é JSON/);
  const noCursor = createP2pApiSource({
    baseUrl: 'https://p2p.invalid/v1',
    token: TOKEN,
    unitId: '90',
    minIntervalMs: 0,
    transport: async () => ({ status: 200, text: JSON.stringify({ data: [], pagination: { has_more: true, next_cursor: null } }) }),
  });
  await assert.rejects(noCursor.accessEventsPage({ from: FROM, to: new Date('2026-11-17T03:00:00.000Z') }), /has_more sem um next_cursor/);
});

test('P2P-TC-012 HTTP real (servidor local fictício): Bearer só no header, caminho e consulta como a API documenta', async () => {
  const seen = [];
  const server = createServer((request, response) => {
    seen.push({ url: request.url, auth: request.headers.authorization ?? null });
    response.writeHead(200, { 'content-type': 'application/json' });
    if (request.url.startsWith('/api/peopleflow/v1/health')) return response.end(JSON.stringify({ status: 'ok' }));
    return response.end(JSON.stringify({ data: [validEvent()], pagination: { limit: 500, next_cursor: null, has_more: false } }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const source = createP2pApiSource({
      baseUrl: `http://127.0.0.1:${server.address().port}/api/peopleflow/v1`,
      token: TOKEN,
      unitId: '90',
      minIntervalMs: 0,
    });
    assert.equal(await source.health(), true);
    const page = await source.accessEventsPage({ from: FROM, to: new Date('2026-11-17T03:00:00.000Z') });
    assert.equal(page.items.length, 1);
    assert.equal(page.hasMore, false);
  } finally {
    server.close();
  }

  assert.equal(seen[0].auth, null, '/health vai sem a chave');
  assert.equal(seen[1].auth, `Bearer ${TOKEN}`);
  const url = new URL(seen[1].url, 'http://x');
  assert.equal(url.pathname, '/api/peopleflow/v1/access-events');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    occurred_from: '2026-11-16T00:00:00-03:00',
    occurred_to: '2026-11-17T00:00:00-03:00',
    unit_id: '90',
    limit: '500',
  });
  assert.ok(!seen[1].url.includes(TOKEN), 'a chave nunca vai na URL');
});

const baseEnv = { PF_ENV: 'test', PF_JWT_SECRET: 'x'.repeat(40), PF_DB_NAME: 'pf_test_p2p' };

test('P2P-TC-013 configuração: desligada por padrão; simulador fora de produção; api exige endereço, chave e unidade', () => {
  assert.equal(loadConfig(baseEnv).p2p, null);
  assert.equal(loadConfig({ ...baseEnv, PF_P2P_SOURCE: 'nenhuma' }).p2p, null);
  assert.deepEqual(loadConfig({ ...baseEnv, PF_P2P_SOURCE: 'simulador' }).p2p, {
    source: 'simulador',
    baseUrl: null,
    token: null,
    unitId: null,
    intervalMinutes: 10,
    initialDays: 7,
  });

  const api = loadConfig({
    ...baseEnv,
    PF_P2P_SOURCE: 'api',
    PF_P2P_URL: 'https://p2p.invalid/api/peopleflow/v1/',
    PF_P2P_TOKEN: TOKEN,
    PF_P2P_UNIDADE: '27',
    PF_P2P_INTERVALO_MINUTOS: '15',
    PF_P2P_DIAS_INICIAIS: '3',
  }).p2p;
  assert.equal(api.baseUrl, 'https://p2p.invalid/api/peopleflow/v1');
  assert.equal(api.unitId, '27');
  assert.equal(api.intervalMinutes, 15);
  assert.equal(api.initialDays, 3);

  const apiEnv = { ...baseEnv, PF_P2P_SOURCE: 'api', PF_P2P_URL: 'https://p2p.invalid/v1', PF_P2P_TOKEN: TOKEN, PF_P2P_UNIDADE: '27' };
  const failures = [
    [{ PF_P2P_SOURCE: 'real' }, /PF_P2P_SOURCE inválida/],
    [{ PF_P2P_URL: '' }, /PF_P2P_URL ausente/],
    [{ PF_P2P_URL: 'https://p2p.invalid/v1?token=1' }, /PF_P2P_URL não pode ter/],
    [{ PF_P2P_TOKEN: '' }, /preencha PF_P2P_TOKEN/],
    [{ PF_P2P_TOKEN: `${TOKEN} x` }, /PF_P2P_TOKEN inválida/],
    [{ PF_P2P_UNIDADE: 'vinte e sete' }, /PF_P2P_UNIDADE/],
    [{ PF_P2P_DIAS_INICIAIS: '8' }, /PF_P2P_DIAS_INICIAIS deve ser um número inteiro de 1 a 7/],
    [{ PF_P2P_INTERVALO_MINUTOS: '0' }, /PF_P2P_INTERVALO_MINUTOS/],
  ];
  for (const [overrides, message] of failures) {
    assert.throws(
      () => loadConfig({ ...apiEnv, ...overrides }),
      (error) => message.test(error.message) && !error.message.includes(TOKEN),
    );
  }
});

test('P2P-TC-014 configuração: em produção, simulador recusado e http recusado', () => {
  const production = { ...baseEnv, PF_ENV: 'production', PF_DB_NAME: 'pf_prod', PF_PUBLIC_ORIGIN: 'https://pf.invalid' };
  assert.throws(() => loadConfig({ ...production, PF_P2P_SOURCE: 'simulador' }), /não é permitido em produção/);
  assert.throws(
    () =>
      loadConfig({ ...production, PF_P2P_SOURCE: 'api', PF_P2P_URL: 'http://p2p.invalid/v1', PF_P2P_TOKEN: TOKEN, PF_P2P_UNIDADE: '27' }),
    /precisa ser https/,
  );
});

defineP2pStoreContracts('memória', async () => ({ store: createMemoryP2pStore() }));
