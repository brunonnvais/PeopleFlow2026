// Organograma provisório (pedido do Tadeu, 26/11) sobre a composição REAL (composition.js), Prisma e MySQL 8.4 (banco
// descartável pf_test_*): a migração cria a tabela; o ADMIN carrega (202, vira pedido), a Diretoria aprova e o documento
// passa a valer para quem vê o organograma; arquivo com problema volta 400 com a lista; quem não tem a permissão recebe 403;
// sem árvore automática (sem gestor ligado), a troca para o automático é recusada. Estrutura FICTÍCIA.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { createTestDatabase } from '../helpers/test-database.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from '../../src/server/adapters/prisma/prisma-credential-store.js';
import { composeApp } from '../../src/server/composition.js';
import { createLogger } from '../../src/server/logger.js';
import { seedFictitiousUsers } from '../../scripts/lib/fictitious-users.js';

const FICTITIOUS = JSON.parse(readFileSync(new URL('../fixtures/organograma-provisorio-ficticio.json', import.meta.url), 'utf8'));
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

const call = (cookie, method, path, body) =>
  fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', origin: base, ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const login = async (user) => (await call(null, 'POST', '/api/login', { login: user, password })).headers.getSetCookie()[0].split(';')[0];
const decide = async (cookie, id) => {
  const { versao } = await (await call(cookie, 'GET', `/api/aprovacoes/${id}`)).json();
  return call(cookie, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao: 'aprovar', versao });
};

test('PROV-TC-020 MySQL/HTTP: carregar → 202; a Diretoria aprova; GET devolve o documento; 400 com problemas; 403 sem permissão', async () => {
  const admin = await login('admin.ficticio');
  const board = await login('diretoria.ficticio');
  const rh = await login('rh.ficticio');

  const empty = await (await call(rh, 'GET', '/api/organograma/provisorio')).json();
  assert.equal(empty.carregado, false);
  assert.equal(empty.fonteEmVigor, 'automatico');
  assert.equal(empty.documento, null);

  assert.equal((await call(rh, 'PUT', '/api/organograma/provisorio', { documento: FICTITIOUS, versao: 0 })).status, 403);
  const broken = structuredClone(FICTITIOUS);
  broken.areas[1].superior = 'A999';
  broken.areas[0].cpf = '00000000000';
  const refused = await call(admin, 'PUT', '/api/organograma/provisorio', { documento: broken, versao: 0 });
  assert.equal(refused.status, 400);
  const problems = (await refused.json()).problemas;
  assert.ok(problems.some((problem) => problem.campo === 'areas[0].cpf'));
  assert.ok(!JSON.stringify(problems).includes('00000000000'));

  const sent = await call(admin, 'PUT', '/api/organograma/provisorio', { documento: FICTITIOUS, versao: 0 });
  assert.equal(sent.status, 202);
  const { aprovacao } = await sent.json();
  const pending = await (await call(admin, 'GET', '/api/organograma/provisorio')).json();
  assert.equal(pending.pendente.aprovacao, aprovacao);
  assert.equal(pending.carregado, false, 'antes de aprovar, nada muda');
  assert.equal((await decide(admin, aprovacao)).status, 403, 'quem pede não aprova');
  assert.equal((await decide(board, aprovacao)).status, 200);

  const view = await (await call(rh, 'GET', '/api/organograma/provisorio')).json();
  assert.equal(view.fonteEmVigor, 'provisorio');
  assert.equal(view.versao, 1);
  assert.match(view.versaoRotulo, /^\d{2}\/\d{2}$/);
  assert.equal(view.documento.areas.length, 9);
  assert.equal(view.podeEditar, false);

  // sem gestor de centro de custo ligado (fonte automática desligada neste teste), a troca é recusada
  const automatic = await call(admin, 'PUT', '/api/organograma/fonte', { fonte: 'automatico', versao: 1 });
  assert.equal(automatic.status, 400);
  assert.equal((await automatic.json()).codigo, 'automatic-unavailable');
  assert.equal((await call(admin, 'PUT', '/api/organograma/provisorio', { documento: FICTITIOUS, versao: 0 })).status, 409);
});
