// NSI-12 — Leitura do RHiD (Control iD) sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca
// Development), com a origem "simulador" e o "dia fictício" (ontem e hoje, com os CPFs do cadastro fictício do teste):
// "Ler agora" grava as marcações ligadas ao cadastro, a releitura não duplica, o registro mostra as leituras; sem
// permissão, 403. Dados 100% FICTÍCIOS.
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
import { seedFictitiousCollaborators, seedFictitiousCompanies } from '../../scripts/lib/fictitious-collaborators.js';

let database;
let server;
let base;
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
  const [dp] = await database.prisma.$queryRawUnsafe("SELECT `id` FROM `users` WHERE `login` = 'dp.ficticio'");
  const [rh] = await database.prisma.$queryRawUnsafe("SELECT `id` FROM `users` WHERE `login` = 'rh.ficticio'");
  await seedFictitiousCollaborators({ prisma: database.prisma, environment: 'test', rhUserId: rh.id, dpUserId: dp.id, count: 6 });
  await seedFictitiousCompanies({ prisma: database.prisma, environment: 'test' });
  const profiles = Object.fromEntries((await database.prisma.profile.findMany()).map((profile) => [profile.code, profile.id]));
  for (const action of ['view', 'create']) {
    await database.prisma.grant.createMany({ data: [{ profileId: profiles.RH, module: 'rhid-reading', action }], skipDuplicates: true });
  }

  await database.prisma.grant.createMany({
    data: [{ profileId: profiles.DP, module: 'rhid-reading', action: 'view' }],
    skipDuplicates: true,
  });
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
      rhid: { source: 'simulador', baseUrl: null, email: null, password: null, domain: null, intervalMinutes: 30, initialDays: 7 },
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

const cookies = new Map();
async function login(user) {
  if (!cookies.has(user)) {
    const response = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login: user, password }),
    });
    cookies.set(user, response.headers.getSetCookie()[0].split(';')[0]);
  }

  return cookies.get(user);
}

const get = async (user, path) => fetch(`${base}${path}`, { headers: { cookie: await login(user) } });
const post = async (user, path) => fetch(`${base}${path}`, { method: 'POST', headers: { cookie: await login(user), origin: base } });

test('RHID-HTTP-TC-001 "Ler agora" do simulador grava as marcações fictícias ligadas ao cadastro; releitura não duplica; registro; 403', async () => {
  const before = await (await get('rh.ficticio', '/api/ponto/leitura-rhid')).json();
  assert.deepEqual(
    [before.configurada, before.origem, before.lgpd.exigido, before.podeLer, before.leituras.length],
    [true, 'simulador', false, true, 0],
  );

  const run = await post('rh.ficticio', '/api/ponto/leitura-rhid');
  assert.equal(run.status, 201, await run.clone().text());
  const done = await run.json();
  assert.equal(done.situacao, 'ok', done.mensagem ?? '');
  assert.ok(done.quantidades.punchesInserted > 0);
  assert.equal(done.quantidades.notLinked, 0); // só CPFs do cadastro fictício do teste
  const [{ total, ligadas }] = await database.prisma.$queryRawUnsafe(
    'SELECT COUNT(*) AS total, SUM(`collaborator_id` IS NOT NULL) AS ligadas FROM `time_punches` WHERE `file_id` = ?',
    done.id,
  );
  assert.equal(Number(total), done.quantidades.punchesInserted);
  assert.equal(Number(ligadas), Number(total));

  const again = await (await post('rh.ficticio', '/api/ponto/leitura-rhid')).json();
  assert.deepEqual([again.situacao, again.quantidades.punchesInserted], ['ok', 0]); // incremental pelo NSR

  const after = await (await get('rh.ficticio', '/api/ponto/leitura-rhid')).json();
  assert.equal(after.leituras.length, 2);
  assert.equal(after.leituras[0].id, again.id);

  // o DP vê o registro, mas não lê; o gestor não vê
  const dp = await (await get('dp.ficticio', '/api/ponto/leitura-rhid')).json();
  assert.equal(dp.podeLer, false);
  assert.equal((await post('dp.ficticio', '/api/ponto/leitura-rhid')).status, 403);
  assert.equal((await get('gestor.ficticio', '/api/ponto/leitura-rhid')).status, 403);
  assert.equal((await fetch(`${base}/api/ponto/leitura-rhid`)).status, 401);
});
