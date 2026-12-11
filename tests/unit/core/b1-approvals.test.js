// b1 — Fila de aprovação (D10, D51; v2.4 6.9) no núcleo, com o portão da FILA. Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { insertChoiceReferences, payrollFields } from '../../helpers/collaborator-fixtures.js';
import { collaboratorKey } from '../../../src/server/core/collaborators/collaborator.js';
import {
  AccessDeniedError,
  ChangeNotApprovedError,
  PendingApprovalError,
  PendingChangeExistsError,
} from '../../../src/server/core/shared/errors.js';

const RECORD = {
  id: 'c1',
  ...payrollFields(1, { costCenter: 'FIC.01.001' }),
  registration: 'T-0001',
  admissionDate: '2024-03-01',
  jobFunction: 'Conferente',
  employmentType: 'CLT',
  unit: 'Unidade A',
  status: 'active',
  version: 1,
};

async function setup() {
  const env = await createApprovalWorld();
  await env.collaboratorStore.insert(RECORD, collaboratorKey(RECORD));
  // 1.1-ajustes-rh: as funções e os turnos que os testes usam na alteração já estão no cadastro
  await insertChoiceReferences(env.collaboratorStore, collaboratorKey, {
    jobFunctions: ['Supervisor', 'Líder'],
    shifts: ['2º turno', '3º turno'],
  });
  return env;
}

/** Envia e devolve o número do pedido (a alteração NÃO é aplicada: PendingApprovalError). */
async function submit(work) {
  try {
    await work();
  } catch (error) {
    if (error instanceof PendingApprovalError) return error.details.requestId;
    throw error;
  }

  throw new Error('Esperava o envio para aprovação.');
}

/** Decide com a versão atual do pedido (lida do repositório: quem não tem relação com o pedido nem o abre). */
const decide = async (env, key, id, decision, reason) => {
  const { version } = await env.approvalStore.get(id);
  return env.approvals.decide(env.as(key), id, { decision, reason, expectedVersion: version }, `corr-${key}`);
};

test('B1-TC-001 alteração do RH vira pedido (1.1-A1, T-11): o cadastro NÃO muda até aprovar; nada na trilha do colaborador', async () => {
  const env = await setup();
  const id = await submit(() => env.collaborators.update(env.as('rh'), 'c1', { name: 'Pessoa Renomeada' }, 1, 'c'));
  assert.equal((await env.collaboratorStore.findById('c1')).name, RECORD.name);
  assert.equal((await env.world.audit.list({ entityType: 'collaborator' })).length, 0);
  const { request } = await env.approvals.get(env.as('rh'), id);
  // 1.1-A1 (T-11): o RH gera; o DP aprova os dados cadastrais.
  assert.deepEqual([request.status, request.requestedByLogin, request.steps.map((step) => step.kind)], ['pending', 'rh.ficticio', ['dp']]);
  // O pedido fica na trilha (criado por quem gerou).
  const [created] = await env.world.audit.list({ entityType: 'approval-request' });
  assert.deepEqual([created.operation, created.actorUserId], ['create', 'u-rh']);
});

test('B1-TC-002 quem gerou não aprova nem reprova (D51), mesmo tendo a permissão de aprovar', async () => {
  const env = await setup();
  // 1.1-A1 (T-11): o RH gera a alteração; mesmo com "Aprovações (DP) × aprovar", não decide o próprio pedido.
  await env.world.store.addGrant({ profileId: env.world.profileIds.get('RH'), module: 'approvals-dp', action: 'approve' });
  const id = await submit(() => env.collaborators.update(env.as('rh'), 'c1', { name: 'Outro Nome' }, 1, 'c'));
  for (const decision of ['approve', 'reject']) {
    // QA do F8b: o motivo aparece (antes, o erro genérico de permissão).
    await assert.rejects(env.approvals.decide(env.as('rh'), id, { decision, reason: 'x', expectedVersion: 1 }, 'c'), {
      code: 'access-denied',
      message: 'Quem gerou o pedido não pode aprová-lo (D51).',
    });
  }

  assert.equal((await env.approvals.get(env.as('rh'), id)).canDecide, false);
  assert.equal((await env.approvals.listForDecision(env.as('rh'))).length, 0); // nem aparece em "Para eu decidir"
  assert.equal((await env.approvals.listForDecision(env.as('dp'))).length, 1);
});

test('B1-TC-003 gestão (desligamento, cargo, centro de custo) vai ao gestor do centro de custo; sem gestor ou gestor = quem gerou → outra área (A3)', async () => {
  const env = await setup();
  // Desligamento (o DP gera) sem gestor no registro: RH (1.1-A1, Q-T1: as duas etapas viram uma só).
  const noManager = await submit(() => env.collaborators.terminate(env.as('dp'), 'c1', 1, 'c'));
  const { request: r1 } = await env.approvals.get(env.as('dp'), noManager);
  assert.deepEqual(
    r1.steps.map((step) => [step.kind, step.label]),
    [['hr', 'RH (centro de custo sem gestor: FIC.01.001)']],
  );
  await decide(env, 'rh', noManager, 'reject', 'Teste de rota');

  // Alteração do RH sem gestor: a etapa do gestor vai para o DP (1.1-A1, T-11).
  const noManagerUpdate = await submit(() => env.collaborators.update(env.as('rh'), 'c1', { jobFunction: 'Supervisor' }, 1, 'c'));
  const { request: r2 } = await env.approvals.get(env.as('rh'), noManagerUpdate);
  assert.deepEqual(
    r2.steps.map((step) => [step.kind, step.label]),
    [['dp', 'DP (centro de custo sem gestor: FIC.01.001)']],
  );
  await decide(env, 'dp', noManagerUpdate, 'reject', 'Teste de rota');

  // Gestor atribuído ao centro de custo (sem diferenciar maiúsculas): o gestor decide; o DP não.
  await env.managerStore.save({ costCenter: 'fic.01.001', userId: 'u-gestor', version: 1 }, 0);
  for (const change of [{ jobFunction: 'Supervisor' }, { costCenter: 'FIC.01.001 ' }]) {
    const pending = await env.approvals.pendingFor('collaborator:c1');
    if (pending) await decide(env, 'gestor', pending.id, 'reject', 'limpeza');
    if (change.costCenter) continue; // só espaço: sem mudança, nada a pedir
    const id = await submit(() => env.collaborators.update(env.as('rh'), 'c1', change, 1, 'c'));
    const { request } = await env.approvals.get(env.as('gestor'), id);
    assert.deepEqual(
      request.steps.map((step) => [step.kind, step.approverLogin]),
      [['manager', 'gestor.ficticio']],
    );
    await assert.rejects(decide(env, 'dp', id, 'approve'), AccessDeniedError);
    await decide(env, 'gestor', id, 'approve');
    assert.equal((await env.collaboratorStore.findById('c1')).jobFunction, 'Supervisor');
  }

  // Desligamento com gestor (1.1-A1, Q-T1): o gestor E o RH aprovam; só muda depois das duas.
  const withManager = await submit(() => env.collaborators.terminate(env.as('dp'), 'c1', 2, 'c'));
  const { request: r4 } = await env.approvals.get(env.as('dp'), withManager);
  assert.deepEqual(
    r4.steps.map((step) => [step.kind, step.approverLogin ?? null]),
    [
      ['manager', 'gestor.ficticio'],
      ['hr', null],
    ],
  );
  assert.equal((await decide(env, 'gestor', withManager, 'approve')).status, 'pending');
  assert.equal((await env.collaboratorStore.findById('c1')).status, 'active');
  await decide(env, 'rh', withManager, 'reject', 'Teste de rota');

  // Gestor é quem gerou: a etapa vai para o RH (fundida com a etapa do RH).
  await env.world.store.addGrant({ profileId: env.world.profileIds.get('GESTOR'), module: 'collaborators', action: 'view' });
  await env.world.store.addGrant({ profileId: env.world.profileIds.get('GESTOR'), module: 'collaborator-termination', action: 'create' });
  const own = await submit(() => env.collaborators.terminate(env.as('gestor'), 'c1', 2, 'c'));
  const { request: r3 } = await env.approvals.get(env.as('gestor'), own);
  assert.deepEqual(
    r3.steps.map((step) => [step.kind, step.label]),
    [['hr', 'RH (o gestor é quem gerou: FIC.01.001)']],
  );
});

test('B1-TC-004 alteração mista (cargo + nome) e cadastro novo precisam das duas aprovações (P-91); o dado só muda na última', async () => {
  const env = await setup();
  await env.managerStore.save({ costCenter: 'FIC.01.001', userId: 'u-gestor', version: 1 }, 0);
  const id = await submit(() => env.collaborators.update(env.as('rh'), 'c1', { jobFunction: 'Líder', name: 'Nome Novo' }, 1, 'c'));
  const { request } = await env.approvals.get(env.as('rh'), id);
  // 1.1-A1 (T-11): o RH gera; gestão → gestor; o resto → DP.
  assert.deepEqual(
    request.steps.map((step) => step.kind),
    ['manager', 'dp'],
  );
  const half = await decide(env, 'gestor', id, 'approve');
  assert.equal(half.status, 'pending');
  assert.equal((await env.collaboratorStore.findById('c1')).jobFunction, 'Conferente');
  const done = await decide(env, 'dp', id, 'approve');
  assert.equal(done.status, 'approved');
  assert.deepEqual((({ jobFunction, name, version }) => [jobFunction, name, version])(await env.collaboratorStore.findById('c1')), [
    'Líder',
    'Nome Novo',
    2,
  ]);

  const input = {
    ...payrollFields(2, { costCenter: 'FIC.01.001' }),
    registration: 'T-0002',
    admissionDate: '2025-01-10',
    jobFunction: 'Porteiro',
    employmentType: 'CLT',
  };
  const newId = await submit(() => env.collaborators.register(env.as('rh'), input, 'c'));
  const { request: created } = await env.approvals.get(env.as('rh'), newId);
  assert.deepEqual(
    created.steps.map((step) => step.kind),
    ['manager', 'dp'],
  );
  assert.equal((await env.collaboratorStore.list()).length, 1 + 2); // + as 2 referências desligadas (1.1-ajustes-rh)
  await decide(env, 'gestor', newId, 'approve');
  const approved = await decide(env, 'dp', newId, 'approve');
  assert.equal((await env.collaboratorStore.list()).length, 2 + 2);
  assert.ok(approved.result.entityId);
});

test('B1-TC-005 aprovar aplica e a trilha registra quem gerou (ator) e quem aprovou, com o número do pedido', async () => {
  const env = await setup();
  const id = await submit(() => env.collaborators.update(env.as('rh'), 'c1', { shift: '2º turno' }, 1, 'corr-pedido'));
  await decide(env, 'dp', id, 'approve'); // 1.1-A1 (T-11): o RH gera; o DP aprova
  const [entry] = await env.world.audit.list({ entityType: 'collaborator' });
  assert.deepEqual(
    [entry.actorUserId, entry.context.actorLogin, entry.context.approvedBy, entry.context.approvalRef, entry.context.gate],
    ['u-rh', 'rh.ficticio', 'dp.ficticio', id, 'approval-queue'],
  );
  assert.deepEqual([entry.before.shift, entry.after.shift], ['1º turno', '2º turno']);
  assert.equal(entry.correlationId, 'corr-pedido');
});

test('B1-TC-006 reprovar exige motivo e não muda nada; depois de decidido, um novo pedido no registro é aceito', async () => {
  const env = await setup();
  // 1.1-A1 (T-11): o RH gera; o DP decide.
  const id = await submit(() => env.collaborators.update(env.as('rh'), 'c1', { shift: '3º turno' }, 1, 'c'));
  for (const reason of [undefined, '   ']) {
    await assert.rejects(decide(env, 'dp', id, 'reject', reason), { code: 'reason-required', message: 'Informe o motivo da reprovação.' });
  }

  const rejected = await decide(env, 'dp', id, 'reject', '  Turno   errado ');
  assert.deepEqual([rejected.status, rejected.reason], ['rejected', 'Turno errado']);
  assert.equal((await env.collaboratorStore.findById('c1')).shift, '1º turno');
  await assert.rejects(decide(env, 'dp', id, 'approve'), { code: 'already-decided' }); // já decidido: ninguém decide de novo
  await submit(() => env.collaborators.update(env.as('rh'), 'c1', { shift: '2º turno' }, 1, 'c')); // a trava saiu
});

test('B1-TC-007 duas alterações no mesmo registro: a segunda é bloqueada até decidir a primeira (P-92); cadastro novo pela chave', async () => {
  const env = await setup();
  // 1.1-A1 (T-11, Q-T1): a alteração é do RH; o desligamento, do DP — a trava vale entre os dois.
  const first = await submit(() => env.collaborators.update(env.as('rh'), 'c1', { shift: '2º turno' }, 1, 'c'));
  await assert.rejects(env.collaborators.terminate(env.as('dp'), 'c1', 1, 'c'), (error) => {
    assert.ok(error instanceof PendingChangeExistsError);
    assert.equal(error.details.requestId, first);
    return true;
  });
  const input = {
    ...payrollFields(3),
    registration: 'T-0003',
    admissionDate: '2025-01-10',
    jobFunction: 'Porteiro',
    employmentType: 'CLT',
  };
  const created = await submit(() => env.collaborators.register(env.as('rh'), input, 'c'));
  // 1.1-A1 (P-134): cadastro sem gestor no centro de custo → as duas etapas do DP viram uma só.
  assert.deepEqual(
    (await env.approvals.get(env.as('rh'), created)).request.steps.map((step) => [step.kind, step.label]),
    [['dp', 'DP (centro de custo sem gestor: 01.02.02.04)']],
  );
  // Mesma chave CPF + empresa (empresa só com outra grafia): bloqueado.
  await assert.rejects(
    env.collaborators.register(env.as('rh'), { ...input, companyCode: 'fic-01', registration: 'T-9' }, 'c'),
    PendingChangeExistsError,
  );
});

test('B1-TC-008 acesso sensível (S5, S9): pessoas do Gestor de área e de grupo com salário, e dar salário a um grupo → "acesso sensível"', async () => {
  const env = await setup();
  const gestorArea = env.world.profileIds.get('GESTOR_AREA');
  const id = await submit(() => env.access.setMember(env.as('admin'), gestorArea, 'u-gestor', true, 'c'));
  const { request } = await env.approvals.get(env.as('admin'), id);
  assert.deepEqual([request.steps[0].kind, request.label], ['access', 'Incluir gestor.ficticio no grupo GESTOR_AREA']);
  await assert.rejects(decide(env, 'rh', id, 'approve'), AccessDeniedError); // RH não aprova acesso sensível
  await decide(env, 'diretoria', id, 'approve'); // P-93
  assert.ok((await env.world.store.getUser('u-gestor')).profileIds.includes(gestorArea));

  // Grupo com salário: 1.1-S1 (Q-T4) o seed dá "Salário × ver" ao RH → incluir alguém no RH é acesso sensível.
  const rhGroup = env.world.profileIds.get('RH');
  const withSalary = await submit(() => env.access.setMember(env.as('admin'), rhGroup, 'u-gestor', true, 'c'));
  assert.equal((await env.approvals.get(env.as('admin'), withSalary)).request.steps[0].kind, 'access');

  // Grupo comum (fictício, sem salário): RH (P-94). Todos os grupos do seed têm salário ou são o Gestor de área.
  await env.world.store.insertProfile({
    id: 'perfil-comum',
    systemKey: null,
    code: 'COMUM',
    name: 'Comum (teste)',
    active: true,
    version: 1,
  });
  const normal = await submit(() => env.access.setMember(env.as('admin'), 'perfil-comum', 'u-gestor', true, 'c'));
  assert.equal((await env.approvals.get(env.as('admin'), normal)).request.steps[0].kind, 'hr');

  // Dar "Salário × ver" ao DP: acesso sensível; a matriz só muda depois de aprovada.
  // 1.1-S1 (Q-T4): o seed dá "Salário × ver" ao DP; aqui um DP sem a permissão.
  const dp = env.world.profileIds.get('DP');
  await env.world.store.removeGrant({ profileId: dp, module: 'salary', action: 'view' });
  const current = (await env.world.store.findGrants([dp])).map(({ module, action }) => ({ module, action }));
  const matrix = await submit(() => env.access.saveMatrix(env.as('admin'), dp, [...current, { module: 'salary', action: 'view' }], 1, 'c'));
  assert.equal((await env.approvals.get(env.as('admin'), matrix)).request.steps[0].kind, 'access');
  assert.equal(await env.world.authorizer.can(env.as('dp'), 'salary', 'view'), false);
  await decide(env, 'diretoria', matrix, 'approve');
  assert.equal(await env.world.authorizer.can(env.as('dp'), 'salary', 'view'), true);
  const grantEntry = (await env.world.audit.list({ entityType: 'profile' })).find((entry) => entry.operation === 'grant');
  assert.equal(grantEntry.context.approvedBy, 'diretoria.ficticio');
});

test('B1-TC-009 não dá para forjar a aprovação: "approval" de um pedido que a fila não está aplicando é recusado', async () => {
  const env = await setup();
  await assert.rejects(
    env.collaborators.update(env.as('rh'), 'c1', { shift: '2º turno' }, 1, 'c', { approval: { requestId: 'pedido-x', approvedBy: 'dp' } }),
    ChangeNotApprovedError,
  );
  assert.equal((await env.collaboratorStore.findById('c1')).shift, '1º turno');
});

test('B1-TC-010 aprovação revalida: se não puder ser aplicada, nada muda e o pedido segue pendente', async () => {
  const env = await setup();
  const id = await submit(() => env.collaborators.update(env.as('rh'), 'c1', { shift: '2º turno' }, 1, 'c'));
  // O RH (1.1-A1, T-11) perde a permissão de editar antes da aprovação: a reaplicação (como quem gerou) é recusada.
  await env.world.store.removeGrant({ profileId: env.world.profileIds.get('RH'), module: 'collaborators', action: 'edit' });
  await assert.rejects(decide(env, 'dp', id, 'approve'), AccessDeniedError);
  const { request } = await env.approvals.get(env.as('dp'), id);
  assert.deepEqual([request.status, request.steps[0].decision], ['pending', null]);
  assert.equal((await env.collaboratorStore.findById('c1')).shift, '1º turno');
});

test('B1-TC-011 quem não tem relação com o pedido recebe "não encontrado"; listas "decidir" e "minhas"', async () => {
  const env = await setup();
  // 1.1-A1 (T-11): o RH gera; o DP decide.
  const id = await submit(() => env.collaborators.update(env.as('rh'), 'c1', { shift: '2º turno' }, 1, 'c'));
  await assert.rejects(env.approvals.get(env.as('gestor'), id), { code: 'not-found' });
  assert.deepEqual(
    (await env.approvals.listMine(env.as('rh'))).map((request) => request.id),
    [id],
  );
  assert.deepEqual(await env.approvals.listMine(env.as('dp')), []);
  await decide(env, 'dp', id, 'approve');
  assert.equal((await env.approvals.listForDecision(env.as('dp'))).length, 0);
  assert.equal((await env.approvals.get(env.as('dp'), id)).request.status, 'approved'); // quem decidiu continua vendo
});

test('B1-TC-012 registro de gestores (P-89): o ADMIN pede, o RH aprova (P-94); só usuário ativo', async () => {
  const env = await setup();
  await assert.rejects(env.managers.set(env.as('admin'), { costCenter: 'FIC.02.001', userId: 'nao-existe' }, 0, 'c'), {
    code: 'invalid-manager',
  });
  await assert.rejects(env.managers.set(env.as('dp'), { costCenter: 'FIC.02.001', userId: 'u-gestor' }, 0, 'c'), AccessDeniedError);
  const id = await submit(() => env.managers.set(env.as('admin'), { costCenter: ' FIC.02.001 ', userId: 'u-gestor' }, 0, 'c'));
  assert.equal(await env.managerStore.find('FIC.02.001'), null);
  await decide(env, 'rh', id, 'approve');
  assert.deepEqual(await env.managerStore.find('fic.02.001'), { costCenter: 'FIC.02.001', userId: 'u-gestor', version: 1 });
});

test('DSP-TC-004 dispensa de registro de ponto pela fila (Bruno, 11/12): o RH pede, o DP aprova e só então grava; a trilha guarda quem pediu e quem aprovou', async () => {
  const env = await setup();
  const id = await submit(() => env.collaborators.setTimeClockExemption(env.as('rh'), 'c1', true, 1, 'c'));
  assert.equal((await env.collaboratorStore.findById('c1')).timeClockExempt, false); // nada muda até aprovar
  const { request } = await env.approvals.get(env.as('rh'), id);
  assert.deepEqual([request.requestedByLogin, request.steps.map((step) => step.kind)], ['rh.ficticio', ['dp']]);
  await assert.rejects(decide(env, 'rh', id, 'approve', null)); // quem pediu não aprova (D51)
  await decide(env, 'dp', id, 'approve', null);
  assert.equal((await env.collaboratorStore.findById('c1')).timeClockExempt, true);
  const [entry] = await env.world.audit.list({ entityType: 'collaborator' });
  assert.deepEqual(
    [entry.actorUserId, entry.before.timeClockExempt, entry.after.timeClockExempt, entry.context.approvedBy],
    ['u-rh', false, true, 'dp.ficticio'],
  );
  assert.equal(entry.context.approvalRef, id);
  assert.ok(entry.occurredAt);
});
