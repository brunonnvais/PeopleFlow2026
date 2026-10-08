// Login próprio (F-01): senha com scrypt, falha genérica, limite de tentativas. Senhas geradas no teste (nada no Git).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { assertPasswordPolicy, hashPassword, verifyPassword } from '../../../src/server/core/auth/password.js';
import { createAttemptLimiter } from '../../../src/server/core/auth/attempt-limiter.js';
import {
  AuthenticationError,
  TooManyAttemptsError,
  createAuthenticationService,
} from '../../../src/server/core/auth/authentication-service.js';
import { createMemoryAccessStore } from '../../../src/server/adapters/memory/memory-access-store.js';
import { createMemoryCredentialStore } from '../../../src/server/adapters/memory/memory-credential-store.js';

const newPassword = () => `Senha-${randomBytes(9).toString('base64url')}`;

async function setup({ limiter = createAttemptLimiter() } = {}) {
  const accessStore = createMemoryAccessStore();
  await accessStore.insertProfile({ id: 'p1', systemKey: null, code: 'DP', name: 'DP', active: true, version: 1 });
  await accessStore.saveUser({ id: 'u1', active: true, profileIds: ['p1'] });
  await accessStore.saveUser({ id: 'u2', active: false, profileIds: ['p1'] });
  const credentials = createMemoryCredentialStore({ accessStore });
  const password = newPassword();
  await credentials.setCredentials('u1', 'dp.ficticio', await hashPassword(password));
  await credentials.setCredentials('u2', 'inativo.ficticio', await hashPassword(password));
  return { accessStore, credentials, password, service: createAuthenticationService({ credentials, limiter }) };
}

test('AUTH-TC-001 senha: hash com sal (dois hashes diferentes), confere só a senha certa; política mínima', async () => {
  const password = newPassword();
  const [a, b] = await Promise.all([hashPassword(password), hashPassword(password)]);
  assert.notEqual(a, b);
  assert.ok(a.startsWith('scrypt$32768$8$1$'));
  assert.ok(!a.includes(password));
  assert.equal(await verifyPassword(password, a), true);
  assert.equal(await verifyPassword(`${password}x`, a), false);
  assert.equal(await verifyPassword(password, 'formato-invalido'), false);
  assert.equal(await verifyPassword(undefined, a), false);
  assert.throws(() => assertPasswordPolicy('curta'), { code: 'weak-password' });
  assert.throws(() => assertPasswordPolicy('x'.repeat(201)), { code: 'weak-password' });
});

test('AUTH-TC-002 login certo devolve só a identidade; login é normalizado (espaços e maiúsculas)', async () => {
  const { service, password } = await setup();
  assert.deepEqual(await service.login({ login: '  DP.Ficticio ', password, clientKey: 'ip1' }), { userId: 'u1' });
});

test('AUTH-TC-003 falha genérica: senha errada, usuário inexistente e usuário inativo dão o MESMO erro', async () => {
  const { service, password } = await setup();
  for (const attempt of [
    { login: 'dp.ficticio', password: newPassword() },
    { login: 'nao.existe', password },
    { login: 'inativo.ficticio', password },
    { login: '', password },
    { login: 'x'.repeat(101), password },
    { login: 'dp.ficticio', password: 42 },
  ]) {
    await assert.rejects(service.login({ ...attempt, clientKey: `ip-${Math.random()}` }), (error) => {
      assert.ok(error instanceof AuthenticationError);
      assert.equal(error.message, 'Usuário ou senha inválidos.');
      assert.ok(!error.message.includes(String(attempt.password)));
      return true;
    });
  }
});

test('AUTH-TC-004 limite: 5 falhas bloqueiam a combinação origem+login, inclusive com a senha certa; sucesso zera', async () => {
  let now = new Date('2026-10-08T12:00:00Z');
  const limiter = createAttemptLimiter({ maxFailures: 5, windowMs: 15 * 60_000, clock: () => now });
  const { service, password } = await setup({ limiter });
  for (let i = 0; i < 5; i += 1) {
    await assert.rejects(service.login({ login: 'dp.ficticio', password: newPassword(), clientKey: 'ip1' }), AuthenticationError);
  }

  await assert.rejects(service.login({ login: 'dp.ficticio', password, clientKey: 'ip1' }), TooManyAttemptsError);
  // Outra origem não é afetada.
  assert.deepEqual(await service.login({ login: 'dp.ficticio', password, clientKey: 'ip2' }), { userId: 'u1' });
  // Passada a janela, volta a aceitar; o sucesso zera as falhas.
  now = new Date(now.getTime() + 15 * 60_000 + 1);
  assert.deepEqual(await service.login({ login: 'dp.ficticio', password, clientKey: 'ip1' }), { userId: 'u1' });
});

test('AUTH-TC-005 credenciais: login único entre usuários; redefinir troca o login do próprio usuário', async () => {
  const { credentials } = await setup();
  await assert.rejects(credentials.setCredentials('u2', 'dp.ficticio', 'h'), { code: 'duplicate-login' });
  await credentials.setCredentials('u1', 'dp.novo', 'h2');
  assert.equal(await credentials.findByLogin('dp.ficticio'), null);
  assert.equal((await credentials.findByLogin('dp.novo')).userId, 'u1');
  assert.equal(await credentials.findLoginByUserId('u1'), 'dp.novo');
  await assert.rejects(credentials.setCredentials('nao-existe', 'x', 'h'), /inexistente/);
});
