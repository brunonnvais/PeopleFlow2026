// Onda 3 / O3-3 — Presença pelo P2P sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca
// Development), com a origem "simulador" (dados FICTÍCIOS; o dia de hoje e o de ontem gerados com as matrículas do cadastro
// fictício do teste): "Ler agora", ligação com o cadastro, presentes agora (com CSV) e presença × ponto; sem permissão, 403.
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
  const grants = [
    ['RH', 'p2p-reading', ['view', 'create']],
    ['RH', 'presence-now', ['view', 'export']],
    ['RH', 'presence-check', ['view', 'export']],
    ['RH', 'p2p-links', ['view', 'edit']],
  ];
  for (const [code, module, actions] of grants) {
    // skipDuplicates: parte destas permissões já vem das sementes (Tadeu, 10/12)
    for (const action of actions)
      await database.prisma.grant.createMany({ data: [{ profileId: profiles[code], module, action }], skipDuplicates: true });
  }

  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
      p2p: { source: 'simulador', baseUrl: null, token: null, unitId: null, intervalMinutes: 10, initialDays: 7 },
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

test('PR-TC-020 HTTP: "Ler agora" do simulador grava e liga as passagens fictícias; presentes agora e presença × ponto respondem; CSV; sem permissão, 403', async () => {
  const before = await (await get('rh.ficticio', '/api/presenca/leitura')).json();
  assert.deepEqual([before.configurada, before.origem, before.lgpd.exigido, before.podeLer], [true, 'simulador', false, true]);

  const run = await post('rh.ficticio', '/api/presenca/leitura');
  assert.equal(run.status, 201, await run.clone().text());
  const done = await run.json();
  assert.equal(done.situacao, 'ok', done.mensagem ?? '');
  assert.ok(done.quantidades.inserted > 0);
  assert.ok(done.quantidades.linked > 0); // as matrículas do cadastro fictício do teste

  const again = await (await post('rh.ficticio', '/api/presenca/leitura')).json();
  assert.equal(again.quantidades.inserted, 0); // releitura: nada repetido

  const now = await get('rh.ficticio', '/api/presenca/agora');
  assert.equal(now.status, 200);
  const nowBody = await now.json();
  assert.equal(nowBody.total, nowBody.totais.present + nowBody.totais.noExit);
  assert.equal(nowBody.regras.horasSemSaida, null);
  assert.equal(nowBody.podeExportar, true);
  const csv = await get('rh.ficticio', '/api/presenca/agora.csv');
  assert.equal(csv.status, 200);
  assert.match(await csv.text(), /Pessoa/);
  // a exportação fica na auditoria: quem, quando, a lista e a quantidade (sem as linhas)
  const [exportEntry] = await database.prisma.$queryRawUnsafe(
    "SELECT a.`occurred_at` AS em, a.`after` AS depois FROM `audit_entries` a JOIN `users` u ON u.`id` = a.`actor_user_id` WHERE a.`operation` = 'export' AND a.`entity_type` = 'presence-export' AND u.`login` = 'rh.ficticio'",
  );
  assert.ok(exportEntry?.em instanceof Date);
  const exportAfter = typeof exportEntry.depois === 'string' ? JSON.parse(exportEntry.depois) : exportEntry.depois;
  assert.deepEqual(Object.keys(exportAfter).sort(), ['linhas', 'lista']);
  assert.equal(exportAfter.linhas, nowBody.total);
  assert.equal((await get('gestor.ficticio', '/api/presenca/agora.csv')).status, 403); // o DP exporta desde 10/12 (Tadeu)

  // ontem: entradas e saídas fictícias, sem arquivo de ponto importado → "Sem arquivo de ponto"
  const check = await (await get('rh.ficticio', '/api/presenca/ponto')).json();
  assert.ok(check.total > 0);
  assert.ok(check.itens.every((row) => ['sem-arquivo', 'sem-marcacao'].includes(row.situacao)));

  // O3-4: a matrícula fictícia fora do cadastro aparece como "não encontrada" e não se liga à mão
  const pending = await (await get('rh.ficticio', '/api/presenca/pendencias')).json();
  assert.ok(pending.itens.some((row) => row.situacao === 'nao-encontrada'));
  const row = pending.itens.find((item) => item.situacao === 'nao-encontrada');
  const refused = await fetch(`${base}/api/presenca/pendencias/ligar`, {
    method: 'POST',
    headers: { cookie: await login('rh.ficticio'), origin: base, 'content-type': 'application/json' },
    body: JSON.stringify({ matricula: row.matricula, local: row.local, colaborador: '00000000-0000-4000-8000-000000000001' }),
  });
  assert.equal(refused.status, 400);
  assert.equal((await refused.json()).codigo, 'not-ambiguous');

  for (const path of ['/api/presenca/leitura', '/api/presenca/agora', '/api/presenca/ponto', '/api/presenca/pendencias']) {
    assert.equal((await get('gestor.ficticio', path)).status, 403, path); // o gestor não tem nenhuma permissão de presença
  }

  assert.equal((await post('gestor.ficticio', '/api/presenca/leitura')).status, 403);
  assert.equal((await get('dp.ficticio', '/api/presenca/leitura')).status, 403); // o DP vê só "Presentes agora" (Tadeu, 10/12)
});

test('PJ-TC-020 HTTP (NSI-12): justificar exige "Presença × ponto da minha equipe × criar"; fora da equipe direta, 404; campo desconhecido, 400', async () => {
  const send = async (user, body) =>
    fetch(`${base}/api/presenca/ponto/justificativas`, {
      method: 'POST',
      headers: { cookie: await login(user), origin: base, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  assert.equal((await (await get('rh.ficticio', '/api/presenca/ponto')).json()).podeJustificar, false);
  assert.equal((await get('gestor.ficticio', '/api/presenca/ponto/motivos')).status, 403);
  assert.equal((await send('gestor.ficticio', { colaborador: 'x', dia: '2026-12-08', motivo: 'y' })).status, 403);

  const [profile] = await database.prisma.$queryRawUnsafe("SELECT `id` FROM `profiles` WHERE `code` = 'GESTOR'");
  await database.prisma.grant.createMany({
    data: [{ profileId: profile.id, module: 'presence-check-team', action: 'create' }],
    skipDuplicates: true,
  });
  const reasons = await get('gestor.ficticio', '/api/presenca/ponto/motivos');
  assert.equal(reasons.status, 200);
  assert.ok(Array.isArray((await reasons.json()).motivos));
  const [someone] = await database.prisma.$queryRawUnsafe('SELECT `id` FROM `collaborators` LIMIT 1');
  const outside = await send('gestor.ficticio', { colaborador: someone.id, dia: '2026-12-08', motivo: 'm' });
  assert.equal(outside.status, 404);
  assert.match((await outside.json()).error, /equipe direta/);
  const day = await get('gestor.ficticio', `/api/presenca/ponto/dia?colaborador=${someone.id}&dia=2026-12-08`);
  assert.equal(day.status, 404);
  const unknown = await send('gestor.ficticio', { colaborador: someone.id, dia: '2026-12-08', motivo: 'm', extra: 1 });
  assert.equal(unknown.status, 400);
  assert.equal((await send('gestor.ficticio', { colaborador: someone.id, dia: '08/12/2026', motivo: 'm' })).status, 400);
});
