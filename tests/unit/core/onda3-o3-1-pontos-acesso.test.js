// Onda 3 / O3-1 (07 [DEF]) — Cadastro dos pontos de acesso (barreiras do P2P): tipo, unidade, "no site" × "no posto" e o
// código no P2P. Cadastro do RH com a fila (outra pessoa do RH aprova, P-125). Tipos e unidades = ON3-1. Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { sequentialIds } from '../../helpers/synthetic.js';
import { createMemoryHrRecordStore } from '../../../src/server/adapters/memory/memory-hr-record-store.js';
import { createHrRegisterService, hrRegisterExecutor } from '../../../src/server/core/hr-registers/hr-register-service.js';
import { HR_REGISTER_MODULES } from '../../../src/server/core/hr-registers/hr-register-definitions.js';
import { presentChanges } from '../../../src/server/core/approvals/approval-presenter.js';
import { AccessDeniedError, PendingApprovalError } from '../../../src/server/core/shared/errors.js';
import { parseAccessPoint, presentAccessPoint } from '../../../src/server/core/presence/access-points.js';

const VALID = { nome: 'Pórtico fictício 1', tipo: 'portico', unidade: 'anhanguera', indica: 'site', codigoP2p: 'BAR-01' };

async function setup() {
  const env = await createApprovalWorld();
  const store = env.world.track(createMemoryHrRecordStore());
  const service = createHrRegisterService({
    store,
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    transaction: env.world.transaction,
    scopeOptions: async () => ({ empresa: [], filial: [], local: [] }),
    newId: sequentialIds('ponto'),
  });
  for (const module of HR_REGISTER_MODULES) env.approvals.registerExecutor(module, hrRegisterExecutor(service));
  const grant = (profile, action) =>
    env.world.store.addGrant({ profileId: env.world.profileIds.get(profile), module: 'access-points', action });
  for (const action of ['view', 'edit']) await grant('RH', action);
  return { env, store, service };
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

const decide = async (env, key, id) => {
  const { version } = await env.approvalStore.get(id);
  return env.approvals.decide(env.as(key), id, { decision: 'approve', reason: null, expectedVersion: version }, `corr-${key}`);
};

test('PA-TC-001 regras do cadastro: tipo, unidade e "mostra que está" só das listas; código no P2P opcional; todos os erros de uma vez', () => {
  assert.deepEqual(parseAccessPoint(VALID), {
    name: 'Pórtico fictício 1',
    data: { kind: 'portico', unit: 'anhanguera', level: 'site', p2pCode: 'BAR-01' },
  });
  assert.equal(parseAccessPoint({ ...VALID, codigoP2p: '  ' }).data.p2pCode, null);
  try {
    parseAccessPoint({ nome: '', tipo: 'catraca', unidade: 'outra', indica: '', codigoP2p: 'com espaço' });
    assert.fail('deveria recusar');
  } catch (error) {
    assert.equal(error.code, 'invalid-access-point');
    assert.deepEqual(
      error.details.errors.map((item) => item.field),
      ['nome', 'tipo', 'unidade', 'indica', 'codigoP2p'],
    );
  }

  assert.deepEqual(
    presentAccessPoint({ name: 'Sala fictícia', data: { kind: 'sala-adm', unit: 'ceagesp', level: 'posto', p2pCode: null } }),
    {
      name: 'Sala fictícia',
      kind: 'Sala ADM',
      unit: 'Ceagesp',
      level: 'No posto (no local de trabalho)',
      p2pCode: '',
    },
  );
});

test('PA-TC-002 o RH pede, outro RH aprova; nada muda antes; a fila e a lista mostram os rótulos (nunca os códigos internos)', async () => {
  const { env, store, service } = await setup();
  const id = await submit(() => service.save(env.as('rh'), 'access-points', { input: VALID }, 'c1'));
  assert.deepEqual(await store.list('access-points'), []);
  await assert.rejects(decide(env, 'rh', id), AccessDeniedError); // D51
  const changes = presentChanges((await env.approvals.get(env.as('rh2'), id)).request);
  assert.ok(changes.some((item) => item.campo === 'Tipo' && item.depois === 'Pórtico'));
  assert.ok(changes.some((item) => item.campo === 'Mostra que a pessoa está' && item.depois === 'No site (chegou à unidade)'));
  await decide(env, 'rh2', id);
  const grid = await service.grid(env.world.identity('rh'), 'access-points', new URLSearchParams());
  assert.equal(grid.total, 1);
  assert.deepEqual(
    [grid.rows[0].nome, grid.rows[0].tipo, grid.rows[0].unidade, grid.rows[0].indica],
    ['Pórtico fictício 1', 'Pórtico', 'Anhanguera', 'No site (chegou à unidade)'],
  );
  // nome repetido (sem diferenciar maiúsculas) é recusado
  await assert.rejects(service.save(env.as('rh'), 'access-points', { input: { ...VALID, nome: 'PÓRTICO FICTÍCIO 1' } }, 'c2'));
});

test('PA-TC-003 sem a permissão do cadastro (nenhum grupo recebe nas sementes), nem ver nem pedir', async () => {
  const { env, service } = await setup();
  await assert.rejects(service.grid(env.world.identity('dp'), 'access-points', new URLSearchParams()), AccessDeniedError);
  await assert.rejects(service.save(env.as('dp'), 'access-points', { input: VALID }, 'c'), AccessDeniedError);
});
