// NSI-364 (pedido do Tadeu, 28/12; "igual ao Cadence") — envio de e-mail sobre a composição REAL, Prisma e MySQL 8.4 (banco
// descartável pf_test_*; nunca Development) e um servidor SMTP FICTÍCIO dentro do teste (conversa SMTP de verdade, pelo
// nodemailer; nenhum e-mail sai da máquina): cada tentativa vai para a trilha sem o texto; o aviso de pendência da Central
// chega a quem decide; com o SMTP fora do ar o sistema segue e o RH vê, em "E-mails enviados", que o e-mail não saiu.
// E-mails e logins FICTÍCIOS.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { randomBytes, randomUUID } from 'node:crypto';
import { createTestDatabase } from '../helpers/test-database.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from '../../src/server/adapters/prisma/prisma-credential-store.js';
import { composeApp } from '../../src/server/composition.js';
import { createLogger } from '../../src/server/logger.js';
import { seedFictitiousUsers } from '../../scripts/lib/fictitious-users.js';
import { bodyOf, startSmtpSink } from '../helpers/smtp-sink.js';
import { CENTRAL_NOTICE_SUBJECT } from '../../src/server/core/email/central-notice.js';
import { EMAIL_RESULTS } from '../../src/server/core/email/email-delivery.js';

let database;
let server;
let base;
let app;
let sink;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const jwtSecret = randomBytes(32).toString('hex');
const cookies = new Map();

before(async () => {
  database = await createTestDatabase();
  sink = await startSmtpSink();
  const context = createPrismaContext(database.prisma);
  await seedFictitiousUsers({
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    password,
    newId: randomUUID,
  });
  app = composeAt(sink.port);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => setTimeout(resolve, 400)); // a rodada "logo depois" do último envio
  await sink?.close();
  await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
  await database?.drop();
});

const query = (sql, ...params) => database.prisma.$queryRawUnsafe(sql, ...params);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function composeAt(port) {
  return composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      auth: { jwtSecret, sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
      smtp: {
        host: '127.0.0.1',
        port,
        security: 'none',
        user: null,
        password: null,
        from: 'PeopleFlow (não responda) <nao-responda@empresa-ficticia.com.br>',
      },
    },
  });
}

const cookieOf = async (at, login) => {
  const key = `${at} ${login}`;
  if (!cookies.has(key)) {
    const response = await fetch(`${at}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: at },
      body: JSON.stringify({ login, password }),
    });
    assert.equal(response.status, 204, login);
    cookies.set(key, response.headers.getSetCookie()[0].split(';')[0]);
  }

  return cookies.get(key);
};
const callAt = async (at, login, method, path, body) =>
  fetch(`${at}${path}`, {
    method,
    headers: { 'content-type': 'application/json', origin: at, cookie: await cookieOf(at, login) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const call = (login, method, path, body) => callAt(base, login, method, path, body);

async function freePortClosed() {
  const probe = createTcpServer();
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

/** Cria o usuário (grupo pelo código) e a Diretoria fictícia aprova, no servidor indicado. */
async function createApproved(email, groupCode, at = base) {
  const groups = (await (await callAt(at, 'admin.ficticio', 'GET', '/api/usuarios/grupos')).json()).itens;
  const sent = await callAt(at, 'admin.ficticio', 'POST', '/api/usuarios', {
    email,
    grupos: [groups.find((group) => group.codigo === groupCode).id],
  });
  assert.equal(sent.status, 202);
  const { aprovacao } = await sent.json();
  const { versao } = await (await callAt(at, 'diretoria.ficticio', 'GET', `/api/aprovacoes/${aprovacao}`)).json();
  const decided = await callAt(at, 'diretoria.ficticio', 'POST', `/api/aprovacoes/${aprovacao}/decisao`, { decisao: 'aprovar', versao });
  assert.equal(decided.status, 200);
  return decided.json();
}

const trailOf = async (email) =>
  (await query("SELECT `actor_user_id` AS actor, `after` FROM `audit_entries` WHERE `entity_type` = 'email' ORDER BY `seq`"))
    .map((row) => ({ actor: row.actor, after: typeof row.after === 'string' ? JSON.parse(row.after) : row.after }))
    .filter((row) => row.after.para === email);

const receivedBy = (email) => sink.messages.filter((message) => message.to.some((to) => to.includes(email)));
/** Entrega o que estiver pendente até chegar o e-mail esperado (o "esqueci a senha" é gravado depois da resposta). */
async function deliverUntil(found, tries = 30) {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    await app.locals.emailDelivery.deliverDue();
    const result = found();
    if (result) {
      // o SMTP fictício já recebeu; a marca de entregue e a linha da trilha vêm logo depois: espera a rodada terminar
      await app.locals.emailDelivery.deliverDue();
      return result;
    }
    await wait(200);
  }

  return found();
}

test('NSI364-TC-050 MySQL + SMTP fictício: senha provisória entregue → uma linha na trilha (para quem, assunto, tipo, "enviado"), sem a senha; o e-mail é marcado como automático', async () => {
  const email = 'nsi364.acesso@empresa-ficticia.com.br';
  const decided = await createApproved(email, 'DP');
  assert.equal(decided.emailAcesso, 'enviado');
  const [message] = receivedBy(email);
  const temporary = /Senha provisória: (\S+)/.exec(bodyOf(message.data))[1];
  assert.match(message.data, /Auto-Submitted: auto-generated/i);
  const trail = await trailOf(email);
  assert.equal(trail.length, 1);
  assert.equal(trail[0].actor, 'sistema-email');
  assert.deepEqual([trail[0].after.tipo, trail[0].after.tentativa, trail[0].after.resultado], ['acesso', 1, EMAIL_RESULTS.sent]);
  assert.ok(trail[0].after.assunto.length > 0);
  assert.ok(!JSON.stringify(trail).includes(temporary), 'a senha provisória não vai para a trilha');
});

test('NSI364-TC-051 MySQL: "esqueci a senha" sai pelo SMTP e entra na trilha sem o link', async () => {
  const email = 'nsi364.esqueci@empresa-ficticia.com.br';
  await createApproved(email, 'DP');
  const response = await fetch(`${base}/api/senha/esqueci`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ email }),
  });
  assert.ok([200, 202, 204].includes(response.status), `status ${response.status}`);
  const reset = await deliverUntil(() => receivedBy(email).find((message) => /redefinir-senha#token=/.test(bodyOf(message.data))));
  assert.ok(reset, 'o e-mail de "esqueci a senha" chegou');
  const token = /token=(\S+)/.exec(bodyOf(reset.data))[1];
  const trail = await trailOf(email);
  assert.ok(
    trail.some((row) => row.after.tipo === 'redefinir-senha' && row.after.resultado === EMAIL_RESULTS.sent),
    JSON.stringify(trail.map((row) => [row.after.tipo, row.after.tentativa, row.after.resultado, row.after.motivo])),
  );
  assert.ok(!JSON.stringify(trail).includes(token), 'o link não vai para a trilha');
});

test('NSI364-TC-052 MySQL: pedido novo na Central → aviso por e-mail a quem decide (login que é e-mail), sem dado do pedido', async () => {
  const board = 'nsi364.diretoria@empresa-ficticia.com.br';
  await createApproved(board, 'DIRETORIA'); // decide "acesso sensível" (como a Diretoria fictícia)
  const before = receivedBy(board).length;
  const target = 'nsi364.novo@empresa-ficticia.com.br';
  const groups = (await (await call('admin.ficticio', 'GET', '/api/usuarios/grupos')).json()).itens;
  const sent = await call('admin.ficticio', 'POST', '/api/usuarios', {
    email: target,
    grupos: [groups.find((group) => group.codigo === 'DP').id],
  });
  assert.equal(sent.status, 202);
  const isNotice = (message) => bodyOf(message.data).includes('Central de Interações');
  await deliverUntil(() => receivedBy(board).slice(before).some(isNotice));
  const notices = receivedBy(board).slice(before).filter(isNotice);
  assert.equal(notices.length, 1, 'um aviso para a pessoa da Diretoria');
  const text = bodyOf(notices[0].data);
  assert.match(text, /\/aprovacoes/);
  assert.match(text, /não responda/);
  assert.ok(!text.includes(target), 'o aviso não diz de quem é o pedido');
  const trail = await trailOf(board);
  assert.ok(trail.some((row) => row.after.tipo === 'aviso-central' && row.after.assunto === CENTRAL_NOTICE_SUBJECT));
});

test('NSI364-TC-053 MySQL: SMTP fora do ar → o usuário é criado do mesmo jeito; a trilha registra "nova tentativa"; o RH vê em "E-mails enviados" que não saiu; o DP não vê a tela', async () => {
  await wait(400);
  await app.locals.emailDelivery.deliverDue(); // nenhuma rodada do servidor principal no meio
  const offlineApp = composeAt(await freePortClosed());
  const httpServer = createServer(offlineApp);
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const offline = `http://127.0.0.1:${httpServer.address().port}`;
  const email = 'nsi364.fora@empresa-ficticia.com.br';
  try {
    const decided = await createApproved(email, 'DP', offline);
    assert.equal(decided.emailAcesso, 'fila'); // o sistema seguiu; a tela diz "na fila de envio"
  } finally {
    await new Promise((resolve) => httpServer.close(resolve));
    await wait(400);
    await offlineApp.locals.emailDelivery.deliverDue();
  }

  assert.equal(Number((await query('SELECT COUNT(*) AS n FROM `users` WHERE `login` = ?', email))[0].n), 1);
  const trail = await trailOf(email);
  assert.ok(trail.length >= 1);
  assert.deepEqual([trail[0].after.resultado, trail[0].after.motivo], [EMAIL_RESULTS.retry, 'ESOCKET']);

  const response = await call('rh.ficticio', 'GET', '/api/emails');
  assert.equal(response.status, 200);
  const status = await response.json();
  assert.equal(status.disponivel, true);
  const item = status.itens.find((entry) => entry.para === email);
  assert.deepEqual([item.naoSaiu, item.situacao, item.motivo], [true, 'Aguardando', 'ESOCKET']);
  assert.ok(status.naoSairam >= 1);
  assert.ok(!JSON.stringify(status).includes('Senha provisória'), 'a tela não mostra o texto');
  assert.equal((await call('dp.ficticio', 'GET', '/api/emails')).status, 403);
});
