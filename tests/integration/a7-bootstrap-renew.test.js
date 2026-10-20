// 1.1-A7 / U-5 (Bruno, 20/10) — renovar a provisória do comando inicial sobre Prisma e MySQL 8.4 (banco descartável pf_test_*;
// nunca Development): grava a senha nova e a trilha numa transação, derruba a sessão, recusa quem já tem senha definitiva.
// E-mails FICTÍCIOS; as senhas ficam só no "arquivo" (memória do teste).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDatabase } from '../helpers/test-database.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from '../../src/server/adapters/prisma/prisma-credential-store.js';
import { createPrismaAuditStore } from '../../src/server/adapters/prisma/prisma-audit-store.js';
import { createAuditTrail } from '../../src/server/core/audit/audit-trail.js';
import { verifyPassword } from '../../src/server/core/auth/password.js';
import { bootstrapInitialUsers, renewBootstrapPassword } from '../../scripts/lib/bootstrap-users.js';

let database;
let deps;
const secrets = new Map();

before(async () => {
  database = await createTestDatabase();
  const context = createPrismaContext(database.prisma);
  deps = {
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    audit: createAuditTrail({ store: createPrismaAuditStore(context) }),
    transaction: context.transaction,
    writeSecret: (file, content) => secrets.set(file, content),
  };
});

after(async () => {
  await database?.drop();
});

const provisionalIn = (file) => /troca obrigatória no 1º acesso\): (\S+)/.exec(secrets.get(file))[1];

test('A7-TC-052 MySQL: renova a provisória de quem não fez o 1º acesso (senha nova, sessão nova, trilha U-1 sem a senha); recusa senha definitiva', async () => {
  await bootstrapInitialUsers({
    ...deps,
    people: [
      { email: 'admin.renova@exemplo.test', groups: ['ADMIN'], file: 'a.txt' },
      { email: 'diretoria.renova@exemplo.test', groups: ['DIRETORIA'], file: 'd.txt' },
    ],
  });
  const first = provisionalIn('d.txt');
  const before = await deps.credentials.findByLogin('diretoria.renova@exemplo.test');
  await renewBootstrapPassword({ ...deps, email: 'diretoria.renova@exemplo.test', file: 'd2.txt' });
  const after = await deps.credentials.findByLogin('diretoria.renova@exemplo.test');
  assert.ok(await verifyPassword(provisionalIn('d2.txt'), after.passwordHash));
  assert.equal(await verifyPassword(first, after.passwordHash), false);
  assert.ok(after.sessionVersion > before.sessionVersion);
  const rows = await database.prisma.$queryRawUnsafe(
    "SELECT `after`, `context` FROM `audit_entries` WHERE `entity_type` = 'user' AND `entity_id` = ?",
    after.userId,
  );
  const renewal = rows.find((row) => row.context.origin === 'bootstrap-renew');
  assert.deepEqual([renewal.context.exception, renewal.after.password], ['U-1', 'provisória renovada pelo comando inicial']);
  assert.ok(!JSON.stringify(rows).includes(provisionalIn('d2.txt')));

  await database.prisma.$executeRawUnsafe("UPDATE `users` SET `must_change_password` = 0 WHERE `login` = 'admin.renova@exemplo.test'");
  await assert.rejects(renewBootstrapPassword({ ...deps, email: 'admin.renova@exemplo.test', file: 'a2.txt' }), /senha definitiva/);
  assert.equal(secrets.has('a2.txt'), false);
});
