// 1.1-A15 (P-146) — CNPJ alfanumérico sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca
// Development): o DP inclui a empresa FICTÍCIA com CNPJ alfanumérico, o RH aprova; a raiz e o estabelecimento ficam em
// maiúsculas no registro das empresas (parametrização) e voltam na lista com a máscara.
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
const cookies = new Map();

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

const query = (sql, ...params) => database.prisma.$queryRawUnsafe(sql, ...params);
const cookieOf = async (login) => {
  if (!cookies.has(login)) {
    const response = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login, password }),
    });
    assert.equal(response.status, 204, login);
    cookies.set(login, response.headers.getSetCookie()[0].split(';')[0]);
  }

  return cookies.get(login);
};
const call = async (login, method, path, body) =>
  fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', origin: base, cookie: await cookieOf(login) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const decide = async (login, id) => {
  const { versao } = await (await call(login, 'GET', `/api/aprovacoes/${id}`)).json();
  return call(login, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao: 'aprovar', versao });
};

test('A15-TC-050 MySQL: empresa com CNPJ alfanumérico pela fila; gravada em maiúsculas e lida de volta com a máscara', async () => {
  const list = await (await call('dp.ficticio', 'GET', '/api/empresas')).json();
  const sent = await call('dp.ficticio', 'PUT', '/api/empresas', {
    codigo: 'FIC-A1',
    nome: 'Matriz alfanumérica (fictícia)',
    tipoEmpregador: 'cnpj',
    cnpj: '12.abc.345/01de-35',
    versao: list.versao,
  });
  assert.equal(sent.status, 202);
  assert.equal((await decide('rh.ficticio', (await sent.json()).aprovacao)).status, 200);
  const [stored] = await query("SELECT `value` AS v FROM `parameter_values` WHERE `key` = 'companies.registry'");
  const company = stored.v.companies.find((item) => item.code === 'FIC-A1');
  assert.deepEqual([company.cnpjRoot, company.establishment], ['12ABC345', '12ABC34501DE35']);
  const after = await (await call('dp.ficticio', 'GET', '/api/empresas')).json();
  const item = after.itens.find((row) => row.codigo === 'FIC-A1');
  assert.deepEqual([item.empregador, item.estabelecimento], ['CNPJ 12.ABC.345', 'CNPJ 12.ABC.345/01DE-35']);
});
