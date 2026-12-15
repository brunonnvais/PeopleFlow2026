// 1.1-A10 (M-06) — DE → PARA de centros de custo sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*;
// nunca Development): planilha do DP vira UM pedido, o RH aprova e cada correspondência grava na tabela genérica com a
// trilha (chave = nome normalizado); a carga de colaboradores sem a coluna "centro de custo" converte o Departamento pelo
// DE → PARA e grava sem centro de custo quando não há correspondência (DP-5). Dados FICTÍCIOS.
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
import { fictitiousCpf } from '../helpers/collaborator-fixtures.js';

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
      costCenterSource: 'simulador',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
    },
  });
  await app.locals.costCenterSync.runScheduled(); // o DE → PARA aponta para um centro de custo ativo da cópia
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
const upload = async (login, path, text, fileName = 'arquivo.csv', type = 'text/csv') =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': type, 'x-nome-arquivo': encodeURIComponent(fileName), origin: base, cookie: await cookieOf(login) },
    body: Buffer.from(text, 'utf8'),
  });
const decide = async (login, id) => {
  const { versao } = await (await call(login, 'GET', `/api/aprovacoes/${id}`)).json();
  return call(login, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao: 'aprovar', versao });
};
const SHEET = '/api/cadastros-rh/de-para-centros-custo/planilha';

test('A10-TC-050 MySQL: planilha do DP → prévia → UM pedido; o RH aprova; gravado com a chave normalizada e a trilha; reenviar não duplica', async () => {
  const csv = 'Departamento;Centro de custo\nArmazenagem;01.02.02.04\nExpedição;01.01.01.02\n';
  assert.equal((await upload('rh.ficticio', SHEET, csv)).status, 403); // o RH não mantém (Q2)
  // Sem permissão: 403 antes de ler o arquivo (lixo, tipo errado ou grande demais não chegam ao leitor).
  assert.equal((await upload('gestor.ficticio', SHEET, 'PKlixo', 'x.xlsx', 'application/octet-stream')).status, 403);
  assert.equal((await upload('gestor.ficticio', SHEET, 'x', 'x.txt', 'text/plain')).status, 403);
  assert.equal((await call('dp.ficticio', 'POST', SHEET, {})).status, 415); // JSON não é planilha
  const preview = await upload('dp.ficticio', SHEET, csv, 'de-para.csv');
  assert.equal(preview.status, 200);
  const body = await preview.json();
  assert.deepEqual(body.totais, { linhas: 2, novas: 2, alteradas: 0, iguais: 0, erros: 0 });
  assert.equal(Number((await query("SELECT COUNT(*) AS n FROM `hr_records` WHERE `register` = 'cost-center-mappings'"))[0].n), 0);

  const sent = await upload('dp.ficticio', `${SHEET}?enviar=1`, csv, 'C:\\pasta\\de-para.csv');
  assert.equal(sent.status, 202);
  const { aprovacao } = await sent.json();
  const pending = await (await call('rh.ficticio', 'GET', `/api/aprovacoes/${aprovacao}`)).json();
  assert.ok(JSON.stringify(pending).includes('Departamento Expedição'));
  assert.equal((await decide('dp.ficticio', aprovacao)).status, 403); // quem gerou não aprova
  assert.equal((await decide('rh.ficticio', aprovacao)).status, 200);
  const rows = await query(
    "SELECT `name`, `unique_key` AS k, `active` FROM `hr_records` WHERE `register` = 'cost-center-mappings' ORDER BY `name`",
  );
  assert.deepEqual(
    rows.map((row) => [row.name, row.k, Boolean(row.active)]),
    [
      ['Armazenagem', 'ARMAZENAGEM', true],
      ['Expedição', 'EXPEDICAO', true],
    ],
  );
  const trail = await query("SELECT COUNT(*) AS n FROM `audit_entries` WHERE `entity_type` = 'hr-record' AND `operation` = 'create'");
  assert.equal(Number(trail[0].n), 2);
  const again = await upload('dp.ficticio', `${SHEET}?enviar=1`, csv.replace('Expedição', ' EXPEDICAO '));
  assert.equal(again.status, 400);
  assert.equal((await again.json()).codigo, 'nothing-to-change');
});

test('A10-TC-051 MySQL: carga de colaboradores sem a coluna "centro de custo": convertido pelo DE → PARA; sem correspondência, gravado sem centro de custo', async () => {
  const header = 'cpf;empresa;matrícula;nome;admissão;função;departamento;turno';
  const row = (n, department) => `${fictitiousCpf(73_000 + n)};FIC-01;FIC-DP-${n};Pessoa ${n};01/04/2024;Conferente;${department};1º turno`;
  const preview = await (
    await upload(
      'rh.ficticio',
      '/api/importacoes/colaboradores/previa',
      [header, row(1, 'ARMAZÉNAGEM'), row(2, 'Setor Sem Par')].join('\n'),
    )
  ).json();
  assert.deepEqual(
    preview.previa.map((line) => [line.centroCusto, line.centroCustoPeloDePara]),
    [
      ['01.02.02.04', true],
      [null, false],
    ],
  );
  const sent = await call('rh.ficticio', 'POST', `/api/importacoes/${preview.id}/enviar`);
  assert.equal(sent.status, 202);
  const { aprovacao } = await sent.json();
  const review = await (await call('dp.ficticio', 'GET', `/api/importacoes/${preview.id}/conferencia`)).json();
  for (const { linha } of review.linhas) {
    assert.equal((await call('dp.ficticio', 'PUT', `/api/importacoes/${preview.id}/conferencia/${linha}`, { correta: true })).status, 200);
  }

  assert.equal((await decide('dp.ficticio', aprovacao)).status, 200);
  const saved = await query(
    "SELECT `registration`, `cost_center` AS cc, `department` FROM `collaborators` WHERE `registration` LIKE 'FIC-DP-%' ORDER BY `registration`",
  );
  assert.deepEqual(
    saved.map((person) => [person.registration, person.cc, person.department]),
    [
      ['FIC-DP-1', '01.02.02.04', 'ARMAZÉNAGEM'],
      ['FIC-DP-2', null, 'Setor Sem Par'],
    ],
  );
  // A pendência "Sem centro de custo" aparece para o RH (A9, R-b).
  const pendencias = await (await call('rh.ficticio', 'GET', '/api/pendencias?tamanho=25')).json();
  assert.ok(pendencias.itens.some((item) => JSON.stringify(item).includes('FIC-DP-2') && /centro de custo/i.test(JSON.stringify(item))));
  // QA da A10 (1º commit da A13): "Desde" = a data da gravação pela carga (fuso de Brasília), pela trilha.
  const pending = pendencias.itens.find((item) => JSON.stringify(item).includes('FIC-DP-2'));
  assert.equal(pending.desde, new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()));
});

test('CC-TC-050 MySQL (1.1-carga-cc): depois do DE → PARA aprovado, a mesma folha preenche só o centro de custo VAZIO, num pedido; o já preenchido não muda', async () => {
  // a correspondência que faltava no A10-TC-051 ("Setor Sem Par"), pela planilha do DP e aprovada pelo RH
  const sheet = 'Departamento;Centro de custo\nSetor Sem Par;01.01.01.02\nArmazenagem;01.01.01.02\n';
  const mapping = await (await upload('dp.ficticio', `${SHEET}?enviar=1`, sheet, 'de-para-2.csv')).json();
  assert.equal((await decide('rh.ficticio', mapping.aprovacao)).status, 200);

  const header = 'cpf;empresa;matrícula;nome;admissão;função;departamento;turno';
  const row = (n, department) => `${fictitiousCpf(73_000 + n)};FIC-01;FIC-DP-${n};Pessoa ${n};01/04/2024;Conferente;${department};1º turno`;
  const preview = await (
    await upload(
      'rh.ficticio',
      '/api/importacoes/colaboradores/previa',
      [header, row(1, 'ARMAZÉNAGEM'), row(2, 'Setor Sem Par')].join('\n'),
    )
  ).json();
  assert.equal(preview.totais.centroCustoAPreencher, 1);
  assert.equal(preview.totais.salarioAPreencher, undefined);
  assert.deepEqual(
    preview.previa.map((line) => line.situacaoNaImportacao),
    ['ja-cadastrada', 'centro-de-custo-a-preencher'], // FIC-DP-1 já tem centro de custo: nunca é substituído
  );
  const sent = await call('rh.ficticio', 'POST', `/api/importacoes/${preview.id}/enviar`);
  assert.equal(sent.status, 202);
  const { aprovacao } = await sent.json();
  const pending = await (await call('dp.ficticio', 'GET', `/api/aprovacoes/${aprovacao}`)).json();
  assert.ok(JSON.stringify(pending).includes('Centro de custo preenchido pelo DE → PARA (já cadastrados)'));
  const review = await (await call('dp.ficticio', 'GET', `/api/importacoes/${preview.id}/conferencia`)).json();
  for (const { linha } of review.linhas) {
    assert.equal((await call('dp.ficticio', 'PUT', `/api/importacoes/${preview.id}/conferencia/${linha}`, { correta: true })).status, 200);
  }
  assert.equal((await decide('dp.ficticio', aprovacao)).status, 200);

  const saved = await query(
    "SELECT `registration`, `cost_center` AS cc FROM `collaborators` WHERE `registration` LIKE 'FIC-DP-%' ORDER BY `registration`",
  );
  assert.deepEqual(
    saved.map((person) => [person.registration, person.cc]),
    [
      ['FIC-DP-1', '01.02.02.04'], // continua o de antes, mesmo com o DE → PARA apontando para outro código
      ['FIC-DP-2', '01.01.01.02'],
    ],
  );
  const pendencias = await (await call('rh.ficticio', 'GET', '/api/pendencias?tamanho=25')).json();
  assert.ok(!pendencias.itens.some((item) => JSON.stringify(item).includes('FIC-DP-2'))); // a pendência some
});

test('CC-TC-051 MySQL (1.2.9): reenviar a folha de 494 linhas já gravada (cadastros sem centro de custo, DE → PARA aprovado) gera a prévia, sem "Out of sort memory"', async () => {
  // Mesmo formato do arquivo da carga de 28/10 (10 colunas, sem "centro de custo" e sem salário), com dado FICTÍCIO.
  const { buildXlsx } = await import('../helpers/xlsx-fixtures.js');
  const header = ['cpf', 'empresa', 'matrícula', 'nome', 'admissão', 'função', 'vínculo', 'departamento', 'turno', 'unidade'];
  const departments = Array.from({ length: 40 }, (_, n) => `SETOR FICTICIO DE OPERACOES ${String(n + 1).padStart(2, '0')}`);
  const rows = Array.from({ length: 494 }, (_, n) => [
    fictitiousCpf(74_000 + n),
    'FIC-01',
    `FIC-OR-${String(n + 1).padStart(4, '0')}`,
    `PESSOA FICTICIA DA CARGA NUMERO ${n + 1}`,
    '01/04/2024',
    'AUXILIAR FICTICIO DE OPERACOES',
    'CLT',
    departments[n % departments.length],
    '1º TURNO 06:00 AS 14:20',
    'UNIDADE FICTICIA',
  ]);
  const xlsx = buildXlsx([header, ...rows]);
  const preview = async () => {
    const response = await fetch(`${base}/api/importacoes/colaboradores/previa`, {
      method: 'POST',
      headers: {
        'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'x-nome-arquivo': encodeURIComponent('carga-ficticia.xlsx'),
        origin: base,
        cookie: await cookieOf('rh.ficticio'),
      },
      body: xlsx,
    });
    assert.equal(
      response.status,
      200,
      await response
        .clone()
        .text()
        .then((text) => text.slice(0, 200)),
    );
    return response.json();
  };
  const approveLoad = async (id) => {
    const sent = await call('rh.ficticio', 'POST', `/api/importacoes/${id}/enviar`);
    assert.equal(sent.status, 202);
    const { aprovacao } = await sent.json();
    const review = await (await call('dp.ficticio', 'GET', `/api/importacoes/${id}/conferencia`)).json();
    for (const { linha } of review.linhas) {
      assert.equal((await call('dp.ficticio', 'PUT', `/api/importacoes/${id}/conferencia/${linha}`, { correta: true })).status, 200);
    }
    assert.equal((await decide('dp.ficticio', aprovacao)).status, 200);
  };

  // 1) A carga de 28/10: nenhum departamento no DE → PARA, todos gravados sem centro de custo.
  const first = await preview();
  assert.equal(first.totais.novas, 494);
  await approveLoad(first.id);
  const blank = "SELECT COUNT(*) AS n FROM `collaborators` WHERE `registration` LIKE 'FIC-OR-%' AND `cost_center` IS NULL";
  assert.equal(Number((await query(blank))[0].n), 494);

  // 2) O DE → PARA aprovado (dp.ficticio envia, rh.ficticio aprova).
  const sheet = ['Departamento;Centro de custo', ...departments.map((name) => `${name};01.01.01.02`)].join('\n');
  const mapping = await (await upload('dp.ficticio', `${SHEET}?enviar=1`, sheet, 'de-para-organograma.csv')).json();
  assert.equal((await decide('rh.ficticio', mapping.aprovacao)).status, 200);

  // 3) O mesmo arquivo de novo: antes da correção, 500 (MySQL 1038) ao procurar a carga já gravada com a mesma impressão.
  const again = await preview();
  assert.equal(again.totais.centroCustoAPreencher, 494);
  assert.equal(again.totais.erros ?? 0, 0);
  await approveLoad(again.id);
  assert.equal(Number((await query(blank))[0].n), 0);
});
