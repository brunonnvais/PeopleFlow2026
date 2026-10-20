// b7 — Mínimo de LGPD sobre a composição REAL (composition.js), Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca
// Development): registro confirmado pela fila e guardado no banco; trilha de acesso ao CPF sem máscara; limpeza por retenção
// (SQL próprio) que apaga só as linhas lidas e não toca carga em conferência. Dados FICTÍCIOS.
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
  await seedFictitiousCollaborators({ prisma: database.prisma, environment: 'test', rhUserId: rh.id, dpUserId: dp.id, count: 5 });
});

after(async () => {
  await database?.drop();
});

async function withApp(run) {
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
    },
  });
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const cookies = new Map();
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
  try {
    await run({ call, app });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const query = async (sql, ...params) => database.prisma.$queryRawUnsafe(sql, ...params);

test('B7-TC-050 MySQL: base legal pedida pelo ADMIN e confirmada pela DIRETORIA fica no banco, com a trilha da alteração', async () => {
  await withApp(async ({ call }) => {
    const sent = await call('admin.ficticio', 'PUT', '/api/lgpd/tratamentos/collaborators', { basesLegais: ['art7-II'], versao: 0 });
    assert.equal(sent.status, 202);
    const { aprovacao } = await sent.json();
    const { versao } = await (await call('diretoria.ficticio', 'GET', `/api/aprovacoes/${aprovacao}`)).json();
    assert.equal(
      (await call('diretoria.ficticio', 'POST', `/api/aprovacoes/${aprovacao}/decisao`, { decisao: 'aprovar', versao })).status,
      200,
    );
    const [stored] = await query("SELECT `value`, `version` FROM `parameter_values` WHERE `key` = 'lgpd.treatment.collaborators'");
    assert.deepEqual([stored.value.legalBases, stored.value.confirmedBy, stored.version], [['art7-II'], 'diretoria.ficticio', 1]);
    const [trail] = await query("SELECT `context` FROM `audit_entries` WHERE `entity_type` = 'lgpd-record'");
    assert.deepEqual([trail.context.actorLogin, trail.context.approvedBy], ['admin.ficticio', 'diretoria.ficticio']);
  });
});

test('B7-TC-051 MySQL: ver o CPF sem máscara grava a trilha (sem o CPF); a lista da DIRETORIA mostra quem e onde', async () => {
  await withApp(async ({ call }) => {
    const list = await (await call('dp.ficticio', 'GET', '/api/colaboradores?tamanho=5')).json();
    await call('dp.ficticio', 'GET', `/api/colaboradores/${list.itens[0].id}`);
    const rows = await query("SELECT `operation`, `after`, `context` FROM `audit_entries` WHERE `entity_type` = 'restricted-access'");
    assert.equal(rows.length, 2);
    assert.ok(rows.every((row) => row.operation === 'view' && row.context.actorLogin === 'dp.ficticio' && row.after.data === 'cpf'));
    assert.ok(!JSON.stringify(rows).match(/\d{3}\.\d{3}\.\d{3}-\d{2}/));
    const accesses = await (await call('diretoria.ficticio', 'GET', '/api/lgpd/acessos')).json();
    assert.deepEqual(accesses.itens.map((item) => item.tela).sort(), ['Detalhe do colaborador', 'Lista de colaboradores']);
  });
});

test('B7-TC-052 MySQL: retenção apaga só os relatórios antigos do eSocial (fica o resumo); cargas de colaboradores para sempre (T-10); recente e em conferência intactos', async () => {
  await withApp(async ({ app }) => {
    const insert = async (id, daysAgo, status, layout = 'esocial-checagem') =>
      database.prisma.importExecution.create({
        data: {
          id,
          layout,
          fileName: `${id}.xlsx`,
          origin: 'synthetic',
          fingerprint: 'a'.repeat(64),
          createdBy: 'u-dp',
          createdAt: new Date(Date.now() - daysAgo * 86_400_000),
          status,
          rows: [{ line: 2, status: 'new', data: { name: 'Pessoa Fictícia' }, key: 'k', errors: [] }],
          totals: { lines: 1, toCreate: 1, unchanged: 0, invalid: 0, blankLines: 0 },
        },
      });
    await insert(randomUUID(), 200, 'previewed'); // além dos 180 dias (padrão desde a 1.1-A8)
    const keepLoad = randomUUID(); // T-10 (Tadeu, 19/10): carga de colaboradores, aprovada, nunca é apagada
    await insert(keepLoad, 400, 'committed', 'colaboradores-cadastro-minimo');
    const keepRejected = randomUUID();
    await insert(keepRejected, 400, 'rejected', 'colaboradores-cadastro-minimo');
    const keepReview = randomUUID();
    await insert(keepReview, 200, 'in-review');
    const keepRecent = randomUUID();
    await insert(keepRecent, 10, 'previewed');

    const result = await app.locals.retentionJob.run();
    assert.deepEqual([result.days, result.purged], [180, 1]);
    const rows = await query(
      'SELECT `id`, JSON_LENGTH(`rows`) AS n, JSON_EXTRACT(`totals`, "$.purgedAt") AS purgedAt, JSON_EXTRACT(`totals`, "$.lines") AS totalLines FROM `import_executions`',
    );
    const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
    const purged = rows.find((row) => Number(row.n) === 0);
    assert.ok(purged.purgedAt);
    assert.equal(Number(purged.totalLines), 1); // o resumo fica
    assert.equal(Number(byId[keepReview].n), 1);
    assert.equal(Number(byId[keepLoad].n), 1);
    assert.equal(Number(byId[keepRejected].n), 1);
    assert.equal(Number(byId[keepRecent].n), 1);
    const [trail] = await query("SELECT `operation`, `after` FROM `audit_entries` WHERE `entity_type` = 'lgpd-retention'");
    assert.deepEqual([trail.operation, trail.after.purged], ['purge', 1]);
  });
});
