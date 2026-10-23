// 1.1-A9 (P-118, T-08) — Pendências sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca
// Development): um centro de custo da cópia vira INATIVO (como a sincronização com o Vértice faria) e os colaboradores dele
// aparecem na aba "Pendências" do RH; o DP não vê. Colaboradores FICTÍCIOS do seed.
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
let server;
let base;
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
  await seedFictitiousCollaborators({ prisma: database.prisma, environment: 'test', rhUserId: rh.id, dpUserId: dp.id, count: 10 });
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

const call = (cookie, path) => fetch(`${base}${path}`, { headers: cookie ? { cookie } : {} });
const login = async (user) =>
  (
    await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login: user, password }),
    })
  ).headers
    .getSetCookie()[0]
    .split(';')[0];

test('A9-TC-050 MySQL: centro de custo inativado na cópia → pendência dos colaboradores (não desligados) dele para o RH; o DP não vê', async () => {
  const rh = await login('rh.ficticio');
  const empty = await (await call(rh, '/api/pendencias')).json();
  assert.equal(empty.total, 0);

  // O centro de custo dos colaboradores fictícios, na cópia, como a sincronização o deixaria depois de inativado no Vértice.
  const [{ costCenter }] = await database.prisma.$queryRawUnsafe(
    "SELECT `cost_center` AS costCenter FROM `collaborators` WHERE `status` <> 'terminated' AND `cost_center` IS NOT NULL LIMIT 1",
  );
  const now = new Date();
  await database.prisma.costCenter.upsert({
    where: { code: costCenter },
    update: { status: 'INATIVO', sourceUpdatedAt: now, syncedAt: now },
    create: {
      code: costCenter,
      companyCode: '01',
      companyName: 'Empresa Fictícia',
      branchCode: '001',
      branchName: 'Filial Fictícia',
      branchCnpj: '00000000000000',
      locationCode: '001',
      locationName: 'Local Fictício',
      activityCode: '001',
      activityName: 'Atividade Fictícia',
      status: 'INATIVO',
      sourceUpdatedAt: now,
      syncedAt: now,
    },
  });
  const [{ n }] = await database.prisma.$queryRawUnsafe(
    "SELECT COUNT(*) AS n FROM `collaborators` WHERE `status` <> 'terminated' AND `cost_center` = ?",
    costCenter,
  );

  const listResponse = await call(rh, '/api/pendencias?filtro.tipo=cost-center-inactive&tamanho=25');
  const list = await listResponse.json();
  assert.equal(listResponse.status, 200, JSON.stringify(list));
  assert.equal(list.total, Number(n));
  assert.ok(list.itens.every((item) => item.centrocusto === costCenter && item.colaboradorId));
  assert.ok(!JSON.stringify(list).match(/\d{3}\.\d{3}\.\d{3}-\d{2}/), 'sem CPF');
  const csv = await call(rh, '/api/pendencias/exportar.csv');
  assert.equal(csv.status, 200);

  const dp = await login('dp.ficticio');
  assert.equal((await call(dp, '/api/pendencias')).status, 403);
  assert.equal((await call(null, '/api/pendencias')).status, 401);
});

test('B2-TC-060 MySQL (QA da B2, Bruno 22/10): centro de custo fora da cópia do Vértice — código que não existe na cópia ou ausente na conciliação → pendência com o texto; corrigido, some sozinho', async () => {
  const rh = await login('rh.ficticio');
  const outside = (list) => list.itens.filter((item) => item.tipo === 'cost-center-outside');
  // um colaborador fictício com um código que não está na cópia (como quem não casou no DE → PARA)
  const [person] = await database.prisma.$queryRawUnsafe(
    "SELECT `id`, `cost_center` AS costCenter FROM `collaborators` WHERE `status` = 'active' AND `cost_center` IS NOT NULL LIMIT 1",
  );
  await database.prisma.$executeRawUnsafe("UPDATE `collaborators` SET `cost_center` = 'FIC.99.999' WHERE `id` = ?", person.id);
  let list = await (await call(rh, '/api/pendencias?filtro.tipo=cost-center-outside&filtro.centrocusto=FIC.99.999&tamanho=25')).json();
  const mine = outside(list).find((item) => item.colaboradorId === person.id);
  assert.deepEqual(
    [mine.centrocusto, mine.oquefazer],
    ['FIC.99.999', 'Centro de custo não existe mais no Vértice: troque o centro de custo do colaborador.'],
  );
  const tipo = list.colunas.find((column) => column.chave === 'tipo');
  assert.ok(
    tipo.opcoes.some((option) => option.valor === 'cost-center-outside' && option.rotulo === 'Centro de custo fora da cópia do Vértice'),
  );

  // corrigido (de volta a um centro de custo ativo da cópia): some sozinho
  await database.prisma.$executeRawUnsafe('UPDATE `collaborators` SET `cost_center` = ? WHERE `id` = ?', person.costCenter, person.id);
  list = await (await call(rh, '/api/pendencias?filtro.tipo=cost-center-outside&filtro.centrocusto=FIC.99.999&tamanho=25')).json();
  assert.ok(!outside(list).some((item) => item.colaboradorId === person.id));

  // centro de custo que sumiu do Vértice (ausente na conciliação diária, ainda ATIVO na cópia): os colaboradores dele aparecem
  const [{ code }] = await database.prisma.$queryRawUnsafe(
    "SELECT cc.`code` FROM `cost_centers` cc JOIN `collaborators` c ON c.`cost_center` = cc.`code` WHERE cc.`status` = 'ATIVO' AND c.`status` <> 'terminated' GROUP BY cc.`code` LIMIT 1",
  );
  await database.prisma.$executeRawUnsafe('UPDATE `cost_centers` SET `absent_from_source` = 1 WHERE `code` = ?', code);
  try {
    const [{ n }] = await database.prisma.$queryRawUnsafe(
      "SELECT COUNT(*) AS n FROM `collaborators` WHERE `status` <> 'terminated' AND `cost_center` = ?",
      code,
    );
    list = await (
      await call(rh, `/api/pendencias?filtro.tipo=cost-center-outside&filtro.centrocusto=${encodeURIComponent(code)}&tamanho=25`)
    ).json();
    assert.equal(list.total, Number(n));
    assert.ok(Number(n) > 0 && outside(list).every((item) => item.centrocusto === code));
  } finally {
    await database.prisma.$executeRawUnsafe('UPDATE `cost_centers` SET `absent_from_source` = 0 WHERE `code` = ?', code);
  }
});
