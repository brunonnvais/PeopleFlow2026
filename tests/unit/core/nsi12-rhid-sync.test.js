// NSI-12 — Leitura do RHiD (Control iD) ligada à composição: "Ler agora", leitura agendada, janela, registro LGPD (P-151).
// Dados 100% FICTÍCIOS: simulador, CPFs gerados com dígitos de teste e uma credencial gerada no próprio teste.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { parseRhid, RHID_DEFAULTS } from '../../../src/server/config-rhid.js';
import { createRhidApiSource } from '../../../src/server/adapters/rhid/rhid-api-source.js';
import {
  SIMULATED_CPFS,
  SIMULATED_RHID_CNPJ,
  createSimulatedRhidTransport,
} from '../../../src/server/adapters/rhid/simulated-rhid-transport.js';
import { createMemoryTimePunchStore } from '../../../src/server/adapters/memory/memory-time-punch-store.js';
import { createMemoryRhidStore } from '../../../src/server/adapters/memory/memory-rhid-store.js';
import { RHID_LGPD_ORIGIN, RhidReadRunningError, createRhidSyncService } from '../../../src/server/core/rhid/rhid-sync-service.js';
import { LGPD_TREATMENTS } from '../../../src/server/core/lgpd/lgpd-catalog.js';
import { PERMISSION_MATRIX } from '../../../src/server/core/access/catalog.js';
import { INITIAL_GRANTS } from '../../../src/server/core/access/seed.js';
import { AccessDeniedError, ValidationError } from '../../../src/server/core/shared/errors.js';

const EMAIL = 'operador.ficticio@exemplo.invalid';
const SECRET = `ficticia-${randomBytes(12).toString('hex')}`;
const COMPANIES = [{ code: '91', employerCpf: null, establishmentType: 'cnpj', establishment: SIMULATED_RHID_CNPJ }];
const COLLABORATORS = [
  { id: 'col-a', cpf: SIMULATED_CPFS[0], companyCode: '91' },
  { id: 'col-b', cpf: SIMULATED_CPFS[1], companyCode: '91' },
];
const IDENTITY = { userId: 'u-1', login: 'teste.ficticio' };
const authorizerWith = (...grants) => ({
  async can(_identity, module, action) {
    return grants.includes(`${module}:${action}`);
  },
  async ensure(identity, module, action) {
    if (!(await this.can(identity, module, action))) throw new AccessDeniedError();
  },
});

function syncWith({
  sourceKind = 'simulador',
  ready = true,
  grants = ['rhid-reading:view', 'rhid-reading:create'],
  now = '2026-12-16T15:00:00Z',
  store = createMemoryRhidStore(),
  punches = createMemoryTimePunchStore(),
  initialDays = 7,
} = {}) {
  let time = 0;
  const sleep = async (ms) => {
    time += ms;
  };
  const simulator = createSimulatedRhidTransport({ email: EMAIL, password: SECRET, now: () => time, perMinute: 1000 });
  const source = createRhidApiSource({
    baseUrl: 'https://simulador.invalid/v2/api.svc',
    email: EMAIL,
    password: SECRET,
    transport: simulator.transport,
    now: () => time,
    sleep,
    kind: sourceKind,
    minIntervalMs: 0,
  });
  let clock = new Date(now);
  const asked = [];
  const service = createRhidSyncService({
    source,
    sourceKind,
    store,
    punches,
    companies: async () => COMPANIES,
    collaborators: async () => COLLABORATORS,
    lgpdReadiness: async (options) => {
      asked.push(options.origin);
      return { ready, missing: ready ? [] : ['time-punches'] };
    },
    authorizer: authorizerWith(...grants),
    initialDays,
    clock: () => clock,
    sleep,
  });
  return { service, simulator, store, punches, asked, setNow: (iso) => (clock = new Date(iso)) };
}

test('RHID-SYNC-TC-001 config: intervalo e dias iniciais com padrão e limites; o erro diz a variável, nunca o valor', () => {
  const sim = parseRhid('test', { PF_RHID_SOURCE: 'simulador' });
  assert.deepEqual([sim.intervalMinutes, sim.initialDays], [RHID_DEFAULTS.intervalMinutes, RHID_DEFAULTS.initialDays]);
  const custom = parseRhid('test', { PF_RHID_SOURCE: 'simulador', PF_RHID_INTERVALO_MINUTOS: '60', PF_RHID_DIAS_INICIAIS: '30' });
  assert.deepEqual([custom.intervalMinutes, custom.initialDays], [60, 30]);
  assert.throws(() => parseRhid('test', { PF_RHID_SOURCE: 'simulador', PF_RHID_INTERVALO_MINUTOS: '1' }), /PF_RHID_INTERVALO_MINUTOS/);
  assert.throws(() => parseRhid('test', { PF_RHID_SOURCE: 'simulador', PF_RHID_DIAS_INICIAIS: '91' }), /PF_RHID_DIAS_INICIAIS/);
  // desligada: os números não importam
  assert.equal(parseRhid('test', { PF_RHID_INTERVALO_MINUTOS: 'x' }), null);
});

test('RHID-SYNC-TC-002 "Ler agora" (simulador): grava as marcações ligadas pelo CPF + empresa e as justificativas; a segunda leitura não duplica', async () => {
  const { service, punches, store, setNow } = syncWith();
  const first = await service.run(IDENTITY);
  assert.equal(first.status, 'ok');
  assert.deepEqual([first.windowFrom, first.windowTo], ['2026-12-10', '2026-12-16']); // 7 dias, fuso de São Paulo
  assert.ok(first.counts.punchesInserted > 0);
  assert.equal(first.counts.punchesInserted, first.counts.punchesRead);
  assert.ok(first.counts.notLinked >= 1); // a pessoa fictícia fora do cadastro
  assert.equal(first.failures, 0);
  const inserted = first.counts.punchesInserted;

  setNow('2026-12-16T15:30:00Z');
  const second = await service.run(IDENTITY);
  assert.deepEqual([second.status, second.counts.punchesInserted], ['ok', 0]); // incremental pelo NSR
  assert.equal(second.windowFrom, '2026-12-15'); // fim da última leitura menos 1 dia
  const status = await service.status(IDENTITY);
  assert.deepEqual(
    [status.configured, status.source, status.lgpd.required, status.canRun, status.runs.length],
    [true, 'simulador', false, true, 2],
  );
  assert.equal(status.runs[0].id, second.id); // mais recente primeiro
  assert.equal(JSON.stringify(status).includes(SECRET), false);
  assert.ok(inserted > 0 && (await store.listRuns()).length === 2);
  assert.ok(typeof punches.maxNsr === 'function');
});

test('RHID-SYNC-TC-003 janela: nunca antes dos dias iniciais, mesmo depois de muito tempo parada; a virada do dia é a de São Paulo', async () => {
  const env = syncWith({ initialDays: 3, now: '2026-12-16T02:30:00Z' }); // 23:30 de 15/12 em São Paulo
  const first = await env.service.run(IDENTITY);
  assert.deepEqual([first.windowFrom, first.windowTo], ['2026-12-13', '2026-12-15']);
  env.setNow('2027-01-20T15:00:00Z');
  const later = await env.service.run(IDENTITY);
  assert.deepEqual([later.windowFrom, later.windowTo], ['2027-01-18', '2027-01-20']);
});

test('RHID-SYNC-TC-004 dado real (P-151): sem o tratamento "Registro de ponto" confirmado, nem o "Ler agora" nem a agendada chamam a API', async () => {
  const { service, simulator, asked } = syncWith({ sourceKind: 'api', ready: false });
  await assert.rejects(service.run(IDENTITY), (error) => error instanceof ValidationError && error.code === 'rhid-lgpd-pending');
  assert.equal(await service.runScheduled(), null);
  assert.equal(simulator.calls().length, 0);
  assert.ok(asked.every((origin) => origin === RHID_LGPD_ORIGIN));
  const status = await service.status(IDENTITY);
  assert.deepEqual([status.lgpd.required, status.lgpd.ready, status.lgpd.missing, status.canRun], [true, false, ['time-punches'], false]);

  // com o registro pronto, a API (aqui, o simulador no lugar dela) é lida
  const allowed = syncWith({ sourceKind: 'api', ready: true });
  assert.equal((await allowed.service.runScheduled()).status, 'ok');
  assert.ok(allowed.simulator.calls().length > 0);
  assert.equal(allowed.simulator.writes().length, 0); // somente leitura
});

test('RHID-SYNC-TC-005 permissões, desligada e uma leitura por vez', async () => {
  const viewer = syncWith({ grants: ['rhid-reading:view'] }).service;
  await assert.rejects(viewer.run(IDENTITY), AccessDeniedError);
  assert.equal((await viewer.status(IDENTITY)).canRun, false);
  await assert.rejects(syncWith({ grants: [] }).service.status(IDENTITY), AccessDeniedError);

  const off = createRhidSyncService({
    source: null,
    sourceKind: null,
    store: createMemoryRhidStore(),
    punches: createMemoryTimePunchStore(),
    companies: async () => [],
    collaborators: async () => [],
    lgpdReadiness: async () => ({ ready: true, missing: [] }),
    authorizer: authorizerWith('rhid-reading:view', 'rhid-reading:create'),
  });
  await assert.rejects(off.run(IDENTITY), (error) => error.code === 'rhid-off');
  assert.equal(await off.runScheduled(), null);
  assert.equal((await off.status(IDENTITY)).configured, false);

  const { service } = syncWith();
  const first = service.run(IDENTITY);
  await assert.rejects(service.run(IDENTITY), RhidReadRunningError);
  assert.equal(await service.runScheduled(), null);
  assert.equal((await first).status, 'ok');
});

test('RHID-SYNC-TC-006 catálogo: "Leitura do RHiD" (ver, criar) na matriz, nas sementes RH vê e DP vê e lê (AO-2) e o tratamento LGPD só para a API real, sem biometria', () => {
  const entry = PERMISSION_MATRIX.find((item) => item.module === 'rhid-reading');
  assert.deepEqual(entry.actions, ['view', 'create']);
  // AO-2 (Bruno, 16/12): RH e DP veem; só o DP lê
  assert.deepEqual(
    INITIAL_GRANTS.filter((grant) => grant.module === 'rhid-reading')
      .map((grant) => `${grant.profile}:${grant.action}`)
      .sort(),
    ['DP:create', 'DP:view', 'RH:view'],
  );
  const item = LGPD_TREATMENTS.find((treatment) => treatment.key === 'time-punches');
  assert.deepEqual(item.onlyForOrigins, [RHID_LGPD_ORIGIN]);
  assert.match(item.data, /Nunca foto, digital ou outro dado biométrico/);
});

test('RHID-SYNC-TC-007 dia fictício (só dev/teste): uma empresa fictícia, ontem inteiro e hoje só até agora; NSR cresce com o horário', async () => {
  const { fictitiousRhidDay } = await import('../../../src/server/adapters/rhid/simulated-rhid-day.js');
  const people = [
    { cpf: SIMULATED_CPFS[0], companyCode: '91', status: 'active' },
    { cpf: SIMULATED_CPFS[1], companyCode: '91', status: 'active' },
    { cpf: SIMULATED_CPFS[2], companyCode: '91', status: 'terminated' },
  ];
  assert.equal(fictitiousRhidDay(COMPANIES, [], new Date()), null);
  const morning = fictitiousRhidDay(COMPANIES, people, new Date('2026-12-16T10:45:00Z')); // 07:45 em São Paulo
  const noon = fictitiousRhidDay(COMPANIES, people, new Date('2026-12-16T16:30:00Z')); // 13:30
  assert.equal(morning.establishment, SIMULATED_RHID_CNPJ);
  assert.ok(morning.punches.every((punch) => punch.cpf !== SIMULATED_CPFS[2])); // desligado não marca
  assert.equal(morning.punches.filter((punch) => punch.at.startsWith('2026-12-15')).length, 4); // ontem: entrada e saída de 2
  assert.equal(morning.punches.filter((punch) => punch.at.startsWith('2026-12-16')).length, 2); // 07:40 e 07:42
  // o que já tinha NSR continua com o mesmo NSR; o que "aconteceu" depois tem NSR maior
  const seen = new Map(morning.punches.map((punch) => [punch.nsr, punch.at]));
  for (const punch of noon.punches) if (seen.has(punch.nsr)) assert.equal(seen.get(punch.nsr), punch.at);
  const maxMorning = Math.max(...morning.punches.map((punch) => punch.nsr));
  assert.ok(noon.punches.filter((punch) => !seen.has(punch.nsr)).every((punch) => punch.nsr > maxMorning));
  assert.equal(noon.punches.length, morning.punches.length + 2); // almoço da segunda pessoa
});
