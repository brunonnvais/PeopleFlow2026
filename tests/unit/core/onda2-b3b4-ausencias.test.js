// Onda 2 / B3-B4 — Pedido de ausência na Central (gestor ou RH → DP) e saldos de férias (carga do DP). Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { payrollFields } from '../../helpers/collaborator-fixtures.js';
import { collaboratorKey } from '../../../src/server/core/collaborators/collaborator.js';
import { sequentialIds } from '../../helpers/synthetic.js';
import { AccessDeniedError, NotFoundError, PendingApprovalError, ValidationError } from '../../../src/server/core/shared/errors.js';
import { createMemoryAbsenceStore } from '../../../src/server/adapters/memory/memory-absence-store.js';
import { createMemoryHrRecordStore } from '../../../src/server/adapters/memory/memory-hr-record-store.js';
import { createMemoryHolidayBridgeStore } from '../../../src/server/adapters/memory/memory-holiday-bridge-store.js';
import { ABSENCE_MODULE, absenceExecutor, createAbsenceService } from '../../../src/server/core/absences/absence-service.js';
import {
  BALANCE_MODULE,
  createVacationBalanceService,
  vacationBalanceExecutor,
} from '../../../src/server/core/absences/vacation-balance-service.js';
import { MAX_ATTACHMENT_BYTES } from '../../../src/server/core/absences/absence-engine.js';

const CENTERS = [
  { code: 'FIC.01.001', status: 'ATIVO', companyCode: '91', branchCode: '01', locationCode: 'L1' },
  { code: 'FIC.02.001', status: 'ATIVO', companyCode: '91', branchCode: '02', locationCode: 'L2' },
];
const PEOPLE = [
  { id: 'c1', ...payrollFields(1, { costCenter: 'FIC.01.001' }), status: 'active', version: 1 },
  { id: 'c2', ...payrollFields(2, { costCenter: 'FIC.02.001' }), status: 'active', version: 1 },
  { id: 'c3', ...payrollFields(3, { costCenter: 'FIC.01.001' }), status: 'terminated', version: 1 },
];
const TYPES = [
  ['t-ferias', 'Férias fictícias', { requiresAttachment: false, usesVacationBalance: true, countMode: 'corridos', firstApprover: 'rh' }],
  ['t-folga', 'Folga fictícia', { requiresAttachment: false, usesVacationBalance: false, countMode: 'uteis', firstApprover: 'gestor' }],
  [
    't-atestado',
    'Afastamento fictício',
    { requiresAttachment: true, usesVacationBalance: false, countMode: 'corridos', firstApprover: 'rh' },
  ],
];
const PDF = new Uint8Array(Buffer.from('%PDF-1.4 MARCA-DO-CONTEUDO-DO-ANEXO'));

async function setup({ limit = null } = {}) {
  const env = await createApprovalWorld();
  for (const person of PEOPLE) await env.collaboratorStore.insert(person, collaboratorKey(person));
  await env.managerStore.save({ costCenter: 'FIC.01.001', userId: 'u-gestor', version: 1 }, 0);
  const hrStore = env.world.track(createMemoryHrRecordStore());
  for (const [id, name, data] of TYPES) {
    await hrStore.save(
      { id, register: 'absence-types', name, uniqueKey: name.toLowerCase(), data: { description: '', ...data }, active: true, version: 1 },
      0,
    );
  }

  await hrStore.save(
    {
      id: 'h1',
      register: 'holidays',
      name: 'Feriado fictício',
      uniqueKey: 'h1',
      data: { date: '2027-03-10', scopeLevel: 'empresa', scopeCode: '91' },
      active: true,
      version: 1,
    },
    0,
  );
  const store = env.world.track(createMemoryAbsenceStore());
  const bridgeStore = env.world.track(createMemoryHolidayBridgeStore());
  const deps = { authorizer: env.world.authorizer, gate: env.gate, audit: env.world.audit, transaction: env.world.transaction };
  const pendingRequests = () => env.approvals.pendingOfModule(ABSENCE_MODULE);
  const teamCostCenters = async (userId) =>
    (await env.managerStore.list()).filter((entry) => entry.userId === userId).map((entry) => entry.costCenter);
  const balances = createVacationBalanceService({
    ...deps,
    store,
    collaborators: env.collaboratorStore,
    pendingRequests,
    limitDays: async () => limit,
    teamCostCenters,
    newId: sequentialIds('carga'),
  });
  const service = createAbsenceService({
    ...deps,
    store,
    hrRecords: hrStore,
    collaborators: env.collaboratorStore,
    costCenters: async () => CENTERS,
    bridge: bridgeStore,
    teamCostCenters,
    pendingRequests,
    balances,
    canViewRequest: async (identity, requestId) => Boolean(await env.approvals.get(identity, requestId).catch(() => null)),
    collaboratorOfUser: async (userId) => (await env.world.store.getUser(userId))?.collaboratorId ?? null,
    newId: sequentialIds('ausencia'),
  });
  env.approvals.registerExecutor(ABSENCE_MODULE, absenceExecutor(service));
  env.approvals.registerExecutor(BALANCE_MODULE, vacationBalanceExecutor(balances));
  const grant = (profile, module, action) => env.world.store.addGrant({ profileId: env.world.profileIds.get(profile), module, action });
  for (const action of ['view', 'create']) {
    await grant('RH', 'absences', action);
    await grant('GESTOR', 'absences-team', action);
    await grant('RH', 'vacation-balances', action);
  }

  await grant('DP', 'absences', 'view');
  await grant('DP', 'vacation-balances', 'view');
  return { env, service, balances, store };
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
const stepsOf = async (env, id) => (await env.approvals.get(env.as('rh'), id)).request.steps.map((step) => step.kind);
const ask = (collaboratorId, typeId, from, to, attachmentId) => ({ collaboratorId, typeId, from, to, attachmentId });
const table = (rows) => ({
  header: ['CPF', 'Empresa', 'Saldo (dias)', 'Data de referência'],
  records: rows.map((values, index) => ({ line: index + 2, values })),
});

test('AUS-TC-020 folga (gestor → DP): pedida pelo RH vai ao gestor do centro de custo e depois ao DP; pedida pelo gestor, a primeira etapa cai no RH; quem pede não aprova', async () => {
  const { env, service } = await setup();
  const byRh = await submitted(() => service.submit(env.as('rh'), ask('c1', 't-folga', '2027-03-08', '2027-03-12'), 'c-1'));
  assert.deepEqual(await stepsOf(env, byRh), ['manager', 'dp']);
  const byManager = await submitted(() => service.submit(env.as('gestor'), ask('c1', 't-folga', '2027-04-05', '2027-04-06'), 'c-2'));
  assert.deepEqual(await stepsOf(env, byManager), ['hr', 'dp']);
  await assert.rejects(() => decide(env, 'gestor', byManager), AccessDeniedError); // D51

  await decide(env, 'gestor', byRh);
  assert.equal((await service.list(env.as('rh'))).find((row) => row.requestId === byRh).status, 'Na fila de aprovação');
  await decide(env, 'dp', byRh);
  const approved = (await service.list(env.as('rh'))).find((row) => row.requestId === byRh);
  // 08 a 12/03/2027: 5 dias úteis, menos o feriado da empresa em 10/03 → 4
  assert.deepEqual([approved.status, approved.days, approved.type], ['Aprovada', 4, 'Folga fictícia']);
  const { request } = await env.approvals.get(env.as('dp'), byRh);
  assert.match(request.label, /^Folga fictícia: Pessoa Fictícia 001, 08\/03\/2027 a 12\/03\/2027$/);
});

test('AUS-TC-021 escopo pela identidade: o gestor só pede e só vê a própria equipe; desligado não aparece; sem permissão, recusado', async () => {
  const { env, service } = await setup();
  await assert.rejects(() => service.submit(env.as('gestor'), ask('c2', 't-folga', '2027-03-08', '2027-03-08'), 'c'), NotFoundError);
  const options = await service.options(env.as('gestor'));
  assert.deepEqual(
    options.collaborators.map((item) => item.id),
    ['c1'],
  );
  assert.deepEqual(
    options.types.map((item) => item.name),
    ['Afastamento fictício', 'Férias fictícias', 'Folga fictícia'],
  );
  assert.deepEqual(
    (await service.options(env.as('rh'))).collaborators.map((item) => item.id),
    ['c1', 'c2'],
  );
  await submitted(() => service.submit(env.as('rh'), ask('c2', 't-folga', '2027-03-08', '2027-03-08'), 'c'));
  assert.equal((await service.list(env.as('gestor'))).length, 0);
  assert.equal((await service.list(env.as('rh'))).length, 1);
  await assert.rejects(() => service.options(env.as('gestorArea')), AccessDeniedError);
  await assert.rejects(() => service.submit(env.as('dp'), ask('c1', 't-folga', '2027-03-08', '2027-03-08'), 'c'), AccessDeniedError);
});

test('AUS-TC-022 sobreposição com pedido na fila e com ausência aprovada bloqueia; a prévia mostra os dias e o feriado como aviso', async () => {
  const { env, service } = await setup();
  const preview = await service.preview(env.as('rh'), ask('c1', 't-folga', '2027-03-08', '2027-03-12'));
  assert.deepEqual([preview.ok, preview.days, preview.breakdown.holidayDays], [true, 4, 1]);
  assert.deepEqual(
    preview.notices.map((item) => item.code),
    ['holiday-in-period'],
  );
  const first = await submitted(() => service.submit(env.as('rh'), ask('c1', 't-folga', '2027-03-08', '2027-03-12'), 'c-1'));
  await assert.rejects(
    () => service.submit(env.as('rh'), ask('c1', 't-folga', '2027-03-12', '2027-03-15'), 'c-2'),
    (error) => error instanceof ValidationError && error.code === 'absence-overlap',
  );
  await decide(env, 'gestor', first);
  await decide(env, 'dp', first);
  const again = await service.preview(env.as('rh'), ask('c1', 't-folga', '2027-03-11', '2027-03-11'));
  assert.deepEqual(
    again.errors.map((item) => item.code),
    ['absence-overlap'],
  );
  assert.equal((await service.preview(env.as('rh'), ask('c1', 't-folga', '2027-03-13', '2027-03-14'))).errors[0].code, 'no-counted-days');
});

test('AUS-TC-023 férias só com saldo: sem carga, recusado; carga aprovada pelo DP; pedido na fila reserva o saldo; acima do saldo, recusado', async () => {
  const { env, service, balances } = await setup();
  await assert.rejects(
    () => service.submit(env.as('rh'), ask('c1', 't-ferias', '2027-05-03', '2027-05-12'), 'c'),
    (error) => error.code === 'no-vacation-balance',
  );
  const load = await submitted(() =>
    balances.submitLoad(env.as('rh'), table([[PEOPLE[0].cpf, 'FIC-01', '30', '01/01/2027']]), 'saldos.csv', 'c-carga'),
  );
  assert.deepEqual(await stepsOf(env, load), ['dp']);
  await decide(env, 'dp', load);
  assert.equal(await balances.availableFor('c1'), 30);

  const vacation = await submitted(() => service.submit(env.as('rh'), ask('c1', 't-ferias', '2027-05-03', '2027-05-12'), 'c-f'));
  assert.equal(await balances.availableFor('c1'), 20); // 10 dias reservados pelo pedido na fila
  await assert.rejects(
    () => service.submit(env.as('rh'), ask('c1', 't-ferias', '2027-06-01', '2027-06-25'), 'c'),
    (error) => error.code === 'insufficient-vacation-balance',
  );
  await decide(env, 'rh2', vacation);
  await decide(env, 'dp', vacation);
  assert.equal(await balances.availableFor('c1'), 20); // agora usados (aprovada), não mais reservados
});

test('AUS-TC-024 anexo: exigido pelo tipo; PDF/JPG/PNG pelo conteúdo, até 10 MB; só quem enviou usa; baixar o anexo (atestado, com o CID) só com "Ver CID e anexo do atestado" (RH e DP, Tadeu 10/12): o gestor vê a ausência da equipe, não o anexo', async () => {
  const { env, service, store } = await setup();
  await assert.rejects(
    () => service.submit(env.as('rh'), ask('c1', 't-atestado', '2027-03-15', '2027-03-16'), 'c'),
    (error) => error.code === 'attachment-required',
  );
  await assert.rejects(
    () => service.uploadAttachment(env.as('rh'), new Uint8Array([0x4d, 0x5a, 1, 2])),
    (error) => error.code === 'attachment-kind',
  );
  const big = new Uint8Array(MAX_ATTACHMENT_BYTES + 1);
  big.set(PDF);
  await assert.rejects(
    () => service.uploadAttachment(env.as('rh'), big),
    (error) => error.message === 'O anexo passa de 10 MB.',
  );
  await assert.rejects(() => service.uploadAttachment(env.as('gestorArea'), PDF), AccessDeniedError);

  const file = await service.uploadAttachment(env.as('rh'), PDF);
  assert.deepEqual([file.mediaType, file.size], ['application/pdf', PDF.length]);
  await assert.rejects(
    () => service.submit(env.as('gestor'), ask('c1', 't-atestado', '2027-03-15', '2027-03-16', file.id), 'c'),
    AccessDeniedError,
  );
  const id = await submitted(() => service.submit(env.as('rh'), ask('c1', 't-atestado', '2027-03-15', '2027-03-16', file.id), 'c'));
  const { request } = await env.approvals.get(env.as('rh'), id);
  assert.equal(request.after.anexo, 'PDF, 1 KB');
  assert.ok(!JSON.stringify(request).includes('MARCA-DO-CONTEUDO'), 'os bytes do anexo não vão para o pedido');
  assert.equal((await service.attachment(env.as('rh2'), file.id)).size, PDF.length);
  await decide(env, 'rh2', id);
  await decide(env, 'dp', id);
  assert.equal((await store.getAttachment(file.id)).absenceId, (await store.listAbsences({}))[0].id);
  assert.equal((await service.attachment(env.as('dp'), file.id)).size, PDF.length); // DP: vê todas e tem a permissão do atestado
  // Tadeu, 10/12 (ON2-9): o gestor vê a ausência da equipe (tipo, período), mas não o CID nem o anexo do atestado
  assert.ok((await service.list(env.as('gestor'))).some((row) => row.collaboratorId === 'c1'));
  await assert.rejects(() => service.attachment(env.as('gestor'), file.id), NotFoundError);
  await assert.rejects(() => service.attachment(env.as('gestorArea'), file.id), NotFoundError);
  await assert.rejects(() => service.attachment(env.as('diretoria'), file.id), NotFoundError); // vê o ponto, não o atestado
  // a permissão sozinha não basta: é preciso alcançar a ausência
  await env.world.store.addGrant({ profileId: env.world.profileIds.get('GESTOR'), module: 'absence-medical', action: 'view' });
  assert.equal((await service.attachment(env.as('gestor'), file.id)).size, PDF.length);
  await env.managerStore.save({ costCenter: 'FIC.01.001', userId: 'u-outro', version: 2 }, 1);
  await assert.rejects(() => service.attachment(env.as('gestor'), file.id), NotFoundError); // deixou de ser gestor do centro
});

test('AUS-TC-026 atestado (Bruno, 14/12): o titular abre o atestado dele sem a permissão (LGPD art. 18, II), nunca o de outro; o gestor continua sem abrir; toda abertura fica na trilha de acesso a dado restrito, sem o conteúdo', async () => {
  const { env, service } = await setup();
  // usuários fictícios ligados ao cadastro (L8), sem nenhum grupo: c1 é o titular do atestado; c2 é outra pessoa
  await env.world.store.saveUser({ id: 'u-titular', active: true, profileIds: [], collaboratorId: 'c1' });
  await env.world.store.saveUser({ id: 'u-outro-colab', active: true, profileIds: [], collaboratorId: 'c2' });
  const titular = { userId: 'u-titular', login: 'titular.ficticio' };

  const file = await service.uploadAttachment(env.as('rh'), PDF);
  const id = await submitted(() => service.submit(env.as('rh'), ask('c1', 't-atestado', '2027-03-15', '2027-03-16', file.id), 'c'));
  assert.equal((await service.attachment(titular, file.id, 'corr-fila')).size, PDF.length); // ainda na fila
  await decide(env, 'rh2', id);
  await decide(env, 'dp', id);
  assert.equal((await service.attachment(titular, file.id, 'corr-titular')).size, PDF.length);
  await assert.rejects(() => service.attachment({ userId: 'u-outro-colab' }, file.id), NotFoundError);
  await assert.rejects(() => service.attachment(env.as('gestor'), file.id), NotFoundError);
  assert.equal((await service.attachment(env.as('dp'), file.id, 'corr-dp')).size, PDF.length);

  const trail = (await env.world.audit.list()).filter((entry) => entry.entityType === 'restricted-access');
  assert.deepEqual(
    trail.map((entry) => [entry.actorUserId, entry.operation, entry.after.data, entry.after.where, entry.correlationId]),
    [
      ['u-titular', 'view', 'medical', 'Ausências — anexo', 'corr-fila'],
      ['u-titular', 'view', 'medical', 'Ausências — anexo', 'corr-titular'],
      ['u-dp', 'view', 'medical', 'Ausências — anexo', 'corr-dp'],
    ],
  );
  assert.ok(!JSON.stringify(trail).includes('MARCA-DO-CONTEUDO'), 'a trilha nunca guarda o conteúdo do anexo');
  assert.ok(!JSON.stringify(trail).includes(PEOPLE[0].cpf), 'nem o CPF');
});

test('AUS-TC-025 carga de saldos: prévia linha a linha (CPF mascarado), tudo ou nada, repetido é erro; a mesma planilha de novo não muda nada', async () => {
  const { env, balances } = await setup();
  const bad = await balances.preview(
    env.as('rh'),
    table([
      [PEOPLE[0].cpf, 'FIC-01', '30', '01/01/2027'],
      ['11111111111', 'FIC-01', '10', '01/01/2027'],
      [PEOPLE[1].cpf, 'OUTRA', '10', '01/01/2027'],
      [PEOPLE[1].cpf, 'FIC-01', '400', '31/02/2027'],
      [PEOPLE[0].cpf, 'FIC-01', '12', '01/01/2027'],
    ]),
  );
  assert.deepEqual(bad.totals, { linhas: 5, novas: 0, alteradas: 0, iguais: 0, erros: 5 });
  assert.match(bad.rows[0].error, /repetido/);
  assert.match(bad.rows[2].error, /nesta empresa/);
  for (const row of bad.rows) for (const person of PEOPLE) assert.ok(!JSON.stringify(row).includes(person.cpf));
  await assert.rejects(
    () => balances.submitLoad(env.as('rh'), table([['11111111111', 'FIC-01', '1', '01/01/2027']]), 'x.csv', 'c'),
    (error) => error.code === 'batch-has-errors',
  );
  await assert.rejects(
    () => balances.preview(env.as('rh'), { header: ['CPF', 'Saldo'], records: [] }),
    (error) => error.code === 'missing-columns',
  );
  await assert.rejects(() => balances.preview(env.as('dp'), table([])), AccessDeniedError);

  const good = table([
    [PEOPLE[0].cpf, 'FIC-01', '30', '01/01/2027'],
    [PEOPLE[1].cpf, 'fic-01', '15', '2027-01-01'],
  ]);
  await decide(env, 'dp', await submitted(() => balances.submitLoad(env.as('rh'), good, 'saldos.csv', 'c-1')));
  await assert.rejects(
    () => balances.submitLoad(env.as('rh'), good, 'saldos.csv', 'c-2'),
    (error) => error.code === 'nothing-to-change',
  );
  const changed = await balances.preview(env.as('rh'), table([[PEOPLE[0].cpf, 'FIC-01', '25', '01/02/2027']]));
  assert.deepEqual([changed.rows[0].status, changed.rows[0].anterior], ['alterada', '30 dias em 01/01/2027']);
});

test('AUS-TC-026 alerta de dias acumulados só com o limite (ON2-5): sem valor, nenhum alerta; com valor, quem passa aparece', async () => {
  const none = await setup();
  await decide(
    none.env,
    'dp',
    await submitted(() =>
      none.balances.submitLoad(none.env.as('rh'), table([[PEOPLE[0].cpf, 'FIC-01', '30', '01/01/2027']]), 's.csv', 'c'),
    ),
  );
  const withoutLimit = await none.balances.list(none.env.as('rh'));
  assert.equal(withoutLimit.limit, null);
  assert.match(withoutLimit.limitNote, /^Sem limite definido/);
  assert.deepEqual(
    withoutLimit.rows.map((row) => [row.collaboratorId, row.available, row.alert]),
    [
      ['c1', 30, null],
      ['c2', null, null],
    ],
  );
  assert.deepEqual(
    (await none.balances.list(none.env.as('gestor'))).rows.map((row) => row.collaboratorId),
    ['c1'],
  ); // só a equipe

  const limited = await setup({ limit: 20 });
  await decide(
    limited.env,
    'dp',
    await submitted(() =>
      limited.balances.submitLoad(limited.env.as('rh'), table([[PEOPLE[0].cpf, 'FIC-01', '30', '01/01/2027']]), 's.csv', 'c'),
    ),
  );
  assert.equal((await limited.balances.list(limited.env.as('rh'))).rows[0].alert, 'Passa do limite em 10 dias');
});

test('AUS-TC-027 listas no grid padrão (F38): página, filtro pela situação, ordem e coluna desconhecida recusada; o escopo vale antes do grid', async () => {
  const { env, service, balances } = await setup();
  await decide(
    env,
    'dp',
    await submitted(() => balances.submitLoad(env.as('rh'), table([[PEOPLE[0].cpf, 'FIC-01', '30', '01/01/2027']]), 's.csv', 'c')),
  );
  const all = await balances.grid(env.as('rh'), new URLSearchParams());
  assert.deepEqual([all.total, all.page, all.pageSize, all.limitNote.startsWith('Sem limite definido')], [2, 1, 25, true]);
  assert.deepEqual(all.rows[0], {
    id: 'c1',
    colaborador: all.rows[0].colaborador,
    centrocusto: 'FIC.01.001',
    saldo: 'carregado',
    saldoreferencia: 30,
    datareferencia: '2027-01-01',
    disponivel: 30,
    alerta: null,
  });
  const missing = await balances.grid(env.as('rh'), new URLSearchParams('filtro.saldo=sem'));
  assert.deepEqual(
    missing.rows.map((row) => row.id),
    ['c2'],
  );
  const paged = await balances.grid(env.as('rh'), new URLSearchParams('tamanho=5&pagina=2'));
  assert.deepEqual([paged.total, paged.rows.length], [2, 0]);
  await assert.rejects(() => balances.grid(env.as('rh'), new URLSearchParams('filtro.cpf=1')), ValidationError); // CPF não é coluna
  assert.deepEqual(
    (await balances.grid(env.as('gestor'), new URLSearchParams())).rows.map((row) => row.id),
    ['c1'],
  ); // só a equipe

  const byRh = await submitted(() => service.submit(env.as('rh'), ask('c1', 't-folga', '2027-03-08', '2027-03-12'), 'c-1'));
  const byRh2 = await submitted(() => service.submit(env.as('rh'), ask('c2', 't-folga', '2027-05-03', '2027-05-04'), 'c-2'));
  const list = await service.grid(env.as('rh'), new URLSearchParams());
  assert.deepEqual(
    list.rows.map((row) => [row.id, row.situacao, row.inicio]),
    [
      [byRh2, 'fila', '2027-05-03'],
      [byRh, 'fila', '2027-03-08'],
    ],
  ); // mais recente primeiro
  assert.equal((await service.grid(env.as('rh'), new URLSearchParams('filtro.situacao=aprovada'))).total, 0);
  assert.deepEqual(
    (await service.grid(env.as('gestor'), new URLSearchParams())).rows.map((row) => row.id),
    [byRh],
  ); // só a equipe
});

test('AUS-TC-028 calendário do mês (C3): quem não é esperado (aprovada, na fila), feriados do escopo; o gestor só vê a equipe', async () => {
  const { env, service } = await setup();
  const id = await submitted(() => service.submit(env.as('rh'), ask('c1', 't-folga', '2027-03-30', '2027-04-02'), 'c'));
  const queued = await service.calendar(env.as('gestor'), '2027-03');
  assert.deepEqual([queued.from, queued.to, queued.inScope], ['2027-03-01', '2027-03-31', 1]);
  assert.deepEqual(
    queued.people.map((person) => person.entries),
    [[{ from: '2027-03-30', to: '2027-03-31', kind: 'fila', label: 'Folga fictícia' }]],
  );
  assert.deepEqual(queued.holidays, [{ date: '2027-03-10', names: ['Feriado fictício'] }]);

  await decide(env, 'gestor', id);
  await decide(env, 'dp', id);
  const april = await service.calendar(env.as('rh'), '2027-04');
  assert.deepEqual(
    april.people.map((person) => [person.id, person.entries[0].from, person.entries[0].to, person.entries[0].kind]),
    [['c1', '2027-04-01', '2027-04-02', 'ausencia']],
  );
  assert.equal((await service.calendar(env.as('gestor'), '2027-05')).people.length, 0);
  await assert.rejects(() => service.calendar(env.as('rh'), '2027-13'), ValidationError);
  await assert.rejects(() => service.calendar(env.as('admin'), '2027-03'), AccessDeniedError);
});
