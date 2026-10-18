// 1.1-C (42) — Gestor por centro de custo sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca
// Development): só centro de custo ativo da cópia (simulador FICTÍCIO da entrega A); definir e trocar pela fila (outra
// pessoa do RH aprova) gravam com a trilha; histórico por centro de custo; registro antigo fora da cópia só pode ser retirado.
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
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      costCenterSource: 'simulador',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
    },
  });
  await app.locals.costCenterSync.runScheduled(); // a cópia dos centros de custo (simulador fictício)
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
  await database?.drop();
});

const query = (sql, ...params) => database.prisma.$queryRawUnsafe(sql, ...params);
const call = (cookie, method, path, body) =>
  fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', origin: base, ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const login = async (user) => (await call(null, 'POST', '/api/login', { login: user, password })).headers.getSetCookie()[0].split(';')[0];
const approve = async (cookie, id) => {
  const { versao } = await (await call(cookie, 'GET', `/api/aprovacoes/${id}`)).json();
  return call(cookie, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao: 'aprovar', versao });
};

test('C-TC-050 MySQL: lista da cópia; RH define e troca o gestor, outro RH aprova; grava com a trilha; histórico por centro de custo', async () => {
  const rh = await login('rh.ficticio');
  const rh2 = await login('rh2.ficticio');
  const list = await (await call(rh, 'GET', '/api/gestores-centro-custo?tamanho=25')).json();
  const [active] = await query("SELECT COUNT(*) AS n FROM `cost_centers` WHERE `status` = 'ATIVO'");
  assert.equal(list.total, Number(active.n));
  assert.ok(list.itens.every((item) => item.gestor === 'sem gestor' && item.situacao === 'sem-gestor'));
  const [inactive] = await query("SELECT `code` FROM `cost_centers` WHERE `status` = 'INATIVO' ORDER BY `code` LIMIT 1");
  const { itens: candidates } = await (await call(rh, 'GET', '/api/gestores-centro-custo/candidatos')).json();
  const idOf = (who) => candidates.find((item) => item.login === who).usuario;

  const refused = await call(rh, 'PUT', '/api/gestores-centro-custo', {
    centroCusto: inactive.code,
    usuario: idOf('gestor.ficticio'),
    versao: 0,
  });
  assert.equal(refused.status, 400);
  const sent = await call(rh, 'PUT', '/api/gestores-centro-custo', {
    centroCusto: '01.001.001.001',
    usuario: idOf('gestor.ficticio'),
    versao: 0,
  });
  assert.equal(sent.status, 202);
  assert.equal(Number((await query('SELECT COUNT(*) AS n FROM `cost_center_managers`'))[0].n), 0); // só depois de aprovar
  const { aprovacao } = await sent.json();
  assert.equal((await approve(rh, aprovacao)).status, 403); // quem pediu não aprova
  assert.equal((await approve(rh2, aprovacao)).status, 200);
  const swap = await call(await login('admin.ficticio'), 'PUT', '/api/gestores-centro-custo', {
    centroCusto: '01.001.001.001',
    usuario: idOf('gestor-area.ficticio'),
    versao: 1,
  });
  assert.equal(swap.status, 202);
  assert.equal((await approve(rh2, (await swap.json()).aprovacao)).status, 200);

  const rows = await query('SELECT `cost_center_key` AS k, `cost_center` AS c, `version` AS v FROM `cost_center_managers`');
  assert.deepEqual(
    rows.map((row) => [row.k, row.c, Number(row.v)]),
    [['01.001.001.001', '01.001.001.001', 2]],
  );
  const trail = await query(
    "SELECT `operation` FROM `audit_entries` WHERE `entity_type` = 'cost-center-manager' AND `entity_id` = '01.001.001.001' ORDER BY `occurred_at`",
  );
  assert.deepEqual(
    trail.map((row) => row.operation),
    ['create', 'update'],
  );
  const history = await (await call(rh, 'GET', '/api/gestores-centro-custo/01.001.001.001/historico')).json();
  assert.deepEqual(
    history.itens.map((item) => [item.operacao, item.aprovadoPor, item.mudancas[0].antes]),
    [
      ['Gestor trocado', 'rh2.ficticio', 'gestor.ficticio'],
      ['Gestor definido', 'rh2.ficticio', null],
    ],
  );
});

test('C-TC-051 MySQL: registro antigo (texto livre do b1) aparece "fora da cópia"; não pode ser trocado; retirar pela fila apaga a linha', async () => {
  const rh = await login('rh.ficticio');
  const rh2 = await login('rh2.ficticio');
  const { itens: candidates } = await (await call(rh, 'GET', '/api/gestores-centro-custo/candidatos')).json();
  const gestor = candidates.find((item) => item.login === 'gestor.ficticio').usuario;
  await query(
    'INSERT INTO `cost_center_managers` (`cost_center_key`, `cost_center`, `user_id`, `version`) VALUES (?, ?, ?, 1)',
    'CENTRO ANTIGO B1',
    'Centro Antigo B1',
    gestor,
  );
  const outside = await (await call(rh, 'GET', '/api/gestores-centro-custo?filtro.situacao=fora-da-copia')).json();
  assert.deepEqual(
    outside.itens.map((item) => [item.centrocusto, item.gestor, item.foraDaCopia]),
    [['Centro Antigo B1', 'gestor.ficticio', true]],
  );
  const detail = await (await call(rh, 'GET', `/api/gestores-centro-custo/${encodeURIComponent('centro antigo b1')}`)).json();
  assert.deepEqual([detail.foraDaCopia, detail.podeEditar], [true, true]);
  const swap = await call(rh, 'PUT', '/api/gestores-centro-custo', { centroCusto: 'Centro Antigo B1', usuario: gestor, versao: 1 });
  assert.equal(swap.status, 400);
  const removal = await call(rh, 'POST', '/api/gestores-centro-custo/retirar', { centroCusto: 'Centro Antigo B1', versao: 1 });
  assert.equal(removal.status, 202);
  assert.equal((await approve(rh2, (await removal.json()).aprovacao)).status, 200);
  assert.equal(
    Number((await query("SELECT COUNT(*) AS n FROM `cost_center_managers` WHERE `cost_center_key` = 'CENTRO ANTIGO B1'"))[0].n),
    0,
  );
});
