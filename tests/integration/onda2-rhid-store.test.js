// Onda 2 / B2b — Leitura do RHiD (simulador, dados FICTÍCIOS) em MySQL 8.4 real (banco descartável pf_test_*; nunca
// Development): contrato do repositório, uma leitura completa e a releitura sem duplicar, e as colunas proibidas.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createTestDatabase } from '../helpers/test-database.js';
import { defineRhidStoreContracts } from '../contracts/rhid-store-contracts.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaRhidStore } from '../../src/server/adapters/prisma/prisma-rhid-store.js';
import { createPrismaTimePunchStore } from '../../src/server/adapters/prisma/prisma-time-punch-store.js';
import { createRhidApiSource } from '../../src/server/adapters/rhid/rhid-api-source.js';
import {
  SIMULATED_CPFS,
  SIMULATED_RHID_CNPJ,
  createSimulatedRhidTransport,
} from '../../src/server/adapters/rhid/simulated-rhid-transport.js';
import { readRhid } from '../../src/server/core/rhid/rhid-reader.js';

let database;
before(async () => {
  database = await createTestDatabase();
});
after(async () => {
  await database?.drop();
});

async function emptyStore() {
  await database.prisma.$executeRawUnsafe('DELETE FROM `rhid_justifications`');
  await database.prisma.$executeRawUnsafe('DELETE FROM `rhid_read_runs`');
  return createPrismaRhidStore(createPrismaContext(database.prisma));
}

defineRhidStoreContracts(test, emptyStore);

test('RHID-TC-020 leitura do simulador em MySQL: 7 marcações, 2 justificativas, trilha gravada; a releitura não repete nada', async () => {
  const store = await emptyStore();
  await database.prisma.$executeRawUnsafe('DELETE FROM `time_punches`');
  const punches = createPrismaTimePunchStore(createPrismaContext(database.prisma));
  const email = 'operador.ficticio@exemplo.invalid';
  const password = `ficticia-${randomBytes(12).toString('hex')}`;
  let time = 0;
  const now = () => time;
  const sleep = async (ms) => {
    time += ms;
  };
  const sim = createSimulatedRhidTransport({ email, password, now, perMinute: 1000 });
  const source = createRhidApiSource({
    baseUrl: 'https://simulador.invalid/v2/api.svc',
    email,
    password,
    transport: sim.transport,
    now,
    sleep,
    kind: 'simulador',
  });
  let n = 0;
  const once = () =>
    readRhid({
      source,
      punches,
      store,
      companies: async () => [{ code: '91', employerCpf: null, establishmentType: 'cnpj', establishment: SIMULATED_RHID_CNPJ }],
      collaborators: async () => [{ id: 'col-a', cpf: SIMULATED_CPFS[0], companyCode: '91' }],
      from: '2027-03-01',
      to: '2027-03-31',
      newId: () => `00000000-0000-4000-8000-00000000000${++n}`,
      sleep,
    });
  const first = await once();
  assert.equal(first.status, 'ok', JSON.stringify(first.events));
  assert.deepEqual([first.counts.punchesInserted, first.counts.justificationsSaved], [7, 2]);
  const second = await once();
  assert.deepEqual([second.status, second.counts.punchesInserted, second.counts.justificationsSaved], ['ok', 0, 0]);
  const [{ total }] = await database.prisma.$queryRawUnsafe('SELECT COUNT(*) AS total FROM `time_punches`');
  assert.equal(Number(total), 7);
  const [{ runs }] = await database.prisma.$queryRawUnsafe('SELECT COUNT(*) AS runs FROM `rhid_read_runs`');
  assert.equal(Number(runs), 2);
  assert.equal((await store.getRun(first.id)).events.length, 4);
  assert.equal(sim.writes().length, 0);
});

test('RHID-TC-021 sem colunas proibidas nas tabelas do RHiD (P4: nome, foto, biometria, senha, token)', async () => {
  const rows = await database.prisma.$queryRawUnsafe(
    "SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('rhid_read_runs', 'rhid_justifications')",
  );
  assert.ok(rows.length > 0);
  for (const { c } of rows) assert.doesNotMatch(String(c), /name|nome|photo|foto|picture|template|biometr|password|senha|token|pis/i);
});
