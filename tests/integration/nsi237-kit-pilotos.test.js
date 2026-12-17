// NSI-237 — O kit FICTÍCIO dos pilotos da Onda 2 (scripts/gerar-kit-pilotos-onda2.js) passa pelas MESMAS prévias que a carga
// pelas telas vai usar, sobre a composição real e MySQL 8.4 (banco descartável pf_test_*; nunca Development): a planilha de
// colaboradores (origem "Dados fictícios"), a planilha de saldos de férias e os dois AEJ (o bom e o com erro). Só prévia:
// nada é gravado. Dados 100% FICTÍCIOS.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { createTestDatabase } from '../helpers/test-database.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from '../../src/server/adapters/prisma/prisma-credential-store.js';
import { composeApp } from '../../src/server/composition.js';
import { createLogger } from '../../src/server/logger.js';
import { seedFictitiousUsers } from '../../scripts/lib/fictitious-users.js';
import { seedFictitiousCompanies } from '../../scripts/lib/fictitious-collaborators.js';
import { PILOT_PEOPLE, pilotPeople, writePilotKit } from '../../scripts/gerar-kit-pilotos-onda2.js';
import { createClient, runStage } from '../../scripts/carga-pilotos-onda2.js';

let database;
let server;
let base;
let folder;
const password = `Senha-${randomBytes(12).toString('base64url')}`;

before(async () => {
  folder = mkdtempSync(join(tmpdir(), 'pf-kit-pilotos-'));
  writePilotKit(folder, '2026-12');
  database = await createTestDatabase();
  const context = createPrismaContext(database.prisma);
  await seedFictitiousUsers({
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    password,
    newId: randomUUID,
  });
  await seedFictitiousCompanies({ prisma: database.prisma, environment: 'test' });
  const profiles = Object.fromEntries((await database.prisma.profile.findMany()).map((profile) => [profile.code, profile.id]));
  for (const [module, action] of [
    ['imports', 'create'],
    ['time-punches', 'create'],
    ['vacation-balances', 'view'],
    ['vacation-balances', 'create'],
    ['absences', 'create'],
  ]) {
    await database.prisma.grant.createMany({ data: [{ profileId: profiles.RH, module, action }], skipDuplicates: true });
  }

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
  if (folder) rmSync(folder, { recursive: true, force: true }); // só a pasta temporária criada por este teste
});

let cookie;
async function login() {
  if (!cookie) {
    const response = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login: 'rh.ficticio', password }),
    });
    cookie = response.headers.getSetCookie()[0].split(';')[0];
  }

  return cookie;
}

const upload = async (path, type, bytes, extra = {}) =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: { cookie: await login(), 'content-type': type, origin: base, ...extra },
    body: bytes,
  });
const file = (name) => readFileSync(join(folder, name));

test('KIT-TC-001 o kit tem só dados fictícios: 40 pessoas na faixa própria dos pilotos, F-0001 a F-0040, FIC-01 e FIC-02', () => {
  assert.deepEqual(readdirSync(folder).sort(), [
    '00-LEIA-ME.txt',
    '01-empresas-do-grupo-ficticias.xlsx',
    '02-de-para-departamentos.xlsx',
    '03-colaboradores-ficticios.xlsx',
    '04-saldos-ferias-ficticios.csv',
    '05-aej-ficticio.txt',
    '06-aej-com-erro.txt',
    '07-anexo-exemplo-ficticio.pdf',
    '08-anexo-grande-ficticio.pdf',
    '09-documento-ficticio.docx',
  ]);
  assert.ok(file('08-anexo-grande-ficticio.pdf').length > 10 * 1024 * 1024);
  assert.ok(file('07-anexo-exemplo-ficticio.pdf').subarray(0, 5).toString('latin1') === '%PDF-');
  const people = pilotPeople();
  assert.equal(people.length, PILOT_PEOPLE);
  assert.ok(people.every((person) => person.cpf.startsWith('00007') && /^Pessoa Fictícia \d{3}$/.test(person.name)));
  assert.deepEqual([people[0].registration, people.at(-1).registration], ['F-0001', 'F-0040']);
  assert.equal(new Set(people.map((person) => person.cpf)).size, PILOT_PEOPLE);
});

test('KIT-TC-002 prévias reais: colaboradores sem erro; saldos com as colunas certas; AEJ lido (faltas, atraso e ímpar de propósito); AEJ com erro recusado', async () => {
  const people = await upload(
    '/api/importacoes/colaboradores/previa',
    'application/octet-stream',
    file('03-colaboradores-ficticios.xlsx'),
    {
      'x-origem': 'ficticio',
      'x-nome-arquivo': '03-colaboradores-ficticios.xlsx',
    },
  );
  assert.equal(people.status, 200, await people.clone().text());
  const summary = await people.json();
  assert.deepEqual([summary.totais.linhas, summary.totais.novas, summary.totais.comErro], [PILOT_PEOPLE, PILOT_PEOPLE, 0]);

  // sem os colaboradores carregados, os CPFs não são encontrados — mas as colunas e os valores são lidos
  const balances = await upload('/api/saldos-ferias/planilha', 'text/csv', file('04-saldos-ferias-ficticios.csv'));
  assert.equal(balances.status, 200, await balances.clone().text());
  assert.equal((await balances.json()).totais.linhas, PILOT_PEOPLE - 1); // F-0010 fica sem saldo

  const aej = await upload('/api/ponto/arquivos?origem=ficticio', 'text/plain', file('05-aej-ficticio.txt'));
  assert.equal(aej.status, 200, await aej.clone().text());
  const read = await aej.json();
  assert.equal(read.tipo, 'AEJ');
  assert.deepEqual(read.erros, []);
  assert.equal(read.empresa, 'FIC-01');
  assert.ok(read.totais.punches > 0);

  const broken = await (await upload('/api/ponto/arquivos?origem=ficticio', 'text/plain', file('06-aej-com-erro.txt'))).json();
  assert.equal(broken.ok, false);
  assert.ok(broken.erros.length > 0);
});

test('KIT-TC-003 anexos do roteiro da Ivonilda: o PDF de exemplo é aceito; o de mais de 10 MB e o .docx são recusados', async () => {
  assert.equal((await upload('/api/ausencias/anexos', 'application/pdf', file('07-anexo-exemplo-ficticio.pdf'))).status, 201);
  assert.equal((await upload('/api/ausencias/anexos', 'application/pdf', file('08-anexo-grande-ficticio.pdf'))).status, 413);
  const docx = await upload('/api/ausencias/anexos', 'application/octet-stream', file('09-documento-ficticio.docx'));
  assert.ok([400, 415].includes(docx.status), String(docx.status)); // o conteúdo não é PDF, JPG nem PNG
});

test('CARGA-HTTP-TC-001 carga pela API (scripts/carga-pilotos-onda2.js): sem --enviar só prévia; com --enviar vira pedido na Central; saldos e pedidos antes dos colaboradores param sem enviar', async () => {
  const client = createClient(base);
  await client.login('rh.ficticio', password);
  const pending = async () =>
    Number((await database.prisma.$queryRawUnsafe("SELECT COUNT(*) AS n FROM `approval_requests` WHERE `status` = 'pending'"))[0].n);
  const before = await pending();

  const people = await runStage({ client, stage: 'colaboradores', month: '2026-12', kitFolder: folder });
  assert.match(people[0], new RegExp(`colaboradores: ${PILOT_PEOPLE} linhas, ${PILOT_PEOPLE} novas, 0 com erro`));
  assert.match(people.at(-1), /Nada foi gravado/);
  await assert.rejects(runStage({ client, stage: 'saldos', month: '2026-12', kitFolder: folder }), /nada é enviado/);
  await assert.rejects(
    runStage({ client, stage: 'pedidos-meire', month: '2026-12', kitFolder: folder }),
    /"Pessoa Fictícia 001" não está entre os colaboradores/,
  );
  const read = await runStage({ client, stage: 'ponto', month: '2026-12', kitFolder: folder });
  assert.match(read.join('\n'), /AEJ com erro: recusado, como esperado/);
  assert.equal(await pending(), before, 'só prévia: nada vai para a Central');

  const sent = await runStage({ client, stage: 'ponto', month: '2026-12', kitFolder: folder, send: true });
  assert.match(sent.at(-1), /AEJ: enviado para aprovação \(pedido .+\)\. Outra pessoa aprova na Central\./);
  assert.equal(await pending(), before + 1);
});
