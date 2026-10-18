// Migração 20261009120000 (chave funcional do colaborador sem diferenciar maiúsculas) em MySQL 8.4 real, banco
// descartável pf_test_* (nunca Development). Simula o estado anterior (collation binária, com a duplicata do QA) e roda
// o SQL da migração: a duplicata é tratada sem apagar nada e a garantia passa a ser do índice único. Dados SINTÉTICOS.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTestDatabase } from '../helpers/test-database.js';

const MIGRATION = new URL('../../prisma/migrations/20261009120000_functional_key_case_insensitive/migration.sql', import.meta.url);
const statements = readFileSync(MIGRATION, 'utf8')
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n')
  .split(';')
  .map((statement) => statement.trim())
  .filter(Boolean);

let database;
before(async () => {
  database = await createTestDatabase();
});
after(async () => {
  await database?.drop();
});

const insert = (id, key, registration = key) =>
  database.prisma.$executeRawUnsafe(
    // 1.1-B (46): o regime virou regime_tag_id (NULL = CLT); o vínculo em texto saiu.
    'INSERT INTO `collaborators` (`id`, `functional_key`, `registration`, `admission_date`, `job_function`, `regime_tag_id`, `unit`, `status`, `version`) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, 1)',
    id,
    key,
    registration,
    '2025-01-10',
    'Função',
    'terminated',
  );

test('F39-TC-070 migração: duplicata por maiúsculas recebe sufixo na chave (nada apagado); depois o índice recusa', async () => {
  const prisma = database.prisma;
  // Estado anterior à migração: chave com collation binária, aceitando "QA-F39-01" e "qa-f39-01".
  await prisma.$executeRawUnsafe('DELETE FROM `collaborators`');
  await prisma.$executeRawUnsafe(
    'ALTER TABLE `collaborators` MODIFY `functional_key` VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL',
  );
  await insert('a1', 'QA-F39-01');
  await insert('b2', 'qa-f39-01');
  await insert('c3', 'OUTRO');

  for (const statement of statements) {
    await prisma.$executeRawUnsafe(statement);
  }

  const rows = await prisma.$queryRawUnsafe('SELECT `id`, `functional_key` AS `key`, `registration` FROM `collaborators` ORDER BY `id`');
  assert.deepEqual(
    rows.map((row) => ({ ...row })),
    [
      { id: 'a1', key: 'QA-F39-01', registration: 'QA-F39-01' },
      { id: 'b2', key: 'qa-f39-01#duplicada-b2', registration: 'qa-f39-01' }, // matrícula exibida não muda
      { id: 'c3', key: 'OUTRO', registration: 'OUTRO' },
    ],
  );

  const [column] = await prisma.$queryRawUnsafe(
    "SELECT COLLATION_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'collaborators' AND COLUMN_NAME = 'functional_key'",
  );
  assert.equal(column.c, 'utf8mb4_0900_as_ci');
  await assert.rejects(insert('d4', 'Qa-F39-01'), /Duplicate entry|Unique constraint|P2010|1062/i);
  await insert('e5', 'QA-F39-01 X'); // outra matrícula continua aceita
});
