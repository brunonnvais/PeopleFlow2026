// 1.1-F8 (02) — Cargos e salários sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca
// Development): o rh2 (no grupo de TESTE com "Salário × ver", F8-g) cadastra com salário, o rh aprova sem ver o valor; a
// tabela genérica guarda o cargo; a trilha marca o salário como sensível; ver o salário fica registrado. Dados FICTÍCIOS.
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
  // 1.1-S1 (Q-T4): o seed dá "Salário × ver" ao RH; aqui o grupo RH fica sem ela, para o rh.ficticio ser o RH sem salário
  // (o rh2 e o rh3 continuam com ela pelo grupo de teste SALARIO_TESTE).
  await database.prisma.$executeRawUnsafe(
    "DELETE g FROM `profile_grants` g JOIN `profiles` p ON p.`id` = g.`profile_id` WHERE p.`code` = 'RH' AND g.`module` = 'salary'",
  );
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
const salaryViews = async () =>
  Number(
    (
      await query(
        "SELECT COUNT(*) AS n FROM `audit_entries` WHERE `entity_type` = 'restricted-access' AND JSON_EXTRACT(`after`, '$.data') = 'salary'",
      )
    )[0].n,
  );

test('F8-TC-050 MySQL: rh2 cadastra com salário; o rh lê "valor restrito" e não decide (P-132); o rh3 aprova; tabela genérica; trilha sensível; visualização registrada', async () => {
  const rh = await login('rh.ficticio');
  const rh2 = await login('rh2.ficticio');
  const refused = await call(rh, 'POST', '/api/cargos', { departamento: 'RH', cargo: 'Analista de RH', salario: '4.500,00' });
  assert.deepEqual([refused.status, (await refused.json()).campo], [400, 'salario']); // o rh não vê salário: não informa

  const sent = await call(rh2, 'POST', '/api/cargos', {
    departamento: 'Recursos Humanos',
    cargo: 'Analista de RH',
    nivel: 'Pleno',
    salario: '4.500,00',
    mediaMercado: '4.800,00',
  });
  assert.equal(sent.status, 202);
  const { aprovacao } = await sent.json();
  const forRh = await (await call(rh, 'GET', `/api/aprovacoes/${aprovacao}`)).json();
  assert.equal(forRh.mudancas.find((change) => change.campo === 'Salário praticado').depois, 'valor restrito');
  assert.deepEqual([forRh.podeDecidir, forRh.aguarda], [false, 'Aguarda decisão de quem pode ver salário.']);
  assert.equal(await salaryViews(), 0);
  assert.equal((await approve(rh, aprovacao)).status, 403); // P-132: sem "Salário × ver", não decide
  assert.equal((await approve(await login('rh3.ficticio'), aprovacao)).status, 200);
  assert.equal(await salaryViews(), 1); // o rh3 viu o salário no pedido (P-105)

  const [row] = await query("SELECT `id`, `name`, `data`, `unique_key` AS k FROM `hr_records` WHERE `register` = 'job-titles'");
  const data = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
  assert.deepEqual(
    [row.name, data.department, data.level, data.salary, data.marketAverage],
    ['Analista de RH', 'Recursos Humanos', 'Pleno', 4500, 4800],
  );
  const [created] = await query(
    "SELECT `sensitive_fields` AS s FROM `audit_entries` WHERE `entity_type` = 'job-title' AND `entity_id` = ?",
    row.id,
  );
  assert.deepEqual(typeof created.s === 'string' ? JSON.parse(created.s) : created.s, ['salary']);

  const listRh = await (await call(rh, 'GET', '/api/cargos')).json();
  assert.deepEqual(
    [listRh.podeVerSalario, listRh.colunas.some((column) => column.chave === 'salario'), 'salario' in listRh.itens[0]],
    [false, false, false],
  );
  const detailRh = await (await call(rh, 'GET', `/api/cargos/${row.id}`)).json();
  assert.deepEqual(['salario' in detailRh, detailRh.temSalario], [false, true]);
  assert.equal(await salaryViews(), 1); // o rh não viu salário

  const listRh2 = await (await call(rh2, 'GET', '/api/cargos')).json();
  assert.deepEqual([listRh2.itens[0].salario, listRh2.colunas.find((column) => column.chave === 'salario').moeda], [4500, true]);
  assert.equal((await (await call(rh2, 'GET', `/api/cargos/${row.id}`)).json()).salario, 4500);
  assert.equal(await salaryViews(), 3); // + lista e detalhe do rh2

  const dp = await login('dp.ficticio');
  assert.equal((await call(dp, 'GET', '/api/cargos')).status, 200);
  assert.equal((await call(dp, 'POST', '/api/cargos', { departamento: 'X', cargo: 'Y' })).status, 403);
  assert.equal((await call(await login('gestor.ficticio'), 'GET', '/api/cargos')).status, 403);
});
