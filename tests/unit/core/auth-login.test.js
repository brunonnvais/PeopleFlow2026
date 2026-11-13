// Login próprio (F-01): senha com scrypt, falha genérica, limite de tentativas. Senhas geradas no teste (nada no Git).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { assertPasswordPolicy, hashPassword, verifyPassword } from '../../../src/server/core/auth/password.js';
import { createAttemptLimiter, createProgressiveDelay } from '../../../src/server/core/auth/attempt-limiter.js';
import {
  AuthenticationError,
  TooManyAttemptsError,
  createAuthenticationService,
} from '../../../src/server/core/auth/authentication-service.js';
import { createMemoryAccessStore } from '../../../src/server/adapters/memory/memory-access-store.js';
import { createMemoryCredentialStore } from '../../../src/server/adapters/memory/memory-credential-store.js';

const newPassword = () => `Senha-${randomBytes(9).toString('base64url')}`;

async function setup({ accountLimiter = createProgressiveDelay(), originLimiter = createAttemptLimiter({ maxAttempts: 30 }) } = {}) {
  const accessStore = createMemoryAccessStore();
  await accessStore.insertProfile({ id: 'p1', systemKey: null, code: 'DP', name: 'DP', active: true, version: 1 });
  await accessStore.saveUser({ id: 'u1', active: true, profileIds: ['p1'] });
  await accessStore.saveUser({ id: 'u2', active: false, profileIds: ['p1'] });
  const credentials = createMemoryCredentialStore({ accessStore });
  const password = newPassword();
  await credentials.setCredentials('u1', 'dp.ficticio', await hashPassword(password));
  await credentials.setCredentials('u2', 'inativo.ficticio', await hashPassword(password));
  return { accessStore, credentials, password, service: createAuthenticationService({ credentials, accountLimiter, originLimiter }) };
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
  assert.deepEqual(await service.login({ login: '  DP.Ficticio ', password, clientKey: 'ip1' }), { userId: 'u1', sessionVersion: 0 });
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

test('AUTH-TC-004 1.2.2: por conta, espera progressiva em vez de bloqueio — 3 erros livres, depois 1, 2, 4… s (até 30 s); a senha certa entra quando a espera acaba; sucesso zera', async () => {
  let now = new Date('2026-10-08T12:00:00Z');
  const accountLimiter = createProgressiveDelay({ clock: () => now });
  const { service, password } = await setup({ accountLimiter });
  const fail = () => service.login({ login: 'dp.ficticio', password: newPassword(), clientKey: 'ip1' });
  for (let i = 0; i < 3; i += 1) await assert.rejects(fail(), AuthenticationError); // 3º erro: a próxima espera 1 s
  // dentro da espera, nem a senha certa é avaliada — de nenhuma origem (o IP não separa ninguém no Docker Desktop)
  await assert.rejects(service.login({ login: 'dp.ficticio', password, clientKey: 'ip2' }), (error) => {
    assert.ok(error instanceof TooManyAttemptsError);
    assert.equal(error.retryAfterSeconds, 1);
    assert.equal(error.message, 'Muitas tentativas. Aguarde 1 segundo e tente novamente.');
    return true;
  });
  const waits = [];
  for (let i = 0; i < 8; i += 1) {
    now = new Date(now.getTime() + 60_000); // espera cumprida
    await assert.rejects(fail(), AuthenticationError);
    waits.push(accountLimiter.retryAfterSeconds('dp.ficticio'));
  }

  assert.deepEqual(waits, [2, 4, 8, 16, 30, 30, 30, 30], 'cresce e para em 30 s: nunca tranca');
  now = new Date(now.getTime() + 30_000);
  assert.deepEqual(await service.login({ login: 'dp.ficticio', password, clientKey: 'ip1' }), { userId: 'u1', sessionVersion: 0 });
  assert.equal(accountLimiter.failures('dp.ficticio'), 0, 'o login certo zera');
  // 15 min sem tentativa: os erros são esquecidos
  for (let i = 0; i < 3; i += 1) await assert.rejects(fail(), AuthenticationError);
  now = new Date(now.getTime() + 15 * 60_000);
  assert.equal(accountLimiter.failures('dp.ficticio'), 0);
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

test('AUTH-TC-006 tentativas simultâneas não escapam da espera (contadas antes da verificação): só as 3 livres são avaliadas', async () => {
  const { service, password } = await setup();
  const attempts = Array.from({ length: 30 }, (_, index) =>
    service.login({ login: 'dp.ficticio', password: index === 29 ? password : newPassword(), clientKey: 'ip-paralelo' }),
  );
  const results = await Promise.allSettled(attempts);
  const evaluated = results.filter((r) => r.status === 'fulfilled' || r.reason instanceof AuthenticationError).length;
  assert.equal(evaluated, 3, 'só 3 tentativas chegam a ser avaliadas');
  assert.equal(results.filter((r) => r.status === 'rejected' && r.reason instanceof TooManyAttemptsError).length, 27);
});

test('AUTH-TC-007 limite por origem cobre muitos logins diferentes; o erro de outra pessoa só atrasa o dono da conta (não tranca)', async () => {
  let now = new Date('2026-10-08T12:00:00Z');
  const clock = () => now;
  const accountLimiter = createProgressiveDelay({ clock });
  const { service, password } = await setup({ accountLimiter, originLimiter: createAttemptLimiter({ maxAttempts: 10, clock }) });
  for (let i = 0; i < 10; i += 1) {
    await assert.rejects(
      service.login({ login: `usuario${i}.ficticio`, password: newPassword(), clientKey: 'ip-atacante' }),
      AuthenticationError,
    );
  }

  await assert.rejects(service.login({ login: 'dp.ficticio', password, clientKey: 'ip-atacante' }), TooManyAttemptsError);
  assert.equal(accountLimiter.failures('dp.ficticio'), 0, 'barrada pela origem: não conta como erro da conta');
  // Outra pessoa erra 5 vezes a senha do dp.ficticio, o mais rápido que a espera deixa: o dono espera no máximo a espera
  // corrente (segundos) e entra — antes, 5 erros trancavam a conta por 15 min.
  for (let i = 0; i < 5; i += 1) {
    now = new Date(now.getTime() + accountLimiter.retryAfterSeconds('dp.ficticio') * 1000);
    await assert.rejects(service.login({ login: 'dp.ficticio', password: newPassword(), clientKey: 'ip-outro' }), AuthenticationError);
  }

  const wait = accountLimiter.retryAfterSeconds('dp.ficticio');
  assert.ok(wait > 0 && wait <= 30, `espera de ${wait} s`);
  now = new Date(now.getTime() + wait * 1000);
  assert.deepEqual(await service.login({ login: 'dp.ficticio', password, clientKey: 'ip-dono' }), { userId: 'u1', sessionVersion: 0 });
});

test('AUTH-TC-008 memória limitada: login longo não vira chave; acima do teto, as chaves mais antigas saem', async () => {
  const accountLimiter = createProgressiveDelay({ maxKeys: 50 });
  const { service } = await setup({ accountLimiter, originLimiter: createAttemptLimiter({ maxAttempts: 10_000 }) });
  for (let i = 0; i < 200; i += 1) {
    // Todos os logins longos caem na MESMA chave: depois de 3, ficam na espera (429).
    await assert.rejects(
      service.login({ login: `${'x'.repeat(5000)}${i}`, password: 'a', clientKey: 'ip-longo' }),
      (error) => error instanceof AuthenticationError || error instanceof TooManyAttemptsError,
    );
  }

  assert.equal(accountLimiter.size, 1, 'logins longos demais não geram chaves diferentes');
  for (let i = 0; i < 200; i += 1) {
    accountLimiter.tryAcquire(`chave-${i}`);
  }

  assert.ok(accountLimiter.size <= 50);
  const origin = createAttemptLimiter({ maxAttempts: 5, maxKeys: 50 });
  for (let i = 0; i < 200; i += 1) origin.tryAcquire(`ip-${i}`);
  assert.ok(origin.size <= 50);
});

test('AUTH-TC-009 1.2.2 (revisão de 07/11): atrás do Docker Desktop (mesmo IP para todos), com o limite por IP desligado, os erros de uma pessoa não travam a conta de outra nem a empresa', async () => {
  let now = new Date('2026-10-08T12:00:00Z');
  const clock = () => now;
  const { service, password, credentials, accessStore } = await setup({
    accountLimiter: createProgressiveDelay({ clock }),
    originLimiter: createAttemptLimiter({ maxAttempts: 0 }), // PF_LIMITE_IP_LOGIN=0 (pacote do TI)
  });
  const other = newPassword();
  await accessStore.saveUser({ id: 'u3', active: true, profileIds: ['p1'] });
  await credentials.setCredentials('u3', 'rh.ficticio', await hashPassword(other));
  const shared = '172.17.0.1'; // todo acesso chega com o endereço do Docker Desktop
  for (let n = 0; n < 100; n += 1) {
    now = new Date(now.getTime() + 31_000); // a espera máxima cumprida a cada tentativa
    await assert.rejects(service.login({ login: `outro${n}.ficticio`, password: newPassword(), clientKey: shared }), AuthenticationError);
    await assert.rejects(service.login({ login: 'dp.ficticio', password: newPassword(), clientKey: shared }), AuthenticationError);
  }

  // 200 erros no mesmo endereço: o rh.ficticio (que não errou) entra na hora; o dp.ficticio espera no máximo 30 s
  assert.deepEqual(await service.login({ login: 'rh.ficticio', password: other, clientKey: shared }), { userId: 'u3', sessionVersion: 0 });
  await assert.rejects(service.login({ login: 'dp.ficticio', password, clientKey: shared }), TooManyAttemptsError);
  now = new Date(now.getTime() + 30_000);
  assert.deepEqual(await service.login({ login: 'dp.ficticio', password, clientKey: shared }), { userId: 'u1', sessionVersion: 0 });
});

test('AUTH-TC-010 1.2.2: com o limite por IP ligado, a tentativa contra uma conta em espera não gasta o limite da origem; login certo não consome', async () => {
  const shared = '172.17.0.1';
  const { service, password } = await setup({ originLimiter: createAttemptLimiter({ maxAttempts: 30 }) });
  for (let n = 0; n < 3; n += 1) {
    await assert.rejects(service.login({ login: 'dp.ficticio', password: newPassword(), clientKey: shared }), AuthenticationError);
  }

  for (let n = 0; n < 50; n += 1) {
    // a conta está na espera: 50 tentativas barradas antes da origem
    await assert.rejects(service.login({ login: 'dp.ficticio', password: newPassword(), clientKey: shared }), TooManyAttemptsError);
  }

  for (let n = 0; n < 27; n += 1) {
    await assert.rejects(service.login({ login: `outro${n}.ficticio`, password: newPassword(), clientKey: shared }), AuthenticationError);
  }

  // 3 + 27 = 30 falhas avaliadas: só agora a origem espera
  await assert.rejects(service.login({ login: 'mais.um', password, clientKey: shared }), TooManyAttemptsError);
  const fresh = await setup({ originLimiter: createAttemptLimiter({ maxAttempts: 30 }) });
  for (let n = 0; n < 60; n += 1) {
    await fresh.service.login({ login: 'dp.ficticio', password: fresh.password, clientKey: shared }); // logins certos não consomem
  }
});

test('AUTH-TC-011 1.2.2: aviso no log a cada 10 erros seguidos na mesma conta — com a pessoa e a origem, nunca o texto digitado', async () => {
  let now = new Date('2026-10-08T12:00:00Z');
  const lines = [];
  const logger = { error() {}, warn: (message, fields) => lines.push({ message, ...fields }) };
  const { credentials } = await setup();
  const service = createAuthenticationService({
    credentials,
    accountLimiter: createProgressiveDelay({ clock: () => now }),
    originLimiter: createAttemptLimiter({ maxAttempts: 0 }),
    logger,
  });
  const typed = [];
  for (let n = 0; n < 20; n += 1) {
    now = new Date(now.getTime() + 31_000);
    typed.push(newPassword());
    await assert.rejects(service.login({ login: 'dp.ficticio', password: typed.at(-1), clientKey: '172.17.0.1' }), AuthenticationError);
  }

  for (let n = 0; n < 10; n += 1) {
    now = new Date(now.getTime() + 31_000);
    await assert.rejects(service.login({ login: 'nao.existe', password: 'x', clientKey: '172.17.0.1' }), AuthenticationError);
  }

  const warning = 'Login: muitas falhas seguidas na mesma conta.';
  assert.deepEqual(
    lines.map(({ message, conta, falhas, origem }) => ({ message, conta, falhas, origem })),
    [
      { message: warning, conta: 'u1', falhas: 10, origem: '172.17.0.1' },
      { message: warning, conta: 'u1', falhas: 20, origem: '172.17.0.1' },
      { message: warning, conta: 'login-inexistente', falhas: 10, origem: '172.17.0.1' },
    ],
  );
  const text = JSON.stringify(lines);
  assert.ok(!text.includes('dp.ficticio') && !text.includes('nao.existe'), 'o login digitado não vai para o log');
  assert.ok(
    typed.every((value) => !text.includes(value)),
    'nenhuma senha digitada no log',
  );
});

test('AUTH-TC-012 1.2.2: limite desligado (0) aceita tudo e não guarda chave', () => {
  const off = createAttemptLimiter({ maxAttempts: 0 });
  for (let n = 0; n < 1000; n += 1) assert.equal(off.tryAcquire('172.17.0.1'), true);
  assert.equal(off.retryAfterSeconds('172.17.0.1'), 0);
  assert.equal(off.size, 0);
});
