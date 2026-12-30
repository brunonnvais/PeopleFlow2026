// NSI-364 — envio pela API do Microsoft 365 (Graph) sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*;
// nunca Development) e um servidor FALSO do Graph dentro do teste (nada sai da máquina): a mesma caixa de saída, a mesma trilha,
// o mesmo aviso da Central e a mesma tela "E-mails enviados" do SMTP. Tenant, aplicativo, segredo e e-mails FICTÍCIOS.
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
import { startGraphSink } from '../helpers/graph-sink.js';
import { EMAIL_RESULTS } from '../../src/server/core/email/email-delivery.js';

const graphApp = {
  tenantId: randomUUID(),
  clientId: randomUUID(),
  clientSecret: randomBytes(18).toString('base64url'), // valor FICTÍCIO gerado na hora
  mailbox: 'nao-responda@empresa-ficticia.com.br',
};
let database;
let server;
let base;
let app;
let sink;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const jwtSecret = randomBytes(32).toString('hex');
const cookies = new Map();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const query = (sql, ...params) => database.prisma.$queryRawUnsafe(sql, ...params);

before(async () => {
  database = await createTestDatabase();
  sink = await startGraphSink(graphApp);
  const context = createPrismaContext(database.prisma);
  await seedFictitiousUsers({
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    password,
    newId: randomUUID,
  });
  app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      auth: { jwtSecret, sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
      smtp: null,
      graph: { ...graphApp, authorityUrl: sink.url, graphUrl: sink.url },
    },
  });
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await wait(400); // a rodada "logo depois" do último envio
  await app?.locals.emailDelivery?.deliverDue();
  await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
  await sink?.close();
  await database?.drop();
});

const call = async (login, method, path, body) => {
  if (!cookies.has(login)) {
    const response = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login, password }),
    });
    assert.equal(response.status, 204, login);
    cookies.set(login, response.headers.getSetCookie()[0].split(';')[0]);
  }

  return fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', origin: base, cookie: cookies.get(login) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
};

async function createApproved(email, groupCode) {
  const groups = (await (await call('admin.ficticio', 'GET', '/api/usuarios/grupos')).json()).itens;
  const sent = await call('admin.ficticio', 'POST', '/api/usuarios', {
    email,
    grupos: [groups.find((group) => group.codigo === groupCode).id],
  });
  assert.equal(sent.status, 202);
  const { aprovacao } = await sent.json();
  const { versao } = await (await call('diretoria.ficticio', 'GET', `/api/aprovacoes/${aprovacao}`)).json();
  const decided = await call('diretoria.ficticio', 'POST', `/api/aprovacoes/${aprovacao}/decisao`, { decisao: 'aprovar', versao });
  assert.equal(decided.status, 200);
  return decided.json();
}

const sentTo = (email) => sink.messages.filter((item) => item.message.toRecipients.some((to) => to.emailAddress.address === email));
const trailOf = async (email) =>
  (await query("SELECT `after` FROM `audit_entries` WHERE `entity_type` = 'email' ORDER BY `seq`"))
    .map((row) => (typeof row.after === 'string' ? JSON.parse(row.after) : row.after))
    .filter((row) => row.para === email);

test('NSI364-GR-050 MySQL + Graph falso: senha provisória sai pelo sendMail da caixa; a tela diz "enviado"; uma linha na trilha sem a senha', async () => {
  const email = 'graph.acesso@empresa-ficticia.com.br';
  const decided = await createApproved(email, 'DP');
  assert.equal(decided.emailAcesso, 'enviado');
  const [sent] = sentTo(email);
  const temporary = /Senha provisória: (\S+)/.exec(sent.message.body.content)[1];
  assert.match(sent.message.body.content, /não responda/);
  const trail = await trailOf(email);
  assert.deepEqual(
    trail.map((row) => [row.tipo, row.tentativa, row.resultado]),
    [['acesso', 1, EMAIL_RESULTS.sent]],
  );
  assert.ok(!JSON.stringify(trail).includes(temporary));
});

test('NSI364-GR-051 MySQL + Graph falso: aviso da Central pelo Graph para quem decide (login que é e-mail)', async () => {
  const board = 'graph.diretoria@empresa-ficticia.com.br';
  await createApproved(board, 'DIRETORIA');
  const before = sentTo(board).length;
  const groups = (await (await call('admin.ficticio', 'GET', '/api/usuarios/grupos')).json()).itens;
  const sent = await call('admin.ficticio', 'POST', '/api/usuarios', {
    email: 'graph.novo@empresa-ficticia.com.br',
    grupos: [groups.find((group) => group.codigo === 'DP').id],
  });
  assert.equal(sent.status, 202);
  for (let attempt = 0; attempt < 30 && sentTo(board).length === before; attempt += 1) {
    await app.locals.emailDelivery.deliverDue();
    await wait(200);
  }

  const notices = sentTo(board).slice(before);
  assert.equal(notices.length, 1);
  assert.match(notices[0].message.subject, /Central de Interações/);
  assert.ok(!notices[0].message.body.content.includes('graph.novo'), 'o aviso não diz de quem é o pedido');
});

test('NSI364-GR-052 MySQL: o Graph recusa (política de acesso) → o usuário é criado; a trilha guarda o código; o RH vê que não saiu', async () => {
  await wait(400);
  await app.locals.emailDelivery.deliverDue();
  const email = 'graph.recusado@empresa-ficticia.com.br';
  sink.fail({ status: 403, code: 'ErrorAccessDenied', times: 3 }); // a tentativa imediata e as rodadas seguintes deste teste
  const decided = await createApproved(email, 'DP');
  assert.equal(decided.emailAcesso, 'fila');
  assert.equal(Number((await query('SELECT COUNT(*) AS n FROM `users` WHERE `login` = ?', email))[0].n), 1);
  const [first] = await trailOf(email);
  assert.deepEqual([first.resultado, first.motivo], [EMAIL_RESULTS.retry, 'GRAPH 403 ErrorAccessDenied']);
  const status = await (await call('rh.ficticio', 'GET', '/api/emails')).json();
  const item = status.itens.find((entry) => entry.para === email);
  assert.deepEqual([item.naoSaiu, item.motivo], [true, 'GRAPH 403 ErrorAccessDenied']);
  assert.ok(!JSON.stringify(status).includes(graphApp.clientSecret));
});
