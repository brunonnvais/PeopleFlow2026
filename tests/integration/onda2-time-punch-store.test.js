// Onda 2 / B2 — Marcações do ponto em MySQL 8.4 real (banco descartável pf_test_*; nunca Development): o contrato do
// repositório, a importação pelo serviço com o portão direto (duas vezes o mesmo arquivo: nada repetido) e as colunas
// proibidas (sem nome, foto, biometria nem motivo em texto). Dados FICTÍCIOS.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDatabase } from '../helpers/test-database.js';
import { defineTimePunchStoreContracts } from '../contracts/time-punch-store-contracts.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaTimePunchStore } from '../../src/server/adapters/prisma/prisma-time-punch-store.js';
import { FICT_CNPJ, FICT_CPFS, buildAfd } from '../helpers/punch-files.js';
import { createPunchImportService } from '../../src/server/core/time-clock/punch-import.js';

let database;
before(async () => {
  database = await createTestDatabase();
});
after(async () => {
  await database?.drop();
});

async function emptyStore() {
  await database.prisma.$executeRawUnsafe('DELETE FROM `time_journal_days`');
  await database.prisma.$executeRawUnsafe('DELETE FROM `time_aej_absences`');
  await database.prisma.$executeRawUnsafe('DELETE FROM `time_punches`');
  await database.prisma.$executeRawUnsafe('DELETE FROM `time_punch_files`');
  return createPrismaTimePunchStore(createPrismaContext(database.prisma));
}

defineTimePunchStoreContracts(test, emptyStore);

test('PT-TC-020 importação em MySQL: o mesmo arquivo duas vezes não repete marcação; dois arquivos que se cruzam também não', async () => {
  const store = await emptyStore();
  const context = createPrismaContext(database.prisma);
  let n = 0;
  const service = createPunchImportService({
    store,
    companies: async () => [{ code: '91', employerCpf: null, establishmentType: 'cnpj', establishment: FICT_CNPJ }],
    collaborators: async () => [{ id: 'col-a', cpf: FICT_CPFS[0], companyCode: '91' }],
    authorizer: { ensure: async () => {} },
    gate: { kind: 'direct', ensureCanApplyNow: async () => ({}) },
    audit: { record: async () => {} },
    transaction: context.transaction,
    newId: () => `arquivo-${++n}`,
  });
  const punches = Array.from({ length: 30 }, (_, i) => ({
    nsr: i + 1,
    at: `2027-03-08T${String(7 + (i % 10)).padStart(2, '0')}:${String(i).padStart(2, '0')}:00-0300`,
    cpf: FICT_CPFS[i % 3],
  }));
  const identity = { userId: 'u-rh', login: 'rh.ficticio' };
  const first = await service.submit(identity, { content: buildAfd({ punches: punches.slice(0, 20) }), origin: 'synthetic' }, 'c1');
  assert.equal(first.totals.inserted, 20);
  await assert.rejects(
    () => service.submit(identity, { content: buildAfd({ punches: punches.slice(0, 20) }), origin: 'synthetic' }, 'c2'),
    (error) => error.code === 'nothing-to-import',
  );
  const second = await service.submit(identity, { content: buildAfd({ punches }), origin: 'synthetic' }, 'c3');
  assert.deepEqual([second.totals.alreadyImported, second.totals.inserted], [20, 10]);
  const [{ total }] = await database.prisma.$queryRawUnsafe('SELECT COUNT(*) AS total FROM `time_punches`');
  assert.equal(Number(total), 30);
  const [{ linked }] = await database.prisma.$queryRawUnsafe(
    "SELECT COUNT(*) AS linked FROM `time_punches` WHERE `link_status` = 'linked'",
  );
  assert.equal(Number(linked), 10);
});

test('PT-TC-021 sem colunas proibidas nas tabelas do ponto (P4: nome, foto, biometria, motivo em texto)', async () => {
  const rows = await database.prisma.$queryRawUnsafe(
    "SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('time_punches', 'time_punch_files')",
  );
  assert.ok(rows.length > 0);
  for (const { c } of rows) assert.doesNotMatch(String(c), /name|nome|photo|foto|picture|template|biometr|reason|motivo/i);
});
