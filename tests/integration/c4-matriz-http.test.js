// 1.1-C4 parte 4 — Matriz de aprovadores e escalonamento sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável
// pf_test_*; nunca Development): o RH define a sequência do desligamento, outra pessoa do RH aprova, o pedido novo nasce com
// ela; "Escalonar agora" (Ferramentas de teste) passa a etapa do gestor ao gestor acima (P-78) e depois à Diretoria — gravado e
// lido de volta. Usuários e colaboradores FICTÍCIOS do seed.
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
  await seedFictitiousCollaborators({ prisma: database.prisma, environment: 'test', rhUserId: rh.id, dpUserId: dp.id, count: 12 });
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
const send = async (user, method, path, body) =>
  fetch(`${base}${path}`, {
    method,
    headers: { cookie: await login(user), 'content-type': 'application/json', origin: base },
    body: JSON.stringify(body),
  });
const detail = async (user, id) => (await get(user, `/api/aprovacoes/${id}`)).json();
const decide = async (user, id) =>
  send(user, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao: 'aprovar', versao: (await detail(user, id)).versao });
const userId = async (login) => (await database.prisma.$queryRawUnsafe('SELECT `id` FROM `users` WHERE `login` = ?', login))[0].id;
const stepsOf = async (id) => (await database.prisma.approvalRequest.findUnique({ where: { id } })).payload.steps;

/** O ADMIN pede o gestor do centro de custo; o RH aprova. */
async function setManager(center, login) {
  const current = await (await get('admin.ficticio', `/api/gestores-centro-custo/${center}`)).json();
  const sent = await send('admin.ficticio', 'PUT', '/api/gestores-centro-custo', {
    centroCusto: center,
    usuario: await userId(login),
    versao: current.versao,
  });
  assert.equal(sent.status, 202);
  assert.equal((await decide('rh.ficticio', (await sent.json()).aprovacao)).status, 200);
}

test('C4.4-TC-060 MySQL: sequência do desligamento pela matriz (RH pede, outro RH aprova) e escalonamento do gestor ao gestor acima e à Diretoria', async () => {
  const people = await database.prisma.$queryRawUnsafe(
    "SELECT `id`, `version`, `cost_center` AS costCenter FROM `collaborators` WHERE `status` = 'active' AND `cost_center` IS NOT NULL ORDER BY `registration`",
  );
  const target = people[0];
  const boss = people.find((item) => item.costCenter !== target.costCenter); // o gestor como colaborador, em outro centro de custo
  assert.ok(boss, 'o seed precisa de dois centros de custo');
  await setManager(target.costCenter, 'gestor.ficticio');
  await setManager(boss.costCenter, 'gestor-area.ficticio');
  await database.prisma.$executeRawUnsafe('UPDATE `users` SET `collaborator_id` = ? WHERE `login` = ?', boss.id, 'gestor.ficticio'); // L8

  // a matriz: padrão do sistema na lista; o RH pede "Gestor → RH → DP" para todos os centros de custo; outro RH aprova
  const grid = await (await get('rh.ficticio', '/api/matriz-aprovadores?tamanho=25')).json();
  const termination = grid.itens.find((item) => item.processo === 'Desligamento');
  assert.deepEqual([termination.origem, termination.sequencia], ['padrao', 'Gestor do centro de custo (aprovador padrão) → RH']);
  assert.equal(
    (await send('dp.ficticio', 'POST', '/api/matriz-aprovadores', { processo: 'collaborator-termination', etapas: ['hr'], versao: 0 }))
      .status,
    403,
  );
  const invalid = await send('rh.ficticio', 'POST', '/api/matriz-aprovadores', {
    processo: 'collaborator-termination',
    etapas: ['hr', 'hr'],
    versao: 0,
  });
  assert.deepEqual([invalid.status, (await invalid.json()).campo], [400, 'etapas']);
  const asked = await send('rh.ficticio', 'POST', '/api/matriz-aprovadores', {
    processo: 'collaborator-termination',
    etapas: ['manager', 'hr', 'dp'],
    versao: 0,
  });
  assert.equal(asked.status, 202);
  const askedId = (await asked.json()).aprovacao;
  assert.equal((await send('rh.ficticio', 'POST', `/api/aprovacoes/${askedId}/decisao`, { decisao: 'aprovar', versao: 1 })).status, 403); // D51
  assert.equal((await decide('rh2.ficticio', askedId)).status, 200);
  const [row] = await database.prisma.$queryRawUnsafe(
    'SELECT `process`, `scope_key` AS scopeKey, `data`, `version` FROM `approval_matrix_rows`',
  );
  assert.deepEqual([row.process, row.scopeKey, row.data.steps, row.version], ['collaborator-termination', '*', ['manager', 'hr', 'dp'], 1]);

  // o desligamento novo nasce com a sequência da matriz
  const terminated = await send('dp.ficticio', 'POST', `/api/colaboradores/${target.id}/desligar`, { versao: target.version });
  assert.equal(terminated.status, 202);
  const id = (await terminated.json()).aprovacao;
  assert.deepEqual(
    (await stepsOf(id)).map((step) => step.kind),
    ['manager', 'hr', 'dp'],
  );

  // "Escalonar agora" (só ADMIN, só dev/teste): gestor → o gestor acima (P-78); de novo → Diretoria
  assert.equal((await send('rh.ficticio', 'POST', '/api/dev/escalonar', {})).status, 403);
  const first = await send('admin.ficticio', 'POST', '/api/dev/escalonar', {});
  assert.equal(first.status, 200);
  assert.ok((await first.json()).escalonados >= 1);
  const [escalated] = await stepsOf(id);
  assert.deepEqual([escalated.kind, escalated.approverUserId], ['manager', await userId('gestor-area.ficticio')]);
  assert.equal(escalated.label, `Gestor do centro de custo ${boss.costCenter} (escalonado: prazo vencido)`);
  assert.equal((await detail('gestor-area.ficticio', id)).podeDecidir, true);
  assert.equal((await detail('gestor.ficticio', id)).podeDecidir, false); // ⚠️ 6: transferiu (continua vendo, sem decidir)
  const shown = await detail('gestor-area.ficticio', id);
  assert.match(shown.eventos.at(-1).oQue, /^Escalonado por prazo vencido: de Gestor do centro de custo .* para Gestor do centro de custo /);
  assert.equal((await send('admin.ficticio', 'POST', '/api/dev/escalonar', {})).status, 200);
  assert.equal((await stepsOf(id))[0].kind, 'board');
  assert.equal((await decide('diretoria.ficticio', id)).status, 200);
  const trail = await database.prisma.$queryRawUnsafe(
    "SELECT COUNT(*) AS n FROM `audit_entries` WHERE `entity_id` = ? AND `actor_user_id` = 'sistema-escalonamento'",
    id,
  );
  assert.equal(Number(trail[0].n), 2);
});
