// 1.1-C4 parte 3 — Procuração temporária de gestor (47; 6.5 PC1; 6.9 A5): pedido pelo gestor (para si) ou pelo RH, o RH
// aprova (P3-Q3); procurador = usuário ativo, menos o gestor (P3-Q4); no período, só o procurador decide a etapa do gestor,
// também os pedidos já abertos (P3-Q1), e preenche o formulário da emenda (P3-Q2); etapa com salário e procurador sem
// "Salário × ver" → o RH (P3-Q5); encerrar antes. Usuários e colaboradores FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { payrollFields } from '../../helpers/collaborator-fixtures.js';
import { collaboratorKey } from '../../../src/server/core/collaborators/collaborator.js';
import {
  AccessDeniedError,
  NotFoundError,
  PendingApprovalError,
  PendingChangeExistsError,
  ValidationError,
} from '../../../src/server/core/shared/errors.js';
import { DELEGATE_SALARY_NOTICE } from '../../../src/server/core/approvals/approval-service.js';
import { presentChanges, presentSteps } from '../../../src/server/core/approvals/approval-presenter.js';
import { collaboratorRequestHasSalary, salaryManagerStep } from '../../../src/server/core/collaborators/salary-access.js';
import { createMemoryHolidayBridgeStore } from '../../../src/server/adapters/memory/memory-holiday-bridge-store.js';
import { createMemoryHrRecordStore } from '../../../src/server/adapters/memory/memory-hr-record-store.js';
import {
  createHolidayBridgeService,
  holidayBridgeExecutor,
  holidayBridgeFormExecutor,
} from '../../../src/server/core/holiday-bridge/holiday-bridge-service.js';

const CENTER = 'FIC.01.001';
const person = (n) => ({
  id: `c${n}`,
  ...payrollFields(n, { costCenter: CENTER }),
  registration: `T-000${n}`,
  admissionDate: '2024-03-01',
  jobFunction: 'Conferente',
  employmentType: 'CLT',
  unit: 'Unidade A',
  status: 'active',
  version: 1,
});

/** Relógio que o teste avança. Segunda, 26/10/2026, 10h em São Paulo. */
function movableClock(start = '2026-10-26T13:00:00.000Z') {
  let now = new Date(start);
  return { clock: () => now, set: (iso) => (now = new Date(iso)) };
}

async function setup() {
  const time = movableClock();
  const env = await createApprovalWorld({ approvalClock: time.clock });
  for (const n of [1, 2, 3]) await env.collaboratorStore.insert(person(n), collaboratorKey(person(n)));
  await env.managerStore.save({ costCenter: CENTER, userId: 'u-gestor', version: 1 }, 0);
  return { env, time };
}

async function submit(work) {
  try {
    await work();
  } catch (error) {
    if (error instanceof PendingApprovalError) return error.details.requestId;
    throw error;
  }

  throw new Error('Esperava o envio para aprovação.');
}

const version = async (env, id) => (await env.approvalStore.get(id)).version;
const decide = async (env, key, id, decision = 'approve', extra = {}) =>
  env.approvals.decide(env.as(key), id, { decision, expectedVersion: await version(env, id), ...extra }, `corr-${key}`);
const terminate = (env, n = 1) => submit(() => env.collaborators.terminate(env.as('dp'), `c${n}`, 1, 'c'));
const PERIOD = { startDate: '2026-10-26', endDate: '2026-10-30' };

/** O gestor pede para si (procurador: `to`); outra pessoa do RH aprova. Devolve o id da procuração. */
async function delegate(env, to = 'gestorArea', period = PERIOD, { by = 'gestor', approver = 'rh' } = {}) {
  const input = { managerUserId: 'u-gestor', delegateUserId: env.as(to).userId, ...period };
  const requestId = await submit(() => env.delegations.create(env.as(by), input, 'c'));
  await decide(env, approver, requestId);
  return (await env.delegationStore.list()).at(-1).id;
}

test('C4.3-TC-001 o gestor pede para si e o RH aprova (P3-Q3); nada vale antes da aprovação; validações de P3-Q4 e das datas', async () => {
  const { env } = await setup();
  const gestor = env.as('gestor');
  const base = { managerUserId: 'u-gestor', delegateUserId: 'u-gestor-area', ...PERIOD };
  const invalid = async (input, field) => {
    const error = await env.delegations.create(gestor, { ...base, ...input }, 'c').catch((caught) => caught);
    assert.ok(error instanceof ValidationError, field);
    assert.equal(error.details.field, field);
  };
  await invalid({ delegateUserId: 'u-gestor' }, 'procurador'); // P3-Q4: nunca o próprio gestor
  await invalid({ delegateUserId: 'u-nao-existe' }, 'procurador');
  await invalid({ startDate: '2026-10-25' }, 'inicio'); // antes de hoje
  await invalid({ startDate: '2026-10-31', endDate: '2026-10-30' }, 'fim');
  await invalid({ endDate: '2026-02-30' }, 'fim'); // dia que não existe
  await invalid({ managerUserId: 'u-dp' }, 'gestor'); // o gestor só pede para si
  await env.world.store.saveUser({ id: 'u-gestor-area', active: false, profileIds: [env.world.profileIds.get('GESTOR_AREA')] });
  await invalid({}, 'procurador'); // procurador inativo
  await env.world.store.saveUser({ id: 'u-gestor-area', active: true, profileIds: [env.world.profileIds.get('GESTOR_AREA')] });
  // sem a permissão "criar" (Diretoria) ou sem estar no registro de gestores: não pede
  await assert.rejects(env.delegations.create(env.as('diretoria'), base, 'c'), AccessDeniedError);

  const requestId = await submit(() => env.delegations.create(gestor, base, 'c'));
  assert.equal(await env.delegations.activeFor('u-gestor'), null); // pedido não aprovado não vale
  await assert.rejects(decide(env, 'gestor', requestId), AccessDeniedError); // D51
  await assert.rejects(decide(env, 'dp', requestId), AccessDeniedError); // quem aprova é o RH
  await decide(env, 'rh', requestId);
  const active = await env.delegations.activeFor('u-gestor');
  assert.deepEqual(
    [active.delegateLogin, active.startDate, active.endDate, active.requestedByLogin],
    ['gestorArea.ficticio', '2026-10-26', '2026-10-30', 'gestor.ficticio'],
  );
  const { request } = await env.approvals.get(env.as('rh'), requestId);
  assert.equal(request.label, 'Procuração de gestor.ficticio para gestorArea.ficticio (26/10/2026 a 30/10/2026)');
});

test('C4.3-TC-002 o RH pede para qualquer gestor (6.5 PC1) e outra pessoa do RH aprova (D51); uma procuração vigente ou futura por gestor', async () => {
  const { env } = await setup();
  const input = { managerUserId: 'u-gestor', delegateUserId: 'u-diretoria', ...PERIOD };
  const requestId = await submit(() => env.delegations.create(env.as('rh'), input, 'c'));
  // uma pendência por gestor (P-92): o segundo pedido espera o primeiro
  await assert.rejects(env.delegations.create(env.as('gestor'), { ...input, delegateUserId: 'u-dp' }, 'c'), PendingChangeExistsError);
  await assert.rejects(decide(env, 'rh', requestId), AccessDeniedError); // D51
  await decide(env, 'rh2', requestId);
  // já há uma vigente: outra (mesmo futura) é recusada até encerrar
  const error = await env.delegations
    .create(env.as('rh'), { ...input, startDate: '2026-11-02', endDate: '2026-11-06' }, 'c')
    .catch((caught) => caught);
  assert.ok(error instanceof ValidationError);
  assert.match(error.message, /já tem uma procuração vigente \(de 26\/10\/2026 a 30\/10\/2026\)/);
});

test('C4.3-TC-003 Central (P3-Q1): pedido aberto ANTES da procuração passa ao procurador; o gestor vê, com o aviso, e não decide; a decisão fica no pedido (P-7)', async () => {
  const { env } = await setup();
  const id = await terminate(env); // gestor do centro de custo → RH
  assert.equal((await env.approvals.listForDecision(env.as('gestor'))).length, 1);
  await delegate(env);

  assert.equal((await env.approvals.listForDecision(env.as('gestor'))).length, 0);
  assert.deepEqual(
    (await env.approvals.listForDecision(env.as('gestorArea'))).map((request) => request.id),
    [id],
  );
  await assert.rejects(decide(env, 'gestor', id), AccessDeniedError);
  const managerView = await env.approvals.get(env.as('gestor'), id);
  assert.equal(managerView.canDecide, false);
  assert.deepEqual(managerView.notices, [
    'Você deu procuração a gestorArea.ficticio até 30/10: durante o período, quem decide esta etapa é gestorArea.ficticio.',
  ]);
  const delegateView = await env.approvals.get(env.as('gestorArea'), id);
  assert.equal(delegateView.canDecide, true);
  assert.equal(
    presentSteps(delegateView.request)[0].aprovador,
    `Gestor do centro de custo ${CENTER} — procuração para gestorArea.ficticio até 30/10`,
  );

  await decide(env, 'gestorArea', id);
  const stored = (await env.approvalStore.get(id)).payload.steps[0];
  assert.deepEqual(
    [stored.kind, stored.approverUserId, stored.decidedByLogin, stored.decidedAs.delegation.managerLogin],
    ['manager', 'u-gestor', 'gestorArea.ficticio', 'gestor.ficticio'],
  );
  const { request } = await env.approvals.get(env.as('rh'), id);
  assert.equal(presentSteps(request)[0].aprovador, `Gestor do centro de custo ${CENTER} — procuração para gestorArea.ficticio até 30/10`);
  const trail = (await env.world.audit.list()).filter((entry) => entry.entityId === id).at(-1);
  assert.equal(trail.after.steps[0].onBehalfOf, 'gestor.ficticio');
  await decide(env, 'rh', id);
  assert.equal((await env.collaboratorStore.findById('c1')).status, 'terminated');
});

test('C4.3-TC-004 o período manda: antes do início e depois do fim, o gestor decide; o procurador deixa de ver o pedido', async () => {
  const { env, time } = await setup();
  await delegate(env, 'gestorArea', { startDate: '2026-10-27', endDate: '2026-10-28' });
  const id = await terminate(env);
  assert.equal((await env.approvals.get(env.as('gestor'), id)).canDecide, true); // futura: ainda é o gestor
  time.set('2026-10-27T03:00:00.000Z'); // 00h de 27/10 em São Paulo: começa
  assert.equal((await env.approvals.get(env.as('gestor'), id)).canDecide, false);
  assert.equal((await env.approvals.get(env.as('gestorArea'), id)).canDecide, true);
  time.set('2026-10-29T02:59:00.000Z'); // 23h59 de 28/10: ainda vale (fim inclusivo)
  assert.equal((await env.approvals.get(env.as('gestorArea'), id)).canDecide, true);
  time.set('2026-10-29T03:00:00.000Z'); // 29/10: volta sozinha ao gestor
  await assert.rejects(env.approvals.get(env.as('gestorArea'), id), NotFoundError);
  await decide(env, 'gestor', id);
});

test('C4.3-TC-005 D51: o procurador que gerou o pedido não decide — a etapa vai à área de reserva, com o motivo; com a etapa seguinte da mesma área, uma decisão só (revisão)', async () => {
  const { env } = await setup();
  await delegate(env, 'dp');
  const id = await terminate(env); // gerado pelo DP, que é o procurador
  const { request } = await env.approvals.get(env.as('rh'), id);
  assert.equal(
    presentSteps(request)[0].aprovador,
    `RH (Gestor do centro de custo ${CENTER} — procuração para dp.ficticio até 30/10: o procurador é quem gerou)`,
  );
  await assert.rejects(decide(env, 'dp', id), AccessDeniedError);
  await assert.rejects(decide(env, 'gestor', id), AccessDeniedError);
  // a etapa do gestor virou RH e a seguinte também é RH: como sem procuração ("etapas iguais viram uma só"), uma decisão basta
  await decide(env, 'rh', id);
  assert.equal((await env.collaboratorStore.findById('c1')).status, 'terminated');
  const steps = (await env.approvalStore.get(id)).payload.steps;
  assert.deepEqual(
    steps.map((step) => [step.decision, step.decidedByLogin]),
    [
      ['approved', 'rh.ficticio'],
      ['approved', 'rh.ficticio'],
    ],
  );
});

test('C4.3-TC-006 P3-Q5 (F8b): etapa com salário e procurador sem "Salário × ver" → o RH decide, com o aviso; com "Salário × ver", o procurador decide', async () => {
  const { env, time } = await setup();
  env.approvals.registerExecutor('teste-salario', async () => ({ id: 'ok' })); // fluxo de salário fictício (D1 ainda não tem tela)
  const salaryRequest = (n) =>
    env.approvals.submit({
      module: 'teste-salario',
      entityType: 'teste',
      operation: 'update',
      actorUserId: 'u-dp',
      correlationId: `c-${n}`,
      proposal: {
        label: `Salário fictício ${n}`,
        lockKey: `teste-salario:${n}`,
        replay: { action: 'update', args: {} },
        routing: { steps: [salaryManagerStep(CENTER)] },
      },
    });

  const first = await delegate(env, 'gestorArea'); // sem "Salário × ver"
  const id = await salaryRequest(1);
  await assert.rejects(decide(env, 'gestorArea', id), AccessDeniedError);
  assert.equal((await env.approvals.listForDecision(env.as('gestorArea'))).length, 0);
  const view = await env.approvals.get(env.as('rh'), id);
  assert.deepEqual([view.canDecide, view.notices], [true, [DELEGATE_SALARY_NOTICE]]);
  assert.equal(
    presentSteps(view.request)[0].aprovador,
    `RH (Gestor do centro de custo ${CENTER} — procuração para gestorArea.ficticio até 30/10: envolve salário)`,
  );
  assert.deepEqual((await env.approvals.get(env.as('gestor'), id)).notices[0], DELEGATE_SALARY_NOTICE); // o gestor também lê
  await decide(env, 'rh', id);
  assert.equal((await env.approvalStore.get(id)).status, 'approved');

  // procurador com "Salário × ver" (a Diretoria, alcance total): decide a etapa do gestor
  await decide(env, 'rh', await submit(() => env.delegations.end(env.as('gestor'), first, 1, 'c')));
  time.set('2026-10-27T13:00:00.000Z'); // a encerrada valeu até 26/10
  await delegate(env, 'diretoria', { startDate: '2026-10-27', endDate: '2026-10-30' });
  const second = await salaryRequest(2);
  const view2 = await env.approvals.get(env.as('diretoria'), second);
  assert.deepEqual([view2.canDecide, view2.notices], [true, []]);
  await assert.rejects(env.approvals.get(env.as('rh'), second), NotFoundError); // o RH não tem relação com este pedido
  await decide(env, 'diretoria', second);
  assert.equal((await env.approvalStore.get(second)).status, 'approved');
});

test('C4.3-TC-007 pedido de colaborador "envolve salário" só quando mostra salário (cadastro com salário ou salário alterado)', () => {
  const ofCollaborator = (operation, before, after) => collaboratorRequestHasSalary({ module: 'collaborators', operation, before, after });
  assert.equal(ofCollaborator('create', null, { salary: '4500.00' }), true);
  assert.equal(ofCollaborator('create', null, { salary: null }), false);
  assert.equal(ofCollaborator('update', { salary: '4500.00', costCenter: 'A' }, { salary: '4500.00', costCenter: 'B' }), false);
  assert.equal(ofCollaborator('update', { salary: null }, { salary: '4500.00' }), true);
  assert.equal(ofCollaborator('terminate', { salary: '4500.00' }, { salary: '4500.00' }), false);
  assert.equal(collaboratorRequestHasSalary({ module: 'job-titles', operation: 'create', after: { salary: '1' } }), false);
});

test('C4.3-TC-008 encerrar antes (P-5): vigente → fim hoje e vale já na aprovação; futura → cancelada; terminada não encerra; o procurador não pede', async () => {
  const { env } = await setup();
  const id = await delegate(env);
  await assert.rejects(env.delegations.end(env.as('gestorArea'), id, 1, 'c'), AccessDeniedError);
  const requestId = await submit(() => env.delegations.end(env.as('gestor'), id, 1, 'c'));
  assert.ok(await env.delegations.activeFor('u-gestor')); // antes da aprovação, continua
  // QA (F4): "O que muda" mostra só o fim e a situação (gestor e procurador estão no nome do pedido)
  assert.deepEqual(presentChanges((await env.approvals.get(env.as('rh'), requestId)).request), [
    { campo: 'Fim', antes: '30/10/2026', depois: '26/10/2026' },
    { campo: 'Situação', antes: 'Vigente', depois: 'Encerrada' },
  ]);
  await decide(env, 'rh', requestId);
  const ended = await env.delegations.get(env.as('gestor'), id);
  assert.deepEqual([ended.status, ended.delegation.endDate, ended.delegation.endedEarly], ['encerrada', '2026-10-26', true]);
  assert.equal(await env.delegations.activeFor('u-gestor'), null);
  const termination = await terminate(env);
  assert.equal((await env.approvals.get(env.as('gestor'), termination)).canDecide, true); // o gestor volta a decidir já
  await assert.rejects(env.delegations.end(env.as('gestor'), id, 2, 'c'), ValidationError);

  const future = await delegate(env, 'diretoria', { startDate: '2026-11-02', endDate: '2026-11-06' });
  const cancel = await submit(() => env.delegations.end(env.as('rh'), future, 1, 'c'));
  await decide(env, 'rh2', cancel);
  assert.equal((await env.delegations.get(env.as('rh'), future)).status, 'cancelada');
  const { request } = await env.approvals.get(env.as('rh'), cancel);
  assert.equal(request.label, 'Procuração de gestor.ficticio para diretoria.ficticio (cancelar)');
});

test('C4.3-TC-009 quem vê: o gestor e o procurador as suas; "ver" (RH, DP, ADMIN) todas; opções da tela', async () => {
  const { env } = await setup();
  await delegate(env);
  const total = async (key) => (await env.delegations.listGrid(env.as(key), new URLSearchParams())).total;
  assert.deepEqual(await Promise.all(['gestor', 'gestorArea', 'rh', 'dp', 'admin', 'diretoria'].map(total)), [1, 1, 1, 1, 1, 0]);
  const grid = await env.delegations.listGrid(env.as('gestor'), new URLSearchParams());
  assert.deepEqual(
    [grid.rows[0].gestor, grid.rows[0].procurador, grid.rows[0].situacao, grid.canCreate, grid.canExport],
    ['gestor.ficticio', 'gestorArea.ficticio', 'vigente', true, false], // a tela mostra o rótulo da opção ("Vigente")
  );
  assert.deepEqual(
    (await env.delegations.options(env.as('gestor'))).managers.map((user) => user.login),
    ['gestor.ficticio'],
  );
  assert.equal((await env.delegations.options(env.as('rh'))).managers.length, 1); // os gestores do registro
  await assert.rejects(env.delegations.options(env.as('diretoria')), AccessDeniedError);
  await assert.rejects(env.delegations.get(env.as('diretoria'), (await env.delegationStore.list())[0].id), NotFoundError);
  await assert.rejects(env.delegations.exportCsv(env.as('gestor'), new URLSearchParams()), AccessDeniedError);
});

test('C4.3-TC-010 emenda (P3-Q2): no período, o formulário do gestor fica com o procurador; o envio aprovado depois do fim continua valendo', async () => {
  const { env, time } = await setup();
  const hrRecords = createMemoryHrRecordStore();
  const record = (id, register, name, data) => hrRecords.save({ id, register, name, uniqueKey: id, active: true, data, version: 1 }, 0);
  await record('ht-1', 'holiday-types', 'Nacional', {});
  await record('h-1', 'holidays', 'Feriado Fictício', { date: '2026-11-17', typeId: 'ht-1', scopeLevel: 'empresa', scopeCode: 'E1' });
  await record('et-1', 'effect-types', 'Compensa (fictício)', { description: '', requiresCompensation: true, compensationDays: 30 });
  let sequence = 0;
  const service = createHolidayBridgeService({
    store: createMemoryHolidayBridgeStore(),
    hrRecords,
    costCenters: async () => [
      { code: CENTER, status: 'ATIVO', locationCode: 'L1', locationName: 'Sede', activityCode: 'A1', activityName: 'Armazém' },
    ],
    managers: env.managerStore,
    collaborators: env.collaboratorStore,
    users: env.users,
    collaboratorOfUser: async () => null,
    pendingFor: (lockKey) => env.approvals.pendingFor(lockKey),
    delegations: env.delegations,
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    transaction: env.world.transaction,
    clock: time.clock,
    newId: () => `emenda-${(sequence += 1)}`,
  });
  env.approvals.registerExecutor('holiday-bridge', holidayBridgeExecutor(service));
  env.approvals.registerExecutor('holiday-bridge-forms', holidayBridgeFormExecutor(service));
  const campaign = {
    holidayId: 'h-1',
    bridgeDate: '2026-11-16',
    effectTypeId: 'et-1',
    locationCode: null,
    activityCode: null,
    deadline: '2026-10-30',
  };
  await decide(env, 'rh2', await submit(() => service.open(env.as('rh'), campaign, 'c')));
  env.approvals.registerExecutor('holiday-bridge-forms', holidayBridgeFormExecutor(service), {
    canView: (request, identity) => service.isFormOwner(request, identity), // QA (F3), como na composição
  });
  await delegate(env, 'admin'); // qualquer usuário ativo (P3-Q4), sem permissão a mais para o formulário

  const [mine] = await service.myForms(env.as('admin'));
  assert.deepEqual([mine.fill, mine.form.ownerLogin, mine.delegation.delegateLogin], [true, 'gestor.ficticio', 'admin.ficticio']);
  const [owner] = await service.myForms(env.as('gestor'));
  assert.equal(owner.fill, false); // o gestor vê o dele, sem preencher
  assert.equal((await service.getForm(env.as('gestor'), owner.form.id)).canSubmit, false);
  const answers = Object.fromEntries(mine.form.rows.map((row) => [row.collaboratorId, false]));
  await assert.rejects(
    service.submit(env.as('gestor'), mine.form.id, { answers, expectedVersion: 1 }, 'c'),
    /Só quem recebeu o formulário/,
  );
  const sent = await submit(() => service.submit(env.as('admin'), mine.form.id, { answers, expectedVersion: 1 }, 'c'));
  // QA (F3): o gestor titular abre o pedido que o procurador enviou — só leitura (não decide nem pergunta); outro gestor não vê
  const ownerView = await env.approvals.get(env.as('gestor'), sent);
  assert.deepEqual([ownerView.canDecide, ownerView.canAsk], [false, false]);
  await assert.rejects(decide(env, 'gestor', sent), AccessDeniedError);
  await assert.rejects(env.approvals.get(env.as('gestorArea'), sent), NotFoundError);
  time.set('2026-11-02T13:00:00.000Z'); // a procuração acabou antes da aprovação: o envio do procurador continua valendo
  await decide(env, 'rh', sent);
  await decide(env, 'diretoria', sent);
  assert.equal((await env.approvalStore.get(sent)).status, 'approved');
  assert.equal((await service.getForm(env.as('gestor'), mine.form.id)).state, 'aprovado');
  assert.equal((await service.myForms(env.as('admin'))).length, 0); // depois do fim, o formulário volta ao gestor
  assert.equal((await service.myForms(env.as('gestor')))[0].fill, true);
});

test('C4.3-TC-011 revisão: o envio do gestor feito antes da procuração do mesmo dia continua aprovável; o do procurador também, depois de "Encerrar antes" no mesmo dia', async () => {
  const { env, time } = await setup();
  const hrRecords = createMemoryHrRecordStore();
  const record = (id, register, name, data) => hrRecords.save({ id, register, name, uniqueKey: id, active: true, data, version: 1 }, 0);
  await record('ht-1', 'holiday-types', 'Nacional', {});
  await record('h-1', 'holidays', 'Feriado Fictício', { date: '2026-11-17', typeId: 'ht-1', scopeLevel: 'empresa', scopeCode: 'E1' });
  await record('h-2', 'holidays', 'Outro Feriado Fictício', { date: '2026-11-19', typeId: 'ht-1', scopeLevel: 'empresa', scopeCode: 'E1' });
  await record('et-1', 'effect-types', 'Compensa (fictício)', { description: '', requiresCompensation: true, compensationDays: 30 });
  let sequence = 0;
  const center = { code: CENTER, status: 'ATIVO', locationCode: 'L1', locationName: 'Sede', activityCode: 'A1', activityName: 'Armazém' };
  const service = createHolidayBridgeService({
    store: createMemoryHolidayBridgeStore(),
    hrRecords,
    costCenters: async () => [center],
    managers: env.managerStore,
    collaborators: env.collaboratorStore,
    users: env.users,
    collaboratorOfUser: async () => null,
    pendingFor: (lockKey) => env.approvals.pendingFor(lockKey),
    delegations: env.delegations,
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    transaction: env.world.transaction,
    clock: time.clock,
    newId: () => `emenda-${(sequence += 1)}`,
  });
  env.approvals.registerExecutor('holiday-bridge', holidayBridgeExecutor(service));
  env.approvals.registerExecutor('holiday-bridge-forms', holidayBridgeFormExecutor(service));
  const campaign = {
    holidayId: 'h-1',
    bridgeDate: '2026-11-16',
    effectTypeId: 'et-1',
    locationCode: null,
    activityCode: null,
    deadline: '2026-10-30',
  };
  await decide(env, 'rh2', await submit(() => service.open(env.as('rh'), campaign, 'c')));
  await decide(
    env,
    'rh2',
    await submit(() => service.open(env.as('rh'), { ...campaign, holidayId: 'h-2', bridgeDate: '2026-11-20' }, 'c')),
  );
  const [first, second] = (await service.myForms(env.as('gestor'))).map((item) => item.form);
  const answers = Object.fromEntries(first.rows.map((row) => [row.collaboratorId, true]));

  // o gestor envia ANTES da procuração; ela começa no mesmo dia: o envio dele continua aprovável
  const byManager = await submit(() => service.submit(env.as('gestor'), first.id, { answers, expectedVersion: 1 }, 'c'));
  const delegationId = await delegate(env, 'admin');
  await decide(env, 'rh', byManager);
  await decide(env, 'diretoria', byManager);
  assert.equal((await env.approvalStore.get(byManager)).status, 'approved');

  // o procurador envia o outro e, no mesmo dia, o RH aprova "Encerrar antes": o envio continua aprovável
  const byDelegate = await submit(() => service.submit(env.as('admin'), second.id, { answers, expectedVersion: 1 }, 'c'));
  await decide(env, 'rh2', await submit(() => env.delegations.end(env.as('gestor'), delegationId, 1, 'c')));
  assert.equal(await env.delegations.activeFor('u-gestor'), null);
  await decide(env, 'rh', byDelegate);
  await decide(env, 'diretoria', byDelegate);
  assert.equal((await env.approvalStore.get(byDelegate)).status, 'approved');
});

test('C4.3-TC-012 revisão: aprovação que chega tarde — procuração já terminada não nasce; "Encerrar antes" de uma que já acabou é aprovado sem efeito e libera o gestor', async () => {
  const { env, time } = await setup();
  const late = await submit(() =>
    env.delegations.create(env.as('gestor'), { managerUserId: 'u-gestor', delegateUserId: 'u-diretoria', ...PERIOD }, 'c'),
  );
  time.set('2026-10-31T13:00:00.000Z');
  const error = await decide(env, 'rh', late).catch((caught) => caught);
  assert.ok(error instanceof ValidationError);
  assert.equal(error.details.field, 'fim');
  await decide(env, 'rh', late, 'reject', { reason: 'Período já passou.' });

  time.set('2026-10-26T13:00:00.000Z');
  const id = await delegate(env, 'diretoria');
  const end = await submit(() => env.delegations.end(env.as('gestor'), id, 1, 'c'));
  time.set('2026-10-31T13:00:00.000Z'); // acabou sozinha antes da aprovação
  await decide(env, 'rh', end);
  assert.equal((await env.approvalStore.get(end)).status, 'approved');
  const stored = await env.delegationStore.get(id);
  assert.deepEqual([stored.endDate, stored.endedEarly, stored.version], ['2026-10-30', false, 1]); // nada mudou
});
