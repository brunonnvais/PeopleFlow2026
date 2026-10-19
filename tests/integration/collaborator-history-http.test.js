// F37 sobre a composição REAL (composition.js), Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca Development).
// Os 5 perfis do seed: ADMIN e DP veem o histórico (P-40 provisória); RH, GESTOR e DIRETORIA → 403.
// O login de quem alterou é o gravado no momento da alteração. Usuários e dados FICTÍCIOS; senha gerada no teste.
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
import { payrollApiFields } from '../helpers/collaborator-fixtures.js';
import { seedFictitiousCostCenterCopy } from '../../scripts/lib/fictitious-collaborators.js';
import { approveSent } from '../helpers/approval-http.js';

let database;
let server;
let base;
const password = `Senha-${randomBytes(12).toString('base64url')}`;

before(async () => {
  database = await createTestDatabase();
  await seedFictitiousCostCenterCopy({ prisma: database.prisma, environment: 'test' }); // QA da C: o cadastro escolhe da cópia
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

async function sessionOf(login) {
  const response = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ login, password }),
  });
  assert.equal(response.status, 204);
  return response.headers.getSetCookie()[0].split(';')[0];
}

test('F37-TC-040 MySQL: os 5 perfis no histórico; itens com o login gravado, mais recente primeiro, sem id técnico', async () => {
  const rh = await sessionOf('rh.ficticio');
  const send = (method, path, body) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: base, cookie: rh },
      body: JSON.stringify(body),
    });
  const created = await send('POST', '/api/colaboradores', {
    ...payrollApiFields(401),
    matricula: 'HIST-0001',
    admissao: '2025-05-02',
    funcao: 'Conferente',
    vinculo: 'CLT',
    unidade: 'Unidade Norte',
    situacao: 'ativo',
  });
  // b1: cada gravação vira pedido. 1.1-A1 (T-11): o RH gera; o DP aprova.
  const dp = [await sessionOf('dp.ficticio')];
  const id = (await approveSent(base, created, dp)).registro;
  await approveSent(base, await send('PUT', `/api/colaboradores/${id}`, { unidade: '', versao: 1 }), dp);

  for (const login of ['admin.ficticio', 'dp.ficticio', 'rh.ficticio']) {
    // RH desde 19/10 (T-15, P-111)
    const response = await fetch(`${base}/api/colaboradores/${id}/historico`, { headers: { cookie: await sessionOf(login) } });
    assert.equal(response.status, 200, login);
    const body = await response.json();
    assert.deepEqual(
      body.itens.map((item) => [item.operacao, item.quem]),
      [
        ['Alteração', 'rh.ficticio'],
        ['Cadastro', 'rh.ficticio'],
      ],
    );
    assert.deepEqual(body.itens[0].mudancas, [{ campo: 'Unidade', antes: 'Unidade Norte', depois: '—' }]);
    assert.equal(body.itens[0].aprovadoPor, 'dp.ficticio'); // b1: quem aprovou, além de quem gerou
    assert.match(body.itens[0].quando, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
    assert.ok(!JSON.stringify(body).includes(id.slice(0, 8))); // nenhum id técnico na resposta
  }

  for (const login of ['gestor.ficticio', 'diretoria.ficticio']) {
    const response = await fetch(`${base}/api/colaboradores/${id}/historico`, { headers: { cookie: await sessionOf(login) } });
    assert.equal(response.status, 403, login);
  }
});

test('F37-TC-041 MySQL: PUT idêntico (ou só com espaços extras) não cria auditoria nem muda a versão', async () => {
  const rh = await sessionOf('rh.ficticio');
  const send = (method, path, body) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: base, cookie: rh },
      body: JSON.stringify(body),
    });
  const values = {
    ...payrollApiFields(402),
    matricula: 'HIST-0002',
    admissao: '2025-05-02',
    funcao: 'Conferente',
    vinculo: 'CLT',
    unidade: 'Unidade Sul',
    situacao: 'ativo',
  };
  const id = (await approveSent(base, await send('POST', '/api/colaboradores', values), [await sessionOf('dp.ficticio')])).registro;
  const count = async () =>
    Number((await database.prisma.$queryRawUnsafe('SELECT COUNT(*) AS n FROM `audit_entries` WHERE `entity_id` = ?', id))[0].n);
  const version = async () =>
    Number((await database.prisma.$queryRawUnsafe('SELECT `version` AS v FROM `collaborators` WHERE `id` = ?', id))[0].v);
  assert.deepEqual([await count(), await version()], [1, 1]);

  for (const body of [
    { ...values, versao: 1 },
    { ...values, funcao: '  Conferente  ', unidade: 'Unidade   Sul ', versao: 1 },
  ]) {
    const response = await send('PUT', `/api/colaboradores/${id}`, body);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).semMudanca, true);
  }

  assert.deepEqual([await count(), await version()], [1, 1]);
});
