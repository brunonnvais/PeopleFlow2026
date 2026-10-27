// 1.1-C4 parte 4 — Matriz de aprovadores (9.1), aprovador padrão (P-78) e escalonamento das etapas vencidas (9.1; P-78).
// As decisões ⚠️ 1 a 10 do plano (docs/planos/1.1-c4-4-matriz-escalonamento.md) usam a proposta. Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { payrollFields } from '../../helpers/collaborator-fixtures.js';
import { collaboratorKey } from '../../../src/server/core/collaborators/collaborator.js';
import { AccessDeniedError, PendingApprovalError, ValidationError } from '../../../src/server/core/shared/errors.js';
import { ESCALATION_ACTOR } from '../../../src/server/core/approvals/approval-service.js';
import { operationLabelOf, presentChanges, presentEvents, presentSteps } from '../../../src/server/core/approvals/approval-presenter.js';
import { MATRIX_PROCESSES } from '../../../src/server/core/approvals/approval-matrix-service.js';

const person = (n, costCenter) => ({
  id: `c${n}`,
  ...payrollFields(n, { costCenter }),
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

/**
 * c1 e c2 em FIC.01.001 (gestor: u-gestor); c3 em FIC.02.001; c9 é o próprio gestor como colaborador, em FIC.02.001, cujo gestor é
 * o Gestor de área — o "nível acima" do u-gestor (P-78, ⚠️ 5).
 */
async function setup({ days = 2 } = {}) {
  const time = movableClock();
  const env = await createApprovalWorld({ approvalClock: time.clock, deadlineDays: async () => days });
  for (const [n, center] of [
    [1, 'FIC.01.001'],
    [2, 'FIC.01.001'],
    [3, 'FIC.02.001'],
    [9, 'FIC.02.001'],
  ]) {
    await env.collaboratorStore.insert(person(n, center), collaboratorKey(person(n, center)));
  }

  await env.managerStore.save({ costCenter: 'FIC.01.001', userId: 'u-gestor', version: 1 }, 0);
  await env.managerStore.save({ costCenter: 'FIC.02.001', userId: 'u-gestor-area', version: 1 }, 0);
  await env.world.store.saveUser({ id: 'u-gestor', active: true, collaboratorId: 'c9', profileIds: [env.world.profileIds.get('GESTOR')] });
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
const kinds = async (env, id) => (await env.approvalStore.get(id)).payload.steps.map((step) => step.kind);
/** O RH pede a linha e outra pessoa do RH aprova (⚠️ 3). */
async function setRow(env, input, expectedVersion = 0) {
  const id = await submit(() => env.matrix.set(env.as('rh'), input, expectedVersion, 'c'));
  await decide(env, 'rh2', id);
}

test('C4.4-TC-001 sem linha na matriz vale o padrão do sistema (P-78: gestor do centro de custo; P-134 sem gestor); a lista mostra o padrão de cada processo', async () => {
  const { env } = await setup();
  assert.deepEqual(await kinds(env, await terminate(env)), ['manager', 'hr']);
  const grid = await env.matrix.listGrid(env.as('rh'), new URLSearchParams({ tamanho: '25' }));
  assert.equal(grid.total, Object.keys(MATRIX_PROCESSES).length);
  assert.deepEqual(
    grid.rows.map((row) => [row.processo, row.sequencia, row.origem]).find(([process]) => process === 'Desligamento'),
    ['Desligamento', 'Gestor do centro de custo (aprovador padrão) → RH', 'padrao'], // a tela mostra "Padrão do sistema",
  );
  assert.equal(grid.rows[0].faixa, '— (D29)');
});

test('C4.4-TC-002 linha "todos" do processo troca a sequência dos pedidos NOVOS; os abertos mantêm a deles (⚠️ 10); a mudança vai à fila e outra pessoa do RH aprova (⚠️ 3)', async () => {
  const { env } = await setup();
  const open = await terminate(env, 2);
  const requestId = await submit(() =>
    env.matrix.set(env.as('rh'), { process: 'collaborator-termination', steps: ['manager', 'hr', 'dp'] }, 0, 'c'),
  );
  assert.deepEqual(await kinds(env, await terminate(env, 3)), ['manager', 'hr']); // antes da aprovação, nada muda
  await assert.rejects(decide(env, 'rh', requestId), AccessDeniedError); // D51
  await assert.rejects(decide(env, 'dp', requestId), AccessDeniedError); // quem aprova é o RH
  await decide(env, 'rh2', requestId);
  const { request } = await env.approvals.get(env.as('rh2'), requestId);
  assert.equal(request.label, 'Matriz de aprovadores: Desligamento — Todos os centros de custo');
  assert.deepEqual(await kinds(env, await terminate(env, 1)), ['manager', 'hr', 'dp']);
  assert.deepEqual(await kinds(env, open), ['manager', 'hr']); // o aberto não muda
});

test('C4.4-TC-003 a linha do centro de custo do colaborador vale antes da de "todos"; o aprovador padrão continua com a reserva da P-134', async () => {
  const { env } = await setup();
  await setRow(env, { process: 'collaborator-termination', steps: ['manager', 'hr', 'dp'] });
  await setRow(env, { process: 'collaborator-termination', costCenter: 'fic.01.001', steps: ['board', 'manager'] });
  assert.deepEqual(await kinds(env, await terminate(env, 1)), ['board', 'manager']); // FIC.01.001
  assert.deepEqual(await kinds(env, await terminate(env, 3)), ['manager', 'hr', 'dp']); // FIC.02.001 → "todos"
  // sem gestor no centro de custo: a etapa do gestor vai à reserva do processo (desligamento → RH)
  await env.managerStore.remove('FIC.02.001', 1);
  const id = await terminate(env, 9);
  const { request } = await env.approvals.get(env.as('rh'), id);
  assert.deepEqual(
    presentSteps(request).map((step) => step.aprovador),
    ['RH (centro de custo sem gestor: FIC.02.001)', 'DP'], // "RH" repetido vira uma etapa só
  );
});

test('C4.4-TC-004 validações: processo, escopo da cópia, 1 a 5 aprovadores, sem repetir, só os papéis do processo (⚠️ 1, ⚠️ 2); só quem edita pede', async () => {
  const { env } = await setup();
  const invalid = async (input, field) => {
    const error = await env.matrix.set(env.as('rh'), input, 0, 'c').catch((caught) => caught);
    assert.ok(error instanceof ValidationError, JSON.stringify(input));
    assert.equal(error.details.field, field, JSON.stringify(input));
  };
  await invalid({ process: 'users', steps: ['hr'] }, 'processo'); // fora da matriz (regra fixa)
  await invalid({ process: 'collaborator-create', steps: [] }, 'etapas');
  await invalid({ process: 'collaborator-create', steps: ['hr', 'dp', 'board', 'manager', 'hr', 'dp'] }, 'etapas');
  await invalid({ process: 'collaborator-create', steps: ['hr', 'hr'] }, 'etapas');
  await invalid({ process: 'collaborator-create', steps: ['pessoa:u-rh'] }, 'etapas');
  await invalid({ process: 'holiday-bridge-form', steps: ['manager', 'hr'] }, 'etapas'); // o envio do gestor já é a 1ª etapa
  await invalid({ process: 'collaborator-create', costCenter: 'FIC.09.999', steps: ['dp'] }, 'centroCusto'); // inativo
  await invalid({ process: 'holiday-bridge-form', locationCode: 'NAO-EXISTE', steps: ['hr'] }, 'local');
  await assert.rejects(env.matrix.set(env.as('dp'), { process: 'collaborator-create', steps: ['dp'] }, 0, 'c'), AccessDeniedError);
  await assert.rejects(env.matrix.listGrid(env.as('gestor'), new URLSearchParams()), AccessDeniedError);
  await setRow(env, { process: 'collaborator-create', steps: ['manager', 'dp', 'hr'] });
  const same = await env.matrix
    .set(env.as('rh'), { process: 'collaborator-create', steps: ['manager', 'dp', 'hr'] }, 1, 'c')
    .catch((e) => e);
  assert.equal(same.code, 'same-sequence');
});

test('C4.4-TC-005 voltar ao padrão: a linha sai (pela fila) e os pedidos novos voltam ao padrão do sistema', async () => {
  const { env } = await setup();
  await setRow(env, { process: 'collaborator-termination', steps: ['hr'] });
  const [row] = await env.matrixStore.list();
  const requestId = await submit(() => env.matrix.remove(env.as('rh'), row.id, 1, 'c'));
  assert.deepEqual(await kinds(env, await terminate(env, 1)), ['hr']); // ainda vale até aprovar
  await decide(env, 'rh2', requestId);
  assert.deepEqual(await env.matrixStore.list(), []);
  assert.deepEqual(await kinds(env, await terminate(env, 3)), ['manager', 'hr']);
});

test('C4.4-TC-006 emenda (45 passo 5; ⚠️ 4): a cadeia sai do Local e da Atividade dos centros de custo do formulário; formulário misturado usa a regra menos específica', async () => {
  const { env } = await setup();
  const row = (id, locationCode, activityCode, steps) =>
    env.matrixStore.save(
      {
        id,
        process: 'holiday-bridge-form',
        scopeKey: `${locationCode ?? '*'}|${activityCode ?? '*'}`,
        locationCode,
        activityCode,
        costCenter: null,
        steps,
        version: 1,
      },
      0,
    );
  await row('m1', 'L1', 'A1', ['hr', 'dp', 'board']);
  await row('m2', 'L1', null, ['hr', 'board', 'dp']);
  await row('m3', null, null, ['dp', 'board']);
  const resolve = async (pairs) =>
    (
      await env.matrix.resolve({
        steps: [],
        parts: [{ process: 'holiday-bridge-form', pairs, steps: [{ kind: 'hr' }, { kind: 'board' }] }],
      })
    ).steps.map((step) => step.kind);
  assert.deepEqual(await resolve([{ locationCode: 'L1', activityCode: 'A1' }]), ['hr', 'dp', 'board']); // (L, A)
  assert.deepEqual(
    await resolve([
      { locationCode: 'L1', activityCode: 'A1' },
      { locationCode: 'L1', activityCode: 'A2' },
    ]),
    ['hr', 'board', 'dp'], // Atividades diferentes → (L, todas)
  );
  assert.deepEqual(await resolve([{ locationCode: 'L2', activityCode: 'A1' }]), ['dp', 'board']); // (todos, todas)
  await env.matrixStore.remove('holiday-bridge-form', '*|*', 1);
  assert.deepEqual(await resolve([{ locationCode: 'L2', activityCode: 'A9' }]), ['hr', 'board']); // padrão do sistema
});

test('C4.4-TC-007 escalonamento (P-78, ⚠️ 5, 6, 8): gestor vencido → o gestor acima (o do centro de custo em que ele está como colaborador); vencendo de novo → Diretoria; trilha com o sistema', async () => {
  const { env, time } = await setup();
  const id = await terminate(env); // gestor u-gestor (FIC.01.001) → RH
  assert.deepEqual(await env.approvals.escalateOverdue(), { escalated: 0, failed: 0 }); // ainda no prazo
  time.set('2026-10-29T13:00:00.000Z'); // 2 dias úteis venceram em 28/10
  assert.deepEqual(await env.approvals.escalateOverdue(), { escalated: 1, failed: 0 });
  assert.deepEqual(await env.approvals.escalateOverdue(), { escalated: 0, failed: 0 }); // o prazo recomeçou
  await assert.rejects(decide(env, 'gestor', id), AccessDeniedError); // ⚠️ 6: transfere
  const { request } = await env.approvals.get(env.as('gestorArea'), id);
  assert.equal(presentSteps(request)[0].aprovador, 'Gestor do centro de custo FIC.02.001 (escalonado: prazo vencido)');
  assert.match(
    presentEvents(request).at(-1).oQue,
    /^Escalonado por prazo vencido: de Gestor do centro de custo FIC\.01\.001 para Gestor do centro de custo FIC\.02\.001/,
  );
  assert.equal(presentEvents(request).at(-1).por, 'sistema (escalonamento)');
  const trail = (await env.world.audit.list()).filter((entry) => entry.entityId === id).at(-1);
  assert.deepEqual([trail.actorUserId, trail.context.action], [ESCALATION_ACTOR, 'escalate']);

  time.set('2026-11-03T13:00:00.000Z'); // venceu de novo; acima do Gestor de área não há ninguém → Diretoria
  assert.deepEqual(await env.approvals.escalateOverdue(), { escalated: 1, failed: 0 });
  await assert.rejects(decide(env, 'gestorArea', id), AccessDeniedError);
  await decide(env, 'diretoria', id);
  // revisão: a etapa do RH venceu, mas a Diretoria já decidiu a anterior — outra etapa da Diretoria exigiria outra pessoa (E-Q6)
  // e poderia nunca ser decidida: não sobe (fica "Prazo vencido")
  time.set('2026-11-09T13:00:00.000Z');
  assert.deepEqual(await env.approvals.escalateOverdue(), { escalated: 0, failed: 0 });
  assert.equal((await env.approvalStore.get(id)).payload.steps[1].kind, 'hr');
  // revisão: quem perdeu a etapa no escalonamento continua vendo o pedido (sem decidir)
  const lost = await env.approvals.get(env.as('gestor'), id);
  assert.equal(lost.canDecide, false);
});

test('C4.4-TC-008 escalonamento: pula quem gerou (D51) e quem já decidiu (E-Q6); RH/DP vencido → Diretoria; Diretoria não sobe; etapas fixas não sobem; sem prazo, nada', async () => {
  const { env, time } = await setup();
  // o gestor vence → o Gestor de área (nível acima) decide
  const id = await terminate(env);
  time.set('2026-10-29T13:00:00.000Z');
  await env.approvals.escalateOverdue();
  await decide(env, 'gestorArea', id); // decide a etapa escalonada
  // a etapa do RH vence → Diretoria; vencendo outra vez, a Diretoria não sobe
  time.set('2026-11-03T13:00:00.000Z');
  assert.deepEqual(await env.approvals.escalateOverdue(), { escalated: 1, failed: 0 });
  time.set('2026-11-09T13:00:00.000Z');
  assert.deepEqual(await env.approvals.escalateOverdue(), { escalated: 0, failed: 0 });

  // acima do gestor está quem gerou o pedido → pula para a Diretoria (D51)
  await env.world.store.saveUser({ id: 'u-dp', active: true, collaboratorId: null, profileIds: [env.world.profileIds.get('DP')] });
  await env.managerStore.save({ costCenter: 'FIC.02.001', userId: 'u-dp', version: 2 }, 1);
  time.set('2026-11-10T13:00:00.000Z');
  const second = await terminate(env, 2); // gerado pelo DP
  time.set('2026-11-13T13:00:00.000Z');
  await env.approvals.escalateOverdue();
  assert.equal((await env.approvalStore.get(second)).payload.steps[0].kind, 'board');

  // sem prazo configurado (parâmetro vazio), nada escalona; "force" (Ferramentas de teste) escalona
  const { env: noDeadline } = await setup({ days: null });
  const third = await terminate(noDeadline);
  assert.deepEqual(await noDeadline.approvals.escalateOverdue(), { escalated: 0, failed: 0 });
  assert.deepEqual(await noDeadline.approvals.escalateOverdue({ force: true }), { escalated: 1, failed: 0 });
  assert.equal((await noDeadline.approvalStore.get(third)).payload.steps[0].approverUserId, 'u-gestor-area');
});

test('C4.4-TC-009 revisão: RH vencido antes de uma etapa da Diretoria → as duas da Diretoria são decididas juntas (uma pessoa basta, como na criação)', async () => {
  const { env, time } = await setup();
  await setRow(env, { process: 'collaborator-termination', steps: ['hr', 'board'] });
  const id = await terminate(env);
  time.set('2026-10-29T13:00:00.000Z');
  assert.deepEqual(await env.approvals.escalateOverdue(), { escalated: 1, failed: 0 });
  assert.deepEqual(await kinds(env, id), ['board', 'board']);
  await decide(env, 'diretoria', id);
  const stored = await env.approvalStore.get(id);
  assert.deepEqual(
    [stored.status, stored.payload.steps.map((step) => step.decidedByLogin)],
    ['approved', ['diretoria.ficticio', 'diretoria.ficticio']],
  );
  assert.equal((await env.collaboratorStore.findById('c1')).status, 'terminated');
});

test('C4.4-TC-010 revisão (F8b, ⚠️ 11): etapa com salário só sobe para um gestor com "Salário × ver"; sem isso, à Diretoria', async () => {
  const { env, time } = await setup();
  env.approvals.registerExecutor('teste-salario', async () => ({ id: 'ok' }));
  const { salaryManagerStep } = await import('../../../src/server/core/collaborators/salary-access.js');
  const submitSalary = (n) =>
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
        routing: { steps: [salaryManagerStep('FIC.01.001')] },
      },
    });
  const id = await submitSalary(1); // o gestor acima (Gestor de área) não tem "Salário × ver"
  time.set('2026-10-29T13:00:00.000Z');
  await env.approvals.escalateOverdue();
  assert.equal((await env.approvalStore.get(id)).payload.steps[0].kind, 'board');
});

test('C4.4-TC-011 revisão: trocar a sequência de uma linha vai pelo id (o escopo é o da linha); escopo inativo → só voltar ao padrão', async () => {
  const { env } = await setup();
  await setRow(env, { process: 'collaborator-termination', costCenter: 'FIC.01.001', steps: ['hr'] });
  await setRow(env, { process: 'collaborator-termination', steps: ['dp'] });
  const specific = (await env.matrixStore.list()).find((row) => row.costCenter === 'FIC.01.001');
  // o navegador manda outro escopo: vale o da linha (FIC.01.001), nunca a linha de "todos"
  const changed = await submit(() =>
    env.matrix.set(env.as('rh'), { id: specific.id, process: 'collaborator-termination', costCenter: null, steps: ['hr', 'dp'] }, 1, 'c'),
  );
  await decide(env, 'rh2', changed);
  const after = await env.matrixStore.list();
  assert.deepEqual(after.find((row) => row.id === specific.id).steps, ['hr', 'dp']);
  assert.deepEqual(after.find((row) => row.costCenter === null).steps, ['dp']);
  // linha de um centro de custo que saiu da cópia (inativo): só volta ao padrão
  await env.matrixStore.save(
    {
      id: 'm-inativo',
      process: 'collaborator-termination',
      scopeKey: 'fic.09.999',
      costCenter: 'FIC.09.999',
      locationCode: null,
      activityCode: null,
      steps: ['hr'],
      version: 1,
    },
    0,
  );
  const stale = (await env.matrixStore.list()).find((row) => row.costCenter === 'FIC.09.999');
  const error = await env.matrix.set(env.as('rh'), { id: stale.id, steps: ['hr'] }, stale.version, 'c').catch((caught) => caught);
  assert.equal(error.code, 'inactive-scope');
});

test('C4.4-TC-012 QA (M1, M4): o pedido mostra processo, escopo e a sequência de antes (o que vale hoje) → depois; nomes das operações; "Hoje vale" e o que passa a valer ao voltar ao padrão', async () => {
  const { env } = await setup();
  const general = await submit(() =>
    env.matrix.set(env.as('rh'), { process: 'collaborator-termination', steps: ['manager', 'hr', 'dp'] }, 0, 'c'),
  );
  let { request } = await env.approvals.get(env.as('rh2'), general);
  assert.deepEqual(presentChanges(request), [
    { campo: 'Processo', antes: null, depois: 'Desligamento' },
    { campo: 'Escopo', antes: null, depois: 'Todos os centros de custo' },
    {
      campo: 'Sequência de aprovação',
      antes: 'Gestor do centro de custo (aprovador padrão) → RH (padrão do sistema)',
      depois: 'Gestor do centro de custo (aprovador padrão) → RH → DP',
    },
  ]);
  assert.equal(operationLabelOf(request), 'Nova linha da matriz');
  await decide(env, 'rh2', general);

  // M4 a: numa linha de centro de custo, "hoje vale" é a linha de "todos"
  assert.equal(
    await env.matrix.applying(env.as('rh'), { process: 'collaborator-termination', costCenter: 'FIC.01.001' }),
    'Gestor do centro de custo (aprovador padrão) → RH → DP (linha de "todos")',
  );
  const specific = await submit(() =>
    env.matrix.set(env.as('rh'), { process: 'collaborator-termination', costCenter: 'FIC.01.001', steps: ['hr'] }, 0, 'c'),
  );
  ({ request } = await env.approvals.get(env.as('rh2'), specific));
  assert.equal(presentChanges(request)[2].antes, 'Gestor do centro de custo (aprovador padrão) → RH → DP (linha de "todos")');
  await decide(env, 'rh2', specific);
  const rows = await env.matrixStore.list();
  const own = rows.find((row) => row.costCenter === 'FIC.01.001');
  const all = rows.find((row) => row.costCenter === null);
  // M4 b: voltar ao padrão da linha do centro de custo → a de "todos"; a de "todos" → o padrão do sistema
  assert.equal(
    (await env.matrix.get(env.as('rh'), own.id)).afterRemove,
    'Gestor do centro de custo (aprovador padrão) → RH → DP (linha de "todos")',
  );
  assert.equal(
    (await env.matrix.get(env.as('rh'), all.id)).afterRemove,
    'Gestor do centro de custo (aprovador padrão) → RH (padrão do sistema)',
  );
  const change = await submit(() => env.matrix.set(env.as('rh'), { id: own.id, steps: ['dp'] }, 1, 'c'));
  assert.equal(operationLabelOf((await env.approvals.get(env.as('rh2'), change)).request), 'Troca da sequência');
  await decide(env, 'rh2', change, 'reject', { reason: 'Teste.' });
  const back = await submit(() => env.matrix.remove(env.as('rh'), all.id, 1, 'c'));
  ({ request } = await env.approvals.get(env.as('rh2'), back));
  assert.equal(operationLabelOf(request), 'Voltar ao padrão');
  assert.deepEqual(presentChanges(request)[2], {
    campo: 'Sequência de aprovação',
    antes: 'Gestor do centro de custo (aprovador padrão) → RH → DP',
    depois: 'Gestor do centro de custo (aprovador padrão) → RH (padrão do sistema)',
  });
  // M5: o centro de custo com a descrição (como na tela de Gestores)
  const { costCenters } = await env.matrix.options(env.as('rh'));
  assert.equal(
    costCenters.find((item) => item.code === 'FIC.01.001').label,
    'FIC.01.001 · Filial Fictícia · Sede Fictícia · Administração (fictícia)',
  );
});

test('C4.4-TC-013 QA (M2, M7): quem tinha a etapa — a área (RH, DP) ou o gestor — continua vendo o pedido escalonado, com o aviso, sem decidir', async () => {
  const { env, time } = await setup();
  const id = await terminate(env); // gestor → RH
  await decide(env, 'gestor', id);
  time.set('2026-10-29T13:00:00.000Z'); // a etapa do RH venceu → Diretoria
  await env.approvals.escalateOverdue();
  for (const key of ['rh', 'rh2']) {
    const view = await env.approvals.get(env.as(key), id);
    assert.equal(view.canDecide, false, key);
    assert.deepEqual(
      view.notices,
      ['Esta etapa foi escalonada por prazo vencido para a Diretoria em 29/10; você acompanha sem decidir.'],
      key,
    );
  }

  const second = await terminate(env, 2);
  time.set('2026-11-03T13:00:00.000Z');
  await env.approvals.escalateOverdue(); // o gestor vence → o Gestor de área
  const lost = await env.approvals.get(env.as('gestor'), second);
  assert.equal(lost.canDecide, false);
  assert.match(
    lost.notices[0],
    /^Esta etapa foi escalonada por prazo vencido para o Gestor do centro de custo FIC\.02\.001 em 03\/11; você acompanha sem decidir\.$/,
  );
  assert.deepEqual((await env.approvals.get(env.as('gestorArea'), second)).notices, []); // quem decide agora não vê o aviso
});

test('C4.4-TC-014 QA (M1, M3): pedido de nova linha criado antes do ajuste mostra o "antes" calculado; o centro de custo ATIVO ausente do Vértice entra na matriz, com a marca', async () => {
  // M1: pedido antigo (sem "antes"): na linha de "todos", o padrão do sistema; na de um escopo, o aviso da época
  const old = (scope) => ({
    module: 'approval-matrix',
    operation: 'create',
    before: null,
    after: { process: 'Desligamento', scope, sequence: 'Gestor do centro de custo (aprovador padrão) → RH → DP' },
    replay: { action: 'set' },
  });
  assert.equal(
    presentChanges(old('Todos os centros de custo'))[2].antes,
    'Gestor do centro de custo (aprovador padrão) → RH (padrão do sistema)',
  );
  assert.equal(
    presentChanges(old('Centro de custo FIC.01.001'))[2].antes,
    'Gestor do centro de custo (aprovador padrão) → RH (padrão do sistema), ou a linha de "todos" que valia na época',
  );

  // M3: ATIVO na cópia mas ausente do Vértice na conciliação — a mesma fonte da tela de Gestores
  const { createApprovalMatrixService } = await import('../../../src/server/core/approvals/approval-matrix-service.js');
  const { env } = await setup();
  const centers = async () => [
    { code: 'FIC.01.001', status: 'ATIVO', branchName: 'Filial', locationName: 'Sede', activityName: 'Administração' },
    { code: 'FIC.01.006', status: 'ATIVO', absentFromSource: true, branchName: 'Filial', locationName: 'Sede', activityName: 'Nova 1' },
    { code: 'FIC.09.999', status: 'INATIVO', branchName: 'Filial', locationName: 'Sede', activityName: 'Encerrada' },
  ];
  const matrix = createApprovalMatrixService({
    store: env.matrixStore,
    costCenters: centers,
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
  });
  const { costCenters } = await matrix.options(env.as('rh'));
  assert.deepEqual(
    costCenters.map((item) => item.label),
    ['FIC.01.001 · Filial · Sede · Administração', 'FIC.01.006 · Filial · Sede · Nova 1 (ausente do Vértice na última conciliação)'],
  );
});
