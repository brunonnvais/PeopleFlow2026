// 1.1-C4.1 — Ações da Central provisória (9.1; D40: a fila Aprovações é o adaptador): etapas em sequência, questionar,
// revisar, reprovar voltando a uma etapa, "visto", prazo em dias úteis e a trilha de cada ação. Usuários fictícios.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { insertChoiceReferences, payrollFields } from '../../helpers/collaborator-fixtures.js';
import { collaboratorKey } from '../../../src/server/core/collaborators/collaborator.js';
import { AccessDeniedError, NotFoundError, PendingApprovalError } from '../../../src/server/core/shared/errors.js';
import { dueDate, isOverdue } from '../../../src/server/core/approvals/business-days.js';
import { presentSteps } from '../../../src/server/core/approvals/approval-presenter.js';
import { MAX_QUESTIONS } from '../../../src/server/core/approvals/approval-service.js';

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

/** Relógio que o teste avança. */
function movableClock(start) {
  let now = new Date(start);
  return { clock: () => now, set: (iso) => (now = new Date(iso)) };
}

async function setup({ days = 2, start = '2026-10-21T13:00:00.000Z' } = {}) {
  const time = movableClock(start);
  const env = await createApprovalWorld({ approvalClock: time.clock, deadlineDays: async () => days });
  await env.collaboratorStore.insert(RECORD, collaboratorKey(RECORD));
  // 1.1-ajustes-rh: os turnos que os testes usam na alteração já estão no cadastro
  await insertChoiceReferences(env.collaboratorStore, collaboratorKey, { shifts: ['2º turno', '3º turno'] });
  // gestor do centro de custo: o desligamento vai ao gestor e depois ao RH (Q-T1)
  await env.managerStore.save({ costCenter: 'FIC.01.001', userId: 'u-gestor', version: 1 }, 0);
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
const decide = async (env, key, id, decision, extra = {}) =>
  env.approvals.decide(env.as(key), id, { decision, expectedVersion: await version(env, id), ...extra }, `corr-${key}`);
const terminate = (env) => submit(() => env.collaborators.terminate(env.as('dp'), 'c1', 1, 'c'));

test('C4.1-TC-001 etapas em sequência: só a etapa atual é decidida; a seguinte espera a anterior e aparece como "aguardando"', async () => {
  const { env } = await setup();
  const id = await terminate(env);
  // o RH (2ª etapa) não decide nem vê o pedido na lista antes do gestor (1ª)
  assert.equal((await env.approvals.listForDecision(env.as('rh'))).length, 0);
  await assert.rejects(decide(env, 'rh', id, 'approve'), AccessDeniedError);
  const { request } = await env.approvals.get(env.as('dp'), id);
  assert.deepEqual(
    presentSteps(request).map((step) => [step.aprovador.startsWith('Gestor') ? 'gestor' : step.aprovador, step.situacao]),
    [
      ['gestor', 'pendente'],
      ['RH', 'aguardando'],
    ],
  );

  await decide(env, 'gestor', id, 'approve');
  assert.equal((await env.approvals.listForDecision(env.as('rh'))).length, 1);
  assert.equal((await env.collaboratorStore.findById('c1')).status, 'active'); // só muda na última
  await decide(env, 'rh', id, 'approve');
  assert.equal((await env.collaboratorStore.findById('c1')).status, 'terminated');
});

test('C4.1-TC-002 questionar: quem decide a etapa atual pergunta (só texto) a quem participa do pedido ou decide alguma etapa (P-169); a pessoa vê o pedido e responde uma vez; etapas e prazo não mudam', async () => {
  const { env } = await setup();
  const id = await terminate(env);
  await assert.rejects(env.approvals.get(env.as('diretoria'), id), NotFoundError); // antes da pergunta, não vê

  // quem não decide a etapa atual (o RH, 2ª etapa) e quem gerou não perguntam
  for (const key of ['rh', 'dp']) {
    await assert.rejects(
      env.approvals.ask(env.as(key), id, { toUserId: 'u-rh', text: 'Pode?', expectedVersion: await version(env, id) }, 'c'),
      AccessDeniedError,
    );
  }

  const v = await version(env, id);
  await assert.rejects(env.approvals.ask(env.as('gestor'), id, { toUserId: 'u-rh', text: '  ', expectedVersion: v }, 'c'), {
    code: 'text-required',
  });
  await assert.rejects(env.approvals.ask(env.as('gestor'), id, { toUserId: 'u-gestor', text: 'Eu?', expectedVersion: v }, 'c'), {
    code: 'invalid-recipient',
  });
  await assert.rejects(env.approvals.ask(env.as('gestor'), id, { toUserId: 'u-inexistente', text: 'Oi', expectedVersion: v }, 'c'), {
    code: 'invalid-recipient',
  });
  await assert.rejects(
    env.approvals.ask(env.as('gestor'), id, { toUserId: 'u-rh', text: 'x'.repeat(1001), expectedVersion: v }, 'c'),
    { code: 'too-long' },
  );
  // P-169: a Diretoria não participa deste desligamento nem decide etapa dele: a pergunta é recusada no servidor
  await assert.rejects(env.approvals.ask(env.as('gestor'), id, { toUserId: 'u-diretoria', text: 'Oi', expectedVersion: v }, 'c'), {
    code: 'recipient-outside-request',
  });
  // e a lista "Para quem" só traz quem participa ou decide alguma etapa: quem pediu (DP) e as pessoas do RH (2ª etapa)
  assert.deepEqual((await env.approvals.askCandidates(env.as('gestor'), id)).map((user) => user.userId).sort(), ['u-dp', 'u-rh', 'u-rh2']);

  const before = await env.approvalStore.get(id);
  const asked = await env.approvals.ask(
    env.as('gestor'),
    id,
    { toUserId: 'u-rh', text: '  Confirma   o último dia? ', expectedVersion: v },
    'corr-q',
  );
  assert.equal(asked.status, 'pending');
  assert.deepEqual(asked.steps, before.payload.steps); // a pergunta não mexe nas etapas
  assert.equal(asked.currentSince, before.payload.currentSince); // nem no prazo
  const [question] = asked.questions;
  assert.deepEqual(
    [question.askedByLogin, question.toLogin, question.text, question.answer],
    ['gestor.ficticio', 'rh.ficticio', 'Confirma o último dia?', null],
  );

  // a pessoa perguntada vê o pedido (sem poder decidir) e responde; outra pessoa não responde
  const view = await env.approvals.get(env.as('rh'), id);
  assert.deepEqual([view.canDecide, view.canAnswer], [false, [question.id]]);
  await assert.rejects(
    env.approvals.answer(env.as('gestor'), id, question.id, { text: 'Sim', expectedVersion: await version(env, id) }, 'c'),
    AccessDeniedError,
  );
  const answered = await env.approvals.answer(
    env.as('rh'),
    id,
    question.id,
    { text: 'Sim, dia 31.', expectedVersion: await version(env, id) },
    'corr-a',
  );
  assert.equal(answered.questions[0].answer, 'Sim, dia 31.');
  await assert.rejects(
    env.approvals.answer(env.as('rh'), id, question.id, { text: 'De novo', expectedVersion: await version(env, id) }, 'c'),
    { code: 'already-answered' },
  );

  // trilha de cada ação
  const actions = (await env.world.audit.list({ entityType: 'approval-request', entityId: id })).map((entry) => entry.context?.action);
  assert.ok(actions.includes('question') && actions.includes('answer'));
});

test('C4.1-TC-003 revisar: devolve ao solicitante com motivo obrigatório; encerra "Devolvido para revisão", nada aplicado, registro livre; efeito de reprovação para o caso de uso', async () => {
  const { env } = await setup();
  const rejected = [];
  env.approvals.registerExecutor('test-hook', async () => ({}), { onReject: async (request) => rejected.push(request.id) });
  const id = await terminate(env);
  await assert.rejects(decide(env, 'gestor', id, 'return', { reason: ' ' }), {
    code: 'reason-required',
    message: 'Informe o motivo da devolução para revisão.',
  });
  await assert.rejects(decide(env, 'dp', id, 'return', { reason: 'Eu mesmo' }), AccessDeniedError); // D51

  const returned = await decide(env, 'gestor', id, 'return', { reason: 'Falta a data do aviso.' });
  assert.deepEqual([returned.status, returned.reason, returned.pendingLock], ['returned', 'Falta a data do aviso.', null]);
  assert.equal(returned.steps[0].decision, 'returned');
  assert.equal((await env.collaboratorStore.findById('c1')).status, 'active');
  await assert.rejects(decide(env, 'rh', id, 'approve'), { code: 'already-decided' });
  await terminate(env); // o registro ficou livre: o solicitante envia de novo (um pedido novo)
  assert.equal(rejected.length, 0); // o gancho é por módulo: o desligamento não tem

  // o gancho de reprovação vale também para a devolução (ex.: a carga pode ser enviada de novo)
  const hookStore = env.approvalStore;
  const hookId = 'pedido-hook';
  await hookStore.insert({
    id: hookId,
    module: 'test-hook',
    operation: 'update',
    entityType: 'x',
    entityId: 'x1',
    label: 'Teste',
    lockKey: 'test:x1',
    pendingLock: 'test:x1',
    status: 'pending',
    requestedBy: 'u-dp',
    requestedByLogin: 'dp.ficticio',
    requestedAt: '2026-10-21T13:00:00.000Z',
    decidedAt: null,
    reason: null,
    correlationId: 'c',
    version: 1,
    payload: {
      before: {},
      after: {},
      replay: {},
      steps: [{ kind: 'hr', label: 'RH', decision: null, decidedBy: null, decidedByLogin: null, decidedAt: null }],
      result: null,
    },
  });
  await decide(env, 'rh', hookId, 'return', { reason: 'Corrigir' });
  assert.deepEqual(rejected, [hookId]);
});

test('C4.1-TC-004 reprovar: encerra (como antes) ou volta a uma etapa anterior já aprovada, desfazendo as aprovações dali em diante; o prazo recomeça', async () => {
  const { env, time } = await setup();
  const id = await terminate(env);
  await decide(env, 'gestor', id, 'approve');

  // só uma etapa ANTERIOR e APROVADA; motivo obrigatório
  for (const backToStep of [1, 2, -1, 0.5, 'a']) {
    await assert.rejects(decide(env, 'rh', id, 'reject', { reason: 'x', backToStep }), { code: 'invalid-step' });
  }

  await assert.rejects(decide(env, 'rh', id, 'reject', { backToStep: 0 }), { code: 'reason-required' });
  time.set('2026-10-23T15:00:00.000Z');
  const back = await decide(env, 'rh', id, 'reject', { reason: 'Rever a data com o gestor.', backToStep: 0 });
  assert.equal(back.status, 'pending');
  assert.deepEqual(
    back.steps.map((step) => step.decision),
    [null, null],
  );
  assert.equal(back.currentSince, '2026-10-23T15:00:00.000Z');
  assert.equal(back.reason, null); // a volta não encerra: o motivo fica no evento
  assert.deepEqual(
    back.events.map((event) => [event.type, event.byLogin, event.toStep ?? null]),
    [
      ['approve', 'gestor.ficticio', null],
      ['back-to-step', 'rh.ficticio', 0],
    ],
  );
  // a etapa do gestor volta a ser a atual: ele decide de novo; o RH espera
  assert.equal((await env.approvals.listForDecision(env.as('rh'))).length, 0);
  assert.equal((await env.approvals.listForDecision(env.as('gestor'))).length, 1);

  // reprovar encerrando: nada aplicado
  const closed = await decide(env, 'gestor', id, 'reject', { reason: 'Desistência.' });
  assert.equal(closed.status, 'rejected');
  assert.equal((await env.collaboratorStore.findById('c1')).status, 'active');
});

test('C4.1-TC-005 "visto": quem decide a etapa atual abre o pedido → a etapa fica vista (quem e quando), sem mudar a versão; quem gerou ou a etapa seguinte não marcam', async () => {
  const { env } = await setup();
  const id = await terminate(env);
  const v = await version(env, id);
  for (const key of ['dp', 'rh']) await env.approvals.get(env.as(key), id, { markSeen: true }).catch(() => null);
  assert.equal((await env.approvalStore.get(id)).payload.steps[0].seenAt, null);

  const { request } = await env.approvals.get(env.as('gestor'), id, { markSeen: true });
  assert.deepEqual([request.steps[0].seenByLogin, request.steps[0].seenAt], ['gestor.ficticio', '2026-10-21T13:00:00.000Z']);
  assert.equal(await version(env, id), v); // quem já estava com o pedido aberto continua decidindo
  assert.equal(presentSteps(request)[0].situacao, 'vista');
  const seen = (await env.world.audit.list({ entityType: 'approval-request', entityId: id })).filter(
    (entry) => entry.context?.action === 'seen',
  );
  assert.equal(seen.length, 1);
  await env.approvals.get(env.as('gestor'), id, { markSeen: true }); // abrir de novo não registra outra vez
  assert.equal(
    (await env.world.audit.list({ entityType: 'approval-request', entityId: id })).filter((entry) => entry.context?.action === 'seen')
      .length,
    1,
  );
  await decide(env, 'gestor', id, 'approve'); // decidir com a versão de antes do "visto" funciona
});

test('C4.1-TC-006 prazo em dias úteis (segunda a sexta, fuso de São Paulo): parâmetro, "Prazo vencido" depois do último dia, recomeça a cada etapa', async () => {
  // dia de início não conta; sábado e domingo não contam
  assert.equal(dueDate('2026-10-21T13:00:00.000Z', 2), '2026-10-23'); // quarta → sexta
  assert.equal(dueDate('2026-10-22T13:00:00.000Z', 2), '2026-10-26'); // quinta → segunda
  assert.equal(dueDate('2026-10-24T13:00:00.000Z', 1), '2026-10-26'); // sábado → segunda
  assert.equal(dueDate('2026-10-22T02:30:00.000Z', 1), '2026-10-22'); // 23h30 de 21/10 em São Paulo → 22/10
  assert.equal(isOverdue('2026-10-21T13:00:00.000Z', 2, new Date('2026-10-24T02:59:00.000Z')), false); // 23h59 de sexta
  assert.equal(isOverdue('2026-10-21T13:00:00.000Z', 2, new Date('2026-10-24T03:00:00.000Z')), true); // sábado 0h

  const { env, time } = await setup({ days: 2 });
  const id = await terminate(env);
  let view = await env.approvals.get(env.as('dp'), id);
  assert.deepEqual(view.deadline, { days: 2, due: '2026-10-23', overdue: false });
  time.set('2026-10-26T12:00:00.000Z');
  view = await env.approvals.get(env.as('dp'), id);
  assert.equal(view.deadline.overdue, true);
  await decide(env, 'gestor', id, 'approve'); // a etapa mudou: o prazo recomeça
  view = await env.approvals.get(env.as('dp'), id);
  assert.deepEqual(view.deadline, { days: 2, due: '2026-10-28', overdue: false });
  await decide(env, 'rh', id, 'approve');
  assert.equal((await env.approvals.get(env.as('dp'), id)).deadline, null); // decidido: sem prazo

  // sem prazo configurado: nada vence
  const { env: noDeadline } = await setup({ days: null });
  const other = await terminate(noDeadline);
  assert.equal((await noDeadline.approvals.get(noDeadline.as('dp'), other)).deadline, null);
});

test('C4.1-TC-007 pedido gravado antes da C4.1 (sem perguntas, eventos e início da etapa): abre e é decidido normalmente', async () => {
  const { env } = await setup();
  await env.approvalStore.insert({
    id: 'pedido-antigo',
    module: 'collaborators',
    operation: 'update',
    entityType: 'collaborator',
    entityId: 'c1',
    label: 'Antigo',
    lockKey: 'collaborator:c1',
    pendingLock: 'collaborator:c1',
    status: 'pending',
    requestedBy: 'u-dp',
    requestedByLogin: 'dp.ficticio',
    requestedAt: '2026-10-20T13:00:00.000Z',
    decidedAt: null,
    reason: null,
    correlationId: 'c',
    version: 1,
    payload: {
      before: {},
      after: {},
      replay: {},
      steps: [{ kind: 'hr', label: 'RH', decision: null, decidedBy: null, decidedByLogin: null, decidedAt: null }],
      result: null,
    },
  });
  const view = await env.approvals.get(env.as('rh'), 'pedido-antigo');
  assert.deepEqual([view.request.questions, view.request.events, view.request.currentSince], [[], [], '2026-10-20T13:00:00.000Z']);
  assert.deepEqual(view.deadline, { days: 2, due: '2026-10-22', overdue: false });
  const returned = await decide(env, 'rh', 'pedido-antigo', 'return', { reason: 'Corrigir' });
  assert.equal(returned.status, 'returned');
});

test('C4.1-TC-008 (revisão) aprovado depois de uma volta de etapa não guarda "motivo"; abrir sem a tela não marca "visto"; opções de volta e limite de perguntas', async () => {
  const { env } = await setup();
  const id = await terminate(env);
  await env.approvals.get(env.as('gestor'), id); // releitura (sem a tela abrir): não marca
  assert.equal((await env.approvalStore.get(id)).payload.steps[0].seenAt, null);
  await decide(env, 'gestor', id, 'approve');
  assert.deepEqual((await env.approvals.get(env.as('rh'), id)).backOptions, [0]);
  assert.deepEqual((await env.approvals.get(env.as('dp'), id)).backOptions, []); // quem não decide não recebe
  await decide(env, 'rh', id, 'reject', { reason: 'Rever.', backToStep: 0 });
  await decide(env, 'gestor', id, 'approve');
  const approved = await decide(env, 'rh', id, 'approve');
  assert.deepEqual([approved.status, approved.reason], ['approved', null]);
  assert.equal(approved.events.find((event) => event.type === 'back-to-step').reason, 'Rever.');

  // limite de perguntas por pedido (outro ambiente: o colaborador acima foi desligado)
  const { env: fresh } = await setup();
  const other = await submit(() => fresh.collaborators.update(fresh.as('rh'), 'c1', { shift: '3º turno' }, 1, 'c'));
  for (let n = 0; n < MAX_QUESTIONS; n += 1) {
    await fresh.approvals.ask(
      fresh.as('dp'),
      other,
      { toUserId: 'u-rh', text: `P${n}`, expectedVersion: await version(fresh, other) },
      'c',
    );
  }

  await assert.rejects(
    fresh.approvals.ask(
      fresh.as('dp'),
      other,
      { toUserId: 'u-rh', text: 'Mais', expectedVersion: await version(fresh, other) },
      'c',
    ),
    { code: 'too-many-questions' },
  );
  assert.deepEqual(
    (await fresh.approvals.listQuestionsFor(fresh.as('rh'))).map((request) => request.id),
    [other],
  );
});

test('C4.1-TC-009 (QA da C4.1, ajuste 3) etapa que ainda não chegou: decidir ou perguntar pela API diz "Esta etapa ainda não chegou: aguarda <etapa atual>."; o detalhe mostra o aviso', async () => {
  const { env } = await setup();
  const id = await terminate(env);
  const message = 'Esta etapa ainda não chegou: aguarda Gestor do centro de custo FIC.01.001.';
  await assert.rejects(decide(env, 'rh', id, 'approve'), { message });
  await assert.rejects(
    env.approvals.ask(env.as('rh'), id, { toUserId: 'u-diretoria', text: 'Oi', expectedVersion: await version(env, id) }, 'c'),
    { message },
  );
  assert.deepEqual((await env.approvals.get(env.as('rh'), id)).waiting, [message]);
  // quem não tem relação com nenhuma etapa continua com a mensagem genérica
  await assert.rejects(decide(env, 'diretoria', id, 'approve'), { message: 'Você não tem permissão para esta ação.' });
});

test('C4.1-TC-010 E-Q6 (Bruno, 22/10) em toda a Central: o gestor que também aprova pelo RH decide só a etapa dele no desligamento', async () => {
  const { env } = await setup();
  await env.world.store.addGrant({ profileId: env.world.profileIds.get('GESTOR'), module: 'approvals-hr', action: 'approve' });
  const id = await terminate(env);
  await decide(env, 'gestor', id, 'approve');
  await assert.rejects(decide(env, 'gestor', id, 'approve'), { message: 'Você já decidiu outra etapa deste pedido.' });
  await assert.rejects(
    env.approvals.ask(env.as('gestor'), id, { toUserId: 'u-diretoria', text: 'Oi', expectedVersion: await version(env, id) }, 'c'),
    { message: 'Você já decidiu outra etapa deste pedido.' },
  );
  await decide(env, 'rh', id, 'approve'); // outra pessoa do RH
  assert.equal((await env.collaboratorStore.findById('c1')).status, 'terminated');
});
