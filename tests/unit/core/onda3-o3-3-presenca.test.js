// Onda 3 / O3-3 (06, 07; AK-1 a AK-6) — Leitura do P2P pelo simulador, ligação com o cadastro (AK-5), trava LGPD para dado
// real (AK-6), presentes agora e presença × ponto. Dados FICTÍCIOS, em memória.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { AccessDeniedError, PendingApprovalError, ValidationError } from '../../../src/server/core/shared/errors.js';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { createMemoryHrRecordStore } from '../../../src/server/adapters/memory/memory-hr-record-store.js';
import { P2P_LINKS_MODULE, createP2pLinkService, p2pLinkExecutor } from '../../../src/server/core/presence/p2p-link-service.js';
import { createMemoryP2pStore } from '../../../src/server/adapters/memory/memory-p2p-store.js';
import { createP2pApiSource } from '../../../src/server/adapters/p2p/p2p-api-source.js';
import { SIMULATED_UNIT, createSimulatedP2pTransport } from '../../../src/server/adapters/p2p/simulated-p2p-transport.js';
import { fictitiousDayEvents } from '../../../src/server/adapters/p2p/simulated-p2p-day.js';
import { P2P_MANUAL_LINK_REGISTER, linkEvents, manualLinksOf, pointsByP2pCode } from '../../../src/server/core/presence/p2p-linking.js';
import { createP2pSyncService } from '../../../src/server/core/presence/p2p-sync-service.js';
import {
  CHECK_SITUATION,
  PRESENCE_KIND,
  PRESENCE_STATE,
  checkDay,
  createPresenceService,
  presentNow,
} from '../../../src/server/core/presence/presence-service.js';
import { LGPD_TREATMENTS } from '../../../src/server/core/lgpd/lgpd-catalog.js';
import { createAuditTrail } from '../../../src/server/core/audit/audit-trail.js';
import { createMemoryAuditStore } from '../../../src/server/adapters/memory/memory-audit-store.js';
import { INITIAL_GRANTS } from '../../../src/server/core/access/seed.js';

const authorizerWith = (...grants) => ({
  async can(_identity, module, action) {
    return grants.includes(`${module}:${action}`);
  },
  async ensure(identity, module, action) {
    if (!(await this.can(identity, module, action))) throw new AccessDeniedError();
  },
});
const IDENTITY = { userId: 'u-1', login: 'teste.ficticio' };

const person = (id, registration, extra = {}) => ({
  id,
  name: `Pessoa fictícia ${id}`,
  registration,
  costCenter: 'FIC.A',
  unit: null,
  status: 'active',
  employmentType: null,
  ...extra,
});
const PEOPLE = [
  person('p-1', '9001'),
  person('p-2', '9002'),
  person('p-3a', '9003', { unit: 'Anhanguera' }),
  person('p-3b', '9003', { unit: 'CEAGESP' }),
  person('p-9', '9009', { status: 'terminated' }),
];
const record = (id, p2pCode, unit, level) => ({
  id,
  name: `Barreira fictícia ${id}`,
  active: true,
  data: { kind: 'portico', unit, level, p2pCode },
});
const POINT_RECORDS = [record('ap-1', 'fx-9001', 'anhanguera', 'site'), record('ap-3', 'fx-9003', 'ceagesp', 'posto')];

test('PR-TC-001 ligação (AK-5): matrícula única liga; repetida desempata pela unidade do ponto; sem desempate, ambígua; visitante, sem matrícula ou desligado não ligam', () => {
  const event = (eventId, registration, accessPointId, extra = {}) => ({
    eventId,
    kind: 'resident',
    externalEmployeeId: registration,
    accessPointId,
    local: null,
    linkStatus: 'pending',
    collaboratorId: null,
    ...extra,
  });
  const points = pointsByP2pCode(POINT_RECORDS);
  const changes = linkEvents(
    [
      event('resident-1', ' 9001 ', 'fx-9002'),
      event('resident-2', '9003', 'fx-9001'),
      event('resident-3', '9003', 'fx-9003'),
      event('resident-4', '9003', 'fx-9002'), // ponto sem cadastro e sem local: não desempata
      event('resident-5', '9003', null, { local: 'Ceagesp' }), // o local do evento também desempata
      event('invite-6', null, 'fx-9001', { kind: 'invite' }),
      event('resident-7', null, 'fx-9001'),
      event('resident-8', '9009', 'fx-9001'), // desligado
      event('resident-9', '9001', 'fx-9001', { linkStatus: 'linked', collaboratorId: 'p-1' }), // já ligado: não muda
    ],
    { people: PEOPLE, points },
  );
  assert.deepEqual(
    changes.map((item) => [item.eventId, item.linkStatus, item.collaboratorId]),
    [
      ['resident-1', 'linked', 'p-1'],
      ['resident-2', 'linked', 'p-3a'],
      ['resident-3', 'linked', 'p-3b'],
      ['resident-4', 'ambiguous', null],
      ['resident-5', 'linked', 'p-3b'],
      ['invite-6', 'not-found', null],
      ['resident-7', 'not-found', null],
      ['resident-8', 'not-found', null],
    ],
  );
});

function simulatedSource(extra = {}) {
  const token = `chave-ficticia-${randomBytes(12).toString('base64url')}`;
  const simulator = createSimulatedP2pTransport({ token, ...extra });
  const source = createP2pApiSource({
    baseUrl: 'https://p2p.invalid/v1',
    token,
    unitId: SIMULATED_UNIT,
    transport: simulator.transport,
    kind: 'simulador',
    minIntervalMs: 0,
  });
  return { simulator, source };
}

function syncWith({
  sourceKind = 'simulador',
  ready = true,
  grants = ['p2p-reading:view', 'p2p-reading:create'],
  store = createMemoryP2pStore(),
} = {}) {
  const { simulator, source } = simulatedSource();
  const service = createP2pSyncService({
    source,
    sourceKind,
    store,
    collaborators: { list: async () => PEOPLE },
    hrRecords: { list: async () => POINT_RECORDS },
    lgpdReadiness: async () => ({ ready, missing: ready ? [] : ['base legal confirmada de "Eventos de acesso (P2P)"'] }),
    authorizer: authorizerWith(...grants),
    initialDays: 7,
    clock: () => new Date('2026-11-17T12:00:00-03:00'),
  });
  return { service, simulator, store };
}

test('PR-TC-002 leitura do simulador: grava os eventos da janela e liga ao cadastro; a releitura não repete; o registro guarda quantidades sem dado pessoal', async () => {
  const { service, store } = syncWith();
  const first = await service.run(IDENTITY);
  assert.equal(first.status, 'ok');
  assert.ok(first.counts.inserted > 0);
  const byId = new Map((await store.listEvents()).map((item) => [item.eventId, item]));
  assert.deepEqual(
    ['resident-1001', 'resident-1004', 'resident-1005', 'resident-1006', 'invite-2001'].map((id) => [
      byId.get(id).linkStatus,
      byId.get(id).collaboratorId,
    ]),
    [
      ['linked', 'p-1'],
      ['linked', 'p-3a'], // 9003 na catraca fx-9001, cadastrada como Anhanguera
      ['linked', 'p-3b'], // 9003 na portaria fx-9003, cadastrada como Ceagesp
      ['not-found', null], // 9004 não está no cadastro
      ['not-found', null], // visitante
    ],
  );
  assert.equal(byId.has('resident-1011'), false); // fora da janela (18/11)
  assert.equal(
    (await store.listEvents()).some((item) => 'plate' in item || 'vehicle' in item),
    false,
  );

  const second = await service.run(IDENTITY);
  assert.deepEqual([second.status, second.counts.inserted], ['ok', 0]);
  const status = await service.status(IDENTITY);
  assert.deepEqual(
    [status.configured, status.source, status.lgpd.required, status.canRun, status.runs.length],
    [true, 'simulador', false, true, 2],
  );
  assert.equal(status.links.linked, (await store.listEvents()).filter((item) => item.linkStatus === 'linked').length);
  assert.ok(JSON.stringify(status.runs).includes('9001') === false); // registro sem matrícula
});

test('PR-TC-003 dado real (AK-6): sem o tratamento P2P confirmado no registro LGPD, nem o "Ler agora" nem a agendada chamam a API; sem permissão, 403', async () => {
  const { service, simulator } = syncWith({ sourceKind: 'api', ready: false });
  await assert.rejects(service.run(IDENTITY), (error) => error instanceof ValidationError && error.code === 'p2p-lgpd-pending');
  assert.equal(await service.runScheduled(), null);
  assert.equal(simulator.calls().length, 0);
  const status = await service.status(IDENTITY);
  assert.deepEqual([status.lgpd.required, status.lgpd.ready, status.canRun], [true, false, false]);

  const denied = syncWith({ grants: ['p2p-reading:view'] }).service;
  await assert.rejects(denied.run(IDENTITY), AccessDeniedError);
  const off = createP2pSyncService({
    source: null,
    sourceKind: null,
    store: createMemoryP2pStore(),
    collaborators: { list: async () => [] },
    hrRecords: { list: async () => [] },
    lgpdReadiness: async () => ({ ready: true, missing: [] }),
    authorizer: authorizerWith('p2p-reading:create'),
  });
  await assert.rejects(off.run(IDENTITY), (error) => error.code === 'p2p-off');
  assert.equal(await off.runScheduled(), null);

  const item = LGPD_TREATMENTS.find((treatment) => treatment.key === 'access-events');
  assert.deepEqual(item.onlyForOrigins, ['p2p-api']);
  assert.match(item.data, /Nunca imagem facial, modelo ou vetor biométrico/);
});

const ev = (eventId, occurredAt, extra = {}) => ({
  eventId,
  kind: 'resident',
  occurredAt,
  p2pPersonId: null,
  externalEmployeeId: null,
  local: null,
  accessPointId: 'fx-9001',
  direction: 'entry',
  result: 'granted',
  collaboratorId: null,
  ...extra,
});

test('PR-TC-004 presentes agora: última passagem do dia é entrada; sentido desconhecido usa o do ponto; negado não conta; visitante e sem ligação aparecem sem nome; site × posto', () => {
  const people = new Map(PEOPLE.map((item) => [item.id, item]));
  const points = pointsByP2pCode(POINT_RECORDS);
  const p2pPoints = new Map([
    ['fx-9002', { accessPointId: 'fx-9002', name: 'CATRACA FICTICIA A SAIDA', direction: 'exit' }],
    ['fx-9003', { accessPointId: 'fx-9003', name: 'PORTARIA FICTICIA B', direction: 'unknown' }],
  ]);
  const events = [
    ev('resident-1', '2026-12-09T10:40:00.000Z', { collaboratorId: 'p-1', externalEmployeeId: '9001' }), // 07:40 entra
    ev('resident-2', '2026-12-09T15:00:00.000Z', { collaboratorId: 'p-1', accessPointId: 'fx-9002', direction: 'unknown' }), // sai (ponto)
    ev('resident-3', '2026-12-09T11:00:00.000Z', { collaboratorId: 'p-2', externalEmployeeId: '9002' }),
    ev('resident-4', '2026-12-09T16:00:00.000Z', { collaboratorId: 'p-2', accessPointId: 'fx-9003' }), // entra no posto
    ev('resident-5', '2026-12-09T11:30:00.000Z', { collaboratorId: 'p-3a', result: 'denied' }),
    ev('invite-6', '2026-12-09T12:15:00.000Z', { kind: 'invite', p2pPersonId: 'invite-301' }),
    ev('resident-7', '2026-12-09T11:05:00.000Z', { externalEmployeeId: '0000000' }),
    ev('resident-8', '2026-12-09T12:00:00.000Z', { collaboratorId: 'p-3b', accessPointId: 'fx-9003', direction: 'unknown' }), // desconhecido
  ];
  const now = new Date('2026-12-09T17:00:00.000Z');
  const rows = presentNow(events, { now, people, points, p2pPoints, hoursWithoutExit: null });
  const byId = new Map(rows.map((row) => [row.id, row]));
  assert.deepEqual([...byId.keys()].sort(), ['c:p-2', 'm:0000000', 'v:invite-301']);
  assert.deepEqual(
    [byId.get('c:p-2').level, byId.get('c:p-2').unit, byId.get('c:p-2').since, byId.get('c:p-2').regime],
    ['No posto', 'Ceagesp', '13:00', 'CLT'],
  );
  assert.deepEqual(
    [byId.get('v:invite-301').person, byId.get('v:invite-301').registration, byId.get('v:invite-301').kind],
    ['Visitante', null, PRESENCE_KIND.visitor],
  );
  assert.deepEqual([byId.get('m:0000000').kind, byId.get('m:0000000').registration], [PRESENCE_KIND.unlinked, '0000000']);
  assert.ok(rows.every((row) => row.state === PRESENCE_STATE.present)); // sem a regra (ON3-3), ninguém vira "entrada sem saída"

  const withRule = presentNow(events, { now, people, points, p2pPoints, hoursWithoutExit: 4 });
  assert.deepEqual(
    withRule
      .filter((row) => row.state === PRESENCE_STATE.noExit)
      .map((row) => row.id)
      .sort(),
    ['m:0000000', 'v:invite-301'], // entraram há mais de 4 h; p-2 entrou há 1 h
  );
});

test('PR-TC-005 presença × ponto do dia: confere; horário diferente só com a tolerância; passagem sem marcação; marcação sem passagem; sem arquivo', () => {
  const day = (times, covered = true) => ({ punches: times.map((time) => ({ time })), covered });
  const p2p = (entries, exits = []) => ({ entries, exits });
  assert.deepEqual(checkDay(p2p(['07:40'], ['17:05']), day(['08:10', '12:00', '13:00', '17:00']), null), {
    firstEntry: '07:40',
    lastExit: '17:05',
    firstPunch: '08:10',
    lastPunch: '17:00',
    difference: 30,
    situation: CHECK_SITUATION.ok,
  });
  assert.equal(checkDay(p2p(['07:40']), day(['08:10']), 15).situation, CHECK_SITUATION.time);
  assert.equal(checkDay(p2p(['07:40']), day(['07:50']), 15).situation, CHECK_SITUATION.ok);
  assert.equal(checkDay(p2p(['07:40']), day([]), null).situation, CHECK_SITUATION.noPunch);
  assert.equal(checkDay(p2p(['07:40']), day([], false), null).situation, CHECK_SITUATION.noFile);
  assert.equal(checkDay(p2p([]), day(['08:00', '17:00']), null).situation, CHECK_SITUATION.noPassage);
  // ponto (Bruno, 11/12): dispensado de registro de ponto aparece como "Dispensado", nunca "Passagem sem marcação"
  assert.equal(checkDay(p2p(['07:40']), day([]), null, { exempt: true }).situation, CHECK_SITUATION.exempt);
  assert.equal(checkDay(p2p(['07:40']), day([], false), null, { exempt: true }).situation, 'Dispensado');
  assert.equal(checkDay(p2p(['07:40']), day(['09:30']), 15, { exempt: true }).situation, 'Dispensado');
});

test('PR-TC-006 presença × ponto: só CLT; a equipe vê só a hierarquia abaixo; sem permissão, 403; presentes agora exige a própria permissão', async () => {
  const store = createMemoryP2pStore();
  await store.insertEvents(
    [
      { ...ev('resident-1', '2026-12-08T10:40:00.000Z'), externalEmployeeId: '9001' },
      { ...ev('resident-2', '2026-12-08T10:45:00.000Z'), externalEmployeeId: '9002' },
      { ...ev('resident-3', '2026-12-08T10:50:00.000Z'), externalEmployeeId: '9010' },
    ].map(({ collaboratorId: _linked, ...item }) => ({ ...item, unitId: SIMULATED_UNIT, passage: 'pedestrian' })),
    { readRunId: 'run-1', receivedAt: '2026-12-08T12:00:00.000Z' },
  );
  await store.setLinks([
    { eventId: 'resident-1', collaboratorId: 'p-1', linkStatus: 'linked' },
    { eventId: 'resident-2', collaboratorId: 'p-2', linkStatus: 'linked' },
    { eventId: 'resident-3', collaboratorId: 'p-pj', linkStatus: 'linked' },
  ]);
  const people = [...PEOPLE, person('p-pj', '9010', { employmentType: 'PJ (teste)' }), person('p-x', '9011', { costCenter: 'FIC.X' })];
  const service = (grants) =>
    createPresenceService({
      p2pStore: store,
      reader: {
        async timelinesFor(list, from, to) {
          const days = (id) =>
            id === 'p-2'
              ? [{ date: '2026-12-08', punches: [{ time: '07:46' }], covered: true }]
              : [{ date: '2026-12-08', punches: [], covered: true }];
          assert.ok(from <= to);
          return { ctx: {}, timelines: new Map(list.map((item) => [item.id, days(item.id)])) };
        },
      },
      collaborators: { list: async () => people },
      hrRecords: { list: async () => POINT_RECORDS },
      managers: async () => [{ costCenter: 'FIC.X', userId: 'u-1' }],
      users: async () => [],
      parameterValue: async () => null,
      authorizer: authorizerWith(...grants),
      clock: () => new Date('2026-12-09T12:00:00-03:00'),
    });

  const all = await service(['presence-check:view']).check(IDENTITY, new URLSearchParams(), {});
  assert.deepEqual([all.from, all.to], ['2026-12-02', '2026-12-08']);
  assert.deepEqual(
    all.rows.map((row) => [row.colaborador, row.situacao]),
    [
      ['Pessoa fictícia p-1', 'sem-marcacao'],
      ['Pessoa fictícia p-2', 'confere'],
    ],
  ); // a PJ fica de fora; p-x não tem passagem nem marcação
  assert.equal(all.regras.tolerancia, null);
  assert.equal(all.canExport, false);

  const team = await service(['presence-check-team:view']).check(IDENTITY, new URLSearchParams(), {});
  assert.deepEqual(team.rows, []); // a hierarquia de u-1 é só FIC.X
  await assert.rejects(service([]).check(IDENTITY, new URLSearchParams(), {}), AccessDeniedError);
  await assert.rejects(service(['presence-check:view']).now(IDENTITY, new URLSearchParams()), AccessDeniedError);
  await assert.rejects(
    service(['presence-check:view']).check(IDENTITY, new URLSearchParams(), { from: '2026-12-09', to: '2026-12-01' }),
    ValidationError,
  );
});

test('PR-TC-007 dia fictício do simulador (só desenvolvimento): hoje e ontem, até agora, com as matrículas do cadastro; desligado fica de fora; ids válidos', () => {
  const now = new Date('2026-12-09T10:00:00-03:00');
  const list = fictitiousDayEvents(PEOPLE, now);
  assert.ok(list.every((item) => Date.parse(item.occurred_at) <= now.getTime()));
  assert.ok(list.every((item) => /^(resident|invite)-[0-9A-Za-z_-]{1,50}$/.test(item.event_id)));
  assert.equal(
    list.some((item) => item.person.external_employee_id === '9009'),
    false,
  );
  assert.ok(list.some((item) => item.occurred_at.startsWith('2026-12-08')));
  assert.ok(list.some((item) => item.event_id.startsWith('invite-')));
  assert.deepEqual(fictitiousDayEvents(PEOPLE, now), list); // mesma lista a cada chamada (cursor)
});

test('PR-TC-008 O3-4 (AK-5) ligação à mão: pendências por matrícula e local; só a ambígua e só a um colaborador com a matrícula; vira pedido; outra pessoa do RH aprova; vale para as próximas passagens do local', async () => {
  const env = await createApprovalWorld();
  const p2pStore = env.world.track(createMemoryP2pStore());
  const hrRecords = env.world.track(createMemoryHrRecordStore());
  const people = [person('p-a', '9003'), person('p-b', '9003'), person('p-c', '9005')];
  const raw = (eventId, registration, occurredAt, extra = {}) => ({
    ...ev(eventId, occurredAt, { externalEmployeeId: registration, local: 'LOCAL-FICT-A', ...extra }),
    unitId: SIMULATED_UNIT,
    passage: 'pedestrian',
  });
  await p2pStore.insertEvents(
    [
      raw('resident-1', '9003', '2026-12-09T10:40:00.000Z'),
      raw('resident-2', '9003', '2026-12-09T20:00:00.000Z', { direction: 'exit' }),
      raw('resident-3', '9004', '2026-12-09T10:41:00.000Z'),
      raw('invite-4', null, '2026-12-09T10:42:00.000Z', { kind: 'invite' }),
    ],
    { readRunId: 'run-1', receivedAt: '2026-12-09T21:00:00.000Z' },
  );
  const automatic = linkEvents(await p2pStore.listEvents({ unlinkedOnly: true }), { people, points: new Map() });
  await p2pStore.setLinks(automatic);
  const service = createP2pLinkService({
    p2pStore,
    collaborators: { list: async () => people },
    hrRecords,
    pendingRequests: () => env.approvals.pendingOfModule(P2P_LINKS_MODULE),
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    transaction: env.world.transaction,
  });
  env.approvals.registerExecutor(P2P_LINKS_MODULE, p2pLinkExecutor(service));
  const grant = (profile, module, action) => env.world.store.addGrant({ profileId: env.world.profileIds.get(profile), module, action });
  for (const action of ['view', 'edit']) await grant('RH', P2P_LINKS_MODULE, action);

  const pending = await service.pending(env.as('rh'), new URLSearchParams());
  assert.deepEqual(
    pending.rows.map((row) => [row.matricula, row.local, row.situacao, row.passagens, row.candidatos]),
    [
      ['9003', 'LOCAL-FICT-A', 'ambigua', 2, 2],
      ['9004', 'LOCAL-FICT-A', 'nao-encontrada', 1, 0],
    ],
  );
  await assert.rejects(
    service.link(env.as('rh'), { matricula: '9004', local: 'LOCAL-FICT-A', colaborador: 'p-c' }, 'c-1'),
    (error) => error.code === 'not-ambiguous',
  );
  await assert.rejects(
    service.link(env.as('rh'), { matricula: '9003', local: 'LOCAL-FICT-A', colaborador: 'p-c' }, 'c-2'),
    (error) => error.code === 'invalid-collaborator',
  );
  const candidates = await service.candidates(env.as('rh'), { matricula: '9003', local: 'local-fict-a' });
  assert.deepEqual(candidates.candidates.map((item) => item.id).sort(), ['p-a', 'p-b']);

  let requestId = null;
  try {
    await service.link(env.as('rh'), { matricula: '9003', local: 'LOCAL-FICT-A', colaborador: 'p-b' }, 'c-3');
  } catch (error) {
    if (!(error instanceof PendingApprovalError)) throw error;
    requestId = error.details.requestId;
  }

  assert.ok(requestId);
  assert.equal((await service.pending(env.as('rh'), new URLSearchParams())).rows[0].fila, 'Na fila');
  assert.equal((await p2pStore.listEvents()).find((item) => item.eventId === 'resident-1').linkStatus, 'ambiguous'); // nada antes da aprovação
  const decide = async (key) => {
    const { version } = await env.approvalStore.get(requestId);
    return env.approvals.decide(env.as(key), requestId, { decision: 'approve', reason: null, expectedVersion: version }, `corr-${key}`);
  };
  await assert.rejects(decide('rh')); // D51: quem pediu não aprova
  await decide('rh2');
  const linked = (await p2pStore.listEvents()).filter((item) => item.externalEmployeeId === '9003');
  assert.deepEqual(
    linked.map((item) => [item.linkStatus, item.collaboratorId]),
    [
      ['linked', 'p-b'],
      ['linked', 'p-b'],
    ],
  );
  const manual = manualLinksOf(await hrRecords.list(P2P_MANUAL_LINK_REGISTER));
  const next = linkEvents([{ ...raw('resident-9', '9003', '2026-12-10T10:40:00.000Z'), linkStatus: 'pending', collaboratorId: null }], {
    people,
    points: new Map(),
    manual,
  });
  assert.deepEqual(next, [{ eventId: 'resident-9', collaboratorId: 'p-b', linkStatus: 'linked' }]); // próximas passagens do local
  const elsewhere = linkEvents(
    [{ ...raw('resident-10', '9003', '2026-12-10T10:40:00.000Z', { local: 'LOCAL-FICT-B' }), linkStatus: 'pending' }],
    {
      people,
      points: new Map(),
      manual,
    },
  );
  assert.equal(elsewhere[0].linkStatus, 'ambiguous'); // outro local: continua ambígua
  await assert.rejects(service.pending(env.as('gestor'), new URLSearchParams()), AccessDeniedError);
});

test('PR-TC-009 CSV de presentes agora: só com a permissão própria de exportar (RH, DP, Diretoria e Segurança; Tadeu 10/12); a auditoria guarda quem e quando, só a lista e a quantidade', async () => {
  const store = createMemoryP2pStore();
  await store.insertEvents(
    [{ ...ev('resident-1', '2026-12-09T10:40:00.000Z'), externalEmployeeId: '9001', unitId: SIMULATED_UNIT, passage: 'pedestrian' }],
    { readRunId: 'run-1', receivedAt: '2026-12-09T12:00:00.000Z' },
  );
  await store.setLinks([{ eventId: 'resident-1', collaboratorId: 'p-1', linkStatus: 'linked' }]);
  const auditStore = createMemoryAuditStore();
  const audit = createAuditTrail({ store: auditStore, clock: () => new Date('2026-12-09T12:00:00.000Z') });
  const service = (grants) =>
    createPresenceService({
      p2pStore: store,
      reader: { timelinesFor: async () => ({ ctx: {}, timelines: new Map() }) },
      collaborators: { list: async () => PEOPLE },
      hrRecords: { list: async () => [] },
      managers: async () => [],
      users: async () => [],
      parameterValue: async () => null,
      authorizer: authorizerWith(...grants),
      audit,
      clock: () => new Date('2026-12-09T12:00:00.000Z'),
    });

  // Tadeu, 10/12 (ON3-4): exportam RH, DP, Tadeu e AAV (grupo Gestão de pessoas, Bruno 14/12) e Segurança; o grupo Segurança
  // só tem essa lista
  assert.deepEqual(
    INITIAL_GRANTS.filter((grant) => grant.module.startsWith('presence') || grant.module.startsWith('p2p')).map(
      (grant) => `${grant.profile}:${grant.module}:${grant.action}`,
    ),
    ['RH', 'DP', 'GESTAO_PESSOAS', 'SEGURANCA'].flatMap((profile) => [`${profile}:presence-now:view`, `${profile}:presence-now:export`]),
  );
  assert.deepEqual(
    INITIAL_GRANTS.filter((grant) => grant.profile === 'SEGURANCA').map((grant) => `${grant.module}:${grant.action}`),
    ['presence-now:view', 'presence-now:export'],
  );

  const viewer = await service(['presence-now:view']).now(IDENTITY, new URLSearchParams());
  assert.equal(viewer.canExport, false);
  await assert.rejects(service(['presence-now:view']).exportNow(IDENTITY, new URLSearchParams(), 'corr-1'), AccessDeniedError);
  await assert.rejects(service(['presence-check:export']).exportNow(IDENTITY, new URLSearchParams(), 'corr-1'), AccessDeniedError);
  assert.deepEqual(await auditStore.list(), []); // recusa não gera arquivo nem registro

  const exported = await service(['presence-now:view', 'presence-now:export']).exportNow(IDENTITY, new URLSearchParams(), 'corr-2');
  assert.equal(exported.total, 1);
  const entries = await auditStore.list();
  assert.equal(entries.length, 1);
  const [entry] = entries;
  assert.deepEqual(
    [entry.actorUserId, entry.operation, entry.entityType, entry.entityId, entry.correlationId],
    ['u-1', 'export', 'presence-export', 'presentes-agora', 'corr-2'],
  );
  assert.ok(entry.occurredAt ?? entry.at); // quando
  assert.deepEqual(entry.after, { lista: 'presentes-agora', linhas: 1 });
  assert.ok(!JSON.stringify(entry).includes('Pessoa fictícia')); // nunca as linhas exportadas

  // sem correlation ID não há registro, e sem registro não há arquivo
  await assert.rejects(service(['presence-now:export']).exportNow(IDENTITY, new URLSearchParams()), TypeError);
});
