// 1.1-A9 (P-118, T-08) — pendências da Central provisória, calculadas do cadastro e da cópia dos centros de custo. FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPendingItemsService, PENDING_KINDS } from '../../../src/server/core/pending/pending-items-service.js';
import { createAccessWorld } from '../../helpers/access-world.js';

const person = (id, costCenter, status = 'active') => ({ id, registration: `M-${id}`, name: `Pessoa ${id}`, costCenter, status });
const center = (code, status, sourceUpdatedAt = '2026-10-18T10:00:00.000Z') => ({
  code,
  status,
  sourceUpdatedAt,
  syncedAt: '2026-10-19T08:00:00.000Z',
});

async function setup(people, centers) {
  const world = await createAccessWorld();
  const state = { people, centers };
  const service = createPendingItemsService({
    authorizer: world.authorizer,
    collaborators: async () => state.people,
    costCenters: async () => state.centers,
  });
  return { world, service, state };
}

const params = (entries = {}) => new URLSearchParams(entries);

test('A9-TC-001 P-118: colaborador ativo/afastado em centro de custo INATIVO vira pendência (com a data da inativação); desligado e ativo não', async () => {
  const { world, service } = await setup(
    [person('1', 'CC.INATIVO'), person('2', 'cc.inativo', 'on-leave'), person('3', 'CC.INATIVO', 'terminated'), person('4', 'CC.ATIVO')],
    [center('CC.INATIVO', 'INATIVO'), center('CC.ATIVO', 'ATIVO')],
  );
  const result = await service.grid(world.identity('rh'), params());
  assert.equal(result.total, 2);
  assert.deepEqual(
    result.rows.map((row) => [row.tipo, row.colaborador, row.centrocusto, row.desde, row.oquefazer, row.colaboradorId]).sort(),
    [
      ['cost-center-inactive', 'M-1 — Pessoa 1', 'CC.INATIVO', '2026-10-18', PENDING_KINDS['cost-center-inactive'].action, '1'],
      ['cost-center-inactive', 'M-2 — Pessoa 2', 'CC.INATIVO', '2026-10-18', PENDING_KINDS['cost-center-inactive'].action, '2'],
    ],
  );
});

test('A9-TC-002 sem centro de custo vira pendência (base da A10); some quando o colaborador é corrigido ou o centro de custo volta a ativo', async () => {
  const { world, service, state } = await setup([person('1', null), person('2', 'CC.X')], [center('CC.X', 'INATIVO')]);
  const rh = world.identity('rh');
  const kinds = async () => (await service.grid(rh, params())).rows.map((row) => row.tipo).sort();
  assert.deepEqual(await kinds(), ['cost-center-inactive', 'no-cost-center']);
  state.people = [person('1', 'CC.X'), person('2', 'CC.X')];
  state.centers = [center('CC.X', 'ATIVO')];
  assert.deepEqual(await kinds(), []);
});

test('A9-TC-003 só quem tem "Pendências × ver" (no seed, o RH); o grid filtra por tipo, busca e exporta sem CPF', async () => {
  const { world, service } = await setup([person('1', null), person('2', 'CC.X')], [center('CC.X', 'INATIVO')]);
  for (const key of ['dp', 'gestor', 'admin', 'diretoria']) {
    await assert.rejects(service.grid(world.identity(key), params()), { code: 'access-denied' }, key);
  }

  const rh = world.identity('rh');
  assert.equal((await service.grid(rh, params({ 'filtro.tipo': 'no-cost-center' }))).total, 1);
  assert.equal((await service.grid(rh, params({ busca: 'Pessoa 2' }))).total, 1);
  const exported = await service.exportCsv(rh, params());
  let csv = '';
  for await (const chunk of exported.chunks()) csv += chunk;
  assert.match(csv, /Centro de custo inativado/);
  assert.ok(!/cpf/i.test(csv));
});

test('A9-TC-004 revisão: ver exige também "Colaboradores × ver"; o CSV exige "Pendências × exportar"; código com espaço sobrando é o mesmo centro de custo', async () => {
  const { world, service } = await setup([person('1', ' cc.x ')], [center('CC.X', 'INATIVO')]);
  // Um Gestor que recebesse "Pendências × ver" não vê a empresa inteira: falta "Colaboradores × ver".
  await world.store.addGrant({ profileId: world.profileIds.get('GESTOR'), module: 'pending-items', action: 'view' });
  await assert.rejects(service.grid(world.identity('gestor'), params()), { code: 'access-denied' });
  const rh = world.identity('rh');
  const result = await service.grid(rh, params());
  assert.deepEqual([result.total, result.canExport], [1, true]);
  await world.store.removeGrant({ profileId: world.profileIds.get('RH'), module: 'pending-items', action: 'export' });
  assert.equal((await service.grid(rh, params())).canExport, false);
  await assert.rejects(service.exportCsv(rh, params()), { code: 'access-denied' });
});

test('A13-TC-001 (QA da A10) "Sem centro de custo": "Desde" = quando ficou sem centro de custo pela última vez (pela trilha); sem trilha, vazio', async () => {
  const world = await createAccessWorld();
  const trail = {
    // entrou pela carga sem centro de custo (15/10), recebeu um (16/10) e ficou sem de novo (17/10, 23h em Brasília = 18/10 UTC)
    1: [
      { occurredAt: '2026-10-15T12:00:00.000Z', after: { costCenter: null } },
      { occurredAt: '2026-10-16T12:00:00.000Z', after: { costCenter: 'CC.ATIVO' } },
      { occurredAt: '2026-10-18T02:00:00.000Z', after: { costCenter: '' } },
      { occurredAt: '2026-10-19T12:00:00.000Z', after: { costCenter: null, name: 'Outra alteração' } },
    ],
  };
  const service = createPendingItemsService({
    authorizer: world.authorizer,
    collaborators: async () => [person('1', null), person('2', null)],
    costCenters: async () => [],
    audit: { list: async ({ entityType, entityId }) => (entityType === 'collaborator' ? (trail[entityId] ?? []) : []) },
  });
  const result = await service.grid(world.identity('rh'), params());
  assert.deepEqual(result.rows.map((row) => [row.colaboradorId, row.desde]).sort(), [
    ['1', '2026-10-17'],
    ['2', null],
  ]);
});
