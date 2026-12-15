// Onda 2 / B5 — Linha do tempo do ponto (marcações + ausências + feriados), faltas no D+1, atrasos, marcações ímpares e
// justificativas na Central (DP). Só arquivo FICTÍCIO (P-151). P-150 (Bruno, 10/12): a jornada (04) e as faltas (07) vêm do
// AEJ; só a tolerância de atraso é parâmetro (5 min por marcação, 10 por dia).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { payrollFields } from '../../helpers/collaborator-fixtures.js';
import { sequentialIds } from '../../helpers/synthetic.js';
import { FICT_CNPJ, FICT_CPFS, buildAej } from '../../helpers/punch-files.js';
import { collaboratorKey } from '../../../src/server/core/collaborators/collaborator.js';
import { NotFoundError, PendingApprovalError, ValidationError } from '../../../src/server/core/shared/errors.js';
import { createMemoryAbsenceStore } from '../../../src/server/adapters/memory/memory-absence-store.js';
import { createMemoryHrRecordStore } from '../../../src/server/adapters/memory/memory-hr-record-store.js';
import { createMemoryHolidayBridgeStore } from '../../../src/server/adapters/memory/memory-holiday-bridge-store.js';
import { createMemoryTimePunchStore } from '../../../src/server/adapters/memory/memory-time-punch-store.js';
import { PUNCH_MODULE, createPunchImportService, punchImportExecutor } from '../../../src/server/core/time-clock/punch-import.js';
import {
  OCCURRENCE,
  TIME_RECORDS_MODULE,
  createTimeRecordService,
  timeJustificationExecutor,
} from '../../../src/server/core/time-clock/time-record-service.js';
import { buildTimeline, checkPeriod, localDateTime, punchPolicy } from '../../../src/server/core/time-clock/timeline.js';

const [CPF_A, CPF_B] = FICT_CPFS;
const COMPANIES = [{ code: '91', cnpjRoot: FICT_CNPJ.slice(0, 8), employerCpf: null, establishmentType: 'cnpj', establishment: FICT_CNPJ }];
const CENTERS = [
  { code: 'FIC.01.001', status: 'ATIVO', companyCode: '91', branchCode: '01', locationCode: 'L1' },
  { code: 'FIC.02.001', status: 'ATIVO', companyCode: '91', branchCode: '02', locationCode: 'L2' },
];
const PEOPLE = [
  { id: 'c1', ...payrollFields(1, { cpf: CPF_A, companyCode: '91', costCenter: 'FIC.01.001' }), status: 'active', version: 1 },
  { id: 'c2', ...payrollFields(2, { cpf: CPF_B, companyCode: '91', costCenter: 'FIC.02.001' }), status: 'active', version: 1 },
];
// Março de 2027: 08 é segunda-feira. 10 = feriado fictício da empresa 91; 12 = ausência aprovada de c1; 13 = sábado.
// AEJ fictício: horário H1 (08:00–12:00 e 13:00–17:00) na 1ª entrada de cada dia; faltas pelo registro 07 (código 2).
const PUNCHES = [
  ['1', '2027-03-08T07:58:00-0300', 'E', 1, 'H1'],
  ['1', '2027-03-08T12:01:00-0300', 'S', 1],
  ['1', '2027-03-08T13:00:00-0300', 'E', 2],
  ['1', '2027-03-08T17:00:00-0300', 'S', 2],
  ['1', '2027-03-09T08:20:00-0300', 'E', 1, 'H1'], // atraso (20 min > 5 por marcação) e marcações ímpares (3)
  ['1', '2027-03-09T12:00:00-0300', 'S', 1],
  ['1', '2027-03-09T13:00:00-0300', 'E', 2],
  ['1', '2027-03-15T08:05:00-0300', 'E', 1, 'H1'], // no limite da tolerância: não é atraso
  ['1', '2027-03-15T17:00:00-0300', 'S', 1],
  ['2', '2027-03-15T08:00:00-0300', 'E', 1, 'H1'],
  ['2', '2027-03-15T17:00:00-0300', 'S', 1],
].map(([bond, at, kind, seq, schedule = '']) => ({ bond, at, kind, seq, schedule }));
// 07: c1 falta em 11 e 12 (12 tem ausência aprovada: não vira ocorrência) e DSR em 14; c2 falta em 08 a 12 (10 é feriado)
const AEJ_ABSENCES = [
  { bond: '1', code: '2', date: '2027-03-11' },
  { bond: '1', code: '2', date: '2027-03-12' },
  { bond: '1', code: '1', date: '2027-03-14' },
  ...['08', '09', '10', '11', '12'].map((day) => ({ bond: '2', code: '2', date: `2027-03-${day}` })),
];
const ON = { lateToleranceMinutes: 5, dailyToleranceMinutes: 10 };

async function setup({ policy = {}, validator = undefined } = {}) {
  const env = await createApprovalWorld();
  for (const person of PEOPLE) await env.collaboratorStore.insert(person, collaboratorKey(person));
  await env.managerStore.save({ costCenter: 'FIC.01.001', userId: 'u-gestor', version: 1 }, 0);
  const hrStore = env.world.track(createMemoryHrRecordStore());
  const record = (id, register, name, data, active = true) =>
    hrStore.save({ id, register, name, uniqueKey: name.toLowerCase(), data, active, version: 1 }, 0);
  await record('h1', 'holidays', 'Feriado fictício', { date: '2027-03-10', scopeLevel: 'empresa', scopeCode: '91' });
  await record('t1', 'absence-types', 'Folga fictícia', { description: '', countMode: 'corridos', firstApprover: 'rh' });
  await record('m1', 'justification-reasons', 'Motivo fictício', {});
  await record('m2', 'justification-reasons', 'Motivo fictício inativo', {}, false);
  const absenceStore = env.world.track(createMemoryAbsenceStore());
  await absenceStore.insertAbsence({
    id: 'a1',
    collaboratorId: 'c1',
    typeId: 't1',
    from: '2027-03-12',
    to: '2027-03-12',
    days: 1,
    status: 'approved',
    usesBalance: false,
    attachmentId: null,
    requestId: null,
    requestedBy: 'u-rh',
    approvedAt: '2027-03-01T12:00:00.000Z',
  });
  const store = env.world.track(createMemoryTimePunchStore());
  const deps = { authorizer: env.world.authorizer, gate: env.gate, audit: env.world.audit, transaction: env.world.transaction };
  const clock = () => new Date('2027-04-02T12:00:00.000Z');
  const imports = createPunchImportService({
    ...deps,
    store,
    companies: async () => COMPANIES,
    collaborators: () => env.collaboratorStore.list(),
    clock,
    newId: sequentialIds('arquivo'),
  });
  const current = { ...policy };
  const service = createTimeRecordService({
    ...deps,
    store,
    absenceStore,
    hrRecords: hrStore,
    collaborators: env.collaboratorStore,
    costCenters: async () => CENTERS,
    bridge: env.world.track(createMemoryHolidayBridgeStore()),
    teamCostCenters: async (userId) =>
      (await env.managerStore.list()).filter((entry) => entry.userId === userId).map((entry) => entry.costCenter),
    pendingRequests: () => env.approvals.pendingOfModule(TIME_RECORDS_MODULE),
    policy: async () => punchPolicy(current),
    clock,
    newId: sequentialIds('justificativa'),
    ...(validator ? { validator } : {}),
  });
  env.approvals.registerExecutor(PUNCH_MODULE, punchImportExecutor(imports));
  env.approvals.registerExecutor(TIME_RECORDS_MODULE, timeJustificationExecutor(service));
  const grant = (profile, module, action) => env.world.store.addGrant({ profileId: env.world.profileIds.get(profile), module, action });
  await grant('RH', PUNCH_MODULE, 'create');
  for (const action of ['view', 'create']) {
    await grant('RH', 'time-records', action);
    await grant('GESTOR', 'time-records-team', action);
  }

  await grant('DP', 'time-records', 'view');
  const fileId = await submitted(() =>
    imports.submit(
      env.as('rh'),
      {
        content: buildAej({
          bonds: [
            { id: '1', cpf: CPF_A },
            { id: '2', cpf: CPF_B },
          ],
          punches: PUNCHES,
          absences: AEJ_ABSENCES,
        }),
        origin: 'synthetic',
      },
      'c-arquivo',
    ),
  );
  await decide(env, 'dp', fileId);
  return { env, service, store, current };
}

async function submitted(work) {
  try {
    await work();
  } catch (error) {
    if (error instanceof PendingApprovalError) return error.details.requestId;
    throw error;
  }

  throw new Error('Esperava o envio para aprovação.');
}

const decide = async (env, key, id, decision = 'approve', reason = null) => {
  const { version } = await env.approvalStore.get(id);
  return env.approvals.decide(env.as(key), id, { decision, reason, expectedVersion: version }, `corr-${key}`);
};

const kinds = (day) => day.occurrences.map((item) => item.kind);

test('PTO-TC-001 horário de Brasília: o instante do arquivo (-03:00) vira o dia e a hora locais', () => {
  assert.deepEqual(localDateTime('2027-03-09T02:30:00.000Z'), { date: '2027-03-08', time: '23:30' });
  assert.deepEqual(localDateTime('2027-03-09T11:20:00.000Z'), { date: '2027-03-09', time: '08:20' });
  assert.equal(checkPeriod('2027-03-01', '2027-05-01').ok, true);
  assert.equal(checkPeriod('2027-03-01', '2027-05-02').ok, false); // mais de 62 dias
  assert.equal(checkPeriod('2027-03-10', '2027-03-09').ok, false);
  assert.equal(checkPeriod('2027-02-30', '2027-03-09').ok, false);
});

test('PTO-TC-002 sem a tolerância: atraso não é calculado; a falta vem do AEJ (sempre ligada); fora do formato = desligado', () => {
  const off = punchPolicy({});
  assert.equal(off.absenceRuleOn, true);
  assert.equal(off.lateRuleOn, false);
  assert.equal(punchPolicy({ lateToleranceMinutes: -1, dailyToleranceMinutes: 10 }).lateRuleOn, false);
  assert.equal(punchPolicy({ lateToleranceMinutes: 5 }).lateRuleOn, false); // sem a tolerância diária
  const days = buildTimeline({
    from: '2027-03-08',
    to: '2027-03-11',
    today: '2027-04-02',
    punches: [{ occurredAt: '2027-03-09T11:20:00.000Z', markKind: 'E' }],
    absences: [],
    holidays: new Map(),
    bridgeDays: new Map(),
    coverage: { from: '2027-03-08', to: '2027-03-11' },
    journal: new Map([['2027-03-09', { scheduleCode: 'H1', durationMinutes: 480, pairs: [{ entry: '08:00', exit: '12:00' }] }]]),
    policy: off,
  });
  // 08:20 com horário 08:00, mas sem tolerância: só "marcações ímpares"; sem nada do AEJ, nenhum dia vira falta
  assert.deepEqual(days.map(kinds), [[], [OCCURRENCE.oddPunches], [], []]);
});

test('PTO-TC-003 falta = registro 07 código 2 do AEJ, só no D+1 e sem ausência, feriado ou emenda que abona; DSR e folga não são dia de trabalho', () => {
  const absentDays = ['2027-03-08', '2027-03-09', '2027-03-10', '2027-03-11', '2027-03-12', '2027-03-15', '2027-03-16', '2027-03-17'];
  const common = {
    absences: [{ from: '2027-03-12', to: '2027-03-12', typeName: 'Folga fictícia' }],
    holidays: new Map([['2027-03-10', ['Feriado fictício']]]),
    bridgeDays: new Map([
      ['2027-03-11', { effectType: { name: 'Abona', generatesAbsence: 'Não' } }],
      ['2027-03-16', { effectType: { name: 'Gera falta', generatesAbsence: 'Sim' } }],
    ]),
    coverage: { from: '2027-03-08', to: '2027-03-17' },
    punches: [],
    journal: new Map([['2027-03-18', { scheduleCode: 'H1', durationMinutes: 480, pairs: [{ entry: '08:00', exit: '17:00' }] }]]),
    aejAbsences: new Map([...absentDays.map((date) => [date, ['2']]), ['2027-03-13', ['1']], ['2027-03-14', ['4']]]),
    policy: punchPolicy(ON),
  };
  const days = buildTimeline({ ...common, from: '2027-03-08', to: '2027-03-19', today: '2027-03-17' });
  const absent = days.filter((day) => kinds(day).includes(OCCURRENCE.absent)).map((day) => day.date);
  // 10 feriado; 11 emenda que não gera falta; 12 ausência aprovada; 16 emenda que GERA falta; 17 = hoje (só no D+1)
  assert.deepEqual(absent, ['2027-03-08', '2027-03-09', '2027-03-15', '2027-03-16']);
  const byDate = new Map(days.map((day) => [day.date, day]));
  assert.equal(byDate.get('2027-03-13').workday, false); // DSR
  assert.equal(byDate.get('2027-03-14').workday, false); // folga compensatória de feriado
  assert.equal(byDate.get('2027-03-08').workday, true); // falta apontada = dia de trabalho
  assert.equal(byDate.get('2027-03-18').workday, true); // tem horário no AEJ
  assert.equal(byDate.get('2027-03-19').workday, null); // fora do período importado e sem nada no AEJ
  assert.deepEqual(byDate.get('2027-03-13').aejAbsences, ['1']);
  assert.equal(byDate.get('2027-03-11').bridge.generatesAbsence, false);
});

test('PTO-TC-010 dispensado de registro de ponto (Bruno, 11/12): falta do AEJ e atraso não viram ocorrência; o dia diz "dispensado"', () => {
  const common = {
    from: '2027-03-08',
    to: '2027-03-09',
    today: '2027-04-02',
    punches: [
      { occurredAt: '2027-03-09T11:30:00.000Z', markKind: 'E' },
      { occurredAt: '2027-03-09T20:00:00.000Z', markKind: 'S' },
    ],
    absences: [],
    holidays: new Map(),
    bridgeDays: new Map(),
    coverage: { from: '2027-03-08', to: '2027-03-09' },
    journal: new Map([['2027-03-09', { scheduleCode: 'H1', durationMinutes: 480, pairs: [{ entry: '08:00', exit: '17:00' }] }]]),
    aejAbsences: new Map([['2027-03-08', ['2']]]),
    policy: punchPolicy(ON),
  };
  assert.deepEqual(buildTimeline(common).map(kinds), [[OCCURRENCE.absent], [OCCURRENCE.late]]);
  const exempt = buildTimeline({ ...common, exempt: true });
  assert.deepEqual(exempt.map(kinds), [[], []]);
  assert.ok(exempt.every((day) => day.exempt === true));
});

test('PTO-TC-009 atraso contra o horário do AEJ: cada entrada × o par da mesma ordem; por marcação e pela soma do dia', () => {
  const schedule = {
    scheduleCode: 'H1',
    durationMinutes: 480,
    pairs: [
      { entry: '08:00', exit: '12:00' },
      { entry: '13:00', exit: '17:00' },
    ],
  };
  const at = (time, kind) => ({ occurredAt: `2027-03-08T${time}:00-03:00`, markKind: kind });
  const lateOn = (punches, policy) =>
    kinds(
      buildTimeline({
        from: '2027-03-08',
        to: '2027-03-08',
        today: '2027-04-02',
        punches,
        absences: [],
        holidays: new Map(),
        bridgeDays: new Map(),
        coverage: null,
        journal: new Map([['2027-03-08', schedule]]),
        policy,
      })[0],
    ).includes(OCCURRENCE.late);
  const standard = punchPolicy(ON);
  const day = (first, second) => [at(first, 'E'), at('12:00', 'S'), at(second, 'E'), at('17:00', 'S')];
  assert.equal(lateOn(day('08:05', '13:05'), standard), false); // 5 + 5 = 10: no limite
  assert.equal(lateOn(day('08:06', '13:00'), standard), true); // 6 > 5 por marcação
  assert.equal(lateOn(day('08:00', '13:06'), standard), true); // a 2ª entrada também conta
  assert.equal(lateOn(day('08:04', '13:04'), punchPolicy({ lateToleranceMinutes: 5, dailyToleranceMinutes: 6 })), true); // 8 > 6
  assert.equal(lateOn(day('07:50', '12:55'), standard), false); // chegar antes não é atraso
  // sem o tipo da marcação (AFD), as posições ímpares são entradas
  assert.equal(lateOn([at('08:00'), at('12:00'), at('13:07'), at('17:00')], standard), true);
});

test('PTO-TC-004 linha do tempo pelo serviço: marcações do arquivo fictício aprovado, ausência, feriado, atraso e tolerância', async () => {
  const { env, service, current } = await setup();
  const before = await service.timeline(env.as('rh'), 'c1', '2027-03-08', '2027-03-15');
  assert.deepEqual(before.regras, { faltas: true, atrasos: false, nota: 'atrasos (sem a tolerância por marcação ou por dia)' });
  assert.deepEqual(
    before.days.find((day) => day.date === '2027-03-09').punches.map((punch) => punch.time),
    ['08:20', '12:00', '13:00'],
  );
  assert.deepEqual(kinds(before.days.find((day) => day.date === '2027-03-09')), [OCCURRENCE.oddPunches]);
  assert.deepEqual(before.days.find((day) => day.date === '2027-03-09').schedule, {
    code: 'H1',
    pairs: [
      { entry: '08:00', exit: '12:00' },
      { entry: '13:00', exit: '17:00' },
    ],
  });

  Object.assign(current, ON);
  const after = await service.timeline(env.as('rh'), 'c1', '2027-03-08', '2027-03-15');
  const byDate = new Map(after.days.map((day) => [day.date, day]));
  assert.deepEqual(kinds(byDate.get('2027-03-08')), []); // 07:58 antes da entrada
  assert.deepEqual(kinds(byDate.get('2027-03-09')), [OCCURRENCE.oddPunches, OCCURRENCE.late]);
  assert.deepEqual(byDate.get('2027-03-10').holidays, ['Feriado fictício']);
  assert.deepEqual(kinds(byDate.get('2027-03-10')), []);
  assert.deepEqual(kinds(byDate.get('2027-03-11')), [OCCURRENCE.absent]);
  assert.equal(byDate.get('2027-03-12').absence.typeName, 'Folga fictícia');
  assert.deepEqual(kinds(byDate.get('2027-03-12')), []); // falta no AEJ, mas com ausência aprovada no PeopleFlow
  assert.equal(byDate.get('2027-03-14').workday, false); // DSR no AEJ
  assert.deepEqual(kinds(byDate.get('2027-03-15')), []); // 08:05 = no limite da tolerância
  assert.equal(
    after.days.every((day) => day.occurrences.every((item) => item.situation === 'Sem justificativa')),
    true,
  );
});

test('PTO-TC-005 escopo pela identidade: o gestor vê só a equipe (fora dela = não existe); sem permissão = 403', async () => {
  const { env, service } = await setup({ policy: ON });
  const team = await service.people(env.as('gestor'));
  assert.deepEqual(
    team.map((item) => item.id),
    ['c1'],
  );
  await assert.rejects(() => service.timeline(env.as('gestor'), 'c2', '2027-03-08', '2027-03-15'), NotFoundError);
  await assert.rejects(() => service.timeline(env.as('admin'), 'c1', '2027-03-08', '2027-03-15'), /permiss/i);
  await assert.rejects(() => service.timeline(env.as('rh'), 'c1', '2027-03-01', '2027-06-01'), ValidationError);

  const rows = (await service.occurrences(env.as('gestor'), { from: '2027-03-08', to: '2027-03-15' })).rows;
  assert.equal(
    rows.every((row) => row.collaboratorId === 'c1'),
    true,
  );
});

test('PTO-TC-006 ocorrências do escopo no grid padrão: filtros por ocorrência e situação; período padrão = 31 dias até ontem', async () => {
  const { env, service } = await setup({ policy: ON });
  const all = await service.grid(env.as('rh'), new URLSearchParams(), { from: '2027-03-08', to: '2027-03-15' });
  // c1: 09 (ímpares + atraso), 11 (falta); c2: 08, 09, 11, 12 (faltas; 10 é feriado)
  assert.equal(all.total, 7);
  assert.equal(all.rows[0].data >= all.rows.at(-1).data, true); // mais recente primeiro
  const absent = await service.grid(env.as('rh'), new URLSearchParams('filtro.ocorrencia=falta'), {
    from: '2027-03-08',
    to: '2027-03-15',
  });
  assert.equal(absent.total, 5);
  assert.equal(
    absent.rows.every((row) => row.situacao === 'aberta'),
    true,
  );
  await assert.rejects(() => service.grid(env.as('rh'), new URLSearchParams('filtro.cpf=1'), {}), ValidationError);

  const standard = await service.occurrences(env.as('rh'));
  assert.deepEqual([standard.from, standard.to], ['2027-03-02', '2027-04-01']);
});

test('PTO-TC-007 justificativa: motivo ativo do cadastro, só para ocorrência que existe; vai à Central (DP); quem pede não aprova', async () => {
  const { env, service } = await setup({ policy: ON });
  const input = { collaboratorId: 'c1', date: '2027-03-09', kind: OCCURRENCE.late, reasonId: 'm1' };
  assert.deepEqual(
    (await service.reasons(env.as('gestor'))).map((item) => item.name),
    ['Motivo fictício'],
  );
  await assert.rejects(() => service.justify(env.as('gestor'), { ...input, reasonId: 'm2' }, 'c'), { code: 'invalid-reason' });
  await assert.rejects(() => service.justify(env.as('gestor'), { ...input, date: '2027-03-08' }, 'c'), {
    code: 'occurrence-not-found',
  });
  await assert.rejects(
    () => service.justify(env.as('gestor'), { ...input, collaboratorId: 'c2', kind: OCCURRENCE.absent }, 'c'),
    NotFoundError,
  );

  const requestId = await submitted(() => service.justify(env.as('gestor'), input, 'c-just'));
  const queued = await service.timeline(env.as('rh'), 'c1', '2027-03-09', '2027-03-09');
  assert.deepEqual(
    queued.days[0].occurrences.map((item) => item.situation),
    ['Sem justificativa', 'Justificativa na fila'],
  );
  const { request } = await env.approvals.get(env.as('dp'), requestId);
  assert.equal(request.after.motivo, 'Motivo fictício');
  assert.equal(request.after.marcacoes, '08:20, 12:00, 13:00');
  assert.equal(JSON.stringify(request).includes(CPF_A), false); // o CPF nunca vai para o pedido

  await decide(env, 'dp', requestId);
  const done = await service.timeline(env.as('rh'), 'c1', '2027-03-09', '2027-03-09');
  assert.deepEqual(
    done.days[0].occurrences.map((item) => item.situation),
    ['Sem justificativa', 'Justificada'],
  );
  await assert.rejects(() => service.justify(env.as('rh'), input, 'c'), { code: 'already-justified' });
  const justified = await service.grid(env.as('rh'), new URLSearchParams('filtro.situacao=justificada'), {
    from: '2027-03-08',
    to: '2027-03-15',
  });
  assert.equal(justified.total, 1);
});

test('PTO-TC-008 a ocorrência é conferida de novo na aprovação: se a regra mudou e ela sumiu, o pedido não grava', async () => {
  const { env, service, current } = await setup({ policy: ON });
  const requestId = await submitted(() =>
    service.justify(env.as('rh'), { collaboratorId: 'c1', date: '2027-03-09', kind: OCCURRENCE.late, reasonId: 'm1' }, 'c'),
  );
  Object.assign(current, { lateToleranceMinutes: 30, dailyToleranceMinutes: 30 }); // a tolerância mudou: 20 min já não é atraso
  await assert.rejects(() => decide(env, 'dp', requestId), { code: 'occurrence-not-found' });
});

test('PTO-TC-011 AM-12 (desligada por padrão): com o validador "hr" (PF_PONTO_JUSTIFICATIVA_RH=sim), a justificativa vai ao RH e o DP não aprova', async () => {
  const input = { collaboratorId: 'c1', date: '2027-03-09', kind: OCCURRENCE.late, reasonId: 'm1' };
  const standard = await setup({ policy: ON });
  assert.equal(standard.service.validatorLabel, 'DP');
  const dpId = await submitted(() => standard.service.justify(standard.env.as('gestor'), input, 'c-dp'));
  assert.deepEqual(
    (await standard.env.approvals.get(standard.env.as('dp'), dpId)).request.steps.map((step) => step.kind),
    ['dp'],
  );

  const { env, service } = await setup({ policy: ON, validator: 'hr' });
  assert.equal(service.validatorLabel, 'RH');
  const requestId = await submitted(() => service.justify(env.as('gestor'), input, 'c-rh'));
  assert.deepEqual(
    (await env.approvals.get(env.as('rh'), requestId)).request.steps.map((step) => step.kind),
    ['hr'],
  );
  await assert.rejects(() => decide(env, 'dp', requestId));
  await decide(env, 'rh', requestId);
  const done = await service.timeline(env.as('rh'), 'c1', '2027-03-09', '2027-03-09');
  assert.equal(done.days[0].occurrences.find((item) => item.kind === OCCURRENCE.late).situation, 'Justificada');
  assert.throws(() => createTimeRecordService({ validator: 'board' }), /dp ou hr/);
});
