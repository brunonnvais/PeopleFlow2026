// Onda 1 — o kit FICTÍCIO do teste da Meire (scripts/gerar-kit-teste-meire.js) funciona do começo ao fim sobre a composição
// REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca Development nem a homologação): DE → PARA (DP envia, RH aprova),
// carga dos colaboradores pelo Departamento (RH envia, DP confere e aprova) e a checagem do eSocial com os XML do kit, que dá
// exatamente as 3 divergências do gabarito e o S-2299 de quem está ativo como pendente de classificação (P-46).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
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
import { seedFictitiousCompanies, seedFictitiousCostCenterCopy } from '../../scripts/lib/fictitious-collaborators.js';

let database;
let server;
let base;
let kit;
const password = `Senha-${randomBytes(12).toString('base64url')}`;

before(async () => {
  kit = mkdtempSync(join(tmpdir(), 'pf-kit-meire-'));
  execFileSync(process.execPath, ['scripts/gerar-kit-teste-meire.js', '--pasta', kit], { stdio: 'ignore' });
  database = await createTestDatabase();
  const context = createPrismaContext(database.prisma);
  await seedFictitiousUsers({
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    password,
    newId: randomUUID,
  });
  await seedFictitiousCostCenterCopy({ prisma: database.prisma, environment: 'test' }); // a cópia fictícia (= o simulador)
  await seedFictitiousCompanies({ prisma: database.prisma, environment: 'test' }); // as empresas do kit (no teste, cadastradas pela tela)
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
  if (kit) rmSync(kit, { recursive: true, force: true });
});

const cookies = new Map();
async function login(user) {
  if (!cookies.has(user)) {
    const response = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login: user, password }),
    });
    cookies.set(user, response.headers.getSetCookie()[0].split(';')[0]);
  }

  return cookies.get(user);
}

const call = async (user, method, path, body) =>
  fetch(`${base}${path}`, {
    method,
    headers: { cookie: await login(user), origin: base, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const upload = async (user, path, file) =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: {
      cookie: await login(user),
      origin: base,
      'content-type': 'application/octet-stream',
      'x-nome-arquivo': encodeURIComponent(file),
    },
    body: readFileSync(join(kit, file)),
  });
const approve = async (user, id) => {
  const { versao } = await (await call(user, 'GET', `/api/aprovacoes/${id}`)).json();
  const response = await call(user, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao: 'aprovar', versao });
  assert.equal(response.status, 200, await response.clone().text());
};

test('KIT-TC-060 MySQL: o kit da Meire passa no fluxo real — DE → PARA, carga de 30 (2 sem correspondência) e a checagem do eSocial com o gabarito', async () => {
  // DE → PARA: o DP envia a planilha, o RH aprova
  const sheet = await upload('dp.ficticio', '/api/cadastros-rh/de-para-centros-custo/planilha?enviar=1', '02-de-para-departamentos.xlsx');
  assert.equal(sheet.status, 202, await sheet.clone().text());
  await approve('rh.ficticio', (await sheet.json()).aprovacao);

  // carga: o RH envia (origem fictícia), o DP confere a amostra e aprova
  const preview = await (await upload('rh.ficticio', '/api/importacoes/colaboradores/previa', '03-colaboradores-ficticios.xlsx')).json();
  const sent = await call('rh.ficticio', 'POST', `/api/importacoes/${preview.id}/enviar`);
  assert.equal(sent.status, 202, await sent.clone().text());
  const review = await (await call('dp.ficticio', 'GET', `/api/importacoes/${preview.id}/conferencia`)).json();
  for (const { linha } of review.linhas) {
    assert.equal((await call('dp.ficticio', 'PUT', `/api/importacoes/${preview.id}/conferencia/${linha}`, { correta: true })).status, 200);
  }

  await approve('dp.ficticio', (await sent.json()).aprovacao);
  const loaded = await database.prisma.$queryRawUnsafe(
    "SELECT COUNT(*) AS n, SUM(`cost_center` IS NULL) AS semCentro FROM `collaborators` WHERE `registration` LIKE 'KIT-%'",
  );
  assert.deepEqual([Number(loaded[0].n), Number(loaded[0].semCentro)], [30, 2]);

  // checagem do eSocial com todos os XML do kit
  const folder = join(kit, '05-esocial-xml');
  const arquivos = readdirSync(folder).map((nome) => ({ nome, conteudo: readFileSync(join(folder, nome)).toString('base64') }));
  const checked = await call('dp.ficticio', 'POST', '/api/esocial/checagens', { arquivos });
  assert.equal(checked.status, 200, await checked.clone().text());
  const body = await checked.json();
  assert.deepEqual([body.totais.arquivos, body.totais.divergencias, body.totais.avisos, body.totais.recusados], [36, 3, 7, 0]);
  const report = await (await call('dp.ficticio', 'GET', `/api/esocial/checagens/${body.id}/relatorio?tamanho=25`)).json();
  const divergences = report.itens
    .filter((item) => item.tipo === 'divergencia')
    .map((item) => item.matricula)
    .sort();
  assert.deepEqual(divergences, ['KIT-004', 'KIT-006', 'KIT-008']);
  assert.ok(report.itens.some((item) => item.matricula === 'KIT-012' && item.tipo === 'aviso')); // S-2299 de quem está ativo (P-46)
});
