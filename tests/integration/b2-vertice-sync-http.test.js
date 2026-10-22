// 1.1-B2 (D26 respondida, 22/10) — Sincronização com a API do Vértice sobre a composição REAL, Prisma e MySQL 8.4 (banco
// descartável pf_test_*; nunca Development), contra um Vértice FICTÍCIO (servidor HTTP local): lista completa com inativo e
// centro sem data de alteração (gravado com a data vazia — migração 20261023090000), incremental com "alteradoDesde" local,
// token pedido uma vez, code ≠ 200 registrado como falha sem mudar nada. Dados e credenciais fictícios.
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

let database;
let vertice;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const verticePassword = `Senha-${randomBytes(9).toString('base64url')}`;
const logLines = [];
const state = { data: [], calls: [], failNext: false, tokens: 0 };

const centerItem = (codigo, extra = {}) => {
  const [empresa, filial, local, atividade] = codigo.split('.');
  return {
    codigo,
    empresaCodigo: empresa,
    empresaNome: 'Empresa Fictícia',
    filialCodigo: filial,
    filialNome: 'Filial Fictícia',
    filialCnpj: '00000001000100',
    localCodigo: local,
    localNome: `Local Fictício ${local}`,
    atividadeCodigo: atividade,
    atividadeNome: `Atividade Fictícia ${atividade}`,
    situacao: 'ativo',
    ultimaAlteracao: '2026-10-20T08:00:00',
    ...extra,
  };
};

before(async () => {
  database = await createTestDatabase();
  const context = createPrismaContext(database.prisma);
  await seedFictitiousUsers({
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    password,
    newId: randomUUID,
  });
  vertice = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    state.calls.push(request.url);
    const reply = (status, json) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(json));
    if (request.url === '/api/generate-token') {
      const credentials = JSON.parse(body || '{}');
      if (credentials.password !== verticePassword) return reply(401, {});
      state.tokens += 1;
      return reply(200, { token: `token-ficticio-${state.tokens}` });
    }

    if (state.failNext) {
      state.failNext = false;
      return reply(200, { code: 503, message: 'Vértice em manutenção (fictício)', data: null });
    }

    const since = new URL(request.url, 'http://x').searchParams.get('alteradoDesde');
    const data = since ? state.data.filter((item) => item.ultimaAlteracao && item.ultimaAlteracao >= since) : state.data;
    return reply(200, { code: 200, message: 'ok', data });
  });
  await new Promise((resolve) => vertice.listen(0, '127.0.0.1', resolve));
});

after(async () => {
  await new Promise((resolve) => (vertice ? vertice.close(resolve) : resolve()));
  await database?.drop();
});

const query = (sql, ...params) => database.prisma.$queryRawUnsafe(sql, ...params);

test('B2-TC-050 MySQL: completa (inativo e centro sem data), incremental com "alteradoDesde" local, code ≠ 200 = falha sem mudar nada; token nunca no log', async () => {
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: (line) => logLines.push(line) }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      costCenterSource: 'vertice',
      vertice: { baseUrl: `http://127.0.0.1:${vertice.address().port}`, user: 'leitura.ficticia', password: verticePassword, caFile: null },
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
    },
  });
  const sync = app.locals.costCenterSync;
  state.data = [
    centerItem('01.01.01.01'),
    centerItem('01.01.01.02', { situacao: 'inativo', ultimaAlteracao: '2026-10-20T09:00:00' }),
    centerItem('01.02.03.04', { ultimaAlteracao: null }), // sem data: só na lista completa
  ];
  const full = await sync.runManual({ mode: 'full', actorUserId: null, actorLogin: 'admin.ficticio' });
  assert.deepEqual([full.status, full.counts.inserted, full.counts.invalid], ['ok', 3, 0]);
  const rows = await query('SELECT `code`, `status`, `source_updated_at` AS updatedAt FROM `cost_centers` ORDER BY `code`');
  assert.deepEqual(
    rows.map((row) => [row.code, row.status, row.updatedAt ? new Date(row.updatedAt).toISOString() : null]),
    [
      ['01.01.01.01', 'ATIVO', '2026-10-20T11:00:00.000Z'], // 08:00 em São Paulo = 11:00 UTC
      ['01.01.01.02', 'INATIVO', '2026-10-20T12:00:00.000Z'],
      ['01.02.03.04', 'ATIVO', null],
    ],
  );

  // incremental: pede desde a maior data guardada, no horário local (09:00), e recebe só o que mudou
  state.data.push(centerItem('01.01.02.05', { ultimaAlteracao: '2026-10-21T14:15:00' }));
  const incremental = await sync.runManual({ mode: 'incremental', actorUserId: null, actorLogin: 'admin.ficticio' });
  assert.deepEqual([incremental.status, incremental.counts.inserted], ['ok', 1]);
  assert.ok(state.calls.includes('/api/cost-centers/leitura?alteradoDesde=2026-10-20T09%3A00%3A00'));
  assert.equal(state.calls.filter((url) => url === '/api/generate-token').length, 1); // o token foi reaproveitado

  // Vértice com code ≠ 200: a execução fica registrada como falha e nada muda
  state.failNext = true;
  const failed = await sync.runManual({ mode: 'full', actorUserId: null, actorLogin: 'admin.ficticio' });
  assert.equal(failed.status, 'failed');
  assert.equal(Number((await query('SELECT COUNT(*) AS n FROM `cost_centers`'))[0].n), 4);
  // a mensagem da origem fica no registro da execução (o que o ADMIN vê em "Sincronizações")
  const [run] = await query('SELECT `message` AS errors FROM `cost_center_sync_runs` WHERE `id` = ?', failed.id);
  assert.match(run.errors, /code 503/);

  const everything = logLines.join('\n') + run.errors;
  assert.ok(
    !everything.includes('token-ficticio') && !everything.includes(verticePassword),
    'nem o token nem a senha no log ou no registro',
  );
});
