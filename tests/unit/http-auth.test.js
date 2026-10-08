// Login próprio sobre HTTP (F-01/F-03): cookie HttpOnly/Secure/SameSite=Strict, sessão curta, CSRF por origem,
// falha genérica, limite de tentativas, /api/usuarios/me. Usuário e senha FICTÍCIOS gerados no teste.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { createApp } from '../../src/server/http/app.js';
import { createLogger } from '../../src/server/logger.js';
import { createJwtSessions } from '../../src/server/adapters/auth/jwt-sessions.js';
import { hashPassword } from '../../src/server/core/auth/password.js';
import { createAttemptLimiter } from '../../src/server/core/auth/attempt-limiter.js';
import { createAuthenticationService } from '../../src/server/core/auth/authentication-service.js';
import { createCurrentUserReader } from '../../src/server/core/auth/current-user.js';
import { createMemoryAccessStore } from '../../src/server/adapters/memory/memory-access-store.js';
import { createMemoryCredentialStore } from '../../src/server/adapters/memory/memory-credential-store.js';

const secret = randomBytes(32).toString('hex');

async function withAuthServer(run, { clock = () => new Date() } = {}) {
  const accessStore = createMemoryAccessStore();
  await accessStore.insertProfile({
    id: 'p-dp',
    systemKey: 'system:dp',
    code: 'DP',
    name: 'Departamento Pessoal',
    active: true,
    version: 1,
  });
  await accessStore.saveUser({ id: 'u-dp', active: true, profileIds: ['p-dp'] });
  const credentials = createMemoryCredentialStore({ accessStore });
  const password = `Senha-${randomBytes(9).toString('base64url')}`;
  await credentials.setCredentials('u-dp', 'dp.ficticio', await hashPassword(password));
  const sessions = createJwtSessions({ secret, sessionMinutes: 30, clock });
  const lines = [];
  const app = createApp({
    logger: createLogger({ sink: (line) => lines.push(line) }),
    auth: {
      service: createAuthenticationService({ credentials, limiter: createAttemptLimiter() }),
      sessions,
      describeUser: createCurrentUserReader({ accessStore, credentials }),
    },
  });
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body, headers = {}) =>
    fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  try {
    await run({ base, post, password, accessStore, sessions, lines });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const sessionCookieOf = (response) => response.headers.getSetCookie().find((cookie) => cookie.startsWith('pf_session='));
const tokenOf = (cookie) => cookie.split(';')[0].slice('pf_session='.length);

test('HTTP-AUTH-TC-001 login certo: 204 e cookie HttpOnly, Secure, SameSite=Strict, Path=/, 30 min; nada no corpo', async () => {
  await withAuthServer(async ({ post, password }) => {
    const response = await post('/api/login', { login: 'dp.ficticio', password });
    assert.equal(response.status, 204);
    const cookie = sessionCookieOf(response);
    assert.ok(cookie, 'cookie de sessão');
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=1800']) {
      assert.ok(cookie.includes(flag), flag);
    }

    assert.equal(await response.text(), '');
  });
});

test('HTTP-AUTH-TC-002 /api/usuarios/me: 401 sem sessão; 200 com login e perfis ativos; sem senha nem hash', async () => {
  await withAuthServer(async ({ base, post, password }) => {
    assert.equal((await fetch(`${base}/api/usuarios/me`)).status, 401);
    const cookie = sessionCookieOf(await post('/api/login', { login: 'dp.ficticio', password }));
    const me = await fetch(`${base}/api/usuarios/me`, { headers: { cookie: cookie.split(';')[0] } });
    assert.equal(me.status, 200);
    const body = await me.json();
    assert.deepEqual(body, { id: 'u-dp', login: 'dp.ficticio', profiles: [{ code: 'DP', name: 'Departamento Pessoal' }] });
    assert.ok(!JSON.stringify(body).includes('scrypt'));
  });
});

test('HTTP-AUTH-TC-003 falha genérica 401 (senha errada e usuário inexistente) sem eco da senha; log sem senha nem login', async () => {
  await withAuthServer(async ({ post, password, lines }) => {
    const wrong = `${password}x`;
    for (const body of [
      { login: 'dp.ficticio', password: wrong },
      { login: 'nao.existe', password },
    ]) {
      const response = await post('/api/login', body);
      assert.equal(response.status, 401);
      const text = await response.text();
      assert.equal(JSON.parse(text).error, 'Usuário ou senha inválidos.');
      assert.ok(!text.includes(wrong) && !text.includes(password));
      assert.equal(sessionCookieOf(response), undefined);
    }

    const log = lines.join('\n');
    assert.ok(!log.includes(password) && !log.includes('dp.ficticio') && !log.includes('nao.existe'));
  });
});

test('HTTP-AUTH-TC-004 CSRF: POST sem Origin/Referer ou de outra origem é recusado (403); corpo não-JSON (415); JSON quebrado (400)', async () => {
  await withAuthServer(async ({ base, post, password }) => {
    const noOrigin = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    assert.equal(noOrigin.status, 403);
    assert.equal((await post('/api/login', { login: 'dp.ficticio', password }, { origin: 'https://site-malicioso.example' })).status, 403);
    assert.equal((await post('/api/logout', undefined, { origin: 'https://site-malicioso.example' })).status, 403);
    const form = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { origin: base, 'content-type': 'application/x-www-form-urlencoded' },
      body: 'login=a',
    });
    assert.equal(form.status, 415);
    const broken = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { origin: base, 'content-type': 'application/json' },
      body: '{"login":',
    });
    assert.equal(broken.status, 400);
  });
});

test('HTTP-AUTH-TC-005 token adulterado, de outro segredo ou expirado não dá sessão', async () => {
  let now = new Date('2026-10-08T12:00:00Z');
  await withAuthServer(
    async ({ base, post, password }) => {
      const token = tokenOf(sessionCookieOf(await post('/api/login', { login: 'dp.ficticio', password })));
      const me = (value) => fetch(`${base}/api/usuarios/me`, { headers: { cookie: `pf_session=${value}` } });
      assert.equal((await me(token)).status, 200);
      const [header, , signature] = token.split('.');
      const forgedPayload = Buffer.from(JSON.stringify({ sub: 'u-admin', iat: 1, exp: 9999999999, iss: 'peopleflow' })).toString(
        'base64url',
      );
      assert.equal((await me(`${header}.${forgedPayload}.${signature}`)).status, 401);
      const otherSecret = createJwtSessions({ secret: randomBytes(32).toString('hex'), sessionMinutes: 30, clock: () => now }).issue(
        'u-dp',
      );
      assert.equal((await me(otherSecret)).status, 401);
      now = new Date(now.getTime() + 31 * 60_000);
      assert.equal((await me(token)).status, 401);
    },
    { clock: () => now },
  );
});

test('HTTP-AUTH-TC-006 sessão deslizante: depois de metade da validade, a resposta renova o cookie', async () => {
  let now = new Date('2026-10-08T12:00:00Z');
  await withAuthServer(
    async ({ base, post, password }) => {
      const first = tokenOf(sessionCookieOf(await post('/api/login', { login: 'dp.ficticio', password })));
      const early = await fetch(`${base}/api/usuarios/me`, { headers: { cookie: `pf_session=${first}` } });
      assert.equal(sessionCookieOf(early), undefined);
      now = new Date(now.getTime() + 16 * 60_000);
      const late = await fetch(`${base}/api/usuarios/me`, { headers: { cookie: `pf_session=${first}` } });
      const renewed = sessionCookieOf(late);
      assert.ok(renewed && tokenOf(renewed) !== first);
    },
    { clock: () => now },
  );
});

test('HTTP-AUTH-TC-007 usuário inativado depois do login perde a sessão na próxima requisição', async () => {
  await withAuthServer(async ({ base, post, password, accessStore }) => {
    const cookie = sessionCookieOf(await post('/api/login', { login: 'dp.ficticio', password })).split(';')[0];
    await accessStore.saveUser({ id: 'u-dp', active: false, profileIds: ['p-dp'] });
    const me = await fetch(`${base}/api/usuarios/me`, { headers: { cookie } });
    assert.equal(me.status, 401);
    assert.ok(sessionCookieOf(me).includes('Max-Age=0'));
  });
});

test('HTTP-AUTH-TC-008 logout limpa o cookie; limite de tentativas responde 429', async () => {
  await withAuthServer(async ({ post, password }) => {
    const logout = await post('/api/logout');
    assert.equal(logout.status, 204);
    assert.ok(sessionCookieOf(logout).includes('Max-Age=0'));
    for (let i = 0; i < 5; i += 1) {
      assert.equal((await post('/api/login', { login: 'dp.ficticio', password: `${password}x` })).status, 401);
    }

    const blocked = await post('/api/login', { login: 'dp.ficticio', password });
    assert.equal(blocked.status, 429);
  });
});
