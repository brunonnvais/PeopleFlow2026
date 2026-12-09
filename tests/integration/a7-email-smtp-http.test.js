// 1.1-A7 (D53; U-4) — envio de e-mail pelo SMTP sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*;
// nunca Development) e um servidor SMTP FICTÍCIO dentro do teste (conversa SMTP de verdade, pelo nodemailer): criar usuário
// aprovado → o e-mail chega com a senha provisória e o texto sai do banco; SMTP fora do ar → o usuário fica criado e o
// e-mail espera a nova tentativa. E-mails FICTÍCIOS.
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
import { createServer as createTcpServer } from 'node:net';
import { bodyOf, startSmtpSink } from '../helpers/smtp-sink.js';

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
  await sink?.close();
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
const callAt = async (at, login, method, path, body) =>
  fetch(`${at}${path}`, {
    method,
    headers: { 'content-type': 'application/json', origin: at, cookie: await cookieOf(login) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const call = (login, method, path, body) => callAt(base, login, method, path, body);

/** Composição com o SMTP apontando para a porta dada (o servidor fictício, ou uma porta fechada = SMTP fora do ar). */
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
        from: 'PeopleFlow <peopleflow@empresa-ficticia.com.br>',
      },
    },
  });
}

/** Servidor HTTP da composição com o SMTP fora do ar (mesmo banco, mesmo segredo de sessão). */
async function offlineServer() {
  // CI da C4.3 (26/10): todo envio no servidor principal agenda uma rodada de entrega para 300 ms depois (soon). Se a rodada
  // deixada pelo teste anterior rodasse no meio deste, entregaria pelo SMTP no ar o e-mail que aqui deve ficar na fila (o
  // banco é o mesmo). Espera a rodada acontecer e terminar antes de começar.
  await new Promise((resolve) => setTimeout(resolve, 400));
  await app.locals.emailDelivery.deliverDue();
  const offlineApp = composeAt(await freePortClosed());
  const httpServer = createServer(offlineApp);
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  return {
    app: offlineApp,
    base: `http://127.0.0.1:${httpServer.address().port}`,
    // Ao fechar, espera também a rodada que ESTE servidor agendou (300 ms depois do envio). Fechar o HTTP não a cancela: se ela
    // rodasse depois, pegaria pelo SMTP fora do ar o e-mail que o teste seguinte manda pelo servidor principal (A7-TC-054 recebia
    // "fila" em vez de "enviado" quando o reenvio chegava antes dos 300 ms). Sem e-mail vencido, a rodada extra não faz nada.
    close: async () => {
      await new Promise((resolve) => httpServer.close(resolve));
      await new Promise((resolve) => setTimeout(resolve, 400));
      await offlineApp.locals.emailDelivery.deliverDue();
    },
  };
}

async function freePortClosed() {
  const probe = createTcpServer();
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

/** Cria pelo servidor principal e aprova no servidor indicado; devolve o corpo da aprovação (com emailAcesso). */
async function createApproved(email, approveAt = base) {
  const groups = (await (await call('admin.ficticio', 'GET', '/api/usuarios/grupos')).json()).itens;
  const sent = await call('admin.ficticio', 'POST', '/api/usuarios', { email, grupos: [groups.find((group) => group.codigo === 'DP').id] });
  assert.equal(sent.status, 202);
  const { aprovacao } = await sent.json();
  const { versao } = await (await callAt(approveAt, 'diretoria.ficticio', 'GET', `/api/aprovacoes/${aprovacao}`)).json();
  const decided = await callAt(approveAt, 'diretoria.ficticio', 'POST', `/api/aprovacoes/${aprovacao}/decisao`, {
    decisao: 'aprovar',
    versao,
  });
  assert.equal(decided.status, 200);
  return decided.json();
}

const rowOf = async (email) =>
  (await query('SELECT `status`, `attempts`, `body`, `last_error` AS lastError FROM `email_outbox` WHERE `to_address` = ?', email))[0];

test('A7-TC-050 MySQL + SMTP fictício: usuário aprovado → e-mail entregue pelo SMTP com a senha provisória; o texto sai do banco; quadro do ADMIN sem o texto', async () => {
  const email = 'smtp.entregue@empresa-ficticia.com.br';
  const decided = await createApproved(email);
  assert.equal(decided.emailAcesso, 'enviado'); // QA da A7: a aprovação tenta entregar já e só diz "enviado" com a entrega confirmada
  const delivered = sink.messages.find((message) => message.to.some((to) => to.includes(email)));
  assert.ok(delivered, 'o servidor SMTP recebeu o e-mail');
  assert.match(delivered.from, /peopleflow@empresa-ficticia\.com\.br/);
  const temporary = /Senha provisória: (\S+)/.exec(bodyOf(delivered.data))[1];
  const login = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ login: email, password: temporary }),
  });
  assert.equal(login.status, 204);
  const row = await rowOf(email);
  assert.deepEqual([row.status, row.attempts, row.body], ['sent', 1, '']); // a senha não fica no banco
  const board = await (await call('admin.ficticio', 'GET', '/api/usuarios/emails')).json();
  const item = board.itens.find((entry) => entry.para === email);
  assert.deepEqual([item.situacao, item.tipo, item.tentativas], ['Entregue', 'Acesso', 1]);
  assert.ok(!JSON.stringify(board).includes(temporary));
  assert.equal((await call('rh.ficticio', 'GET', '/api/usuarios/emails')).status, 403);
});

test('A7-TC-051 MySQL: SMTP fora do ar → o usuário fica criado e o e-mail espera a nova tentativa; com o SMTP de volta, sai', async () => {
  const email = 'smtp.fora@empresa-ficticia.com.br';
  const offline = await offlineServer();
  const decided = await createApproved(email, offline.base);
  await offline.close();
  assert.equal(decided.emailAcesso, 'fila'); // não saiu: a tela diz "na fila de envio"
  const waiting = await rowOf(email);
  assert.deepEqual([waiting.status, waiting.attempts, waiting.lastError], ['pending', 1, 'ESOCKET']);
  assert.ok(waiting.body.includes('Senha provisória')); // ainda não entregue: o texto continua para a próxima tentativa
  assert.equal(Number((await query('SELECT COUNT(*) AS n FROM `users` WHERE `login` = ?', email))[0].n), 1);
  await query('UPDATE `email_outbox` SET `next_attempt_at` = NOW(3) WHERE `to_address` = ?', email); // chegou a hora
  await app.locals.emailDelivery.deliverDue();
  // CI da A11 (22/10): a entrega em segundo plano do próprio app pode pegar o e-mail antes ("sending") — espera terminar
  let status = (await rowOf(email)).status;
  for (let tries = 0; status === 'sending' && tries < 50; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    status = (await rowOf(email)).status;
  }

  assert.equal(status, 'sent');
  assert.ok(sink.messages.some((message) => message.to.some((to) => to.includes(email))));
});

test('A7-TC-053 MySQL (revisão, U-4): "logo depois" dentro de uma transação aberta não vê o e-mail; desfeita, nada sai; confirmada, sai', async () => {
  const { createPrismaContext } = await import('../../src/server/adapters/prisma/prisma-context.js');
  const { createPrismaOutbox } = await import('../../src/server/adapters/prisma/prisma-account-stores.js');
  const { createEmailDelivery } = await import('../../src/server/core/email/email-delivery.js');
  const { createSmtpTransport } = await import('../../src/server/adapters/email/smtp-transport.js');
  const context = createPrismaContext(database.prisma);
  const outbox = createPrismaOutbox(context, { deliver: true, root: database.prisma });
  const rounds = [];
  const delivery = createEmailDelivery({
    outbox,
    transport: createSmtpTransport({ host: '127.0.0.1', port: sink.port, security: 'none', user: null, password: null }),
    from: 'PeopleFlow <peopleflow@empresa-ficticia.com.br>',
    schedule: (run) => rounds.push(run), // a rodada "logo depois" roda quando o teste mandar
  });
  const before = sink.messages.length;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  await assert.rejects(
    context.transaction(async () => {
      await outbox.send({ to: 'desfeita@empresa-ficticia.com.br', kind: 'acesso', subject: 'Teste', text: 'Senha provisória: Desfeita-1' });
      delivery.soon();
      rounds.shift()(); // a rodada roda com a transação AINDA aberta
      await wait(300);
      throw new Error('a alteração falhou depois de gravar o e-mail');
    }),
    /falhou/,
  );
  await wait(200);
  assert.equal(sink.messages.length, before, 'nada saiu de uma transação desfeita');
  assert.equal(
    Number((await query("SELECT COUNT(*) AS n FROM `email_outbox` WHERE `to_address` = 'desfeita@empresa-ficticia.com.br'"))[0].n),
    0,
  );

  await context.transaction(async () => {
    await outbox.send({
      to: 'confirmada@empresa-ficticia.com.br',
      kind: 'acesso',
      subject: 'Teste',
      text: 'Senha provisória: Confirmada-1',
    });
  });
  await delivery.deliverDue();
  assert.ok(sink.messages.slice(before).some((message) => message.to.some((to) => to.includes('confirmada@'))));
});

test('A7-TC-054 MySQL (revisão): o reenvio substitui o e-mail de acesso antigo ainda não entregue (texto apagado; não sai mais)', async () => {
  const email = 'smtp.substituido@empresa-ficticia.com.br';
  const offline = await offlineServer();
  await createApproved(email, offline.base); // a tentativa imediata falha: fica pendente
  await offline.close();
  const [{ id }] = (await (await call('admin.ficticio', 'GET', '/api/usuarios?busca=smtp.substituido')).json()).itens;
  const resent = await call('admin.ficticio', 'POST', `/api/usuarios/${id}/reenviar-acesso`);
  assert.equal(resent.status, 200);
  assert.equal((await resent.json()).email, 'enviado'); // o reenvio saiu (SMTP no ar)
  const rows = await query('SELECT `kind`, `status`, `body` FROM `email_outbox` WHERE `to_address` = ? ORDER BY `seq`', email);
  assert.deepEqual(
    rows.map((row) => [row.kind, row.status, row.body === '']),
    [
      ['acesso', 'superseded', true],
      ['reenvio-acesso', 'sent', true],
    ],
  );
  const received = sink.messages.filter((message) => message.to.some((to) => to.includes(email)));
  assert.equal(received.length, 1);
  assert.match(bodyOf(received[0].data), /A senha provisória anterior deixou de valer/);
});

test('V-8-TC-050 MySQL (item 8 do QA da C1 + C2): SMTP fictício fora do ar — aprovar a criação e reenviar o acesso respondem "fila" (a tela diz "na fila de envio"), nunca "enviado"', async () => {
  const email = 'smtp.fila@empresa-ficticia.com.br';
  const offline = await offlineServer();
  try {
    const decided = await createApproved(email, offline.base);
    assert.equal(decided.emailAcesso, 'fila');
    const [{ id }] = (await (await callAt(offline.base, 'admin.ficticio', 'GET', '/api/usuarios?busca=smtp.fila')).json()).itens;
    const resent = await callAt(offline.base, 'admin.ficticio', 'POST', `/api/usuarios/${id}/reenviar-acesso`);
    assert.equal(resent.status, 200);
    assert.equal((await resent.json()).email, 'fila');
  } finally {
    await offline.close();
  }

  const rows = await query('SELECT `kind`, `status` FROM `email_outbox` WHERE `to_address` = ? ORDER BY `seq`', email);
  assert.deepEqual(
    rows.map((row) => [row.kind, row.status]),
    [
      ['acesso', 'superseded'],
      ['reenvio-acesso', 'pending'],
    ],
  );
});
