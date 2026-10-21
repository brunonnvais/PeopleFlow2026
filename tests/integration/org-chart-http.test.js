// 1.1-D (01) — Organograma sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca Development): a
// árvore lê o cadastro (30 colaboradores FICTÍCIOS do seed) pela fonte fictícia da hierarquia; o RH pede outro nível de
// corte, outro RH aprova pela fila e a árvore passa a usá-lo.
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
  await seedFictitiousCollaborators({ prisma: database.prisma, environment: 'test', rhUserId: rh.id, dpUserId: dp.id, count: 30 });
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      orgChartSource: 'ficticia',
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
const approve = async (cookie, id) => {
  const { versao } = await (await call(cookie, 'GET', `/api/aprovacoes/${id}`)).json();
  return call(cookie, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao: 'aprovar', versao });
};
const names = (nodes) => nodes.flatMap((node) => [...(node.nome ? [node.nome] : []), ...names(node.filhos)]);

test('D-TC-050 MySQL: árvore sobre o cadastro (nomes até o corte 4, grupos abaixo); o gestor vê sem abrir; o RH troca o corte pela fila', async () => {
  const rh = await login('rh.ficticio');
  const tree = await (await call(rh, 'GET', '/api/organograma')).json();
  assert.deepEqual(
    [tree.configurado, tree.fonte, tree.nivelCorte, tree.versaoCorte, tree.podeAlterarCorte],
    [true, 'ficticia', 4, 0, true],
  );
  assert.equal(tree.raizes[0].nome, 'Pessoa Fictícia 001');
  assert.equal(names(tree.raizes).length, 10); // as pessoas até a coordenação (os desligados F-0009 e F-0018 viram vaga)
  assert.match(tree.raizes[0].colaborador, /^[0-9a-f-]{36}$/); // o id do cadastro, para abrir

  const gestor = await (await call(await login('gestor.ficticio'), 'GET', '/api/organograma')).json();
  assert.deepEqual([gestor.podeAbrir, gestor.podeAlterarCorte, gestor.raizes[0].colaborador], [false, false, null]);
  assert.equal((await call(await login('gestor.ficticio'), 'PUT', '/api/organograma/nivel-corte', { valor: 3, versao: 0 })).status, 403);

  const invalid = await call(rh, 'PUT', '/api/organograma/nivel-corte', { valor: 11, versao: 0 });
  assert.equal(invalid.status, 400);
  assert.equal((await call(rh, 'PUT', '/api/organograma/nivel-corte', { valor: 4, versao: 0 })).status, 200); // sem mudança
  const sent = await call(rh, 'PUT', '/api/organograma/nivel-corte', { valor: 3, versao: 0 });
  assert.equal(sent.status, 202);
  const { aprovacao } = await sent.json();
  const pending = await (await call(rh, 'GET', '/api/organograma')).json();
  assert.deepEqual(
    [pending.nivelCorte, pending.pendenteCorte.aprovacao, pending.pendenteCorte.pedidoPor, pending.pendenteCorte.valor],
    [4, aprovacao, 'rh.ficticio', 3],
  );
  assert.equal((await approve(rh, aprovacao)).status, 403); // quem pediu não aprova
  assert.equal((await approve(await login('rh2.ficticio'), aprovacao)).status, 200);

  const after3 = await (await call(rh, 'GET', '/api/organograma')).json();
  assert.deepEqual([after3.nivelCorte, after3.versaoCorte, after3.pendenteCorte], [3, 1, null]);
  assert.equal(names(after3.raizes).length, 6); // presidência, 2 diretorias e 3 gerências
  const [row] = await database.prisma.$queryRawUnsafe("SELECT `value` FROM `parameter_values` WHERE `key` = 'organograma.nivel-corte'");
  assert.ok(row, 'valor gravado na parametrização');
});

test('C1C2-TC-050 MySQL: "Posição ocupada" sem as vagas; "Quadro aprovado" com elas (fictício); nível gravado no cadastro vira "função – nível" no grupo', async () => {
  const { createPrismaContext } = await import('../../src/server/adapters/prisma/prisma-context.js');
  const { createPrismaCollaboratorStore } = await import('../../src/server/adapters/prisma/prisma-collaborator-store.js');
  const store = createPrismaCollaboratorStore(createPrismaContext(database.prisma));
  // O nível sai do cadastro (gravado pelo repositório real) para a árvore.
  for (const registration of ['F-0012', 'F-0022']) {
    const person = (await store.list()).find((item) => item.registration === registration);
    await store.update({ ...person, level: 'Pleno', version: person.version + 1 }, `${person.cpf}|${person.companyCode}`, person.version);
    assert.equal((await store.list()).find((item) => item.registration === registration).level, 'Pleno');
  }

  const rh = await login('rh.ficticio');
  const vacancies = (nodes) =>
    nodes.flatMap((node) => [...(node.tipo === 'vaga' || node.tipo === 'vaga-grupo' ? [node] : []), ...vacancies(node.filhos)]);
  const groups = (nodes) => nodes.flatMap((node) => [...(node.tipo === 'grupo' ? [node] : []), ...groups(node.filhos)]);
  const occupied = await (await call(rh, 'GET', '/api/organograma')).json();
  assert.deepEqual([occupied.quadro, occupied.quadroFicticio], ['ocupadas', false]);
  const approved = await (await call(rh, 'GET', '/api/organograma?quadro=aprovado')).json();
  assert.deepEqual([approved.quadro, approved.quadroFicticio], ['aprovado', true]);
  assert.ok(vacancies(approved.raizes).length > vacancies(occupied.raizes).length);
  const pleno = groups(occupied.raizes).find((group) => group.funcao.endsWith(' – Pleno'));
  assert.ok(pleno, 'grupo "função – nível"');
  assert.equal(pleno.quantidade, 2);
});
