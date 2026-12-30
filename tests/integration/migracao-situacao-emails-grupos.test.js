// Migração 20261228090000_situacao_emails_grupos (NSI-364, pedido do Tadeu 28/12): num banco que JÁ tem os grupos oficiais, dá
// "Situação dos e-mails × ver" ao RH e ao ADMIN — o mesmo que o seed. Em banco novo não faz nada. Repetir não muda nada. Só
// dados fictícios, num banco descartável pf_test_* criado por este teste.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createTestDatabase } from '../helpers/test-database.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { INITIAL_GRANTS, applyInitialAccessSeed } from '../../src/server/core/access/seed.js';

const MIGRATION = new URL('../../prisma/migrations/20261228090000_situacao_emails_grupos/migration.sql', import.meta.url);
const MODULE = 'email-status';

let database;
let access;
let connection;
let statements;

async function migrate() {
  for (const statement of statements) await connection.query(statement);
}

async function grantsByCode() {
  const [rows] = await connection.query(
    'SELECT p.`code` AS code, g.`module` AS module, g.`action` AS action FROM `profile_grants` g JOIN `profiles` p ON p.`id` = g.`profile_id`',
  );
  return rows.map((row) => `${row.code}:${row.module}:${row.action}`);
}

before(async () => {
  database = await createTestDatabase();
  access = createPrismaAccessStore(createPrismaContext(database.prisma));
  connection = await database.sql();
  statements = (await readFile(MIGRATION, 'utf8'))
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(/;\s*\n/)
    .map((statement) => statement.trim())
    .filter(Boolean);
});

after(async () => {
  await connection?.end();
  await database?.drop();
});

test('MIG-EMAIL-TC-001 "Situação dos e-mails" num banco existente: RH e ADMIN veem, como no seed; nenhum outro grupo; repetir não muda nada; banco novo fica vazio', async () => {
  // banco novo: a migração já rodou no migrate deploy e não criou nada; rodar de novo também não
  await migrate();
  assert.equal((await access.listProfiles()).length, 0);

  // banco "de antes" (fictício): os grupos oficiais sem a permissão nova
  await applyInitialAccessSeed(access, randomUUID);
  await connection.query('DELETE FROM `profile_grants` WHERE `module` = ?', [MODULE]);
  const untouched = (await grantsByCode()).sort();

  await migrate();
  const after = await grantsByCode();
  const seed = INITIAL_GRANTS.map((grant) => `${grant.profile}:${grant.module}:${grant.action}`);
  const reading = (list) => list.filter((grant) => grant.split(':')[1] === MODULE).sort();
  assert.deepEqual(reading(after), ['ADMIN:email-status:view', 'RH:email-status:view']);
  assert.deepEqual(reading(after), reading(seed));
  assert.deepEqual(after.filter((grant) => grant.split(':')[1] !== MODULE).sort(), untouched, 'as outras permissões não mudam');

  // repetir: nada muda
  await migrate();
  assert.deepEqual((await grantsByCode()).sort(), [...after].sort());
});
