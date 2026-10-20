// 1.1-A8 (Q-T7; U-1 a U-3) — reenviar o e-mail de acesso sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável
// pf_test_*; nunca Development): o ADMIN reenvia direto (sem fila); a senha provisória nova fica gravada, a antiga deixa de
// entrar; a trilha registra o reenvio sem a senha. E-mails FICTÍCIOS (caixa de saída do ambiente de teste).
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

const login = async (email, secret) =>
  fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ login: email, password: secret }),
  });

test('A8-TC-050 MySQL: o ADMIN reenvia o acesso sem fila; provisória nova gravada; a antiga não entra; trilha sem a senha', async () => {
  const email = 'reenvio.mysql@empresa-ficticia.com.br';
  const groups = (await (await call('admin.ficticio', 'GET', '/api/usuarios/grupos')).json()).itens;
  const sent = await call('admin.ficticio', 'POST', '/api/usuarios', { email, grupos: [groups.find((group) => group.codigo === 'DP').id] });
  assert.equal(sent.status, 202);
  assert.equal((await decide('diretoria.ficticio', (await sent.json()).aprovacao)).status, 200);
  const outbox = async () => (await (await call('admin.ficticio', 'GET', '/api/dev/caixa-de-saida')).json()).itens;
  const first = /Senha provisória: (\S+)/.exec((await outbox()).find((item) => item.para === email && item.tipo === 'acesso').texto)[1];
  const [{ id }] = (await (await call('admin.ficticio', 'GET', '/api/usuarios?busca=reenvio.mysql')).json()).itens;
  const pendingBefore = Number((await query("SELECT COUNT(*) AS n FROM `approval_requests` WHERE `status` = 'pending'"))[0].n);

  const resent = await call('admin.ficticio', 'POST', `/api/usuarios/${id}/reenviar-acesso`);
  assert.equal(resent.status, 200);
  const fresh = /Senha provisória: (\S+)/.exec(
    (await outbox()).find((item) => item.para === email && item.tipo === 'reenvio-acesso').texto,
  )[1];
  assert.equal((await login(email, first)).status, 401);
  assert.equal((await login(email, fresh)).status, 204);
  assert.equal(Number((await query("SELECT COUNT(*) AS n FROM `approval_requests` WHERE `status` = 'pending'"))[0].n), pendingBefore);
  const trail = await query("SELECT `after`, `context` FROM `audit_entries` WHERE `entity_type` = 'user' AND `entity_id` = ?", id);
  const entry = trail.find((row) => row.context.origin === 'resend-access');
  assert.equal(entry.after.password, 'provisória nova reenviada por e-mail');
  assert.ok(!JSON.stringify(trail).includes(fresh) && !JSON.stringify(trail).includes(first));
});
