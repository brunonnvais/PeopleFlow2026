// 1.1-login-trilha — todo login, aceito ou recusado, vai para a trilha de auditoria. Na recusa, a pessoa só quando o login
// existe; nunca o texto digitado, a senha nem o IP. Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { hashPassword } from '../../../src/server/core/auth/password.js';
import { createAttemptLimiter } from '../../../src/server/core/auth/attempt-limiter.js';
import {
  AuthenticationError,
  LOGIN_ENTITY,
  LOGIN_SYSTEM_ACTOR,
  ProvisionalPasswordExpiredError,
  TooManyAttemptsError,
  UNKNOWN_LOGIN,
  createAuthenticationService,
} from '../../../src/server/core/auth/authentication-service.js';
import { createAuditTrail } from '../../../src/server/core/audit/audit-trail.js';
import { createMemoryAuditStore } from '../../../src/server/adapters/memory/memory-audit-store.js';
import { createMemoryAccessStore } from '../../../src/server/adapters/memory/memory-access-store.js';
import { createMemoryCredentialStore } from '../../../src/server/adapters/memory/memory-credential-store.js';

const newPassword = () => `Senha-${randomBytes(9).toString('base64url')}`;
const WRONG = newPassword(); // senha errada, gerada no teste (nenhuma senha fixa no código)

async function setup({ audit, accountLimiter = createAttemptLimiter({ maxAttempts: 5 }), logger } = {}) {
  const accessStore = createMemoryAccessStore();
  await accessStore.insertProfile({ id: 'p1', systemKey: null, code: 'DP', name: 'DP', active: true, version: 1 });
  await accessStore.saveUser({ id: 'u1', active: true, profileIds: ['p1'] });
  await accessStore.saveUser({ id: 'u2', active: false, profileIds: ['p1'] });
  await accessStore.saveUser({ id: 'u3', active: true, profileIds: ['p1'] });
  const credentials = createMemoryCredentialStore({ accessStore });
  const password = newPassword();
  await credentials.setCredentials('u1', 'dp.ficticio', await hashPassword(password));
  await credentials.setCredentials('u2', 'inativo.ficticio', await hashPassword(password));
  await credentials.setCredentials('u3', 'provisoria.ficticio', await hashPassword(password));
  await credentials.setPassword('u3', {
    passwordHash: await hashPassword(password),
    passwordHistory: [],
    passwordChangedAt: null,
    mustChangePassword: true,
    temporaryPasswordExpiresAt: '2026-01-01T00:00:00.000Z', // vencida
  });
  const trail = audit ?? createAuditTrail({ store: createMemoryAuditStore() });
  const service = createAuthenticationService({
    credentials,
    accountLimiter,
    originLimiter: createAttemptLimiter({ maxAttempts: 30 }),
    clock: () => new Date('2026-11-10T12:00:00.000Z'),
    audit: trail,
    ...(logger ? { logger } : {}),
  });
  return { service, password, trail };
}

const entries = async (trail) => (await trail.list()).filter((entry) => entry.entityType === LOGIN_ENTITY);
const shape = ({ actorUserId, operation, entityId, correlationId, context }) => ({
  actorUserId,
  operation,
  entityId,
  correlationId,
  context,
});

test('LT-TC-001 login aceito: na trilha, ator e entidade = a própria pessoa, com o correlation id', async () => {
  const { service, password, trail } = await setup();
  await service.login({ login: ' DP.Ficticio ', password, clientKey: 'ip-1', correlationId: 'corr-1' });
  assert.deepEqual((await entries(trail)).map(shape), [
    { actorUserId: 'u1', operation: 'login', entityId: 'u1', correlationId: 'corr-1', context: {} },
  ]);
});

test('LT-TC-002 recusas: a pessoa só quando o login existe; motivo senha, inativo ou provisória vencida', async () => {
  const { service, password, trail } = await setup();
  const attempts = [
    [{ login: 'dp.ficticio', password: WRONG }, AuthenticationError],
    [{ login: 'nao.existe', password }, AuthenticationError],
    [{ login: 'inativo.ficticio', password }, AuthenticationError],
    [{ login: 'inativo.ficticio', password: WRONG }, AuthenticationError],
    [{ login: 'provisoria.ficticio', password }, ProvisionalPasswordExpiredError],
  ];
  for (const [index, [input, error]] of attempts.entries()) {
    await assert.rejects(service.login({ ...input, clientKey: `ip-${index}`, correlationId: `c${index}` }), error);
  }
  assert.deepEqual(
    (await entries(trail)).map(({ actorUserId, operation, entityId, context }) => [actorUserId, operation, entityId, context.motivo]),
    [
      [LOGIN_SYSTEM_ACTOR, 'login-failed', 'u1', 'senha'],
      [LOGIN_SYSTEM_ACTOR, 'login-failed', UNKNOWN_LOGIN, 'senha'],
      [LOGIN_SYSTEM_ACTOR, 'login-failed', 'u2', 'inativo'],
      [LOGIN_SYSTEM_ACTOR, 'login-failed', 'u2', 'senha'], // inativo com a senha errada: a trilha não diz "inativo"
      [LOGIN_SYSTEM_ACTOR, 'login-failed', 'u3', 'provisoria-vencida'],
    ],
  );
});

test('LT-TC-003 nunca o texto digitado, a senha nem o IP na trilha (nem quando o login não existe)', async () => {
  const { service, password, trail } = await setup();
  const typed = 'senha-colada-no-campo-errado@exemplo';
  await assert.rejects(service.login({ login: typed, password: WRONG, clientKey: '10.9.8.7', correlationId: 'c' }), AuthenticationError);
  await assert.rejects(service.login({ login: 'dp.ficticio', password: typed, clientKey: '10.9.8.7', correlationId: 'c' }));
  await service.login({ login: 'dp.ficticio', password, clientKey: '10.9.8.7', correlationId: 'c' });
  const text = JSON.stringify(await trail.list());
  for (const secret of [typed, password, '10.9.8.7', 'dp.ficticio']) {
    assert.ok(!text.includes(secret), `a trilha não traz "${secret}"`);
  }
});

test('LT-TC-004 tentativas demais: recusa na trilha (motivo tentativas), sem procurar o login', async () => {
  const { service, trail } = await setup({ accountLimiter: createAttemptLimiter({ maxAttempts: 1 }) });
  await assert.rejects(service.login({ login: 'dp.ficticio', password: WRONG, clientKey: 'ip', correlationId: 'a' }), AuthenticationError);
  await assert.rejects(service.login({ login: 'dp.ficticio', password: WRONG, clientKey: 'ip', correlationId: 'b' }), TooManyAttemptsError);
  const last = (await entries(trail)).at(-1);
  assert.deepEqual([last.operation, last.entityId, last.context.motivo], ['login-failed', UNKNOWN_LOGIN, 'tentativas']);
});

test('LT-TC-005 falha ao gravar a trilha não muda o login (entra e recusa como antes); o motivo vai para o log, sem a senha', async () => {
  const logged = [];
  const broken = { record: async () => Promise.reject(new Error('banco fora')), list: async () => [] };
  const { service, password } = await setup({
    audit: broken,
    logger: { error: (message, fields) => logged.push([message, fields]) },
  });
  assert.equal((await service.login({ login: 'dp.ficticio', password, clientKey: 'ip', correlationId: 'c' })).userId, 'u1');
  await assert.rejects(service.login({ login: 'dp.ficticio', password: WRONG, clientKey: 'ip2', correlationId: 'c' }), AuthenticationError);
  assert.equal(logged.length, 2);
  assert.ok(!JSON.stringify(logged).includes(password));
});

test('LT-TC-006 NSI-349: o "Sair" vai para a trilha (ator = a própria pessoa, quando); sem identidade, nada; falha ao gravar não impede a saída', async () => {
  const { service, trail } = await setup();
  await service.logout({ userId: 'u1', correlationId: 'sair-1' });
  await service.logout({ userId: '', correlationId: 'sem-sessao' });
  const logout = (await entries(trail)).filter((entry) => entry.operation === 'logout');
  assert.equal(logout.length, 1);
  assert.deepEqual([logout[0].actorUserId, logout[0].entityId, logout[0].correlationId], ['u1', 'u1', 'sair-1']);

  const logged = [];
  const broken = { record: async () => Promise.reject(new Error('banco fora')), list: async () => [] };
  const { service: fragile } = await setup({ audit: broken, logger: { error: (message) => logged.push(message) } });
  await fragile.logout({ userId: 'u1', correlationId: 'c' }); // não lança
  assert.equal(logged.length, 1);
});
