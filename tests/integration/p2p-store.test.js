// AK-4 (Bruno, 26/11) — Tabelas do P2P no MySQL 8.4 real (banco descartável pf_test_*, migrations aplicadas): o contrato do
// repositório, a leitura do simulador gravada duas vezes sem duplicar e a ausência de colunas de biometria, CPF, nome e placa.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createTestDatabase } from '../helpers/test-database.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaP2pStore } from '../../src/server/adapters/prisma/prisma-p2p-store.js';
import { createP2pApiSource } from '../../src/server/adapters/p2p/p2p-api-source.js';
import { createSimulatedP2pTransport, SIMULATED_UNIT } from '../../src/server/adapters/p2p/simulated-p2p-transport.js';
import { parseAccessPoint } from '../../src/server/core/p2p/p2p-contract.js';
import { readAccessEvents } from '../../src/server/core/p2p/p2p-reader.js';
import { defineP2pStoreContracts } from '../contracts/p2p-store-contracts.js';

let database;
before(async () => {
  database = await createTestDatabase();
});
after(async () => {
  await database?.drop();
});

async function cleanStore() {
  for (const table of ['p2p_access_events', 'p2p_access_points', 'p2p_read_runs']) {
    await database.prisma.$executeRawUnsafe(`DELETE FROM \`${table}\``);
  }

  return { store: createPrismaP2pStore(createPrismaContext(database.prisma)) };
}

defineP2pStoreContracts('MySQL', cleanStore);

test('P2P-TC-020 MySQL: leitura do simulador gravada duas vezes — 15 eventos, nenhum repetido; pontos gravados', async () => {
  const { store } = await cleanStore();
  const token = `chave-ficticia-${randomBytes(12).toString('base64url')}`;
  const simulator = createSimulatedP2pTransport({ token });
  const source = createP2pApiSource({
    baseUrl: 'https://p2p.invalid/v1',
    token,
    unitId: SIMULATED_UNIT,
    transport: simulator.transport,
    minIntervalMs: 0,
  });
  const window = { from: new Date('2026-11-16T03:00:00.000Z'), to: new Date('2026-11-26T03:00:00.000Z'), pageSize: 4 };

  const points = (await source.accessPoints()).map(parseAccessPoint).map((parsed) => parsed.record);
  await store.saveAccessPoints(points, new Date());
  const first = await readAccessEvents(source, window);
  assert.equal(await store.insertEvents(first.events, { readRunId: 'run-a', receivedAt: new Date() }), 15);
  const second = await readAccessEvents(source, window);
  assert.equal(await store.insertEvents(second.events, { readRunId: 'run-b', receivedAt: new Date() }), 0);

  assert.equal((await store.listEvents()).length, 15);
  assert.equal((await store.listAccessPoints()).length, 4);
  const [{ total }] = await database.prisma.$queryRawUnsafe(
    'SELECT COUNT(*) AS total FROM `p2p_access_events` WHERE `read_run_id` = ?',
    'run-b',
  );
  assert.equal(Number(total), 0);
});

test('P2P-TC-021 MySQL: as tabelas do P2P não têm coluna de biometria, foto, CPF, nome nem placa (P4, minimização)', async () => {
  const columns = await database.prisma.$queryRawUnsafe(
    "SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME LIKE 'p2p\\_%'",
  );
  assert.ok(columns.length > 20);
  for (const { c } of columns) {
    assert.ok(!/face|facial|biometr|template|vector|vetor|photo|foto|image|cpf|plate|placa|^name$/i.test(c) || c === 'name', `${c}`);
  }
  const names = columns.filter(({ c }) => c === 'name').map(({ t }) => t);
  assert.deepEqual(names, ['p2p_access_points'], 'só o ponto de acesso tem nome (o da faixa)');
});
