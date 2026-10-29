// 1.1-F2 (AA-13, AA-15) — Prestadora sobre a composição REAL (composition.js), Prisma e MySQL 8.4 (banco descartável pf_test_*;
// nunca Development): a coluna nova existe (migration), o RH cadastra um Terceiro com prestadora, o DP aprova e o valor fica no
// banco; CLT com prestadora é recusado; a alteração da prestadora passa pela fila e aparece no histórico. Dados FICTÍCIOS.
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
import { fictitiousCollaborators, seedFictitiousCostCenterCopy } from '../../scripts/lib/fictitious-collaborators.js';
import { seedFictitiousUsers } from '../../scripts/lib/fictitious-users.js';
import { seedFictitiousRegimeTags } from '../../scripts/lib/fictitious-hr-registers.js';
import { approveSent, loginCookie } from '../helpers/approval-http.js';

let database;
let server;
let base;
const password = `Senha-${randomBytes(12).toString('base64url')}`;

before(async () => {
  database = await createTestDatabase();
  await seedFictitiousCostCenterCopy({ prisma: database.prisma, environment: 'test' });
  await seedFictitiousRegimeTags({ prisma: database.prisma, environment: 'test' }); // PJ e Terceiro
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

test('F2-TC-060 MySQL: Terceiro com prestadora gravado pela fila; CLT com prestadora recusado; alteração no histórico', async () => {
  const rh = await loginCookie(base, 'rh.ficticio', password);
  const dp = await loginCookie(base, 'dp.ficticio', password);
  const send = (method, path, body) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: base, cookie: rh },
      body: JSON.stringify(body),
    });
  const { input } = fictitiousCollaborators(5)[4];
  const fields = {
    cpf: input.cpf,
    empresa: input.companyCode,
    nome: input.name,
    centroCusto: input.costCenter,
    departamento: input.department,
    turno: input.shift,
    matricula: input.registration,
    admissao: input.admissionDate,
    funcao: input.jobFunction,
    unidade: input.unit,
    situacao: 'ativo',
  };

  const refused = await send('POST', '/api/colaboradores', { ...fields, vinculo: 'CLT', prestadora: 'Prestadora Fictícia' });
  assert.deepEqual([refused.status, (await refused.json()).error], [400, 'Prestadora só para PJ e Terceiro.']);

  await approveSent(base, await send('POST', '/api/colaboradores', { ...fields, vinculo: 'Terceiro', prestadora: 'Prestadora Fictícia' }), [
    dp,
  ]);
  const [row] = await database.prisma.$queryRawUnsafe(
    'SELECT `id`, `provider` FROM `collaborators` WHERE `registration` = ?',
    input.registration,
  );
  assert.equal(row.provider, 'Prestadora Fictícia');

  const detail = await (await fetch(`${base}/api/colaboradores/${row.id}`, { headers: { cookie: rh } })).json();
  assert.equal(detail.prestadora, 'Prestadora Fictícia');
  await approveSent(base, await send('PUT', `/api/colaboradores/${row.id}`, { prestadora: 'Nova Fictícia', versao: detail.versao }), [dp]);
  const history = await (await fetch(`${base}/api/colaboradores/${row.id}/historico`, { headers: { cookie: rh } })).json();
  assert.deepEqual(history.itens[0].mudancas, [{ campo: 'Prestadora', antes: 'Prestadora Fictícia', depois: 'Nova Fictícia' }]);
});
