// Migração 20261214090000_grupos_tadeu_10_12 (subida da 1.3.0 no CT101, Bruno 14/12): num banco que JÁ tem os grupos oficiais,
// cria "Visualiza salário", "Segurança" e "Gestão de pessoas — Tadeu e AAV" SEM MEMBROS, dá as permissões novas e tira
// "Salário da minha equipe × ver" do GESTOR (AG-6). Em banco novo não faz nada (o seed inicial só roda em banco sem grupos).
// Só dados fictícios, num banco descartável pf_test_* criado por este teste.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createTestDatabase } from '../helpers/test-database.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { INITIAL_GRANTS, SYSTEM_PROFILE_KEYS, applyInitialAccessSeed } from '../../src/server/core/access/seed.js';

const MIGRATION = new URL('../../prisma/migrations/20261214090000_grupos_tadeu_10_12/migration.sql', import.meta.url);
const NEW_GROUPS = ['VISUALIZA_SALARIO', 'SEGURANCA', 'GESTAO_PESSOAS'];
/** Permissões novas de grupos que já existiam (Tadeu 10/12; Bruno 11/12) — devem estar no seed também. */
const NEW_ON_EXISTING = [
  'RH:time-records:view',
  'RH:absences:view',
  'RH:absence-medical:view',
  'RH:presence-now:view',
  'RH:presence-now:export',
  'RH:time-clock-exemption:edit',
  'DP:time-records:view',
  'DP:absences:view',
  'DP:absence-medical:view',
  'DP:presence-now:view',
  'DP:presence-now:export',
  'DP:time-clock-exemption:edit',
  'GESTOR:time-records-team:view',
  'GESTOR:absences-team:view',
];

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

test('MIG-TC-001 grupos de 10/12 num banco existente: criados sem membros, com as permissões do seed; o GESTOR perde o salário da equipe; repetir não muda nada; banco novo fica vazio', async () => {
  // banco novo: a migração já rodou no migrate deploy e não criou nada; rodar de novo também não
  await migrate();
  assert.equal((await access.listProfiles()).length, 0);

  // banco "de antes da 1.3.0" (fictício): os grupos oficiais, sem os de 10/12 e sem as permissões novas; o GESTOR com salário
  // da equipe e uma pessoa fictícia nele
  await applyInitialAccessSeed(access, randomUUID);
  const byCode = async () => Object.fromEntries((await access.listProfiles()).map((profile) => [profile.code, profile]));
  const before = await byCode();
  const newIds = NEW_GROUPS.map((code) => before[code].id);
  await connection.query('DELETE FROM `profile_grants` WHERE `profile_id` IN (?)', [newIds]);
  await connection.query('DELETE FROM `profiles` WHERE `id` IN (?)', [newIds]);
  for (const entry of NEW_ON_EXISTING) {
    const [code, module, action] = entry.split(':');
    await connection.query('DELETE FROM `profile_grants` WHERE `profile_id` = ? AND `module` = ? AND `action` = ?', [
      before[code].id,
      module,
      action,
    ]);
  }

  await connection.query('INSERT INTO `profile_grants` (`profile_id`, `module`, `action`) VALUES (?, ?, ?)', [
    before.GESTOR.id,
    'salary-team',
    'view',
  ]);
  await access.saveUser({ id: randomUUID(), active: true, profileIds: [before.GESTOR.id] });

  await migrate();
  const migrated = await byCode();
  for (const code of NEW_GROUPS) {
    assert.ok(migrated[code], code);
    assert.equal(migrated[code].active, true, code);
  }

  assert.equal(migrated.GESTAO_PESSOAS.name, 'Gestão de pessoas — Tadeu e AAV');
  assert.deepEqual(
    [migrated.VISUALIZA_SALARIO.systemKey, migrated.SEGURANCA.systemKey, migrated.GESTAO_PESSOAS.systemKey],
    [SYSTEM_PROFILE_KEYS.visualizaSalario, SYSTEM_PROFILE_KEYS.seguranca, SYSTEM_PROFILE_KEYS.gestaoPessoas],
  );
  const [members] = await connection.query('SELECT COUNT(*) AS n FROM `user_profiles` WHERE `profile_id` IN (?)', [
    NEW_GROUPS.map((code) => migrated[code].id),
  ]);
  assert.equal(Number(members[0].n), 0, 'sem membros: as pessoas entram pela tela, com pedido e aprovação');

  const after = await grantsByCode();
  const seed = INITIAL_GRANTS.map((grant) => `${grant.profile}:${grant.module}:${grant.action}`);
  for (const code of NEW_GROUPS) {
    assert.deepEqual(
      after.filter((grant) => grant.startsWith(`${code}:`)).sort(),
      seed.filter((grant) => grant.startsWith(`${code}:`)).sort(),
      code,
    );
  }

  for (const grant of NEW_ON_EXISTING) {
    assert.ok(after.includes(grant), grant);
    assert.ok(seed.includes(grant), `${grant} também no seed`);
  }

  assert.ok(!after.includes('GESTOR:salary-team:view'), 'o GESTOR deixa de ver o salário da equipe (AG-6)');
  assert.deepEqual(
    after.filter((grant) => grant.startsWith('DIRETORIA:')).sort(),
    seed.filter((grant) => grant.startsWith('DIRETORIA:')).sort(),
  );

  // repetir: nada muda
  await migrate();
  assert.deepEqual((await grantsByCode()).sort(), [...after].sort());
  assert.equal((await access.listProfiles()).length, Object.keys(migrated).length);
});

test('MIG-TC-002 grupo com o mesmo nome já criado pela tela: a migração não cria outro nem falha', async () => {
  const profiles = Object.fromEntries((await access.listProfiles()).map((profile) => [profile.code, profile]));
  await connection.query('DELETE FROM `profile_grants` WHERE `profile_id` = ?', [profiles.SEGURANCA.id]);
  await connection.query('DELETE FROM `profiles` WHERE `id` = ?', [profiles.SEGURANCA.id]);
  await access.insertProfile({ id: randomUUID(), systemKey: null, code: 'SEG_TELA', name: 'Segurança', active: true, version: 1 });

  await migrate();
  const after = (await access.listProfiles()).filter((profile) => profile.name === 'Segurança');
  assert.deepEqual(
    after.map((profile) => [profile.code, profile.systemKey ?? null]),
    [['SEG_TELA', null]],
  );
});
