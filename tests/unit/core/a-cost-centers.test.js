// 1.1-A (03; v2.4 E2, E2.1, E2.2; 7.1; R-05) — Cópia dos centros de custo: contrato, sincronização (alterados, completa,
// idempotência, inativo, ausente, recusado, repetido, fora de ordem, origem fora do ar, uma por vez, agenda), trilha na mesma
// transação, permissões (P-124), simulador e configuração. Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCostCenter, SourceUnavailableError } from '../../../src/server/core/cost-centers/cost-center-contract.js';
import { createCostCenterSync, SyncRunningError } from '../../../src/server/core/cost-centers/cost-center-sync.js';
import { createCostCenterService } from '../../../src/server/core/cost-centers/cost-center-service.js';
import { createMemoryCostCenterStore } from '../../../src/server/adapters/memory/memory-cost-center-store.js';
import { createSimulatedCostCenterSource } from '../../../src/server/adapters/cost-centers/simulated-cost-center-source.js';
import { loadConfig } from '../../../src/server/config.js';
import { createAccessWorld } from '../../helpers/access-world.js';
import { defineCostCenterStoreContracts } from '../../contracts/cost-center-store-contracts.js';

defineCostCenterStoreContracts('memória', async () => ({ store: createMemoryCostCenterStore() }));

/** Item do contrato v1 (fictício). */
const item = (code, { status = 'ATIVO', updatedAt = '2026-10-01T12:00:00.000Z', locationName = 'Local Fictício' } = {}) => {
  const [company, branch, location, activity] = code.split('.');
  return {
    codigo: code,
    empresa: { codigo: company, nome: 'Empresa Fictícia' },
    filial: { codigo: branch, nome: 'Filial Fictícia', cnpj: '00000001000100' },
    local: { codigo: location, nome: locationName },
    atividade: { codigo: activity, nome: 'Atividade Fictícia' },
    situacao: status,
    alteradoEm: updatedAt,
  };
};

/** Origem falsa que segue o contrato (filtro "alterados desde", ordem, páginas) e registra as chamadas. */
function fakeSource(initial = []) {
  let items = [...initial];
  let unavailable = false;
  const calls = [];
  return {
    calls,
    set(next) {
      items = [...next];
    },
    down(value = true) {
      unavailable = value;
    },
    async list({ since, page, pageSize }) {
      calls.push({ since, page, pageSize });
      if (unavailable) throw new SourceUnavailableError('Origem fora do ar (teste).');
      const selected = items.filter((value) => since === null || value.alteradoEm >= since);
      return { items: selected.slice((page - 1) * pageSize, page * pageSize), total: selected.length };
    },
  };
}

async function setup({ items = [], pageSize = 500, clockAt = '2026-10-17T12:00:00.000Z' } = {}) {
  const world = await createAccessWorld();
  const store = world.track(createMemoryCostCenterStore());
  const source = fakeSource(items);
  let now = new Date(clockAt);
  let ids = 0;
  const sync = createCostCenterSync({
    source,
    store,
    audit: world.audit,
    transaction: world.transaction,
    clock: () => now,
    newId: () => `run-${++ids}`,
    pageSize,
  });
  const service = createCostCenterService({ store, sync, authorizer: world.authorizer, loginOf: async (id) => `${id}@ficticio` });
  return {
    world,
    store,
    source,
    sync,
    service,
    advance(ms) {
      now = new Date(now.getTime() + ms);
    },
    trail: () => world.audit.list({ entityType: 'cost-center' }),
  };
}

test('A-TC-001 contrato: item válido normalizado; cada campo fora do contrato é recusado com o motivo (sem dado pessoal)', () => {
  const ok = parseCostCenter(item('01.001.002.003'));
  assert.equal(ok.ok, true);
  assert.deepEqual(
    [ok.record.code, ok.record.companyCode, ok.record.branchCnpj, ok.record.locationCode, ok.record.status, ok.record.sourceUpdatedAt],
    ['01.001.002.003', '01', '00000001000100', '002', 'ATIVO', '2026-10-01T12:00:00.000Z'],
  );
  const reasons = (mutate) => {
    const value = item('01.001.002.003');
    mutate(value);
    return parseCostCenter(value);
  };
  assert.match(reasons((v) => delete v.empresa).reason, /Empresa ausente/);
  assert.match(reasons((v) => (v.filial.cnpj = '00.000.001/0001-00')).reason, /CNPJ/);
  assert.match(reasons((v) => (v.codigo = '01.001.002')).reason, /Empresa\.Filial\.Local\.Atividade/);
  assert.match(reasons((v) => (v.codigo = '01.001.002.009')).reason, /não bate/);
  assert.match(reasons((v) => (v.situacao = 'ativo')).reason, /ATIVO ou INATIVO/);
  assert.match(reasons((v) => (v.alteradoEm = 'ontem')).reason, /Data/);
  assert.match(reasons((v) => (v.local.nome = '  ')).reason, /Local: nome/);
  assert.deepEqual(parseCostCenter(null), { ok: false, code: null, reason: 'Item que não é um objeto.' });
  assert.equal(reasons((v) => delete v.atividade).code, '01.001.002.003'); // o código vai para o registro de falhas
});

test('A-TC-002 primeira sincronização (completa): grava tudo, uma entrada de trilha por centro de custo, registro "Concluída"', async () => {
  const { sync, store, trail } = await setup({ items: [item('01.001.001.001'), item('01.001.001.002', { status: 'INATIVO' })] });
  const run = await sync.runManual({ mode: 'full', actorUserId: 'u-admin', actorLogin: 'admin@ficticio' });
  assert.deepEqual([run.status, run.counts.received, run.counts.inserted, run.counts.updated, run.counts.invalid], ['ok', 2, 2, 0, 0]);
  assert.equal((await store.list()).length, 2);
  const entries = await trail();
  assert.deepEqual(
    entries.map((entry) => [entry.operation, entry.entityId, entry.actorUserId]),
    [
      ['create', '01.001.001.001', 'sistema-centros-de-custo'],
      ['create', '01.001.001.002', 'sistema-centros-de-custo'],
    ],
  );
  assert.equal(entries[0].correlationId, `sincronizacao-${run.id}`);
  assert.match(entries[0].context.actorLogin, /disparada por admin@ficticio/);
  assert.equal((await store.listRuns())[0].id, run.id);
});

test('A-TC-003 alterados: pede só desde a maior "última alteração"; reaplicar é inócuo (nada muda, nada na trilha)', async () => {
  const { sync, source, trail } = await setup({
    items: [
      item('01.001.001.001', { updatedAt: '2026-10-01T12:00:00.000Z' }),
      item('01.001.001.002', { updatedAt: '2026-10-02T12:00:00.000Z' }),
    ],
  });
  await sync.runManual({ mode: 'full', actorUserId: 'u-admin' });
  const again = await sync.runManual({ mode: 'incremental', actorUserId: 'u-admin' });
  assert.equal(source.calls.at(-1).since, '2026-10-02T12:00:00.000Z');
  assert.deepEqual([again.counts.received, again.counts.unchanged, again.counts.updated, again.counts.inserted], [1, 1, 0, 0]);
  assert.equal((await trail()).length, 2);
});

test('A-TC-004 inativado no ERP: guardado como INATIVO (nunca excluído), conta "inativados", trilha com antes e depois; some da lista', async () => {
  const { sync, source, store, service, world, trail } = await setup({ items: [item('01.001.001.001'), item('01.001.001.002')] });
  await sync.runManual({ mode: 'full', actorUserId: 'u-admin' });
  source.set([item('01.001.001.001'), item('01.001.001.002', { status: 'INATIVO', updatedAt: '2026-10-05T09:00:00.000Z' })]);
  const run = await sync.runManual({ mode: 'incremental', actorUserId: 'u-admin' });
  assert.deepEqual([run.counts.updated, run.counts.inactivated], [1, 1]);
  assert.equal((await store.list()).find((record) => record.code === '01.001.001.002').status, 'INATIVO');
  const update = (await trail()).find((entry) => entry.operation === 'update');
  assert.deepEqual([update.before.status, update.after.status, update.entityId], ['ATIVO', 'INATIVO', '01.001.001.002']);
  const grid = await service.grid(world.identity('rh'), new URLSearchParams());
  assert.deepEqual(
    grid.rows.map((row) => row.codigo),
    ['01.001.001.001'],
  ); // R-05: só os ativos
});

test('A-TC-005 conciliação completa: quem não veio fica "ausente na origem" (contado e marcado), nunca excluído; volta e desmarca', async () => {
  const { sync, source, store } = await setup({ items: [item('01.001.001.001'), item('01.001.001.002')] });
  await sync.runManual({ mode: 'full', actorUserId: 'u-admin' });
  source.set([item('01.001.001.001')]);
  const run = await sync.runManual({ mode: 'full', actorUserId: 'u-admin' });
  assert.equal(run.counts.absent, 1);
  assert.match(run.message, /ausente/);
  assert.deepEqual(
    (await store.list()).map((record) => [record.code, record.absentFromSource]),
    [
      ['01.001.001.001', false],
      ['01.001.001.002', true],
    ],
  );
  source.set([item('01.001.001.001'), item('01.001.001.002')]);
  await sync.runManual({ mode: 'full', actorUserId: 'u-admin' });
  assert.equal((await store.list()).find((record) => record.code === '01.001.001.002').absentFromSource, false);
});

test('A-TC-006 item fora do contrato: não entra; registro "Concluída com falhas" com o código e o motivo', async () => {
  const bad = item('01.001.001.003');
  delete bad.filial;
  const { sync, store } = await setup({ items: [item('01.001.001.001'), bad] });
  const run = await sync.runManual({ mode: 'full', actorUserId: 'u-admin' });
  assert.deepEqual([run.status, run.counts.invalid, run.counts.inserted], ['partial', 1, 1]);
  assert.deepEqual(run.errors, [{ code: '01.001.001.003', reason: 'Filial ausente.' }]);
  assert.deepEqual(
    (await store.list()).map((record) => record.code),
    ['01.001.001.001'],
  );
});

test('A-TC-007 repetido e fora de ordem na mesma leitura, e versão mais antiga que a guardada: vale sempre a mais recente', async () => {
  const { sync, source, store } = await setup({
    items: [
      item('01.001.001.001', { updatedAt: '2026-10-03T00:00:00.000Z', locationName: 'Nome novo' }),
      item('01.001.001.001', { updatedAt: '2026-10-01T00:00:00.000Z', locationName: 'Nome antigo' }),
    ],
  });
  await sync.runManual({ mode: 'full', actorUserId: 'u-admin' });
  assert.equal((await store.list())[0].locationName, 'Nome novo');
  source.set([item('01.001.001.001', { updatedAt: '2026-10-02T00:00:00.000Z', locationName: 'Mais antigo que o guardado' })]);
  const run = await sync.runManual({ mode: 'full', actorUserId: 'u-admin' });
  assert.deepEqual([run.counts.unchanged, run.counts.updated], [1, 0]);
  assert.equal((await store.list())[0].locationName, 'Nome novo');
});

test('A-TC-008 origem fora do ar: registro "Falhou", nada muda; a próxima tenta de novo a partir da mesma data', async () => {
  const { sync, source, store } = await setup({ items: [item('01.001.001.001', { updatedAt: '2026-10-01T00:00:00.000Z' })] });
  await sync.runManual({ mode: 'full', actorUserId: 'u-admin' });
  source.set([item('01.001.001.001', { updatedAt: '2026-10-04T00:00:00.000Z', status: 'INATIVO' })]);
  source.down();
  const failed = await sync.runManual({ mode: 'incremental', actorUserId: 'u-admin' });
  assert.deepEqual([failed.status, failed.message], ['failed', 'Origem fora do ar (teste).']);
  assert.equal((await store.list())[0].status, 'ATIVO');
  source.down(false);
  await sync.runManual({ mode: 'incremental', actorUserId: 'u-admin' });
  assert.equal(source.calls.at(-1).since, '2026-10-01T00:00:00.000Z');
  assert.equal((await store.list())[0].status, 'INATIVO');
});

test('A-TC-009 falha ao gravar a trilha desfaz a cópia inteira (mesma transação); registro "Falhou" com texto genérico', async () => {
  const { sync, store, world } = await setup({ items: [item('01.001.001.001'), item('01.001.001.002')] });
  const original = world.audit.record;
  let calls = 0;
  world.audit.record = async (entry) => {
    if (++calls === 2) throw new Error('falha técnica simulada');
    return original.call(world.audit, entry);
  };
  const run = await sync.runManual({ mode: 'full', actorUserId: 'u-admin' });
  assert.deepEqual([run.status, run.message], ['failed', 'Falha técnica na sincronização; nada foi alterado.']);
  assert.deepEqual(await store.list(), []);
  assert.deepEqual(await world.audit.list({ entityType: 'cost-center' }), []);
});

test('A-TC-010 uma sincronização por vez: a segunda recebe "em andamento"', async () => {
  const { sync, source } = await setup({ items: [item('01.001.001.001')] });
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  const original = source.list;
  source.list = async (input) => {
    await held;
    return original(input);
  };
  const first = sync.runManual({ mode: 'full', actorUserId: 'u-admin' });
  assert.equal(sync.running, true);
  await assert.rejects(sync.runManual({ mode: 'incremental', actorUserId: 'u-admin' }), SyncRunningError);
  assert.equal(await sync.runScheduled(), null); // a agenda não insiste
  release();
  assert.equal((await first).status, 'ok');
  assert.equal(sync.running, false);
});

test('A-TC-011 agenda: completa na primeira vez e a cada 24 h; no intervalo, só os alterados', async () => {
  const { sync, advance } = await setup({ items: [item('01.001.001.001')] });
  assert.equal((await sync.runScheduled()).mode, 'full');
  advance(60 * 60 * 1000);
  const hourly = await sync.runScheduled();
  assert.deepEqual([hourly.mode, hourly.trigger], ['incremental', 'scheduled']);
  advance(23 * 60 * 60 * 1000);
  assert.equal((await sync.runScheduled()).mode, 'full');
});

test('A-TC-012 páginas: lê todas as páginas da origem (contrato: ordem estável, total)', async () => {
  const items = Array.from({ length: 7 }, (_, index) => item(`01.001.001.${String(index + 1).padStart(3, '0')}`));
  const { sync, source, store } = await setup({ items, pageSize: 3 });
  const run = await sync.runManual({ mode: 'full', actorUserId: 'u-admin' });
  assert.equal(run.counts.inserted, 7);
  assert.deepEqual(
    source.calls.map((call) => call.page),
    [1, 2, 3],
  );
  assert.equal((await store.list()).length, 7);
});

test('A-TC-013 permissões (P-124): ver a cópia (ADMIN, RH, DP, DIRETORIA, Gestor de área); exportar (RH, DP); registro e "Sincronizar agora" só o ADMIN', async () => {
  const { sync, service, world } = await setup({ items: [item('01.001.001.001')] });
  await sync.runManual({ mode: 'full', actorUserId: 'u-admin' });
  const entries = new URLSearchParams();
  for (const who of ['admin', 'rh', 'dp', 'diretoria', 'gestorArea']) {
    assert.equal((await service.grid(world.identity(who), entries)).total, 1, who);
  }

  await assert.rejects(service.grid(world.identity('gestor'), entries), { code: 'access-denied' });
  await service.exportCsv(world.identity('rh'), entries);
  await assert.rejects(service.exportCsv(world.identity('admin'), entries), { code: 'access-denied' });
  const runs = await service.runsGrid(world.identity('admin'), entries);
  assert.deepEqual([runs.total, runs.canRun, runs.rows[0].disparo], [1, true, 'Manual — u-admin@ficticio']);
  await assert.rejects(service.runsGrid(world.identity('rh'), entries), { code: 'access-denied' });
  await assert.rejects(service.runNow(world.identity('dp'), 'full'), { code: 'access-denied' });
  await assert.rejects(service.runNow(world.identity('admin'), 'outro'), { code: 'invalid-mode' });
  assert.equal((await service.runNow(world.identity('admin'), 'incremental')).trigger, 'manual');
});

test('A-TC-014 sem origem configurada: a sincronização fica desligada (a agenda não faz nada; "Sincronizar agora" avisa)', async () => {
  const world = await createAccessWorld();
  const store = createMemoryCostCenterStore();
  const sync = createCostCenterSync({ source: null, store, audit: world.audit });
  const service = createCostCenterService({ store, sync, authorizer: world.authorizer });
  assert.equal(sync.enabled, false);
  assert.equal(await sync.runScheduled(), null);
  await assert.rejects(service.runNow(world.identity('admin'), 'full'), { code: 'sync-disabled' });
  assert.equal((await service.grid(world.identity('rh'), new URLSearchParams())).syncEnabled, false);
  // O autor vai para audit_entries.actor_user_id (36): o MySQL recusaria um nome maior (visto na integração).
  assert.throws(() => createCostCenterSync({ source: null, store, audit: world.audit, systemActor: 'x'.repeat(37) }), /36 caracteres/);
});

test('A-TC-015 simulador: todo item segue o contrato v1; incluir, renomear e inativar avançam a "última alteração"; fora do ar falha', async () => {
  const simulator = createSimulatedCostCenterSource({ clock: () => new Date('2026-10-17T12:00:00.000Z') });
  const all = await simulator.list({ since: null, page: 1, pageSize: 500 });
  assert.ok(all.items.every((value) => parseCostCenter(value).ok));
  assert.deepEqual(simulator.describe(), { total: 12, ativos: 10, inativos: 2, recusados: 0, foraDoAr: false });
  const latest = all.items.at(-1).alteradoEm;
  const renamed = simulator.simulate('renomear');
  const changed = await simulator.list({ since: '2026-10-17T00:00:00.000Z', page: 1, pageSize: 500 });
  assert.deepEqual(
    changed.items.map((value) => value.codigo),
    [renamed],
  );
  assert.ok(changed.items[0].alteradoEm > latest);
  simulator.simulate('incluir');
  simulator.simulate('inativar');
  simulator.simulate('recusado');
  assert.deepEqual(simulator.describe(), { total: 14, ativos: 10, inativos: 3, recusados: 1, foraDoAr: false });
  simulator.simulate('fora-do-ar');
  await assert.rejects(simulator.list({ since: null, page: 1, pageSize: 10 }), SourceUnavailableError);
  assert.throws(() => simulator.simulate('apagar'), /desconhecida/);
});

test('A-TC-016 configuração PF_CC_SOURCE: simulador por padrão só em dev/teste; produção recusa o simulador; vértice ainda não existe', () => {
  const env = (environment, extra = {}) => ({
    PF_ENV: environment,
    PF_DB_NAME: { development: 'peopleflow_dev', test: 'pf_test_x', production: 'peopleflow' }[environment],
    ...extra,
  });
  assert.equal(loadConfig(env('development')).costCenterSource, 'simulador');
  assert.equal(loadConfig(env('test')).costCenterSource, 'simulador');
  assert.equal(loadConfig(env('test', { PF_CC_SOURCE: 'nenhuma' })).costCenterSource, null);
  assert.equal(loadConfig(env('production')).costCenterSource, null);
  assert.throws(() => loadConfig(env('production', { PF_CC_SOURCE: 'simulador' })), /não é permitido em produção/);
  assert.throws(() => loadConfig(env('development', { PF_CC_SOURCE: 'vertice' })), /D26/);
  assert.throws(() => loadConfig(env('development', { PF_CC_SOURCE: 'planilha' })), /inválida/);
});

test('A-TC-017 registro: duas execuções no mesmo segundo — a mais recente primeiro (o instante completo ordena; a tela mostra sem milissegundos)', async () => {
  const { store, service, world } = await setup();
  const base = { trigger: 'manual', actorUserId: 'u-admin', status: 'ok', errors: [], message: null };
  const counts = { received: 0, inserted: 0, updated: 0, unchanged: 0, inactivated: 0, invalid: 0, absent: 0 };
  await store.saveRun({
    ...base,
    id: 'zz-antiga',
    mode: 'full',
    counts,
    startedAt: '2026-10-17T15:00:00.100Z',
    finishedAt: '2026-10-17T15:00:00.200Z',
  });
  await store.saveRun({
    ...base,
    id: 'aa-nova',
    mode: 'incremental',
    counts,
    startedAt: '2026-10-17T15:00:00.900Z',
    finishedAt: '2026-10-17T15:00:00.950Z',
  });
  const runs = await service.runsGrid(world.identity('admin'), new URLSearchParams());
  assert.deepEqual(
    runs.rows.map((row) => [row.inicio, row.tipo]),
    [
      ['2026-10-17T15:00:00.900Z', 'incremental'],
      ['2026-10-17T15:00:00.100Z', 'full'],
    ],
  );
});

test('B-TC-001 (QA da A, ajuste 3) a subida do servidor registra "Na inicialização"; de hora em hora, "Agendada"; manual, "Manual — login"', async () => {
  const { sync, service, world, advance } = await setup({ items: [item('01.001.001.001')] });
  const startup = await sync.runScheduled({ startup: true });
  assert.deepEqual([startup.trigger, startup.mode], ['startup', 'full']);
  advance(60 * 60 * 1000);
  assert.equal((await sync.runScheduled()).trigger, 'scheduled');
  advance(1000);
  await sync.runManual({ mode: 'incremental', actorUserId: 'u-admin', actorLogin: 'admin@ficticio' });
  const runs = await service.runsGrid(world.identity('admin'), new URLSearchParams());
  assert.deepEqual(
    runs.rows.map((row) => row.disparo),
    ['Manual — u-admin@ficticio', 'Agendada', 'Na inicialização'],
  );
  const trail = await world.audit.list({ entityType: 'cost-center' });
  assert.match(trail[0].context.actorLogin, /na inicialização do servidor/);
});

test('B-TC-002 (QA da A, ajuste 1) "Dados atualizados em" = última sincronização concluída; a falha da última tentativa vem à parte', async () => {
  const { sync, source, service, world, advance } = await setup({ items: [item('01.001.001.001')] });
  const entries = new URLSearchParams();
  const empty = await service.grid(world.identity('rh'), entries);
  assert.deepEqual([empty.lastCompleted, empty.lastAttemptFailed], [null, false]);
  const ok = await sync.runManual({ mode: 'full', actorUserId: 'u-admin' });
  advance(60_000);
  source.down();
  await sync.runManual({ mode: 'incremental', actorUserId: 'u-admin' });
  const grid = await service.grid(world.identity('rh'), entries);
  assert.deepEqual([grid.lastCompleted.id, grid.lastCompleted.finishedAt, grid.lastAttemptFailed], [ok.id, ok.finishedAt, true]);
  source.down(false);
  advance(60_000);
  await sync.runManual({ mode: 'incremental', actorUserId: 'u-admin' });
  assert.equal((await service.grid(world.identity('rh'), entries)).lastAttemptFailed, false);
});

test('B-TC-003 (QA da A, ajuste 2) coluna de data e hora: o CSV e a tela mostram dd/mm/aaaa hh:mm:ss (Brasília); sem filtro', async () => {
  const { formatDateTime } = await import('../../../src/server/core/grid/csv.js');
  const { defineGrid } = await import('../../../src/server/core/grid/grid.js');
  assert.equal(formatDateTime('2026-10-17T23:15:01.607Z'), '17/10/2026 20:15:01');
  assert.throws(
    () =>
      defineGrid({
        id: 'x',
        columns: [{ key: 'quando', label: 'Quando', type: 'datetime', field: 'at', filter: true }],
        defaultSort: { key: 'quando' },
      }),
    /não tem filtro/,
  );
});

test('A15-TC-020 (revisão) cópia dos centros de custo: CNPJ da filial alfanumérico aceito (maiúsculas, sem pontuação) e mostrado com a máscara', () => {
  const value = item('01.001.002.003');
  value.filial.cnpj = '12ABC34501DE35'; // exemplo público da Receita Federal
  const parsed = parseCostCenter(value);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.record.branchCnpj, '12ABC34501DE35');
  value.filial.cnpj = '12abc34501de35'; // o contrato pede maiúsculas, sem pontuação
  assert.match(parseCostCenter(value).reason, /letras maiúsculas ou números/);
});
