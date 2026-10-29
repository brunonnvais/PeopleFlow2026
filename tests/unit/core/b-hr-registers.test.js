// 1.1-B (36; 46; 43 e 6.2; 44 e 6.3) — Cadastros do RH no núcleo, com o portão da FILA: o pedido do RH é aprovado por
// OUTRA pessoa do RH (P-125); nada muda antes; trilha legível; repetição recusada; feriado com dia da semana calculado e
// abrangência da cópia dos centros de custo; inativar/reativar sem excluir. E o regime do colaborador vindo só das
// etiquetas (46): CLT sem etiqueta, etiqueta ativa, inativada depois continua valendo para quem já tem. Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { sequentialIds, testCostCenters } from '../../helpers/synthetic.js';
import { payrollFields } from '../../helpers/collaborator-fixtures.js';
import { createMemoryHrRecordStore } from '../../../src/server/adapters/memory/memory-hr-record-store.js';
import { createMemoryCollaboratorStore } from '../../../src/server/adapters/memory/memory-collaborator-store.js';
import { createHrRegisterService, hrRegisterExecutor } from '../../../src/server/core/hr-registers/hr-register-service.js';
import { HR_REGISTER_MODULES, weekdayOf } from '../../../src/server/core/hr-registers/hr-register-definitions.js';
import { presentChanges } from '../../../src/server/core/approvals/approval-presenter.js';
import { createCollaboratorService } from '../../../src/server/core/collaborators/collaborator-service.js';
import { collaboratorKey } from '../../../src/server/core/collaborators/collaborator.js';
import { AccessDeniedError, PendingApprovalError } from '../../../src/server/core/shared/errors.js';

const SCOPES = {
  empresa: [{ code: '01', label: '01 — Empresa Fictícia Alfa' }],
  filial: [{ code: '01.001', label: '01.001 — Filial Fictícia Centro' }],
  local: [{ code: '001', label: '001 — Sede Fictícia' }],
};

async function setup() {
  const env = await createApprovalWorld();
  const store = env.world.track(createMemoryHrRecordStore());
  const service = createHrRegisterService({
    store,
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    transaction: env.world.transaction,
    scopeOptions: async () => SCOPES,
    newId: sequentialIds('item'),
  });
  for (const module of HR_REGISTER_MODULES) env.approvals.registerExecutor(module, hrRegisterExecutor(service));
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

const decide = async (env, key, id, decision = 'approve', reason = null) => {
  const { version } = await env.approvalStore.get(id);
  return env.approvals.decide(env.as(key), id, { decision, reason, expectedVersion: version }, `corr-${key}`);
};

/** O RH pede, o outro RH aprova; devolve o item gravado. */
async function createApproved({ env, store, service }, register, input) {
  const id = await submit(() => service.save(env.as('rh'), register, { input }, 'c-pedido'));
  await decide(env, 'rh2', id);
  return (await store.list(register)).find((record) => record.name === input.nome);
}

test('B-TC-010 o RH pede uma etiqueta: nada muda antes; quem pediu não aprova; outro RH aprova e a trilha fica legível', async () => {
  const { env, store, service } = await setup();
  const id = await submit(() => service.save(env.as('rh'), 'regime-tags', { input: { nome: 'PJ (teste)' } }, 'c1'));
  assert.deepEqual(await store.list('regime-tags'), []); // D10: só depois de aprovado
  await assert.rejects(decide(env, 'rh', id), AccessDeniedError); // D51: quem gerou não aprova
  await decide(env, 'rh2', id);
  const [tag] = await store.list('regime-tags');
  assert.deepEqual([tag.name, tag.active, tag.version], ['PJ (teste)', true, 1]);
  const trail = await env.world.audit.list({ entityType: 'hr-record' });
  assert.deepEqual(
    trail.map((entry) => [entry.operation, entry.after.name, entry.after.register, entry.context.approvedBy]),
    [['create', 'PJ (teste)', 'regime-tags', 'rh2.ficticio']],
  );
  // O pedido aparece na fila com os rótulos do cadastro (nunca id).
  assert.deepEqual(presentChanges((await env.approvals.get(env.as('rh2'), id)).request), [
    { campo: 'Nome', antes: null, depois: 'PJ (teste)' },
    { campo: 'Situação', antes: null, depois: 'Ativo' },
  ]);
});

test('B-TC-011 permissões (P-125): RH pede; DP e Gestor de área só veem; ADMIN, DIRETORIA e GESTOR nem veem (1.1-F1: ADMIN e DIRETORIA veem só a lista "Aguardando")', async () => {
  const { env, service } = await setup();
  const entries = new URLSearchParams();
  for (const who of ['rh', 'dp', 'gestorArea']) {
    for (const register of ['regime-tags', 'holiday-types', 'holidays', 'effect-types']) {
      assert.equal((await service.grid(env.world.identity(who), register, entries)).total, 0, `${who} ${register}`);
    }
  }

  for (const who of ['admin', 'diretoria', 'gestor']) {
    await assert.rejects(service.grid(env.world.identity(who), 'holidays', entries), AccessDeniedError, who);
  }

  await assert.rejects(service.save(env.as('dp'), 'regime-tags', { input: { nome: 'X' } }, 'c'), AccessDeniedError);
  await assert.rejects(service.save(env.as('gestorArea'), 'effect-types', { input: { nome: 'X' } }, 'c'), AccessDeniedError);
  await service.exportCsv(env.world.identity('dp'), 'holidays', entries);
  await assert.rejects(service.exportCsv(env.world.identity('gestorArea'), 'holidays', entries), AccessDeniedError);
  assert.deepEqual(
    (await service.registers(env.world.identity('rh'))).map((item) => item.register),
    ['regime-tags', 'holiday-types', 'holidays', 'effect-types', 'cost-center-mappings'], // 1.1-A10: o RH vê o DE → PARA
  );
  // 1.1-F1 (AA-15): o ADMIN vê (e mantém) só a lista "Aguardando" entre os cadastros em lista
  assert.deepEqual(
    (await service.registers(env.world.identity('admin'))).map((item) => item.register),
    ['awaiting-items'],
  );
});

test('B-TC-012 repetição e "CLT": não há duas etiquetas com o mesmo nome (sem maiúsculas/espaços); "CLT" não é etiqueta', async () => {
  const world = await setup();
  await createApproved(world, 'regime-tags', { nome: 'Terceiro (teste)' });
  await assert.rejects(world.service.save(world.env.as('rh'), 'regime-tags', { input: { nome: '  terceiro (TESTE) ' } }, 'c'), {
    code: 'duplicate-hr-record',
  });
  await assert.rejects(world.service.save(world.env.as('rh'), 'regime-tags', { input: { nome: 'clt' } }, 'c'), (error) =>
    /CLT é o padrão/.test(error.message),
  );
  await assert.rejects(world.service.save(world.env.as('rh'), 'regime-tags', { input: { nome: '' } }, 'c'), { code: 'invalid-hr-record' });
});

test('B-TC-013 feriado: tipo ativo do cadastro, abrangência da cópia dos centros de custo, dia da semana calculado; todos os erros de uma vez', async () => {
  const world = await setup();
  const type = await createApproved(world, 'holiday-types', { nome: 'Nacional (teste)' });
  await assert.rejects(
    world.service.save(world.env.as('rh'), 'holidays', { input: { nome: '', data: '2026-02-30', tipo: 'x', abrangencia: 'cidade' } }, 'c'),
    (error) => {
      assert.deepEqual(
        error.details.errors.map((item) => item.field),
        ['nome', 'data', 'tipo', 'abrangencia'],
      );
      return true;
    },
  );
  await assert.rejects(
    world.service.save(
      world.env.as('rh'),
      'holidays',
      { input: { nome: 'X', data: '2026-12-08', tipo: type.id, abrangencia: 'local', abrangenciaCodigo: '999' } },
      'c',
    ),
    (error) => error.details.errors.some((item) => item.field === 'abrangenciaCodigo'),
  );
  const holiday = await createApproved(world, 'holidays', {
    nome: 'Feriado simulado (teste)',
    data: '2026-12-08',
    tipo: type.id,
    abrangencia: 'empresa',
    abrangenciaCodigo: '01',
  });
  assert.equal(weekdayOf('2026-12-08'), 'terça-feira');
  const detail = await world.service.detail(world.env.world.identity('dp'), 'holidays', holiday.id);
  assert.deepEqual(detail.display, {
    name: 'Feriado simulado (teste)',
    date: '08/12/2026',
    weekday: 'terça-feira',
    type: 'Nacional (teste)',
    scope: 'Empresa 01 — Empresa Fictícia Alfa',
  });
  const grid = await world.service.grid(world.env.world.identity('rh'), 'holidays', new URLSearchParams());
  assert.deepEqual(
    [grid.rows[0].data, grid.rows[0].diadasemana, grid.rows[0].abrangencia],
    ['2026-12-08', 'terça-feira', 'Empresa 01 — Empresa Fictícia Alfa'],
  );
  // Tipo inativado não serve para um feriado novo.
  const off = await submit(() => world.service.setActive(world.env.as('rh'), 'holiday-types', type.id, false, type.version, 'c'));
  await decide(world.env, 'rh2', off);
  await assert.rejects(
    world.service.save(
      world.env.as('rh'),
      'holidays',
      { input: { nome: 'Outro', data: '2026-12-25', tipo: type.id, abrangencia: 'empresa', abrangenciaCodigo: '01' } },
      'c',
    ),
    (error) => error.details.errors.some((item) => item.field === 'tipo'),
  );
});

test('B-TC-014 inativar e reativar pela fila (nada é excluído); alterar com versão velha é recusado; sem mudança não vira pedido', async () => {
  const world = await setup();
  const item = await createApproved(world, 'effect-types', { nome: 'Abonado (teste)', descricao: 'Fictício.' });
  const off = await submit(() => world.service.setActive(world.env.as('rh'), 'effect-types', item.id, false, 1, 'c'));
  await decide(world.env, 'rh2', off);
  assert.deepEqual([(await world.store.get(item.id)).active, (await world.store.get(item.id)).version], [false, 2]);
  assert.deepEqual(presentChanges((await world.env.approvals.get(world.env.as('rh2'), off)).request), [
    { campo: 'Situação', antes: 'Ativo', depois: 'Inativo' },
  ]);
  await assert.rejects(world.service.setActive(world.env.as('rh'), 'effect-types', item.id, true, 1, 'c'), {
    code: 'concurrency-conflict',
  });
  const on = await submit(() => world.service.setActive(world.env.as('rh'), 'effect-types', item.id, true, 2, 'c'));
  await decide(world.env, 'rh2', on);
  assert.equal((await world.store.get(item.id)).active, true);
  const same = await world.service.save(
    world.env.as('rh'),
    'effect-types',
    { id: item.id, input: { nome: 'Abonado (teste)', descricao: 'Fictício.' }, expectedVersion: 3 },
    'c',
  );
  assert.deepEqual(same, { unchanged: true, id: item.id });
  const renamed = await submit(() =>
    world.service.save(
      world.env.as('rh'),
      'effect-types',
      { id: item.id, input: { nome: 'Abonado', descricao: 'Fictício.' }, expectedVersion: 3 },
      'c',
    ),
  );
  await decide(world.env, 'rh2', renamed);
  assert.equal((await world.store.get(item.id)).name, 'Abonado');
  assert.equal((await world.env.world.audit.list({ entityType: 'hr-record', entityId: item.id })).length, 4);
});

test('B-TC-020 regime do colaborador (46): vazio = CLT sem etiqueta; etiqueta ativa pelo nome; inexistente recusado; inativada depois continua para quem já tem', async () => {
  const world = await setup();
  const tag = await createApproved(world, 'regime-tags', { nome: 'Estagiário (teste)' });
  const store = world.env.world.track(createMemoryCollaboratorStore());
  const service = createCollaboratorService({
    store,
    authorizer: world.env.world.authorizer,
    gate: world.env.world.gate, // direto (o regime é o que se testa aqui)
    audit: world.env.world.audit,
    newId: sequentialIds('colab'),
    keyOf: collaboratorKey,
    unitRequired: false,
    regimeTags: { activeTags: () => world.service.activeItems('regime-tags') },
    costCenters: testCostCenters, // QA da C: a cópia dos centros de custo
  });
  const rh = world.env.world.identity('rh');
  const base = { ...payrollFields(1), registration: 'T-1', admissionDate: '2025-01-02', jobFunction: 'Conferente' };
  const clt = await service.register(rh, { ...base, employmentType: '' }, 'c');
  assert.deepEqual([clt.employmentType, clt.regimeTagId], ['CLT', null]);
  const intern = await service.register(
    rh,
    { ...payrollFields(2), registration: 'T-2', admissionDate: '2025-01-02', jobFunction: 'X', employmentType: 'estagiário (TESTE)' },
    'c',
  );
  assert.deepEqual([intern.employmentType, intern.regimeTagId], ['Estagiário (teste)', tag.id]); // nome canônico da etiqueta
  await assert.rejects(
    service.register(
      rh,
      { ...payrollFields(3), registration: 'T-3', admissionDate: '2025-01-02', jobFunction: 'X', employmentType: 'Freelancer' },
      'c',
    ),
    { code: 'unknown-regime' },
  );
  // A etiqueta é inativada depois: quem já tem continua editável; ninguém novo a recebe.
  const off = await submit(() => world.service.setActive(world.env.as('rh'), 'regime-tags', tag.id, false, 1, 'c'));
  await decide(world.env, 'rh2', off);
  const edited = await service.update(rh, intern.id, { jobFunction: 'Conferente' }, intern.version, 'c');
  assert.deepEqual([edited.employmentType, edited.regimeTagId], ['Estagiário (teste)', tag.id]);
  await assert.rejects(service.update(rh, clt.id, { employmentType: 'Estagiário (teste)' }, clt.version, 'c'), { code: 'unknown-regime' });
});
