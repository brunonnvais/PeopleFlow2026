// Migração 20261230090000_salario_sem_gestor_area (NSI-360, decisão do Tadeu de 28/12/2026; LGPD): o banco recusa a permissão de
// ver salário no grupo Gestor de área (INSERT e UPDATE diretos), remove a que já existir, e a API recusa com a mensagem. Só dados
// fictícios, num banco descartável pf_test_* criado por este teste.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createTestDatabase } from '../helpers/test-database.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from '../../src/server/adapters/prisma/prisma-credential-store.js';
import { composeApp } from '../../src/server/composition.js';
import { createLogger } from '../../src/server/logger.js';
import { seedFictitiousUsers } from '../../scripts/lib/fictitious-users.js';
import { GESTOR_AREA_SALARY_MESSAGE, SALARY_VISIBILITY_MODULES } from '../../src/server/core/access/forbidden-grants.js';

const MIGRATION = new URL('../../prisma/migrations/20261230090000_salario_sem_gestor_area/migration.sql', import.meta.url);
const DB_MESSAGE = /Gestor de area nao pode receber permissao de ver salario/;

let database;
let connection;
const password = `Senha-${randomBytes(12).toString('base64url')}`;

before(async () => {
  database = await createTestDatabase();
  const context = createPrismaContext(database.prisma);
  await seedFictitiousUsers({
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    password,
    newId: randomUUID,
  });
  connection = await database.sql();
});

after(async () => {
  await connection?.end();
  await database?.drop();
});

const idOf = async (systemKey) => (await connection.query('SELECT `id` FROM `profiles` WHERE `system_key` = ?', [systemKey]))[0][0].id;
const salaryGrantsOf = async (profileId) =>
  (
    await connection.query('SELECT `module`, `action` FROM `profile_grants` WHERE `profile_id` = ? AND `module` IN (?) ORDER BY `module`', [
      profileId,
      SALARY_VISIBILITY_MODULES,
    ])
  )[0].map((row) => `${row.module}:${row.action}`);

test('MIG-NSI360-TC-001 banco: INSERT e UPDATE diretos de salário no Gestor de área são recusados; nos outros grupos continuam valendo', async () => {
  const gestorArea = await idOf('system:gestor-area');
  for (const module of SALARY_VISIBILITY_MODULES) {
    await assert.rejects(
      connection.query('INSERT INTO `profile_grants` (`profile_id`, `module`, `action`) VALUES (?, ?, ?)', [gestorArea, module, 'view']),
      DB_MESSAGE,
    );
  }

  // UPDATE: transformar uma permissão comum do Gestor de área em salário
  await assert.rejects(
    connection.query(
      "UPDATE `profile_grants` SET `module` = 'salary' WHERE `profile_id` = ? AND `module` = 'collaborators' AND `action` = 'view'",
      [gestorArea],
    ),
    DB_MESSAGE,
  );
  // UPDATE: mover uma permissão de salário de outro grupo para o Gestor de área
  const diretoria = await idOf('system:diretoria');
  await assert.rejects(
    connection.query("UPDATE `profile_grants` SET `profile_id` = ? WHERE `profile_id` = ? AND `module` = 'salary'", [
      gestorArea,
      diretoria,
    ]),
    DB_MESSAGE,
  );
  assert.deepEqual(await salaryGrantsOf(gestorArea), []);
  assert.deepEqual(await salaryGrantsOf(diretoria), ['personnel-cost-individual:view', 'salary:view']);

  // Outro grupo oficial recebe salário normalmente (a regra é só do Gestor de área)
  const gestor = await idOf('system:gestor');
  await connection.query('INSERT INTO `profile_grants` (`profile_id`, `module`, `action`) VALUES (?, ?, ?)', [
    gestor,
    'salary-team',
    'view',
  ]);
  await connection.query('DELETE FROM `profile_grants` WHERE `profile_id` = ? AND `module` = ?', [gestor, 'salary-team']);
});

test('MIG-NSI360-TC-002 dado existente: a migração remove só a combinação salário × Gestor de área e recria a trava; repetir sobre banco limpo funciona', async () => {
  const gestorArea = await idOf('system:gestor-area');
  const all = async () =>
    (await connection.query('SELECT `profile_id`, `module`, `action` FROM `profile_grants` ORDER BY 1, 2, 3'))[0].map(
      (row) => `${row.profile_id}|${row.module}|${row.action}`,
    );
  // Simula um banco "de antes" (fictício): sem a trava e com a concessão proibida gravada pela tela.
  await connection.query('DROP TRIGGER `profile_grants_no_salary_gestor_area_insert`');
  await connection.query('DROP TRIGGER `profile_grants_no_salary_gestor_area_update`');
  const untouched = await all();
  await connection.query('INSERT INTO `profile_grants` (`profile_id`, `module`, `action`) VALUES (?, ?, ?), (?, ?, ?)', [
    gestorArea,
    'salary',
    'view',
    gestorArea,
    'salary-team',
    'view',
  ]);
  assert.equal((await salaryGrantsOf(gestorArea)).length, 2);

  // A migração inteira: cada comando (DELETE e os dois CREATE TRIGGER com BEGIN … END) está separado por linha em branco.
  const statements = (await readFile(MIGRATION, 'utf8'))
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(/\n\s*\n/)
    .map((statement) => statement.trim().replace(/;$/, ''))
    .filter(Boolean);
  assert.equal(statements.length, 3);
  for (const statement of statements) await connection.query(statement);

  assert.deepEqual(await salaryGrantsOf(gestorArea), []);
  assert.deepEqual(await all(), untouched, 'nenhuma outra permissão mudou');
  await assert.rejects(
    connection.query('INSERT INTO `profile_grants` (`profile_id`, `module`, `action`) VALUES (?, ?, ?)', [gestorArea, 'salary', 'view']),
    DB_MESSAGE,
  );
});

test('MIG-NSI360-TC-003 API: salvar a matriz do Gestor de área com salário é recusado (400, mensagem em pt-BR); não vira pedido; nada é gravado', async () => {
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
    },
  });
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const login = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login: 'admin.ficticio', password }),
    });
    assert.equal(login.status, 204);
    const cookie = login.headers.getSetCookie()[0].split(';')[0];
    const gestorArea = await idOf('system:gestor-area');
    const detail = await (await fetch(`${base}/api/grupos/${gestorArea}`, { headers: { cookie } })).json();
    const salary = detail.matriz.find((entry) => entry.modulo === 'salary').acoes.find((item) => item.acao === 'view');
    assert.equal(salary.bloqueada, true);
    assert.equal(salary.motivoBloqueio, GESTOR_AREA_SALARY_MESSAGE);
    const current = detail.matriz.flatMap((entry) =>
      entry.acoes.filter((item) => item.concedida).map((item) => ({ modulo: entry.modulo, acao: item.acao })),
    );
    const pendingBefore = (await connection.query("SELECT COUNT(*) AS n FROM `approval_requests` WHERE `status` = 'pending'"))[0][0].n;

    for (const modulo of ['salary', 'salary-team']) {
      const response = await fetch(`${base}/api/grupos/${gestorArea}/permissoes`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', origin: base, cookie },
        body: JSON.stringify({ permissoes: [...current, { modulo, acao: 'view' }], versao: detail.versao }),
      });
      assert.equal(response.status, 400, modulo);
      const body = await response.json();
      assert.equal(body.error, GESTOR_AREA_SALARY_MESSAGE);
      assert.equal(body.codigo, 'forbidden-grant');
    }

    assert.equal(
      (await connection.query("SELECT COUNT(*) AS n FROM `approval_requests` WHERE `status` = 'pending'"))[0][0].n,
      pendingBefore,
    );
    assert.deepEqual(await salaryGrantsOf(gestorArea), []);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
