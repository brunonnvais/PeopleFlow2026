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
    assert.deepEqual(banner, {
      ambiente: 'homologacao',
      faixa: 'HOMOLOGAÇÃO',
      versao: 'checkpoint/m0-b10-homologacao-approved',
      certificado: null,
    });
    // 1.2.2 (item 2.7, CERT-TC-050): com o aviso do proxy (certificado autoassinado), a faixa do certificado de teste
    const aviso = async (value) =>
      (await (await fetch(`${base}/api/ambiente`, { headers: { 'x-pf-certificado': value } })).json()).certificado;
    assert.equal(await aviso('autoassinado'), 'Conexão com certificado de teste. Use só na rede interna.');
    assert.equal(await aviso('autoridade'), null); // certificado da CA interna: a faixa some

    const login = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login: 'admin.ficticio', password }),
    });
    const admin = login.headers.getSetCookie()[0].split(';')[0];
    // 1.1-A1 (Q-T1): quem importa a carga é o RH.
    const rhLogin = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login: 'rh.ficticio', password }),
    });
    const rh = rhLogin.headers.getSetCookie()[0].split(';')[0];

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
          cookie: rh,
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
    assert.deepEqual(info, { ambiente: 'test', faixa: null, versao: null, certificado: null });
    // 1.2.2 (item 2.7): fora da homologação, nem com o cabeçalho a faixa do certificado aparece
    const withHeader = await fetch(`http://127.0.0.1:${server.address().port}/api/ambiente`, {
      headers: { 'x-pf-certificado': 'autoassinado' },
    });
    assert.equal((await withHeader.json()).certificado, null);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

/** Composição real num ambiente, com login e chamadas JSON (mesma origem). */
async function startApp(environment) {
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment,
      trustProxy: 'loopback',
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
  const login = async (user, secret = password) =>
    (await call(null, 'POST', '/api/login', { login: user, password: secret })).headers.getSetCookie()[0].split(';')[0];
  return { app, base, call, login, close: () => new Promise((resolve) => server.close(resolve)) };
}

const query = (sql, ...params) => database.prisma.$queryRawUnsafe(sql, ...params);
// 1.1-login-trilha: os logins também vão para a trilha (entidade "session"); aqui contam só as alterações de dado.
const trailCount = async () => Number((await query("SELECT COUNT(*) AS n FROM `audit_entries` WHERE `entity_type` <> 'session'"))[0].n);
const loginCount = async () =>
  Number((await query("SELECT COUNT(*) AS n FROM `audit_entries` WHERE `entity_type` = 'session' AND `operation` = 'login'"))[0].n);
const asJson = (value) => (typeof value === 'string' ? JSON.parse(value) : value);

test('B10-TC-060 trilha (F37): troca de senha e redefinição pelo link ficam na trilha, sem a senha nem o hash; recusas, 503 e limpeza sem nada a apagar não', async () => {
  // Homologação: troca pela própria pessoa.
  const homolog = await startApp('homologacao');
  try {
    const userId = (await query('SELECT `id` FROM `users` WHERE `login` = ?', 'gestor.ficticio'))[0].id;
    const [{ password_hash: oldHash }] = await query('SELECT `password_hash` FROM `users` WHERE `id` = ?', userId);
    const cookie = await homolog.login('gestor.ficticio');
    const before = await trailCount();
    const changed = await homolog.call(cookie, 'POST', '/api/senha', { senhaAtual: password, novaSenha: 'Trilha-Homolog-2026!' });
    assert.equal(changed.status, 204);
    assert.equal(await trailCount(), before + 1);
    const [row] = await query(
      'SELECT `operation`, `entity_type`, `entity_id`, `actor_user_id`, `correlation_id`, `before`, `after`, `context` FROM `audit_entries` ORDER BY `seq` DESC LIMIT 1',
    );
    assert.deepEqual([row.operation, row.entity_type, row.entity_id, row.actor_user_id], ['update', 'user', userId, userId]);
    assert.equal(row.correlation_id, changed.headers.get('x-correlation-id'));
    assert.deepEqual([asJson(row.before).mustChangePassword, asJson(row.after).mustChangePassword], [false, false]);
    assert.equal(asJson(row.after).password, 'trocada');
    const [{ password_hash: newHash }] = await query('SELECT `password_hash` FROM `users` WHERE `id` = ?', userId);
    const stored = JSON.stringify(row);
    for (const secret of [password, 'Trilha-Homolog-2026!', oldHash, newHash]) assert.ok(!stored.includes(secret), 'sem senha nem hash');

    // Não alteram dado: não vão para a trilha.
    const quiet = await trailCount();
    const loginsBefore = await loginCount();
    const admin = await homolog.login('admin.ficticio');
    const groups = await (await homolog.call(admin, 'GET', '/api/usuarios/grupos')).json();
    assert.equal(
      (await homolog.call(admin, 'POST', '/api/usuarios', { email: 'outra@empresa.example', grupos: [groups.itens[0].id] })).status,
      503,
    );
    const sample = importSamples().find((item) => item.name === '11-excel-valido-50-linhas.xlsx');
    const refused = await fetch(`${homolog.base}/api/importacoes/colaboradores/previa`, {
      method: 'POST',
      headers: {
        'content-type': 'application/octet-stream',
        'x-nome-arquivo': sample.name,
        'x-origem': 'alterdata-ia',
        origin: homolog.base,
        cookie: await homolog.login('rh.ficticio'), // 1.1-A1 (Q-T1): o RH importa
      },
      body: sample.bytes,
    });
    assert.equal(refused.status, 422);
    assert.equal((await homolog.app.locals.retentionJob.run()).purged, 0);
    assert.equal(await trailCount(), quiet);
    assert.equal(await loginCount(), loginsBefore + 2); // admin e rh entraram: os dois logins ficam na trilha
  } finally {
    await homolog.close();
  }

  // Teste (com caixa de saída): redefinição pelo link.
  const local = await startApp('test');
  try {
    const userId = (await query('SELECT `id` FROM `users` WHERE `login` = ?', 'rh.ficticio'))[0].id;
    assert.equal((await local.call(null, 'POST', '/api/senha/esqueci', { email: 'rh.ficticio' })).status, 202);
    let mail;
    for (let i = 0; i < 50 && !mail; i++) {
      [mail] = await query("SELECT `body` FROM `email_outbox` WHERE `to_address` = ? AND `kind` = 'redefinir-senha'", 'rh.ficticio');
      if (!mail) await new Promise((resolve) => setTimeout(resolve, 50)); // o envio acontece depois da resposta
    }
    const token = /#token=(\S+)/.exec(mail.body)[1];
    const before = await trailCount();
    const reset = await local.call(null, 'POST', '/api/senha/redefinir', { token, novaSenha: 'Trilha-Link-2026!' });
    assert.equal(reset.status, 204);
    assert.equal(await trailCount(), before + 1);
    const [row] = await query(
      'SELECT `operation`, `entity_id`, `correlation_id`, `after` FROM `audit_entries` ORDER BY `seq` DESC LIMIT 1',
    );
    assert.deepEqual([row.operation, row.entity_id, asJson(row.after).password], ['update', userId, 'redefinida pelo link']);
    assert.equal(row.correlation_id, reset.headers.get('x-correlation-id'));
    assert.ok(!JSON.stringify(row).includes('Trilha-Link-2026!') && !JSON.stringify(row).includes(token));
  } finally {
    await local.close();
  }
});
