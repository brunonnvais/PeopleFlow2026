// 1.2.10 (Bruno, 07/12) — gestor de cada centro de custo em 3 formas: a ficha; só o nome provisório (sem cadastro); o
// usuário só para aprovar (registro de gestores, inalterado). Toda mudança vai à fila e outra pessoa do RH aprova (P-94),
// inclusive trocar o nome pela ficha. Carga por planilha com prévia e UM pedido. Dados e centros de custo FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { payrollFields } from '../../helpers/collaborator-fixtures.js';
import { testCostCenters, TEST_COST_CENTERS } from '../../helpers/synthetic.js';
import { collaboratorKey } from '../../../src/server/core/collaborators/collaborator.js';
import {
  createManagerPeopleService,
  managerPeopleExecutor,
  MANAGER_PEOPLE_QUEUE_MODULE,
  PROVISIONAL_BANNER,
} from '../../../src/server/core/org-chart/manager-people-service.js';
import { createMemoryCostCenterManagerPersonStore } from '../../../src/server/adapters/memory/memory-cost-center-manager-person-store.js';
import { AccessDeniedError, PendingApprovalError, ValidationError } from '../../../src/server/core/shared/errors.js';

const ACTIVE_CENTERS = TEST_COST_CENTERS.filter((record) => record.status === 'ATIVO').length;

async function setup() {
  const env = await createApprovalWorld();
  const store = env.world.track(createMemoryCostCenterManagerPersonStore());
  const service = createManagerPeopleService({
    store,
    costCenters: testCostCenters,
    collaborators: env.collaboratorStore,
    managers: env.managerStore,
    userOf: async (userId) => {
      const user = await env.world.store.getUser(userId);
      return user ? { ...user, login: await env.users.loginOf(userId) } : null;
    },
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    transaction: env.world.transaction,
    pendingFor: (lockKey) => env.approvals.pendingFor(lockKey),
  });
  env.approvals.registerExecutor(MANAGER_PEOPLE_QUEUE_MODULE, managerPeopleExecutor(service));
  return { env, store, service };
}

async function addPerson(env, n, overrides = {}) {
  const record = {
    id: `c${n}`,
    ...payrollFields(n),
    registration: `M-${n}`,
    admissionDate: '2024-03-01',
    jobFunction: 'Coordenador',
    employmentType: 'CLT',
    status: 'active',
    version: 1,
    ...overrides,
  };
  await env.collaboratorStore.insert(record, collaboratorKey(record));
  return record;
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

const decide = async (env, key, id, decision = 'approve') => {
  const { version } = await env.approvalStore.get(id);
  const reason = decision === 'reject' ? 'Teste' : undefined;
  return env.approvals.decide(env.as(key), id, { decision, reason, expectedVersion: version }, `corr-${key}`);
};

const table = (rows) => ({
  header: ['Centro de custo', 'Gestor', 'Empresa', 'Matrícula'],
  records: rows.map((values, index) => ({ line: index + 2, values })),
});

test('GP-TC-001 quadro: sem nada, todos os centros ativos "sem gestor" e sem faixa; só quem vê o organograma', async () => {
  const { env, service } = await setup();
  const board = await service.board(env.as('gestor'));
  assert.equal(board.rows.length, ACTIVE_CENTERS);
  assert.deepEqual(board.totals, { centros: ACTIVE_CENTERS, ficha: 0, provisorio: 0, soUsuario: 0, semGestor: ACTIVE_CENTERS });
  assert.equal(board.banner, null);
  assert.ok(!board.rows.some((row) => row.costCenter === 'FIC.09.999')); // inativo na cópia não entra
  await assert.rejects(service.board({ userId: 'u-ninguem', login: 'x' }), AccessDeniedError);
});

test('GP-TC-002 nome provisório: vai à fila, o RH (outra pessoa) aprova; o quadro mostra "provisório" e a faixa', async () => {
  const { env, service } = await setup();
  const id = await submit(() =>
    service.set(env.as('admin'), { costCenter: 'FIC.01.001', provisionalName: 'Gestora Fictícia Alfa' }, 0, 'c1'),
  );
  const { request } = await env.approvals.get(env.as('rh'), id);
  assert.equal(request.steps[0].kind, 'hr');
  assert.equal((await service.board(env.as('rh'))).totals.provisorio, 0); // nada muda antes da aprovação
  await decide(env, 'rh', id);
  const board = await service.board(env.as('rh'));
  const row = board.rows.find((item) => item.costCenter === 'FIC.01.001');
  assert.deepEqual(row.manager, { kind: 'provisorio', name: 'Gestora Fictícia Alfa', collaboratorId: null });
  assert.equal(board.totals.provisorio, 1);
  assert.equal(board.banner, PROVISIONAL_BANNER);
});

test('GP-TC-003 trocar o nome provisório pela ficha passa pela aprovação; aprovado, a faixa sai', async () => {
  const { env, service } = await setup();
  const person = await addPerson(env, 7);
  await decide(
    env,
    'rh',
    await submit(() => service.set(env.as('admin'), { costCenter: 'FIC.01.001', provisionalName: 'Gestora Fictícia Alfa' }, 0, 'c1')),
  );
  const id = await submit(() => service.set(env.as('admin'), { costCenter: 'FIC.01.001', collaboratorId: person.id }, 1, 'c2'));
  const { request } = await env.approvals.get(env.as('rh'), id);
  assert.match(request.label, /trocar o nome provisório pela ficha/);
  assert.equal((await service.board(env.as('rh'))).banner, PROVISIONAL_BANNER); // ainda o nome até aprovar
  await decide(env, 'rh', id);
  const board = await service.board(env.as('rh'));
  assert.deepEqual(board.rows.find((item) => item.costCenter === 'FIC.01.001').manager, {
    kind: 'ficha',
    name: person.name,
    collaboratorId: person.id,
  });
  assert.equal(board.banner, null);
});

test('GP-TC-004 regras: ficha OU nome (nunca os dois nem nenhum); ficha desligada recusada; centro inativo recusado; quem pede não aprova', async () => {
  const { env, service } = await setup();
  const person = await addPerson(env, 8);
  const gone = await addPerson(env, 9, { status: 'terminated', terminationDate: '2025-01-31', terminationReason: 'Pedido de demissão' });
  await assert.rejects(
    service.set(env.as('admin'), { costCenter: 'FIC.01.001', collaboratorId: person.id, provisionalName: 'X Y' }, 0, 'c'),
    (error) => error instanceof ValidationError && error.code === 'one-kind',
  );
  await assert.rejects(service.set(env.as('admin'), { costCenter: 'FIC.01.001' }, 0, 'c'), (error) => error.code === 'one-kind');
  await assert.rejects(
    service.set(env.as('admin'), { costCenter: 'FIC.01.001', collaboratorId: gone.id }, 0, 'c'),
    (error) => error.code === 'terminated-collaborator',
  );
  await assert.rejects(
    service.set(env.as('admin'), { costCenter: 'FIC.09.999', provisionalName: 'Nome Fictício' }, 0, 'c'),
    (error) => error.code === 'not-in-copy',
  );
  await assert.rejects(
    service.set(env.as('dp'), { costCenter: 'FIC.01.001', provisionalName: 'Nome Fictício' }, 0, 'c'),
    AccessDeniedError,
  );
  const id = await submit(() => service.set(env.as('rh'), { costCenter: 'FIC.01.001', provisionalName: 'Nome Fictício' }, 0, 'c'));
  await assert.rejects(decide(env, 'rh', id)); // D51: quem pede não aprova
});

test('GP-TC-005 forma (c): só o usuário que aprova (registro de gestores) aparece como "só usuário"; com ficha ligada ao usuário, como ficha', async () => {
  const { env, service } = await setup();
  await decide(env, 'rh2', await submit(() => env.managers.set(env.as('rh'), { costCenter: 'FIC.02.001', userId: 'u-gestor' }, 0, 'c')));
  let row = (await service.board(env.as('rh'))).rows.find((item) => item.costCenter === 'FIC.02.001');
  assert.equal(row.manager.kind, 'usuario');
  assert.equal(row.approverLogin, 'gestor.ficticio');
  const person = await addPerson(env, 10);
  const user = await env.world.store.getUser('u-gestor');
  await env.world.store.saveUser({ ...user, collaboratorId: person.id }); // P-75: o login ligado à ficha
  row = (await service.board(env.as('rh'))).rows.find((item) => item.costCenter === 'FIC.02.001');
  assert.deepEqual(row.manager, { kind: 'ficha', name: person.name, collaboratorId: person.id });
});

test('GP-TC-006 planilha: prévia com ficha (Empresa + Matrícula), provisório e erros; tudo ou nada; um pedido; aprovado, grava', async () => {
  const { env, service } = await setup();
  const person = await addPerson(env, 11);
  const preview = await service.previewLoad(
    env.as('admin'),
    table([
      ['FIC.01.001 — Filial Fictícia · Administração', 'Quem Estiver Na Ficha', person.companyCode, person.registration],
      ['FIC.02.001', 'Gestor Provisório Fictício', '', ''],
      ['FIC.09.999', 'Centro Inativo', '', ''],
      ['FIC.03.001', 'Meia Chave', person.companyCode, ''],
      ['FIC.02.001', 'Repetido Fictício', '', ''],
    ]),
  );
  assert.deepEqual(
    preview.rows.map((row) => [row.line, row.status, row.forma]),
    [
      [2, 'nova', 'ficha'],
      [3, 'erro', 'provisorio'],
      [4, 'erro', null],
      [5, 'erro', null],
      [6, 'erro', 'provisorio'],
    ],
  );
  assert.equal(preview.rows[0].gestor, person.name); // o nome vem da ficha
  assert.match(preview.rows[1].error, /repetido/);
  await assert.rejects(
    service.submitLoad(env.as('admin'), table([['FIC.09.999', 'X Y', '', '']]), 'g.xlsx', 'c'),
    (error) => error.code === 'batch-has-errors',
  );

  const good = table([
    ['FIC.01.001', 'Quem Estiver Na Ficha', person.companyCode, person.registration],
    ['FIC.02.001', 'Gestor Provisório Fictício', '', ''],
  ]);
  const ok = await service.previewLoad(env.as('admin'), good);
  assert.equal(ok.totals.ficha, 1);
  assert.equal(ok.totals.provisorio, 1);
  assert.equal(ok.totals.semGestorDepois, ACTIVE_CENTERS - 2);
  const id = await submit(() => service.submitLoad(env.as('admin'), good, 'gestor-por-centro-de-custo.xlsx', 'c'));
  const { request } = await env.approvals.get(env.as('rh'), id);
  assert.match(request.label, /2 centros de custo; 1 por ficha, 1 provisórios/);
  await decide(env, 'rh', id);
  const board = await service.board(env.as('rh'));
  assert.equal(board.totals.ficha, 1);
  assert.equal(board.totals.provisorio, 1);
  assert.equal(board.totals.semGestor, ACTIVE_CENTERS - 2);
  // reenviar igual: nada novo
  await assert.rejects(service.submitLoad(env.as('admin'), good, 'g.xlsx', 'c'), (error) => error.code === 'nothing-to-change');
});

test('GP-TC-007 planilha aprovada depois de outra mudança no mesmo centro: recusa tudo (reprovar e enviar de novo)', async () => {
  const { env, service } = await setup();
  const load = await submit(() =>
    service.submitLoad(env.as('admin'), table([['FIC.03.001', 'Gestor Fictício Um', '', '']]), 'g.xlsx', 'c'),
  );
  await decide(
    env,
    'rh2',
    await submit(() => service.set(env.as('rh'), { costCenter: 'FIC.03.001', provisionalName: 'Outro Fictício' }, 0, 'c')),
  );
  await assert.rejects(decide(env, 'rh', load), /mudaram desde o envio/);
  const row = (await service.board(env.as('rh'))).rows.find((item) => item.costCenter === 'FIC.03.001');
  assert.equal(row.manager.name, 'Outro Fictício'); // nada da planilha foi gravado
});
