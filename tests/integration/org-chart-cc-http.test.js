// P-78 DECIDIDA (Tadeu, 19/10): o organograma pela regra "a pessoa fica abaixo do gestor do centro de custo dela", sobre a
// composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca Development). Cadastro FICTÍCIO do seed; o gestor
// de cada centro de custo e o vínculo usuário → colaborador (L8) são preparados direto neste banco de teste (as telas
// deles têm testes próprios); aqui se confere a árvore que a API devolve.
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
import { seedFictitiousCollaborators } from '../../scripts/lib/fictitious-collaborators.js';

let database;
let server;
let base;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const query = (sql, ...params) => database.prisma.$queryRawUnsafe(sql, ...params);

before(async () => {
  database = await createTestDatabase();
  const context = createPrismaContext(database.prisma);
  await seedFictitiousUsers({
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    password,
    newId: randomUUID,
  });
  const [dp] = await query("SELECT `id` FROM `users` WHERE `login` = 'dp.ficticio'");
  const [rh] = await query("SELECT `id` FROM `users` WHERE `login` = 'rh.ficticio'");
  await seedFictitiousCollaborators({ prisma: database.prisma, environment: 'test', rhUserId: rh.id, dpUserId: dp.id, count: 30 });
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      orgChartSource: 'centro-de-custo', // o padrão da homologação e da produção (P-78)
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

const login = async (user) =>
  (
    await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login: user, password }),
    })
  ).headers
    .getSetCookie()[0]
    .split(';')[0];
const tree = async (user) => (await fetch(`${base}/api/organograma`, { headers: { origin: base, cookie: await login(user) } })).json();
const names = (nodes) => nodes.flatMap((node) => [...(node.nome ? [node.nome] : []), ...names(node.filhos)]);

test('P78-TC-050 MySQL: sem gestor carregado, nenhum quadro e todos fora; com o gestor de dois centros de custo (usuários ligados ao cadastro), cada pessoa abaixo do gestor do centro de custo dela e o resto contado fora', async () => {
  const empty = await tree('diretoria.ficticio');
  const [{ active }] = await query("SELECT COUNT(*) AS active FROM `collaborators` WHERE `status` <> 'terminated'");
  assert.deepEqual([empty.configurado, empty.fonte, empty.raizes, empty.foraDoQuadro], [true, 'centro-de-custo', [], Number(active)]);

  // dois centros de custo do cadastro fictício, cada um com um gestor ligado a uma pessoa DESSE centro de custo
  const centers = await query(
    "SELECT `cost_center` AS cc, COUNT(*) AS n FROM `collaborators` WHERE `status` <> 'terminated' AND `cost_center` IS NOT NULL GROUP BY `cost_center` ORDER BY `cost_center` LIMIT 2",
  );
  assert.equal(centers.length, 2);
  const managers = [];
  for (const [index, { cc }] of centers.entries()) {
    const [person] = await query(
      "SELECT `id`, `name` FROM `collaborators` WHERE `cost_center` = ? AND `status` <> 'terminated' ORDER BY `name` LIMIT 1",
      cc,
    );
    const [user] = await query('SELECT `id` FROM `users` WHERE `login` = ?', index === 0 ? 'gestor.ficticio' : 'gestor-area.ficticio');
    await query('UPDATE `users` SET `collaborator_id` = ? WHERE `id` = ?', person.id, user.id);
    await query(
      'INSERT INTO `cost_center_managers` (`cost_center_key`, `cost_center`, `user_id`, `version`) VALUES (?, ?, ?, 1)',
      cc.toUpperCase(),
      cc,
      user.id,
    );
    managers.push({ ...person, cc, team: Number(centers[index].n) - 1 });
  }

  const full = await tree('diretoria.ficticio');
  assert.deepEqual(
    full.raizes.map((root) => [root.nome, root.filhos.length]).sort(),
    managers.map((manager) => [manager.name, manager.team]).sort(),
    'cada gestor no topo, com a equipe do centro de custo dele',
  );
  const drawn = managers.reduce((sum, manager) => sum + 1 + manager.team, 0);
  assert.equal(full.foraDoQuadro, Number(active) - drawn, 'quem está em centro de custo sem gestor fica fora, contado');
  assert.equal(names(full.raizes).length, drawn, 'corte 4: todos com nome');
  assert.ok(
    full.raizes.every((root) => root.colaborador),
    'a Diretoria abre o cadastro (Colaboradores × ver)',
  );

  // o gestor de um centro de custo passa a ficar abaixo do gestor do centro de custo DELE (nível acima)
  await query('UPDATE `collaborators` SET `cost_center` = ? WHERE `id` = ?', managers[0].cc, managers[1].id);
  const nested = await tree('gestor.ficticio');
  assert.equal(nested.raizes.length, 1);
  assert.equal(nested.raizes[0].nome, managers[0].name);
  assert.ok(nested.raizes[0].filhos.some((node) => node.nome === managers[1].name && node.filhos.length === managers[1].team));
  assert.equal(nested.raizes[0].colaborador, null, 'o GESTOR vê a árvore sem abrir o cadastro de quem não é da equipe (G10)');
});
