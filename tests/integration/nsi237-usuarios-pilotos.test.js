// NSI-237 — Usuários e permissões dos pilotos pela API (scripts/usuarios-pilotos-onda2.js) sobre a composição REAL e MySQL
// 8.4 (banco descartável pf_test_*; nunca Development): a prévia não grava nada; com --criar, cada usuário e cada grupo vira
// PEDIDO na Central (nada é aplicado sem aprovação). E-mails 100% FICTÍCIOS.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { createTestDatabase } from '../helpers/test-database.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from '../../src/server/adapters/prisma/prisma-credential-store.js';
import { composeApp } from '../../src/server/composition.js';
import { createLogger } from '../../src/server/logger.js';
import { seedFictitiousUsers } from '../../scripts/lib/fictitious-users.js';
import { createClient } from '../../scripts/carga-pilotos-onda2.js';
import { PEOPLE_KEYS, PILOT_USERS, runStage } from '../../scripts/usuarios-pilotos-onda2.js';

let database;
let server;
let base;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const people = Object.fromEntries(PEOPLE_KEYS.map((key) => [key, `${key.toLowerCase()}.piloto@exemplo.com.br`]));

before(async () => {
  database = await createTestDatabase();
  const context = createPrismaContext(database.prisma);
  await seedFictitiousUsers({
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    password,
    newId: randomUUID,
  });
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
    },
  });
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
  await database?.drop();
});

const count = async (sql) => Number((await database.prisma.$queryRawUnsafe(sql))[0].n);
const pending = () => count("SELECT COUNT(*) AS n FROM `approval_requests` WHERE `status` = 'pending'");
const users = () => count('SELECT COUNT(*) AS n FROM `users`');
const grants = () => count('SELECT COUNT(*) AS n FROM `profile_grants`');

test('USU-PIL-HTTP-TC-001 prévia não grava; --criar vira um pedido por usuário e por grupo; nada aplicado sem aprovação; e-mail sempre mascarado', async () => {
  const client = createClient(base);
  await client.login('admin.ficticio', password);
  const before = { pending: await pending(), users: await users(), grants: await grants() };

  const preview = await runStage({ client, stage: 'usuarios', people });
  assert.equal(preview.filter((line) => line.endsWith('· criar')).length, PILOT_USERS.length, preview.join('\n'));
  assert.match(preview.join('\n'), /Gestor A .* GESTOR \+ VISUALIZA_SALARIO · criar/);
  const grantPreview = await runStage({ client, stage: 'permissoes', people });
  assert.match(grantPreview.join('\n'), /RH: acrescentar .*Saldos de férias × create/);
  assert.match(grantPreview.join('\n'), /GESTOR: acrescentar Férias e ausências da minha equipe × create/);
  for (const line of [...preview, ...grantPreview]) {
    for (const email of Object.values(people)) assert.ok(!line.includes(email), 'e-mail inteiro na saída');
  }
  assert.deepEqual({ pending: await pending(), users: await users(), grants: await grants() }, before, 'prévia: nada muda');

  const created = await runStage({ client, stage: 'usuarios', people, send: true });
  assert.equal(created.filter((line) => /pedido criado/.test(line)).length, PILOT_USERS.length, created.join('\n'));
  const granted = await runStage({ client, stage: 'permissoes', people, send: true });
  assert.equal(granted.filter((line) => /pedido criado; aprovação na Central/.test(line)).length, 3, granted.join('\n'));
  assert.equal(await pending(), before.pending + PILOT_USERS.length + 3);
  assert.equal(await users(), before.users, 'usuário só nasce depois de aprovado');
  assert.equal(await grants(), before.grants, 'permissão só muda depois de aprovada');

  // repetir com pedidos na fila não duplica nada
  await assert.rejects(runStage({ client, stage: 'permissoes', people, send: true }), /resposta 409/);
});
