// Organograma provisório (pedido do Tadeu, 26/11): o documento é DADO (conferido no servidor), carregado pelo ADMIN com
// pedido e aprovação da Diretoria (quem pede não aprova); a troca para o automático (P-78) só com árvore automática.
// Estrutura e pessoas FICTÍCIAS (tests/fixtures/organograma-provisorio-ficticio.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import {
  createProvisionalOrgChartService,
  provisionalOrgChartExecutor,
  versionLabel,
} from '../../../src/server/core/org-chart/provisional-org-chart-service.js';
import { parseProvisionalOrgChart, summarizeProvisionalOrgChart } from '../../../src/server/core/org-chart/provisional-org-chart.js';
import { createMemoryProvisionalOrgChartStore } from '../../../src/server/adapters/memory/memory-provisional-org-chart-store.js';
import { presentChanges } from '../../../src/server/core/approvals/approval-presenter.js';
import { AccessDeniedError, PendingApprovalError, ValidationError } from '../../../src/server/core/shared/errors.js';

const FICTITIOUS = JSON.parse(readFileSync(new URL('../../fixtures/organograma-provisorio-ficticio.json', import.meta.url), 'utf8'));
const copy = () => structuredClone(FICTITIOUS);

async function setup({ automatic = false } = {}) {
  const env = await createApprovalWorld({ approvalClock: () => new Date('2026-11-26T15:30:00.000Z') });
  const store = env.world.track(createMemoryProvisionalOrgChartStore());
  let automaticRoots = automatic;
  const service = createProvisionalOrgChartService({
    store,
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    transaction: env.world.transaction,
    clock: () => new Date('2026-11-26T15:30:00.000Z'),
    automaticAvailable: async () => automaticRoots,
    pendingFor: (lockKey) => env.approvals.pendingFor(lockKey),
  });
  env.approvals.registerExecutor('org-chart-provisional', provisionalOrgChartExecutor(service));
  return { env, store, service, setAutomatic: (value) => (automaticRoots = value) };
}

/** O pedido como a fila o vê (as etapas, o antes/depois e a reexecução ficam no payload gravado). */
const stored = async (env, id) => {
  const row = await env.approvalStore.get(id);
  return { ...row, ...row.payload };
};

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
  return env.approvals.decide(
    env.as(key),
    id,
    { decision, reason: decision === 'approve' ? undefined : 'Motivo fictício.', expectedVersion: version },
    `c-${key}`,
  );
};

test('PROV-TC-001 documento fictício válido: normalizado, resumo sem pessoas', () => {
  const parsed = parseProvisionalOrgChart(copy());
  assert.equal(parsed.areas.length, 9);
  assert.equal(parsed.areas[3].responsaveis.length, 2);
  assert.equal(parsed.areas[8].apoio, true);
  const summary = summarizeProvisionalOrgChart(parsed);
  assert.deepEqual(summary, {
    areas: 9,
    levels: 5,
    support: 1,
    top: 'Diretoria Geral Fictícia',
    secondLevel: ['Administrativo Fictício', 'Operação Fictícia'],
    branches: ['Diretoria Fictícia', 'Administrativo Fictício', 'Operação Fictícia'],
  });
  assert.ok(!JSON.stringify(summary).includes('Pessoa'), 'o resumo do pedido não leva responsáveis');
});

test('PROV-TC-002 documento recusado: topo, superior, ciclo, repetido, campo a mais, cor e ramo — lista de problemas', () => {
  const cases = [
    [(doc) => (doc.areas[1].superior = null), /exatamente uma área no topo/],
    [(doc) => (doc.areas[2].superior = 'A999'), /Superior não encontrado/],
    [
      (doc) => {
        doc.areas[1].superior = 'A005';
      },
      /ciclo/,
    ],
    [(doc) => (doc.areas[2].codigo = 'A002'), /Código da área repetido/],
    [(doc) => (doc.areas[0].cpf = '00000000000'), /Campo não previsto/],
    [(doc) => (doc.areas[0].responsaveis[0].matricula = 'X'), /Campo não previsto/],
    [(doc) => (doc.ramos[0].cor = 'roxo'), /Cor do ramo/],
    [(doc) => (doc.areas[1].ramo = 'xyz'), /Ramo não está na lista/],
    [(doc) => (doc.areas[0].ramo = null), /topo precisa de um ramo/],
    [(doc) => (doc.areas[0].area = ''), /Nome da área é obrigatório/],
    [(doc) => (doc.areas[4].apoio = 'sim'), /Apoio: verdadeiro ou falso/],
    [(doc) => (doc.areas = []), /de 1 a 500 áreas/],
  ];
  for (const [change, message] of cases) {
    const doc = copy();
    change(doc);
    assert.throws(
      () => parseProvisionalOrgChart(doc),
      (error) => error instanceof ValidationError && error.details.problems.some((problem) => message.test(problem.mensagem)),
      String(message),
    );
  }

  assert.throws(() => parseProvisionalOrgChart([]), ValidationError);
  // as mensagens nunca repetem o texto recebido
  const doc = copy();
  doc.areas[0].cpf = '12345678901';
  try {
    parseProvisionalOrgChart(doc);
  } catch (error) {
    assert.ok(!JSON.stringify(error.details).includes('12345678901'));
  }
});

test('PROV-TC-003 ADMIN carrega → pedido para a Diretoria; antes de aprovar, nada muda; a Diretoria aprova e vale', async () => {
  const { env, service } = await setup();
  const before = await service.view(env.as('rh'));
  assert.equal(before.loaded, false);
  assert.equal(before.effective, 'automatico', 'sem provisório carregado, a tela fica com o automático');

  const id = await submit(() => service.load(env.as('admin'), copy(), 0, 'c-carga'));
  const request = await stored(env, id);
  assert.deepEqual(
    request.steps.map((step) => step.kind),
    ['board'],
  );
  assert.equal((await service.view(env.as('admin'))).pending.requestId, id);
  assert.equal((await service.view(env.as('rh'))).loaded, false, 'antes da aprovação nada muda');
  assert.deepEqual(
    presentChanges(request).map((change) => change.campo),
    ['Fonte do organograma', 'Áreas', 'Níveis', 'Áreas de apoio (tracejadas)', 'Topo', 'Áreas logo abaixo do topo', 'Empresas / ramos'],
  );

  await decide(env, 'diretoria', id);
  const after = await service.view(env.as('rh'));
  assert.equal(after.effective, 'provisorio');
  assert.equal(after.document.areas.length, 9);
  assert.equal(after.versionLabel, '26/11');
  assert.equal(after.canEdit, false);
  assert.equal(after.pending, null);
});

test('PROV-TC-004 permissões: só quem tem "Organograma provisório × editar" pede; ver exige o organograma', async () => {
  const { env, service } = await setup();
  for (const key of ['rh', 'dp', 'diretoria']) {
    await assert.rejects(service.load(env.as(key), copy(), 0, 'c'), AccessDeniedError, key);
    await assert.rejects(service.setSource(env.as(key), 'automatico', 0, 'c'), AccessDeniedError, key);
  }

  await assert.rejects(service.view(null), AccessDeniedError);
  await assert.rejects(service.view({ userId: 'u-inexistente' }), AccessDeniedError);
});

test('PROV-TC-005 quem pede não aprova (D51); a Diretoria reprova e nada muda', async () => {
  const { env, service } = await setup();
  const id = await submit(() => service.load(env.as('admin'), copy(), 0, 'c'));
  await assert.rejects(decide(env, 'admin', id), AccessDeniedError);
  await decide(env, 'diretoria', id, 'reject');
  assert.equal((await service.view(env.as('admin'))).loaded, false);
});

test('PROV-TC-006 automático (P-78): recusado sem árvore automática; com árvore, vai à Diretoria e passa a valer', async () => {
  const { env, service, setAutomatic } = await setup();
  await decide(env, 'diretoria', await submit(() => service.load(env.as('admin'), copy(), 0, 'c1')));
  await assert.rejects(service.setSource(env.as('admin'), 'automatico', 1, 'c2'), /ainda não há gestor de centro de custo/i);
  await assert.rejects(service.setSource(env.as('admin'), 'provisorio', 1, 'c2'), /já é a fonte escolhida/);
  await assert.rejects(service.setSource(env.as('admin'), 'outra', 1, 'c2'), ValidationError);

  setAutomatic(true);
  const id = await submit(() => service.setSource(env.as('admin'), 'automatico', 1, 'c3'));
  assert.equal((await service.view(env.as('rh'))).effective, 'provisorio', 'antes de aprovar, continua o provisório');
  await decide(env, 'diretoria', id);
  const view = await service.view(env.as('rh'));
  assert.equal(view.effective, 'automatico');
  assert.notEqual(view.document, null); // duas abas (Bruno, 07/12): a aba "Áreas — provisório" mostra a versão carregada mesmo com o automático em vigor

  // se o automático perder a árvore (ex.: gestor desligado), a tela volta ao provisório sozinha
  setAutomatic(false);
  assert.equal((await service.view(env.as('rh'))).effective, 'provisorio');
});

test('PROV-TC-007 versão nova sobre a antiga: concorrência pela versão; "antes" e "depois" no pedido', async () => {
  const { env, service } = await setup();
  await decide(env, 'diretoria', await submit(() => service.load(env.as('admin'), copy(), 0, 'c1')));
  await assert.rejects(service.load(env.as('admin'), copy(), 0, 'c2'), /mudou|Concurrency/i);
  const next = copy();
  next.areas.pop();
  const id = await submit(() => service.load(env.as('admin'), next, 1, 'c3'));
  const changes = presentChanges(await stored(env, id));
  assert.deepEqual(
    changes.find((change) => change.campo === 'Áreas'),
    { campo: 'Áreas', antes: '9', depois: '8' },
  );
  assert.equal(versionLabel('2026-11-27T02:30:00.000Z'), '26/11', 'horário de Brasília');
});
