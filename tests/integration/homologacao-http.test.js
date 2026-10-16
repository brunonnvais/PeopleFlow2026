// b10 — Ambiente `homologacao` sobre a composição REAL (composition.js), Prisma e MySQL 8.4 (banco descartável pf_test_*;
// a trava pf_homolog é da configuração, testada à parte). O que liga e o que desliga: faixa com a versão em /api/ambiente
// (pública, até no login); sem ferramentas de teste (/api/dev/* = 404); importação e eSocial ligados (só fictícios sem o
// registro LGPD completo); criar usuário espera o e-mail do TI (503). Dados FICTÍCIOS.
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
import { seedFictitiousCompanies } from '../../scripts/lib/fictitious-collaborators.js';
import { importSamples } from '../../scripts/lib/import-samples.js';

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
  await seedFictitiousCompanies({ prisma: database.prisma, environment: 'test' }); // o banco deste teste é de teste
});

after(async () => {
  await database?.drop();
});

test('B10-TC-050 homologação: faixa com a versão (pública); sem ferramentas de teste; importação ligada; criar usuário espera o e-mail do TI', async () => {
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'homologacao',
      version: 'checkpoint/m0-b10-homologacao-approved',
      trustProxy: 'loopback',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
    },
  });
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    // Pública: a faixa aparece já no login.
    const response = await fetch(`${base}/api/ambiente`);
    assert.equal(response.headers.get('strict-transport-security'), 'max-age=31536000'); // HSTS na homologação
    const banner = await response.json();
    assert.deepEqual(banner, { ambiente: 'homologacao', faixa: 'HOMOLOGAÇÃO', versao: 'checkpoint/m0-b10-homologacao-approved' });

    const login = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login: 'admin.ficticio', password }),
    });
    const admin = login.headers.getSetCookie()[0].split(';')[0];
    const dpLogin = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login: 'dp.ficticio', password }),
    });
    const dp = dpLogin.headers.getSetCookie()[0].split(';')[0];

    assert.equal((await fetch(`${base}/api/dev/caixa-de-saida`, { headers: { cookie: admin } })).status, 404);
    const me = await (await fetch(`${base}/api/usuarios/me`, { headers: { cookie: admin } })).json();
    assert.ok(!me.permissions.some((permission) => permission.startsWith('dev-tools:')));

    // Criar usuário: sem o serviço de e-mail do TI (D53), 503 — falha fechada.
    const groups = await (await fetch(`${base}/api/usuarios/grupos`, { headers: { cookie: admin } })).json();
    const created = await fetch(`${base}/api/usuarios`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base, cookie: admin },
      body: JSON.stringify({ email: 'pessoa@empresa.example', grupos: [groups.itens[0].id] }),
    });
    assert.equal(created.status, 503);

    // Importação ligada (planilha fictícia); origem real recusada sem o registro LGPD completo.
    const sample = importSamples().find((item) => item.name === '11-excel-valido-50-linhas.xlsx');
    const upload = (origin) =>
      fetch(`${base}/api/importacoes/colaboradores/previa`, {
        method: 'POST',
        headers: {
          'content-type': 'application/octet-stream',
          'x-nome-arquivo': sample.name,
          'x-origem': origin,
          origin: base,
          cookie: dp,
        },
        body: sample.bytes,
      });
    assert.equal((await upload('ficticio')).status, 200);
    assert.equal((await upload('alterdata-ia')).status, 422);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('B10-TC-051 fora da homologação a faixa não existe', async () => {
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
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/ambiente`);
    assert.equal(response.headers.get('strict-transport-security'), null);
    const info = await response.json();
    assert.deepEqual(info, { ambiente: 'test', faixa: null, versao: null });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
