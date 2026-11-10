// 1.1-C (42; 6.1 A1–A7; E9 [DEF]) — Gestor por centro de custo sobre a cópia dos centros de custo, no núcleo, com o portão
// da FILA. Cópia FICTÍCIA (tests/helpers/synthetic.js: FIC.01.001, FIC.02.001 e FIC.03.001 ativos; FIC.09.999 inativo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { insertChoiceReferences, payrollFields } from '../../helpers/collaborator-fixtures.js';
import { collaboratorKey } from '../../../src/server/core/collaborators/collaborator.js';
import { AccessDeniedError, PendingApprovalError } from '../../../src/server/core/shared/errors.js';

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
  const reason = decision === 'reject' ? 'Teste: sem gestor ainda' : undefined;
  return env.approvals.decide(env.as(key), id, { decision, reason, expectedVersion: version }, `corr-${key}`);
};

const grid = async (env, key, params = {}) => env.managers.listGrid(env.as(key), new URLSearchParams(params));
const lines = (page) => page.rows.map((row) => [row.centrocusto, row.gestor, row.situacao]);

test('C-TC-001 a lista mostra TODOS os centros de custo ativos da cópia, com o gestor ou "sem gestor" (o inativo não entra)', async () => {
  const env = await createApprovalWorld();
  await env.managerStore.save({ costCenter: 'FIC.02.001', userId: 'u-gestor', version: 1 }, 0);
  const page = await grid(env, 'rh', { busca: 'FIC.0' }); // a cópia de teste tem também os códigos do simulador
  assert.deepEqual(lines(page), [
    ['FIC.01.001', 'sem gestor', 'sem-gestor'],
    ['FIC.02.001', 'gestor.ficticio', 'com-gestor'],
    ['FIC.03.001', 'sem gestor', 'sem-gestor'],
  ]);
  assert.equal(page.rows[0].descricao, 'Filial Fictícia · Sede Fictícia · Administração (fictícia)');
  assert.deepEqual([page.rows[1].versao, page.rows[1].foraDaCopia, page.rows[0].versao], [1, false, 0]);
  assert.deepEqual(lines(await grid(env, 'rh', { 'filtro.situacao': 'sem-gestor', busca: 'FIC.0' })).length, 2);
  assert.equal(page.columns.find((column) => column.key === 'situacao').type, 'list');
});

test('C-TC-002 só centro de custo ATIVO da cópia: fora da cópia ou inativo é recusado; grava o código como está na cópia', async () => {
  const env = await createApprovalWorld();
  await assert.rejects(env.managers.set(env.as('rh'), { costCenter: 'FIC.99.001', userId: 'u-gestor' }, 0, 'c'), {
    code: 'not-in-copy',
  });
  await assert.rejects(env.managers.set(env.as('rh'), { costCenter: 'FIC.09.999', userId: 'u-gestor' }, 0, 'c'), {
    code: 'not-in-copy',
  });
  await assert.rejects(env.managers.set(env.as('rh'), { costCenter: 'FIC.01.001', userId: 'nao-existe' }, 0, 'c'), {
    code: 'invalid-manager',
  });
  const id = await submit(() => env.managers.set(env.as('rh'), { costCenter: ' fic.01.001 ', userId: 'u-gestor' }, 0, 'c'));
  assert.equal(await env.managerStore.find('FIC.01.001'), null); // só depois de aprovar
  await decide(env, 'rh2', id);
  assert.deepEqual(await env.managerStore.find('FIC.01.001'), { costCenter: 'FIC.01.001', userId: 'u-gestor', version: 1 });
});

test('C-TC-003 um, e só um, gestor (E9): trocar é pedir a troca (versão), retirar também; o gestor atual é recusado na troca', async () => {
  const env = await createApprovalWorld();
  await env.managerStore.save({ costCenter: 'FIC.01.001', userId: 'u-gestor', version: 1 }, 0);
  await assert.rejects(env.managers.set(env.as('rh'), { costCenter: 'FIC.01.001', userId: 'u-gestor-area' }, 0, 'c'), {
    name: 'ConcurrencyError',
  }); // "definir" sobre quem já tem gestor: a tela precisa da versão atual
  await assert.rejects(env.managers.set(env.as('rh'), { costCenter: 'FIC.01.001', userId: 'u-gestor' }, 1, 'c'), {
    code: 'same-manager',
    message: 'O gestor escolhido já é o atual.',
  }); // QA da C
  const swap = await submit(() => env.managers.set(env.as('rh'), { costCenter: 'FIC.01.001', userId: 'u-gestor-area' }, 1, 'c'));
  const { request } = await env.approvals.get(env.as('rh2'), swap);
  assert.deepEqual([request.before.manager, request.after.manager], ['gestor.ficticio', 'gestorArea.ficticio']);
  await decide(env, 'rh2', swap);
  assert.equal((await env.managerStore.find('FIC.01.001')).userId, 'u-gestor-area');
  const removal = await submit(() => env.managers.remove(env.as('rh'), 'FIC.01.001', 2, 'c'));
  await decide(env, 'rh2', removal);
  assert.equal(await env.managerStore.find('FIC.01.001'), null);
});

test('C-TC-004 registro antigo fora da cópia: "fora da cópia — revise"; pode ser retirado, não trocado; nada some sozinho', async () => {
  const env = await createApprovalWorld();
  await env.managerStore.save({ costCenter: 'Centro antigo (b1)', userId: 'u-gestor', version: 1 }, 0);
  await env.managerStore.save({ costCenter: 'FIC.09.999', userId: 'u-gestor', version: 1 }, 0);
  const outside = (await grid(env, 'rh', { 'filtro.situacao': 'fora-da-copia' })).rows;
  assert.deepEqual(
    outside.map((row) => [row.centrocusto, row.descricao, row.gestor, row.foraDaCopia]),
    [
      ['Centro antigo (b1)', 'Não está na cópia dos centros de custo', 'gestor.ficticio', true],
      ['FIC.09.999', 'Filial Fictícia · Sede Fictícia · Encerrado (fictício) (inativo na cópia)', 'gestor.ficticio', true],
    ],
  );
  await assert.rejects(env.managers.set(env.as('rh'), { costCenter: 'Centro antigo (b1)', userId: 'u-gestor-area' }, 1, 'c'), {
    code: 'outside-copy',
  });
  const id = await submit(() => env.managers.remove(env.as('rh'), 'centro antigo (b1)', 1, 'c'));
  await decide(env, 'rh2', id);
  assert.equal(await env.managerStore.find('Centro antigo (b1)'), null);
  assert.equal((await grid(env, 'rh', { 'filtro.situacao': 'fora-da-copia' })).total, 1);
});

test('C-TC-005 permissões (P-127): RH e ADMIN pedem; outra pessoa do RH aprova; DP e Gestor de área só veem; DIRETORIA não vê', async () => {
  const env = await createApprovalWorld();
  const id = await submit(() => env.managers.set(env.as('rh'), { costCenter: 'FIC.01.001', userId: 'u-gestor' }, 0, 'c'));
  await assert.rejects(decide(env, 'rh', id), AccessDeniedError); // quem pediu não aprova
  await decide(env, 'rh2', id);
  for (const key of ['dp', 'gestorArea']) {
    assert.equal((await grid(env, key)).canEdit, false, key);
    await assert.rejects(env.managers.set(env.as(key), { costCenter: 'FIC.02.001', userId: 'u-gestor' }, 0, 'c'), AccessDeniedError);
    await assert.rejects(env.managers.remove(env.as(key), 'FIC.01.001', 1, 'c'), AccessDeniedError);
  }

  for (const key of ['rh', 'admin']) assert.equal((await grid(env, key)).canEdit, true, key);
  // QA da C: CSV só para RH e DP.
  for (const key of ['gestorArea', 'admin'])
    await assert.rejects(env.managers.exportCsv(env.as(key), new URLSearchParams()), AccessDeniedError);
  for (const key of ['rh', 'dp']) assert.equal((await grid(env, key)).canExport, true, key);
  await assert.rejects(grid(env, 'diretoria'), AccessDeniedError);
  await assert.rejects(grid(env, 'gestor'), AccessDeniedError);
  const byAdmin = await submit(() => env.managers.set(env.as('admin'), { costCenter: 'FIC.02.001', userId: 'u-gestor' }, 0, 'c'));
  assert.deepEqual(
    (await env.approvals.get(env.as('rh'), byAdmin)).request.steps.map((step) => step.kind),
    ['hr'],
  );
});

test('C-TC-006 histórico por centro de custo: definido, trocado e retirado, com quem pediu e quem aprovou; RH vê (mantém)', async () => {
  const env = await createApprovalWorld();
  await decide(env, 'rh2', await submit(() => env.managers.set(env.as('rh'), { costCenter: 'FIC.03.001', userId: 'u-gestor' }, 0, 'c')));
  await decide(
    env,
    'rh2',
    await submit(() => env.managers.set(env.as('admin'), { costCenter: 'FIC.03.001', userId: 'u-gestor-area' }, 1, 'c')),
  );
  await decide(env, 'rh2', await submit(() => env.managers.remove(env.as('rh'), 'FIC.03.001', 2, 'c')));
  const history = await env.managers.history(env.as('rh'), 'fic.03.001', 1);
  assert.deepEqual(
    history.itens.map((item) => [item.operacao, item.quem, item.aprovadoPor, item.mudancas[0].antes, item.mudancas[0].depois]),
    [
      ['Gestor retirado', 'rh.ficticio', 'rh2.ficticio', 'gestorArea.ficticio', 'sem gestor'],
      ['Gestor trocado', 'admin.ficticio', 'rh2.ficticio', 'gestor.ficticio', 'gestorArea.ficticio'],
      ['Gestor definido', 'rh.ficticio', 'rh2.ficticio', null, 'gestor.ficticio'],
    ],
  );
  assert.equal((await env.managers.history(env.as('dp'), 'FIC.03.001', 1)).total, 3); // DP: "Auditoria × ver"
  await assert.rejects(env.managers.history(env.as('diretoria'), 'FIC.03.001', 1), AccessDeniedError);
  await assert.rejects(env.managers.history(env.as('rh'), 'FIC.77.000', 1), { name: 'NotFoundError' });
  assert.equal((await env.managers.history(env.as('rh'), 'FIC.01.001', 1)).total, 0); // na cópia, sem histórico ainda
});

test('C-TC-007 aprovação de gestão (A2/A3): centro de custo do colaborador igual ao da cópia → gestor; sem gestor → RH', async () => {
  const env = await createApprovalWorld();
  const record = {
    id: 'c1',
    ...payrollFields(1, { costCenter: 'fic.02.001' }),
    registration: 'T-0001',
    admissionDate: '2024-03-01',
    jobFunction: 'Conferente',
    employmentType: 'CLT',
    status: 'active',
    version: 1,
  };
  await env.collaboratorStore.insert(record, collaboratorKey(record));
  const toHr = await submit(() => env.collaborators.terminate(env.as('dp'), 'c1', 1, 'c'));
  assert.equal((await env.approvals.get(env.as('dp'), toHr)).request.steps[0].kind, 'hr');
  await decide(env, 'rh', toHr, 'reject');
  await decide(env, 'rh2', await submit(() => env.managers.set(env.as('rh'), { costCenter: 'FIC.02.001', userId: 'u-gestor' }, 0, 'c')));
  const toManager = await submit(() => env.collaborators.terminate(env.as('dp'), 'c1', 1, 'c'));
  const { request } = await env.approvals.get(env.as('dp'), toManager);
  assert.deepEqual([request.steps[0].kind, request.steps[0].approverLogin], ['manager', 'gestor.ficticio']);
});

test('C-TC-008 QA da C: cadastro e troca do centro de custo do colaborador só com código ATIVO da cópia; o antigo, sem troca, vale', async () => {
  const env = await createApprovalWorld();
  const input = {
    ...payrollFields(5, { costCenter: 'fic.03.001' }),
    registration: 'T-0005',
    admissionDate: '2024-03-01',
    jobFunction: 'Conferente',
    employmentType: 'CLT',
    status: 'active',
  };
  for (const costCenter of ['FIC.99.001', 'FIC.09.999']) {
    await assert.rejects(env.collaborators.register(env.as('rh'), { ...input, costCenter }, 'c'), {
      code: 'cost-center-not-in-copy',
      message: 'Escolha um centro de custo ativo da cópia dos centros de custo.',
    });
  }

  const id = await submit(() => env.collaborators.register(env.as('rh'), input, 'c'));
  assert.equal((await env.approvals.get(env.as('rh'), id)).request.after.costCenter, 'FIC.03.001'); // o código da cópia

  // Cadastro antigo com código fora da cópia: alterar outro campo continua possível; trocar exige um código da cópia.
  const legacy = { ...input, id: 'c-antigo', costCenter: 'Centro antigo', registration: 'T-0006', version: 1 };
  await env.collaboratorStore.insert(legacy, collaboratorKey(legacy));
  await insertChoiceReferences(env.collaboratorStore, collaboratorKey, { shifts: ['2º turno'] }); // 1.1-ajustes-rh
  await submit(() => env.collaborators.update(env.as('rh'), 'c-antigo', { shift: '2º turno' }, 1, 'c'));
  const fresh = await createApprovalWorld();
  await fresh.collaboratorStore.insert(legacy, collaboratorKey(legacy));
  await assert.rejects(fresh.collaborators.update(fresh.as('rh'), 'c-antigo', { costCenter: 'Outro texto' }, 1, 'c'), {
    code: 'cost-center-not-in-copy',
  });
});
