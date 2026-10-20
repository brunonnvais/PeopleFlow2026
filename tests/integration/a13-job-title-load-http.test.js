// 1.1-A13 (M-02; P-136) — carga da tabela de funções do Alterdata sobre a composição REAL, Prisma e MySQL 8.4 (banco
// descartável pf_test_*; nunca Development): o RH confere a tabela FICTÍCIA, revisa os níveis marcados e envia UM pedido;
// outro RH aprova; os cargos ficam na tabela genérica com a chave pelo código do Alterdata, sem departamento e com a
// trilha; reenviar não duplica; sem permissão, 403 antes de ler o arquivo.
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
import { FICTITIOUS_FUNCTIONS, functionSamples } from '../../scripts/lib/function-samples.js';

let database;
let server;
let base;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const cookies = new Map();
const SAMPLE = functionSamples().find((item) => item.name === 'funcoes-alterdata-ficticia.xlsx');
const PREVIEW = '/api/cargos/funcoes-alterdata';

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
const upload = async (login, bytes, type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') =>
  fetch(`${base}${PREVIEW}`, {
    method: 'POST',
    headers: { 'content-type': type, 'x-nome-arquivo': 'funcoes.xlsx', origin: base, cookie: await cookieOf(login) },
    body: bytes,
  });
const decide = async (login, id) => {
  const { versao } = await (await call(login, 'GET', `/api/aprovacoes/${id}`)).json();
  return call(login, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao: 'aprovar', versao });
};
const reviewAll = () => Object.fromEntries(FICTITIOUS_FUNCTIONS.filter(([, , , level]) => level === null).map(([code]) => [code, '']));

test('A13-TC-050 MySQL: prévia → revisão dos níveis → UM pedido; outro RH aprova; cargos gravados sem departamento, com a chave pelo código e a trilha; reenviar não duplica', async () => {
  assert.equal((await upload('gestor.ficticio', Buffer.from('lixo'), 'text/plain')).status, 403); // 403 antes de ler o arquivo
  assert.equal((await upload('dp.ficticio', SAMPLE.bytes)).status, 403); // o DP não mantém cargos
  const preview = await upload('rh.ficticio', SAMPLE.bytes);
  assert.equal(preview.status, 200);
  const body = await preview.json();
  assert.deepEqual(body.totais, { linhas: 23, novas: 20, alteradas: 0, iguais: 0, repetidas: 3, erros: 0, revisar: 8 });
  const linhas = body.linhas.map(({ linha, codigo, funcao, cbo }) => ({ linha, codigo, funcao, cbo: cbo ?? '' }));

  // Entrada malformada: JSON exigido; linhas precisa ser lista; níveis fora de objeto não contam como revisão.
  const asText = await fetch(`${base}${PREVIEW}/enviar`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain', origin: base, cookie: await cookieOf('rh.ficticio') },
    body: 'x',
  });
  assert.equal(asText.status, 415);
  assert.equal((await call('rh.ficticio', 'POST', `${PREVIEW}/enviar`, { linhas: 'x' })).status, 400);
  const asArray = await call('rh.ficticio', 'POST', `${PREVIEW}/enviar`, { arquivo: 'f.xlsx', linhas, niveis: ['x'] });
  assert.equal((await asArray.json()).codigo, 'levels-not-reviewed');
  const unreviewed = await call('rh.ficticio', 'POST', `${PREVIEW}/enviar`, { arquivo: 'funcoes.xlsx', linhas, niveis: {} });
  assert.equal(unreviewed.status, 400);
  assert.equal((await unreviewed.json()).codigo, 'levels-not-reviewed');
  const sent = await call('rh.ficticio', 'POST', `${PREVIEW}/enviar`, { arquivo: 'funcoes.xlsx', linhas, niveis: reviewAll() });
  assert.equal(sent.status, 202);
  const { aprovacao } = await sent.json();
  assert.equal(Number((await query("SELECT COUNT(*) AS n FROM `hr_records` WHERE `register` = 'job-titles'"))[0].n), 0);
  assert.equal((await decide('rh.ficticio', aprovacao)).status, 403); // quem gerou não aprova
  assert.equal((await decide('rh2.ficticio', aprovacao)).status, 200);

  const rows = await query(
    "SELECT `name`, `unique_key` AS k, `data` FROM `hr_records` WHERE `register` = 'job-titles' ORDER BY `unique_key`",
  );
  assert.equal(rows.length, 20);
  const analyst = rows.find((row) => row.k === 'alterdata|900104');
  assert.equal(analyst.name, 'ANALISTA DE SISTEMAS');
  assert.deepEqual(
    [analyst.data.department, analyst.data.level, analyst.data.alterdataName, analyst.data.cbo, analyst.data.salary],
    [null, 'Júnior', 'ANALISTA DE SISTEMAS JR', '212405', null],
  );
  const trail = await query("SELECT COUNT(*) AS n FROM `audit_entries` WHERE `entity_type` = 'job-title' AND `operation` = 'create'");
  assert.equal(Number(trail[0].n), 20);
  const list = await (await call('rh.ficticio', 'GET', '/api/cargos?tamanho=25&filtro.departamento=Sem%20departamento')).json();
  assert.equal(list.total, 20);

  const again = await call('rh.ficticio', 'POST', `${PREVIEW}/enviar`, { arquivo: 'funcoes.xlsx', linhas, niveis: reviewAll() });
  assert.equal(again.status, 400);
  assert.equal((await again.json()).codigo, 'nothing-to-change');
});
