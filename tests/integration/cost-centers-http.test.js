// 1.1-A (03; 7.1; R-05) — Centros de custo sobre a composição REAL (composition.js), Prisma e MySQL 8.4 (banco descartável
// pf_test_*; nunca Development): migração, cópia, registro da sincronização, trilha na mesma transação, HTTP com as
// permissões (P-124) e o simulador das Ferramentas de teste. Dados FICTÍCIOS.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { createTestDatabase } from '../helpers/test-database.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from '../../src/server/adapters/prisma/prisma-credential-store.js';
import { createPrismaCostCenterStore } from '../../src/server/adapters/prisma/prisma-cost-center-store.js';
import { composeApp } from '../../src/server/composition.js';
import { createLogger } from '../../src/server/logger.js';
import { seedFictitiousUsers } from '../../scripts/lib/fictitious-users.js';
import { defineCostCenterStoreContracts } from '../contracts/cost-center-store-contracts.js';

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
});

after(async () => {
  await database?.drop();
});

const query = (sql, ...params) => database.prisma.$queryRawUnsafe(sql, ...params);

defineCostCenterStoreContracts('MySQL', async () => {
  await query('DELETE FROM `cost_centers`');
  await query('DELETE FROM `cost_center_sync_runs`');
  return { store: createPrismaCostCenterStore(createPrismaContext(database.prisma)) };
});

test('A-TC-050 MySQL: sincronização do simulador, só ativos na lista, registro do ADMIN, simulador inativa → some da lista; trilha', async () => {
  await query('DELETE FROM `cost_centers`');
  await query('DELETE FROM `cost_center_sync_runs`');
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: (line) => process.env.PF_DEBUG && process.stderr.write(`${line}\n`) }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      costCenterSource: 'simulador',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
    },
  });
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (cookie, method, path, body) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: base, ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const login = async (user) => (await call(null, 'POST', '/api/login', { login: user, password })).headers.getSetCookie()[0].split(';')[0];
  try {
    // A agenda (index.js) faz a primeira: completa.
    const first = await app.locals.costCenterSync.runScheduled();
    assert.deepEqual([first.mode, first.status, first.counts.inserted], ['full', 'ok', 12]);
    assert.equal(Number((await query('SELECT COUNT(*) AS n FROM `cost_centers`'))[0].n), 12);
    assert.equal(
      Number(
        (
          await query(
            "SELECT COUNT(*) AS n FROM `audit_entries` WHERE `entity_type` = 'cost-center' AND `correlation_id` = ?",
            `sincronizacao-${first.id}`,
          )
        )[0].n,
      ),
      12,
    );

    const rh = await login('rh.ficticio');
    const list = await (await call(rh, 'GET', '/api/centros-de-custo')).json();
    assert.deepEqual([list.total, list.podeExportar, list.podeVerSincronizacoes, list.sincronizacaoLigada], [10, true, false, true]); // R-05
    // QA da A (ajuste 1): a data dos dados é a da última concluída; quem não vê o registro não recebe a última tentativa.
    assert.deepEqual([list.atualizadoEm, list.ultimaTentativaFalhou, 'ultimaSincronizacao' in list], [first.finishedAt, false, false]);
    assert.equal((await call(rh, 'GET', '/api/centros-de-custo.csv')).status, 200);
    assert.equal((await call(rh, 'GET', '/api/centros-de-custo/sincronizacoes')).status, 403);
    assert.equal((await call(rh, 'POST', '/api/centros-de-custo/sincronizacoes', { tipo: 'completa' })).status, 403);
    assert.equal((await call(await login('gestor.ficticio'), 'GET', '/api/centros-de-custo')).status, 403);
    assert.equal((await call(null, 'GET', '/api/centros-de-custo')).status, 401);

    const admin = await login('admin.ficticio');
    assert.equal((await call(admin, 'GET', '/api/centros-de-custo.csv')).status, 403); // ADMIN vê, não exporta (P-124)
    const inactivated = await (await call(admin, 'POST', '/api/dev/simulador-centros-de-custo', { acao: 'inativar' })).json();
    assert.match(inactivated.codigo, /^\d{2}\.\d{2}\.\d{2}\.\d{2}$/); // 1.1-B2: formato real do Vértice
    const manual = await call(admin, 'POST', '/api/centros-de-custo/sincronizacoes', { tipo: 'alterados' });
    assert.equal(manual.status, 200);
    const run = await manual.json();
    assert.deepEqual([run.tipo, run.situacao, run.contagens.updated, run.contagens.inactivated], ['alterados', 'ok', 1, 1]);
    assert.equal((await (await call(rh, 'GET', '/api/centros-de-custo')).json()).total, 9);
    const [stored] = await query('SELECT `status` FROM `cost_centers` WHERE `code` = ?', inactivated.codigo);
    assert.equal(stored.status, 'INATIVO'); // guardado, nunca excluído
    const [trail] = await query(
      "SELECT `operation`, JSON_EXTRACT(`before`, '$.status') AS antes, JSON_EXTRACT(`after`, '$.status') AS depois FROM `audit_entries` WHERE `entity_type` = 'cost-center' AND `entity_id` = ? AND `operation` = 'update'",
      inactivated.codigo,
    );
    assert.deepEqual([trail.antes, trail.depois], ['ATIVO', 'INATIVO']);

    // Item fora do contrato e origem fora do ar: registro com a falha; nada muda.
    await call(admin, 'POST', '/api/dev/simulador-centros-de-custo', { acao: 'recusado' });
    const partial = await (await call(admin, 'POST', '/api/centros-de-custo/sincronizacoes', { tipo: 'completa' })).json();
    assert.deepEqual([partial.situacao, partial.contagens.invalid, partial.falhas[0].reason], ['partial', 1, 'Empresa ausente.']);
    await call(admin, 'POST', '/api/dev/simulador-centros-de-custo', { acao: 'fora-do-ar' });
    const failed = await (await call(admin, 'POST', '/api/centros-de-custo/sincronizacoes', { tipo: 'alterados' })).json();
    assert.equal(failed.situacao, 'failed');
    const runs = await (await call(admin, 'GET', '/api/centros-de-custo/sincronizacoes')).json();
    assert.deepEqual(
      [runs.total, runs.podeSincronizar, runs.itens[0].situacao, runs.itens[0].disparo],
      [4, true, 'failed', 'Manual — admin.ficticio'],
    );
    assert.equal((await call(admin, 'POST', '/api/centros-de-custo/sincronizacoes', { tipo: 'tudo' })).status, 400);
    const afterFailure = await (await call(rh, 'GET', '/api/centros-de-custo')).json();
    assert.deepEqual([afterFailure.atualizadoEm, afterFailure.ultimaTentativaFalhou], [partial.fim, true]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('A-TC-051 MySQL fora de dev/teste: sem simulador nas Ferramentas de teste (404); sem origem, "Sincronizar agora" responde 503', async () => {
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'production',
      trustProxy: 'loopback',
      costCenterSource: null,
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
    },
  });
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const login = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login: 'admin.ficticio', password }),
    });
    const admin = login.headers.getSetCookie()[0].split(';')[0];
    const headers = { 'content-type': 'application/json', origin: base, cookie: admin };
    assert.equal((await fetch(`${base}/api/dev/simulador-centros-de-custo`, { headers })).status, 404);
    const run = await fetch(`${base}/api/centros-de-custo/sincronizacoes`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ tipo: 'completa' }),
    });
    assert.equal(run.status, 503);
    assert.equal(await app.locals.costCenterSync.runScheduled(), null);
    const list = await (await fetch(`${base}/api/centros-de-custo`, { headers })).json();
    assert.equal(list.sincronizacaoLigada, false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
