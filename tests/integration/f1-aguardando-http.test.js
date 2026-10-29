// 1.1-F1 (AA-15) — lista "Aguardando" sobre a composição REAL (composition.js), Prisma e MySQL 8.4 (banco descartável
// pf_test_*; nunca Development): o ADMIN pede, outra pessoa com "Lista Aguardando × aprovar" (Diretoria) aprova; os avisos
// saem só dos itens "Aguardando" da tela pedida, para qualquer pessoa com sessão; marcado como Resolvido, o aviso some.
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
const ITEM = {
  nome: 'CPF dos colaboradores — 762 prontos para carga (fictício)',
  deQuem: 'Pessoa Fictícia do DP',
  deOnde: 'relatório fictício',
  desde: '2026-10-28',
  situacao: 'aguardando',
  telas: ['colaboradores', 'importacao'],
};

test('F1-TC-060 MySQL: o ADMIN pede, a Diretoria aprova (o próprio ADMIN não); o aviso aparece só nas telas do item, para qualquer pessoa com sessão; Resolvido some', async () => {
  const admin = await login('admin.ficticio');
  const board = await login('diretoria.ficticio');
  const manager = await login('gestor.ficticio');

  // validação: telas fora do catálogo e campos vazios
  const invalid = await call(admin, 'POST', '/api/cadastros-rh/aguardando', { nome: '', telas: ['qualquer'] });
  assert.equal(invalid.status, 400);
  assert.deepEqual(
    (await invalid.json()).erros.map((item) => item.campo),
    ['nome', 'deQuem', 'deOnde', 'desde', 'telas'],
  );
  assert.equal((await call(manager, 'POST', '/api/cadastros-rh/aguardando', ITEM)).status, 403); // só o ADMIN mantém
  // revisão: acima de 100 caracteres é recusado na entrada (a coluna name do banco tem 100; senão a aprovação travaria)
  assert.equal((await call(admin, 'POST', '/api/cadastros-rh/aguardando', { ...ITEM, nome: 'x'.repeat(101) })).status, 400);

  const sent = await call(admin, 'POST', '/api/cadastros-rh/aguardando', ITEM);
  assert.equal(sent.status, 202, await sent.clone().text());
  const { aprovacao } = await sent.json();
  const view = await (await call(board, 'GET', `/api/aprovacoes/${aprovacao}`)).json();
  assert.equal(view.etapas[0].aprovador, 'Aprovação da lista "Aguardando"');
  assert.equal((await decide(admin, aprovacao)).status, 403); // quem pediu não aprova (D51)
  assert.equal((await decide(board, aprovacao)).status, 200);

  const notices = await (await call(manager, 'GET', '/api/aguardando/avisos?tela=colaboradores')).json();
  assert.deepEqual(
    notices.avisos.map((item) => [item.oQueFalta, item.deQuem, item.deOnde, item.desde]),
    [[ITEM.nome, ITEM.deQuem, ITEM.deOnde, ITEM.desde]],
  );
  assert.deepEqual((await (await call(manager, 'GET', '/api/aguardando/avisos?tela=empresas')).json()).avisos, []);
  assert.deepEqual((await (await call(manager, 'GET', '/api/aguardando/avisos?tela=inexistente')).json()).avisos, []);
  assert.equal((await call(null, 'GET', '/api/aguardando/avisos?tela=colaboradores')).status, 401);

  // marcado como Resolvido (pela fila), o aviso some; a lista inteira continua com o item
  const [{ id }] = (await (await call(admin, 'GET', '/api/aguardando')).json()).itens;
  const detail = await (await call(admin, 'GET', `/api/cadastros-rh/aguardando/${id}`)).json();
  const resolved = await call(admin, 'PUT', `/api/cadastros-rh/aguardando/${id}`, {
    ...detail.campos,
    situacao: 'resolvido',
    versao: detail.versao,
  });
  assert.equal(resolved.status, 202, await resolved.clone().text());
  assert.equal((await decide(board, (await resolved.json()).aprovacao)).status, 200);
  assert.deepEqual((await (await call(manager, 'GET', '/api/aguardando/avisos?tela=colaboradores')).json()).avisos, []);
  const list = await (await call(manager, 'GET', '/api/aguardando')).json();
  assert.deepEqual(
    list.itens.map((item) => [item.oQueFalta, item.situacao]),
    [[ITEM.nome, 'resolvido']],
  );
});
