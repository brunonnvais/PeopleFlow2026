// 1.1-C4.2 — Emenda de feriados (45; 6.4): campanha pela fila (E-Q1), disparo um por gestor com o gestor na lista e o "sem
// gestor" ao RH (E-Q2), formulário (só o dono, todos marcados, totais), cadeia RH → Diretoria, devolução (E-Q3), resumo só com
// totais (E-Q4). Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { createMemoryHrRecordStore } from '../../../src/server/adapters/memory/memory-hr-record-store.js';
import { createMemoryHolidayBridgeStore } from '../../../src/server/adapters/memory/memory-holiday-bridge-store.js';
import {
  createHolidayBridgeService,
  holidayBridgeExecutor,
  holidayBridgeFormExecutor,
  totalsOf,
} from '../../../src/server/core/holiday-bridge/holiday-bridge-service.js';
import { suggestBridgeDate } from '../../../src/server/core/holiday-bridge/bridge-dates.js';
import { HR_REGISTERS, presentEffect } from '../../../src/server/core/hr-registers/hr-register-definitions.js';
import { AccessDeniedError, PendingApprovalError } from '../../../src/server/core/shared/errors.js';
import { csvText } from '../../../src/server/core/grid/csv.js';

const CENTERS = [
  ['CC.A', 'L1', 'Sede (fictícia)', 'A1', 'Armazém (fictício)'],
  ['CC.B', 'L1', 'Sede (fictícia)', 'A2', 'Transporte (fictício)'],
  ['CC.C', 'L2', 'Filial (fictícia)', 'A1', 'Armazém (fictício)'],
  ['CC.X', 'L1', 'Sede (fictícia)', 'A9', 'Encerrada (fictícia)', 'INATIVO'], // inativo na cópia
].map(([code, locationCode, locationName, activityCode, activityName, status = 'ATIVO']) => ({
  code,
  status,
  locationCode,
  locationName,
  activityCode,
  activityName,
}));

const PEOPLE = [
  ['c1', 'Pessoa Fictícia A1', 'CC.A', 'active'],
  ['c2', 'Pessoa Fictícia A2', 'CC.A', 'on-leave'],
  ['c5', 'Pessoa Fictícia A5', 'CC.A', 'terminated'],
  ['c3', 'Pessoa Fictícia B3', 'CC.B', 'active'],
  ['c4', 'Pessoa Fictícia C4', 'CC.C', 'active'],
  ['cg', 'Gestor Fictício', 'CC.C', 'active'],
];

async function setup() {
  const env = await createApprovalWorld({ approvalClock: () => new Date('2026-10-22T13:00:00.000Z') });
  for (const [id, name, costCenter, status] of PEOPLE) {
    await env.collaboratorStore.insert(
      { id, name, registration: id.toUpperCase(), jobFunction: 'Conferente', costCenter, status, version: 1 },
      `key-${id}`,
    );
  }

  await env.managerStore.save({ costCenter: 'CC.A', userId: 'u-gestor', version: 1 }, 0); // CC.B fica sem gestor
  const hrRecords = createMemoryHrRecordStore();
  const record = (id, register, name, data) => hrRecords.save({ id, register, name, uniqueKey: id, active: true, data, version: 1 }, 0);
  await record('ht-1', 'holiday-types', 'Nacional', {});
  // 17/11/2026 é terça: a sugestão é a segunda, 16/11
  await record('h-1', 'holidays', 'Feriado Fictício', { date: '2026-11-17', typeId: 'ht-1', scopeLevel: 'empresa', scopeCode: 'E1' });
  await record('et-1', 'effect-types', 'Compensa (fictício)', { description: '', requiresCompensation: true, compensationDays: 30 });
  const store = createMemoryHolidayBridgeStore();
  let sequence = 0;
  const service = createHolidayBridgeService({
    store,
    hrRecords,
    costCenters: async () => CENTERS.map((center) => ({ ...center })),
    managers: env.managerStore,
    collaborators: env.collaboratorStore,
    users: env.users,
    collaboratorOfUser: async (userId) => (userId === 'u-gestor' ? 'cg' : null),
    pendingFor: (lockKey) => env.approvals.pendingFor(lockKey),
    pendingCampaigns: () => env.approvals.pendingOfModule('holiday-bridge'),
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    transaction: env.world.transaction,
    clock: () => new Date('2026-10-22T13:00:00.000Z'),
    newId: () => `emenda-${(sequence += 1)}`,
  });
  env.approvals.registerExecutor('holiday-bridge', holidayBridgeExecutor(service));
  env.approvals.registerExecutor('holiday-bridge-forms', holidayBridgeFormExecutor(service), {
    onReject: (request) => service.returnForm(request),
  });
  return { env, service, store };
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

const decide = async (env, key, id, decision = 'approve', reason) => {
  const { version } = await env.approvalStore.get(id);
  return env.approvals.decide(env.as(key), id, { decision, reason, expectedVersion: version }, `corr-${key}`);
};
const CAMPAIGN = {
  holidayId: 'h-1',
  bridgeDate: '2026-11-16',
  effectTypeId: 'et-1',
  locationCode: 'L1',
  activityCode: null,
  deadline: '2026-10-30',
};

/** Abre e aprova a campanha (o RH abre, o rh2 aprova). */
async function openApproved(env, service, input = CAMPAIGN) {
  const id = await submitted(() => service.open(env.as('rh'), input, 'c'));
  await decide(env, 'rh2', id);
  return (await env.approvalStore.get(id)).payload.result?.id ?? (await service.listCampaigns(env.as('rh')))[0].campaign.id;
}

test('C4.2-TC-001 data a emendar sugerida: feriado na terça → segunda; na quinta → sexta; nos outros dias, sem sugestão', () => {
  assert.equal(suggestBridgeDate('2026-11-17'), '2026-11-16'); // terça
  assert.equal(suggestBridgeDate('2026-11-19'), '2026-11-20'); // quinta
  assert.equal(suggestBridgeDate('2026-11-18'), null); // quarta
  assert.equal(suggestBridgeDate('2026-11-20'), null); // sexta
});

test('C4.2-TC-002 campanha: só o RH abre; vira pedido (E-Q1) e quem abriu não aprova; validações do passo 1', async () => {
  const { env, service } = await setup();
  await assert.rejects(service.options(env.as('gestor')), AccessDeniedError);
  const options = await service.options(env.as('rh'));
  assert.deepEqual(
    options.holidays.map((holiday) => [holiday.name, holiday.weekday, holiday.suggested]),
    [['Feriado Fictício', 'terça-feira', '2026-11-16']],
  );
  assert.deepEqual(
    options.locations.map((item) => item.code),
    ['L2', 'L1'], // por nome: Filial, Sede
  ); // por nome: Filial, Sede
  await assert.rejects(service.open(env.as('gestor'), CAMPAIGN, 'c'), AccessDeniedError);

  for (const [change, field] of [
    [{ bridgeDate: '2026-11-21' }, 'dataEmenda'], // sábado
    [{ bridgeDate: '2026-11-17' }, 'dataEmenda'], // o próprio feriado
    [{ deadline: '2026-10-21' }, 'prazo'], // antes de hoje
    [{ holidayId: 'nao-existe' }, 'feriado'],
    [{ effectTypeId: 'nao-existe' }, 'tipoEfeito'],
    [{ locationCode: 'L9' }, 'local'],
  ]) {
    await assert.rejects(service.open(env.as('rh'), { ...CAMPAIGN, ...change }, 'c'), (error) => error.details.field === field);
  }

  const id = await submitted(() => service.open(env.as('rh'), CAMPAIGN, 'c'));
  assert.equal((await service.listCampaigns(env.as('rh'))).length, 0); // nada gravado antes de aprovar
  await assert.rejects(decide(env, 'rh', id), AccessDeniedError); // D51
  await decide(env, 'rh2', id);
  assert.equal((await service.listCampaigns(env.as('rh'))).length, 1);
  // campanha repetida para o mesmo feriado e escopo
  await assert.rejects(service.open(env.as('rh'), CAMPAIGN, 'c'), (error) => error.details.field === 'feriado');
});

test('C4.2-TC-003 disparo: um formulário por gestor do escopo, o gestor na própria lista, desligado fora; centro de custo sem gestor → formulário do RH (E-Q2)', async () => {
  const { env, service } = await setup();
  const campaignId = await openApproved(env, service);
  const { progress } = await service.getCampaign(env.as('rh'), campaignId);
  const byOwner = Object.fromEntries(progress.map((item) => [item.form.ownerLogin ?? 'rh', item.form]));
  assert.deepEqual(byOwner['gestor.ficticio'].rows.map((row) => row.collaboratorId).sort(), ['c1', 'c2', 'cg']); // c5 desligado fora; cg é o gestor (L8)
  assert.deepEqual(
    byOwner.rh.rows.map((row) => row.collaboratorId),
    ['c3'],
  ); // CC.B sem gestor
  assert.equal(
    progress.every((item) => item.state === 'a-preencher'),
    true,
  );
  // quem vê o formulário de quem: o gestor só o dele; o RH, o "sem gestor"
  assert.deepEqual(
    (await service.myForms(env.as('gestor'))).map((item) => item.form.ownerLogin),
    ['gestor.ficticio'],
  );
  assert.deepEqual(
    (await service.myForms(env.as('rh'))).map((item) => item.form.ownerLogin),
    [null],
  );
});

test('C4.2-TC-004 formulário: só o dono envia, todos marcados; vira pedido RH → Diretoria; aprovado grava as respostas; resumo só com totais quando todos aprovam', async () => {
  const { env, service } = await setup();
  const campaignId = await openApproved(env, service);
  const [mine] = await service.myForms(env.as('gestor'));
  const form = mine.form;
  await assert.rejects(service.submit(env.as('rh'), form.id, { answers: {}, expectedVersion: 1 }, 'c'), AccessDeniedError);
  await assert.rejects(service.submit(env.as('gestor'), form.id, { answers: { c1: true }, expectedVersion: 1 }, 'c'), {
    code: 'answers-required',
  });
  const answers = { c1: true, c2: false, cg: false };
  const requestId = await submitted(() => service.submit(env.as('gestor'), form.id, { answers, expectedVersion: 1 }, 'c'));
  const request = (await env.approvals.get(env.as('rh'), requestId)).request;
  assert.deepEqual(
    request.steps.map((step) => step.label),
    ['RH', 'Diretoria'],
  );
  assert.equal((await service.getForm(env.as('gestor'), form.id)).state, 'em-aprovacao');
  await assert.rejects(decide(env, 'diretoria', requestId), { message: 'Esta etapa ainda não chegou: aguarda RH.' });
  await decide(env, 'rh', requestId);
  await assert.rejects(decide(env, 'rh2', requestId), AccessDeniedError); // o RH não decide a etapa da Diretoria
  await decide(env, 'diretoria', requestId);
  const approved = await service.getForm(env.as('gestor'), form.id);
  assert.equal(approved.state, 'aprovado');
  assert.deepEqual(totalsOf(approved.form.rows), {
    total: 3,
    working: 2,
    bridging: 1,
    workingPercent: 66.7,
    bridgingPercent: 33.3,
    check: 0,
  });

  // ainda falta o formulário do RH: sem resumo
  assert.equal((await service.getCampaign(env.as('rh'), campaignId)).summary, null);
  const [rhForm] = await service.myForms(env.as('rh'));
  const rhRequest = await submitted(() => service.submit(env.as('rh'), rhForm.form.id, { answers: { c3: true }, expectedVersion: 1 }, 'c'));
  await assert.rejects(decide(env, 'rh', rhRequest), AccessDeniedError); // quem enviou não aprova (D51)
  await decide(env, 'rh2', rhRequest);
  await decide(env, 'diretoria', rhRequest);
  const done = await service.getCampaign(env.as('diretoria'), campaignId);
  assert.equal(done.done, true);
  assert.equal(done.bridgedDays, 2);
  assert.deepEqual(done.summary.group, { total: 4, working: 2, bridging: 2, workingPercent: 50, bridgingPercent: 50 });
  assert.deepEqual(
    done.summary.lines.map((line) => [line.location, line.activity, line.total, line.bridging]),
    [
      ['Filial (fictícia)', 'Armazém (fictício)', 1, 0], // o gestor (cg) conta no centro de custo dele
      ['Sede (fictícia)', 'Armazém (fictício)', 2, 1],
      ['Sede (fictícia)', 'Transporte (fictício)', 1, 1],
    ],
  );
  assert.ok(done.summary.lines.every((line) => !('rows' in line) && !('name' in line))); // sem nomes (E-Q4)
});

test('C4.2-TC-005 revisar ou reprovar devolve o formulário ao gestor com o motivo e as respostas enviadas (E-Q3); ele corrige e envia de novo', async () => {
  const { env, service } = await setup();
  await openApproved(env, service);
  const [mine] = await service.myForms(env.as('gestor'));
  const first = await submitted(() =>
    service.submit(env.as('gestor'), mine.form.id, { answers: { c1: true, c2: true, cg: false }, expectedVersion: 1 }, 'c'),
  );
  await decide(env, 'rh', first, 'return', 'Confirme a pessoa afastada.');
  let view = await service.getForm(env.as('gestor'), mine.form.id);
  assert.deepEqual(
    [view.state, view.form.returnReason, view.form.lastAnswers.c2, view.canSubmit],
    ['devolvido', 'Confirme a pessoa afastada.', true, true],
  );

  const second = await submitted(() =>
    service.submit(
      env.as('gestor'),
      mine.form.id,
      { answers: { c1: true, c2: false, cg: false }, expectedVersion: view.form.version },
      'c',
    ),
  );
  await decide(env, 'rh', second);
  await decide(env, 'diretoria', second, 'reject', 'Rever com a operação.');
  view = await service.getForm(env.as('gestor'), mine.form.id);
  assert.deepEqual([view.state, view.form.returnReason], ['devolvido', 'Rever com a operação.']);
  assert.equal(
    view.form.rows.every((row) => row.bridge === null),
    true,
  ); // nada aplicado
});

test('C4.2-TC-006 tipos de efeito (44; P-123): gera falta, desconta VA/VT e refeição, debita férias (dias), exige compensação (prazo); tipo antigo abre com "Não"', () => {
  const definition = HR_REGISTERS['effect-types'];
  const parsed = definition.parse({
    nome: ' Compensa ',
    geraFalta: 'nao',
    descontaBeneficios: 'sim',
    debitaFerias: 'sim',
    diasFerias: '1',
    exigeCompensacao: 'sim',
    prazoCompensacao: '30',
  });
  assert.deepEqual(parsed.data, {
    description: '',
    generatesAbsence: false,
    deductsBenefits: true,
    debitsVacation: true,
    vacationDays: 1,
    requiresCompensation: true,
    compensationDays: 30,
  });
  assert.deepEqual(definition.present({ name: 'Compensa', data: parsed.data }), {
    name: 'Compensa',
    description: '',
    generatesAbsence: 'Não',
    deductsBenefits: 'Sim',
    debitsVacation: 'Sim, 1 dia',
    requiresCompensation: 'Sim, 30 dias para compensar',
  });
  // sem o Sim, os dias ficam vazios; com o Sim, os dias são obrigatórios e com limite
  assert.equal(definition.parse({ nome: 'X', debitaFerias: 'nao', diasFerias: '9' }).data.vacationDays, null);
  for (const [input, field] of [
    [{ nome: 'X', debitaFerias: 'sim', diasFerias: '' }, 'diasFerias'],
    [{ nome: 'X', debitaFerias: 'sim', diasFerias: '31' }, 'diasFerias'],
    [{ nome: 'X', exigeCompensacao: 'sim', prazoCompensacao: '0' }, 'prazoCompensacao'],
    [{ nome: 'X', geraFalta: 'talvez' }, 'geraFalta'],
  ]) {
    assert.throws(
      () => definition.parse(input),
      (error) => error.details.field === field,
    );
  }

  // tipo gravado antes da C4.2 (só nome e descrição)
  assert.deepEqual(presentEffect({ description: 'antigo' }), {
    generatesAbsence: 'Não',
    deductsBenefits: 'Não',
    debitsVacation: 'Não',
    requiresCompensation: 'Não',
  });
});

test('C4.2-TC-007 (revisão) gestor registrado de outro grupo preenche; o gestor fica numa lista só; datas inexistentes recusadas; em aprovação, o formulário mostra o que foi enviado', async () => {
  const { env, service } = await setup();
  // Gestor de área (sem o grupo GESTOR) é o gestor do CC.C, onde está o colaborador ligado ao gestor.ficticio (cg)
  await env.managerStore.save({ costCenter: 'CC.C', userId: 'u-gestor-area', version: 1 }, 0);
  for (const [field, value] of [
    ['bridgeDate', '2026-02-31'],
    ['deadline', '2026-99-99'],
  ]) {
    await assert.rejects(service.open(env.as('rh'), { ...CAMPAIGN, locationCode: null, [field]: value }, 'c'), (error) =>
      ['dataEmenda', 'prazo'].includes(error.details.field),
    );
  }

  await openApproved(env, service, { ...CAMPAIGN, locationCode: null }); // todos os Locais
  const areaForms = await service.myForms(env.as('gestorArea'));
  assert.equal(areaForms.length, 1);
  assert.deepEqual(areaForms[0].form.rows.map((row) => row.collaboratorId).sort(), ['c4', 'cg']);
  const gestorForm = (await service.myForms(env.as('gestor')))[0].form;
  assert.deepEqual(gestorForm.rows.map((row) => row.collaboratorId).sort(), ['c1', 'c2']); // o cg não entra duas vezes

  const answers = { c4: true, cg: false };
  await submitted(() => service.submit(env.as('gestorArea'), areaForms[0].form.id, { answers, expectedVersion: 1 }, 'c'));
  const pending = await service.getForm(env.as('gestorArea'), areaForms[0].form.id);
  assert.deepEqual([pending.state, pending.pendingAnswers], ['em-aprovacao', answers]);
});

test('C4.2-TC-008 (revisão) CSV do resumo: nome de Local/Atividade vindo do ERP que começa com fórmula é neutralizado', () => {
  assert.equal(csvText('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvText('+1'), "'+1");
  assert.equal(csvText('Local Fictício'), 'Local Fictício');
});

test('C4.2-TC-009 E-Q5 (Bruno, 22/10): campanha do mesmo feriado com escopo que se sobrepõe é recusada ao enviar e ao aprovar', async () => {
  const { env, service, store } = await setup();
  await openApproved(env, service); // Sede (L1), todas as Atividades
  const refused = (input) =>
    assert.rejects(
      service.open(env.as('rh'), { ...CAMPAIGN, ...input }, 'c'),
      (error) => error.details.field === 'feriado' && error.message.startsWith('Já existe uma campanha deste feriado para '),
    );
  await assert.rejects(service.open(env.as('rh'), { ...CAMPAIGN, locationCode: null }, 'c'), {
    message: 'Já existe uma campanha deste feriado para Sede (fictícia) · todas as Atividades.',
  });
  await refused({ activityCode: 'A2' }); // Sede · Transporte está dentro de Sede · todas
  // Filial (L2) · Transporte não se sobrepõe: vai para aprovação
  const pending = await submitted(() => service.open(env.as('rh'), { ...CAMPAIGN, locationCode: 'L2', activityCode: 'A2' }, 'c'));
  // a que ainda está em aprovação também conta
  await assert.rejects(service.open(env.as('rh'), { ...CAMPAIGN, locationCode: 'L2' }, 'c'), {
    message: 'Já existe uma campanha deste feriado para Filial (fictícia) · Transporte (fictício).',
  });
  // na aprovação: se outra campanha que se sobrepõe entrou nesse meio-tempo, a aprovação é recusada (nada é gravado)
  await store.insertCampaign({
    id: 'outra',
    holidayId: 'h-1',
    scope: { locationCode: 'L2', locationName: 'Filial (fictícia)', activityCode: null, activityName: null },
    openedAt: '2026-10-22T13:00:00.000Z',
    version: 1,
  });
  await assert.rejects(decide(env, 'rh2', pending), {
    message: 'Já existe uma campanha deste feriado para Filial (fictícia) · todas as Atividades.',
  });
  assert.equal((await env.approvalStore.get(pending)).status, 'pending');
});

test('C4.2-TC-010 E-Q6 (Bruno, 22/10): cada etapa de um pedido exige uma pessoa diferente — quem aprovou o RH não decide a Diretoria; o afastado vem marcado', async () => {
  const { env, service } = await setup();
  // o RH com a permissão da Diretoria também (as duas etapas ao alcance da mesma pessoa)
  await env.world.store.addGrant({ profileId: env.world.profileIds.get('RH'), module: 'approvals-board', action: 'approve' });
  await openApproved(env, service);
  const [mine] = await service.myForms(env.as('gestor'));
  assert.equal(mine.form.rows.find((row) => row.collaboratorId === 'c2').onLeave, true); // E-Q7: afastado marcado
  const requestId = await submitted(() =>
    service.submit(env.as('gestor'), mine.form.id, { answers: { c1: true, c2: false, cg: false }, expectedVersion: 1 }, 'c'),
  );
  await decide(env, 'rh', requestId);
  const message = 'Você já decidiu outra etapa deste pedido.';
  await assert.rejects(decide(env, 'rh', requestId), { message });
  assert.deepEqual((await env.approvals.get(env.as('rh'), requestId)).waiting, [message]);
  assert.equal((await env.approvals.listForDecision(env.as('rh'))).length, 0);
  await decide(env, 'diretoria', requestId); // outra pessoa decide
  assert.equal((await service.getForm(env.as('gestor'), mine.form.id)).state, 'aprovado');
});

test('C4.2-TC-011 (QA da C4.2) sem centro de custo, fora da cópia ou com ele inativo: com Todos/Todas entram no formulário do RH com a marca; com escopo restrito ficam fora e a campanha conta; o link do pedido continua depois de aprovado', async () => {
  const unplaced = [
    ['c6', 'Pessoa Fictícia Sem CC', null],
    ['c7', 'Pessoa Fictícia Fora da Cópia', 'FORA.99'],
    ['c8', 'Pessoa Fictícia CC Inativo', 'CC.X'],
  ];
  const withUnplaced = async () => {
    const context = await setup();
    for (const [id, name, costCenter] of unplaced) {
      await context.env.collaboratorStore.insert(
        { id, name, registration: id, jobFunction: 'Conferente', costCenter, status: 'active', version: 1 },
        `key-${id}`,
      );
    }

    return context;
  };

  // Todos · Todas
  const whole = await withUnplaced();
  const campaignId = await openApproved(whole.env, whole.service, { ...CAMPAIGN, locationCode: null });
  const detail = await whole.service.getCampaign(whole.env.as('rh'), campaignId);
  assert.equal(detail.campaign.outsideScope, 0);
  const rhForm = detail.progress.find((item) => item.form.ownerUserId === null).form;
  assert.deepEqual(
    rhForm.rows
      .filter((row) => row.costCenterMark)
      .map((row) => [row.collaboratorId, row.costCenterMark, row.locationName])
      .sort(),
    [
      ['c6', 'Sem centro de custo', 'Sem centro de custo'],
      ['c7', 'Sem centro de custo', 'Sem centro de custo'],
      ['c8', 'Centro de custo inativo', 'Sede (fictícia)'],
    ],
  );
  const answers = Object.fromEntries(rhForm.rows.map((row) => [row.collaboratorId, true]));
  const requestId = await submitted(() => whole.service.submit(whole.env.as('rh'), rhForm.id, { answers, expectedVersion: 1 }, 'c'));
  await decide(whole.env, 'rh2', requestId);
  await decide(whole.env, 'diretoria', requestId);
  const after = await whole.service.getCampaign(whole.env.as('rh'), campaignId);
  assert.equal(after.progress.find((item) => item.form.id === rhForm.id).requestId, requestId); // o link do pedido continua

  // escopo restrito (Sede): ficam fora e a campanha diz quantos
  const restricted = await withUnplaced();
  const restrictedId = await openApproved(restricted.env, restricted.service);
  const view = await restricted.service.getCampaign(restricted.env.as('rh'), restrictedId);
  assert.equal(view.campaign.outsideScope, 3);
  const everyone = view.progress.flatMap((item) => item.form.rows.map((row) => row.collaboratorId));
  assert.ok(!everyone.some((id) => ['c6', 'c7', 'c8'].includes(id)));
});

test('C4.2-TC-012 (QA da B2, coerente com Pendências) centro de custo ausente do Vértice na conciliação conta como fora da cópia: com Todos/Todas, as pessoas vão ao formulário do RH com "Sem centro de custo"', async () => {
  const absent = CENTERS.find((center) => center.code === 'CC.A');
  absent.absentFromSource = true;
  try {
    const { env, service } = await setup();
    const campaignId = await openApproved(env, service, { ...CAMPAIGN, locationCode: null });
    const { progress } = await service.getCampaign(env.as('rh'), campaignId);
    assert.ok(!progress.some((item) => item.form.ownerLogin === 'gestor.ficticio' && item.form.costCenters.includes('CC.A')));
    const rhForm = progress.find((item) => item.form.ownerUserId === null).form;
    assert.deepEqual(
      rhForm.rows.filter((row) => ['c1', 'c2'].includes(row.collaboratorId)).map((row) => row.costCenterMark),
      ['Sem centro de custo', 'Sem centro de custo'],
    );
  } finally {
    delete absent.absentFromSource;
  }
});
