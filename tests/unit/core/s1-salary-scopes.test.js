// 1.1-S1 — alcances de "Salário × ver" (T-16), aprovação da carga com salário (N-1), P-139 (salário preenchido pela carga)
// e os campos que diferem (N-3). Só dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSalaryAccess, salaryManagerStep } from '../../../src/server/core/collaborators/salary-access.js';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { USERS } from '../../helpers/access-world.js';
import { createImportEngine, initialLoadExecutor } from '../../../src/server/core/import/import-engine.js';
import { COLLABORATOR_LAYOUT, createCollaboratorImportTarget } from '../../../src/server/core/import/collaborator-import.js';
import { createMemoryImportExecutionStore } from '../../../src/server/adapters/memory/memory-import-execution-store.js';
import { csvTableReader } from '../../../src/server/adapters/csv/csv-table-reader.js';
import { createApprovalQueueGate } from '../../../src/server/core/approvals/approval-queue-gate.js';
import { PendingApprovalError } from '../../../src/server/core/shared/errors.js';
import { fixedClock, sequentialIds } from '../../helpers/synthetic.js';
import { fictitiousCpf } from '../../helpers/collaborator-fixtures.js';
import { SALARY_FILL_WARNING } from '../../../src/server/core/import/import-engine.js';

const TEAM = 'FIC.02.001';
const OUTSIDE = 'FIC.03.001';
const removeGrant = (world, profile, module, action = 'view') =>
  world.store.removeGrant({ profileId: world.profileIds.get(profile), module, action });
// AG-6 (Tadeu, 16/11): o seed não dá mais "Salário da minha equipe × ver" ao GESTOR; estes testes o dão explicitamente, como
// o grupo "Visualiza salário" daria, para continuar cobrindo o alcance de equipe (T-16).
const grantTeamSalary = (world) =>
  world.store.addGrant({ profileId: world.profileIds.get('GESTOR'), module: 'salary-team', action: 'view' });

test('S1-TC-001 T-16: alcance total vê todos; alcance equipe só os centros de custo de que é gestor; sem permissão, ninguém', async () => {
  const { world, as } = await createApprovalWorld();
  await grantTeamSalary(world);
  const access = createSalaryAccess({
    authorizer: world.authorizer,
    teamCostCenters: async (userId) => (userId === USERS.gestor.id ? [TEAM] : []),
  });
  for (const key of ['rh', 'dp', 'diretoria', 'admin']) {
    assert.equal(await access.ofCostCenter(as(key), OUTSIDE), true, `${key}: alcance total (Q-T4)`);
  }

  assert.equal(await access.ofCollaborator(as('gestor'), { costCenter: TEAM }), true);
  assert.equal(await access.ofCollaborator(as('gestor'), { costCenter: 'fic.02.001' }), true, 'sem diferenciar maiúsculas');
  assert.equal(await access.ofCollaborator(as('gestor'), { costCenter: OUTSIDE }), false, 'fora da equipe');
  assert.equal(await access.ofCollaborator(as('gestor'), { costCenter: null }), false, 'sem centro de custo');
  assert.equal(await access.total(as('gestor')), false, 'o alcance de equipe não é o total (Cargos e salários continua fechado)');
  assert.equal(await access.ofCostCenter(as('gestorArea'), TEAM), false, 'sem nenhuma das duas permissões');
  await removeGrant(world, 'GESTOR', 'salary-team');
  assert.equal(await access.ofCollaborator(as('gestor'), { costCenter: TEAM }), false, 'gestor sem "Salário da minha equipe × ver"');
});

/** Pedido de teste com a etapa de salário do gestor (base dos 3 fluxos, D1). */
async function salaryRequest(env, costCenter, requestedBy = 'rh') {
  env.approvals.registerExecutor('salary-test', async () => ({ before: null, after: null, result: null }));
  try {
    await env.approvals.submit({
      module: 'salary-test',
      entityType: 'collaborator',
      operation: 'update',
      actorUserId: USERS[requestedBy].id,
      correlationId: 'c',
      proposal: {
        label: 'Mudança de salário (teste)',
        lockKey: `salary-test:${costCenter}`,
        before: null,
        after: null,
        routing: { steps: [salaryManagerStep(costCenter)] },
        replay: { action: 'noop', args: {} },
      },
    });
  } catch (error) {
    if (error instanceof PendingApprovalError) return error.details.requestId;
    throw error;
  }

  const [pending] = (await env.approvalStore.list?.()) ?? [];
  return pending?.id;
}

test('S1-TC-002 T-16: o gestor do centro de custo decide a etapa de salário da equipe; sem o alcance, aguarda; sem gestor, só o alcance total', async () => {
  const env = await createApprovalWorld();
  await grantTeamSalary(env.world);
  await env.managerStore.save({ costCenter: TEAM, userId: USERS.gestor.id, version: 1 }, 0);
  const id = await salaryRequest(env, TEAM);
  assert.ok(id, 'pedido criado');
  const asGestor = await env.approvals.get(env.as('gestor'), id);
  assert.equal(asGestor.request.steps[0].kind, 'manager');
  assert.equal(asGestor.canDecide, true, 'gestor com "Salário da minha equipe × ver"');

  await removeGrant(env.world, 'GESTOR', 'salary-team');
  const waiting = await env.approvals.get(env.as('gestor'), id);
  assert.equal(waiting.canDecide, false);
  assert.deepEqual(waiting.waiting, ['Aguarda decisão de quem pode ver salário.']);

  // Sem gestor no centro de custo: a reserva (RH) exige o alcance total.
  const fallbackId = await salaryRequest(env, OUTSIDE, 'dp');
  const step = (await env.approvals.get(env.as('rh'), fallbackId)).request.steps[0];
  assert.deepEqual([step.kind, step.requires.module], ['hr', 'salary']);
  assert.equal((await env.approvals.get(env.as('rh'), fallbackId)).canDecide, true);
  await removeGrant(env.world, 'RH', 'salary');
  const rhWithout = await env.approvals.get(env.as('rh'), fallbackId);
  assert.deepEqual([rhWithout.canDecide, rhWithout.waiting], [false, ['Aguarda decisão de quem pode ver salário.']]);
});

// ---- Carga (N-1, P-139, N-3) sobre a fila de aprovação, como em f40-import.test.js.
const HEADER = 'cpf;código da empresa;nome;centro de custo;departamento;turno;matrícula;admissão;função;vínculo;unidade;salário';
const lineOf = (n, registration, salary, { shift = '1º turno', status } = {}) =>
  [
    fictitiousCpf(n),
    'FIC-01',
    `Pessoa Fictícia ${n}`,
    TEAM,
    'Armazenagem',
    shift,
    registration,
    '01/03/2024',
    'Conferente',
    'CLT (teste)',
    'U',
    salary,
  ]
    .join(';')
    .concat(status ? `;${status}` : '');
const csv = (...lines) => [HEADER, ...lines].join('\n');
const source = (content) => ({ fileName: 'carga.csv', format: 'csv', origin: 'synthetic', content });

async function loadSetup() {
  const env = await createApprovalWorld();
  const gate = createApprovalQueueGate({ approvals: env.approvals });
  const engine = createImportEngine({
    layout: COLLABORATOR_LAYOUT,
    target: createCollaboratorImportTarget(env.collaborators),
    commitPolicy: 'all-or-nothing',
    executions: env.world.track(createMemoryImportExecutionStore()),
    tableReaders: [csvTableReader],
    authorizer: env.world.authorizer,
    gate,
    audit: env.world.audit,
    transaction: env.world.transaction,
    clock: fixedClock,
    newId: sequentialIds('exec'),
  });
  const load = initialLoadExecutor(engine);
  env.approvals.registerExecutor('imports', load.execute, load.hooks);
  const submit = async (executionId) => {
    try {
      await engine.submitForReview(env.as('rh'), executionId, 'c');
    } catch (error) {
      if (error instanceof PendingApprovalError) return error.details.requestId;
      throw error;
    }

    throw new Error('deveria virar pedido');
  };
  const checkAll = async (executionId) => {
    for (const { line } of (await engine.reviewView(env.as('dp'), executionId)).lines) {
      await engine.checkLine(env.as('dp'), executionId, line, { correct: true });
    }
  };
  const decide = async (requestId, who = 'dp') => {
    const { request } = await env.approvals.get(env.as(who), requestId);
    return env.approvals.decide(env.as(who), requestId, { decision: 'approve', expectedVersion: request.version }, 'c');
  };
  return { ...env, engine, submit, checkAll, decide };
}

test('S1-TC-003 N-1: carga com salário só é aprovada por quem tem "Salário × ver" (total); sem ela, "Aguarda…" e sem decidir; sem salário, como antes', async () => {
  const env = await loadSetup();
  await removeGrant(env.world, 'DP', 'salary'); // um DP sem a permissão (o seed dá, Q-T4)
  const withSalary = await env.engine.preview(env.as('rh'), source(csv(lineOf(701, 'S1-701', '4.500,00'), lineOf(702, 'S1-702', ''))));
  const requestId = await env.submit(withSalary.executionId);
  await env.checkAll(withSalary.executionId);
  const view = await env.approvals.get(env.as('dp'), requestId);
  assert.deepEqual([view.canDecide, view.waiting], [false, ['Aguarda decisão de quem pode ver salário.']]);
  assert.deepEqual(
    view.request.steps.map((step) => [step.kind, step.requires?.module ?? null]),
    [['load', 'salary']],
  );
  await assert.rejects(env.decide(requestId));
  assert.equal((await env.collaboratorStore.list()).length, 0);

  // Devolvida a permissão (o seed), o DP aprova e a carga grava.
  await env.world.store.addGrant({ profileId: env.world.profileIds.get('DP'), module: 'salary', action: 'view' });
  await env.decide(requestId);
  assert.equal((await env.collaboratorStore.list()).length, 2);

  // Sem salário em nenhuma linha: a etapa continua só "Importador × aprovar".
  const plain = await env.engine.preview(env.as('rh'), source(csv(lineOf(703, 'S1-703', ''))));
  const plainId = await env.submit(plain.executionId);
  const steps = (await env.approvals.get(env.as('dp'), plainId)).request.steps;
  assert.deepEqual(
    steps.map((step) => [step.kind, step.requires ?? null]),
    [['load', null]],
  );
});

test('S1-TC-004 P-139: já cadastrado sem salário e a carga traz salário → aviso "Salário será preenchido pela carga", entra no lote e grava; outra diferença é erro com os campos (N-3)', async () => {
  const env = await loadSetup();
  const first = await env.engine.preview(env.as('rh'), source(csv(lineOf(711, 'S1-711', ''), lineOf(712, 'S1-712', ''))));
  let requestId = await env.submit(first.executionId);
  await env.checkAll(first.executionId);
  await env.decide(requestId);

  const second = await env.engine.preview(env.as('rh'), source(csv(lineOf(711, 'S1-711', '3.200,00'), lineOf(713, 'S1-713', ''))));
  assert.deepEqual([second.totals.toCreate, second.totals.toFill, second.totals.invalid], [1, 1, 0]);
  const report = await env.engine.report(env.as('rh'), second.executionId);
  assert.ok(report.items.some((item) => item.code === 'salary-fill' && item.message === SALARY_FILL_WARNING && item.kind === 'warning'));
  assert.equal(report.previewRows.find((row) => row.data.registration === 'S1-711').status, 'fill');
  requestId = await env.submit(second.executionId);
  assert.equal(
    (await env.approvals.get(env.as('dp'), requestId)).request.steps[0].requires.module,
    'salary',
    'o lote passa a ter salário (N-1)',
  );
  await env.checkAll(second.executionId);
  await env.decide(requestId);
  const byRegistration = Object.fromEntries((await env.collaboratorStore.list()).map((record) => [record.registration, record]));
  assert.equal(byRegistration['S1-711'].salary, 3200);
  assert.equal(byRegistration['S1-711'].version, 2);
  assert.ok(byRegistration['S1-713']);
  const trail = (await env.world.audit.list({ entityType: 'collaborator' })).filter(
    (entry) => entry.entityId === byRegistration['S1-711'].id,
  );
  assert.equal(trail.at(-1).context.origin, 'initial-load');
  assert.deepEqual(trail.at(-1).sensitiveFields, ['salary']);

  // Salário já preenchido e diferente: erro "dados diferentes em: Salário" (mudança de salário é dos fluxos, D1).
  const changed = await env.engine.preview(env.as('rh'), source(csv(lineOf(711, 'S1-711', '9.999,00'))));
  assert.deepEqual(
    changed.errors.map(({ code, message }) => ({ code, message })),
    [{ code: 'exists-with-different-data', message: 'Já existe cadastro com a mesma chave e dados diferentes em: Salário.' }],
  );
  // Sem salário cadastrado, mas outra diferença junto: erro com os nomes dos campos, nunca os valores.
  const mixed = await env.engine.preview(env.as('rh'), source(csv(lineOf(712, 'S1-712', '2.000,00', { shift: '3º turno' }))));
  assert.equal(mixed.errors[0].message, 'Já existe cadastro com a mesma chave e dados diferentes em: Turno, Salário.');
  assert.ok(!JSON.stringify(mixed.errors).includes('3º turno') && !JSON.stringify(mixed.errors).includes('2.000'));
});

test('S1-TC-005 P-139: desligado sem salário não é preenchido pela carga (L-1): continua erro', async () => {
  const env = await loadSetup();
  const first = await env.engine.preview(env.as('rh'), source(csv(lineOf(721, 'S1-721', ''))));
  const requestId = await env.submit(first.executionId);
  await env.checkAll(first.executionId);
  await env.decide(requestId);
  const [record] = await env.collaboratorStore.list();
  await env.collaboratorStore.update(
    { ...record, status: 'terminated', version: record.version + 1 },
    `${record.cpf}|FIC-01`,
    record.version,
  );
  // Com "desligado" no arquivo, a linha já é recusada (P-37); com "ativo", a situação difere. Nos dois casos, nada é
  // preenchido (e o caso de uso ainda recusa desligado, se o cadastro mudar entre a prévia e a aprovação).
  for (const status of ['desligado', 'ativo']) {
    const content = [`${HEADER};situação`, lineOf(721, 'S1-721', '3.000,00', { status })].join('\n');
    const again = await env.engine.preview(env.as('rh'), source(content));
    assert.equal(again.totals.toFill, undefined, status);
    assert.equal(again.totals.invalid, 1, status);
  }
});

test('S1-TC-006 revisão: reativar grupo com salário é acesso sensível (Diretoria) e quem está nele não reativa (Q-T4)', async () => {
  const env = await createApprovalWorld();
  const { world, access, as } = env;
  await world.store.insertProfile({ id: 'g-sal', systemKey: null, code: 'SAL_TESTE', name: 'Salário (teste)', active: false, version: 1 });
  await world.store.addGrant({ profileId: 'g-sal', module: 'salary', action: 'view' });
  // O admin não está no grupo: vira pedido para a Diretoria (acesso sensível, S5/P-93).
  await assert.rejects(access.setProfileActive(as('admin'), 'g-sal', true, 1, 'c'), (error) => error instanceof PendingApprovalError);
  const [pending] = await env.approvalStore.list();
  assert.deepEqual(
    (await env.approvals.get(as('diretoria'), pending.id)).request.steps.map((step) => step.kind),
    ['access'],
  );
  // Com o admin no grupo: recusado (dar salário a si mesmo).
  await world.store.insertProfile({
    id: 'g-sal2',
    systemKey: null,
    code: 'SAL_TESTE2',
    name: 'Salário 2 (teste)',
    active: false,
    version: 1,
  });
  await world.store.addGrant({ profileId: 'g-sal2', module: 'salary-team', action: 'view' });
  const admin = await world.store.getUser(USERS.admin.id);
  await world.store.saveUser({ ...admin, profileIds: [...admin.profileIds, 'g-sal2'] });
  await assert.rejects(access.setProfileActive(as('admin'), 'g-sal2', true, 1, 'c'), { code: 'self-salary-grant' });
});

test('S1-TC-007 revisão: se o cadastro muda entre o envio e a aprovação e a carga passa a gravar salário fora do enviado, a aprovação recusa', async () => {
  const env = await loadSetup();
  const first = await env.engine.preview(env.as('rh'), source(csv(lineOf(731, 'S1-731', '2.500,00'))));
  let requestId = await env.submit(first.executionId);
  await env.checkAll(first.executionId);
  await env.decide(requestId);
  // A mesma linha (igual ao cadastro) + uma nova sem salário: o pedido nasce sem a etapa de salário.
  const second = await env.engine.preview(env.as('rh'), source(csv(lineOf(731, 'S1-731', '2.500,00'), lineOf(732, 'S1-732', ''))));
  requestId = await env.submit(second.executionId);
  assert.equal((await env.approvals.get(env.as('dp'), requestId)).request.steps[0].requires, undefined);
  // O salário do primeiro some do cadastro: na aprovação a linha viraria "preencher salário" (não enviada, com salário).
  const record = (await env.collaboratorStore.list()).find((item) => item.registration === 'S1-731');
  await env.collaboratorStore.update({ ...record, salary: null, version: record.version + 1 }, `${record.cpf}|FIC-01`, record.version);
  await env.checkAll(second.executionId);
  await assert.rejects(env.decide(requestId), { code: 'load-changed' });
  assert.equal((await env.collaboratorStore.list()).length, 1);
});
