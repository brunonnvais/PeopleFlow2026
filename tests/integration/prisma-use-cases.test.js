// Casos de uso do núcleo sobre Prisma/MySQL real: transação serializável, atomicidade, concorrência e trilha no banco.
// Dados SINTÉTICOS. Banco descartável pf_test_* (nunca Development).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDatabase } from '../helpers/test-database.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaAuditStore } from '../../src/server/adapters/prisma/prisma-audit-store.js';
import { createAuthorizer, unionOfActiveProfiles } from '../../src/server/core/access/authorizer.js';
import { applyInitialAccessSeed } from '../../src/server/core/access/seed.js';
import { createAccessAdminService } from '../../src/server/core/access/access-admin-service.js';
import { createAuditTrail } from '../../src/server/core/audit/audit-trail.js';
import { createProvisionalDirectGate } from '../../src/server/core/audit/change-gate.js';
import { sequentialIds } from '../helpers/synthetic.js';

let database;
before(async () => {
  database = await createTestDatabase();
});
after(async () => {
  await database?.drop();
});

/** Mundo sobre Prisma: seed de acesso, usuários fictícios, auditoria no banco, transação serializável. */
async function prismaWorld({ gate } = {}) {
  const prefix = Math.random().toString(36).slice(2, 8);
  const context = createPrismaContext(database.prisma);
  const store = createPrismaAccessStore(context);
  for (const table of ['user_profiles', 'profile_grants', 'users', 'profiles', 'collaborators', 'import_executions']) {
    await database.prisma.$executeRawUnsafe(`DELETE FROM \`${table}\``);
  }

  const profileIds = await applyInitialAccessSeed(store, sequentialIds(`${prefix}-profile`));
  await store.saveUser({ id: 'u-admin', active: true, profileIds: [profileIds.get('ADMIN')] });
  await store.saveUser({ id: 'u-dp', active: true, profileIds: [profileIds.get('DP')] });
  const audit = createAuditTrail({ store: createPrismaAuditStore(context), newId: sequentialIds(`${prefix}-audit`) });
  const deps = {
    authorizer: createAuthorizer({ store, combineProfiles: unionOfActiveProfiles }),
    gate: gate ?? createProvisionalDirectGate({ environment: 'test' }),
    audit,
    transaction: context.transaction,
  };
  return { prefix, context, store, profileIds, deps };
}

test('[prisma/mysql] duas revogações simultâneas não removem juntas os dois últimos administradores', async () => {
  const world = await prismaWorld();
  const service = createAccessAdminService({ ...world.deps, store: world.store, newId: sequentialIds(`${world.prefix}-new`) });
  const admin = { userId: 'u-admin' };
  const backup = await service.createProfile(admin, { code: 'ADMIN_2', name: 'Administrador reserva' }, 'c1');
  await service.grant(admin, backup.id, 'access-profiles', 'edit', 'c2');
  await world.store.saveUser({ id: 'u-admin-2', active: true, profileIds: [backup.id] });

  const results = await Promise.allSettled([
    service.revoke(admin, world.profileIds.get('ADMIN'), 'access-profiles', 'edit', 'c3'),
    service.revoke({ userId: 'u-admin-2' }, backup.id, 'access-profiles', 'edit', 'c4'),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const rejected = results.find((r) => r.status === 'rejected');
  assert.ok(['last-administrator', 'concurrency-conflict'].includes(rejected.reason.code), rejected.reason.message);
  const adminGrants = (await world.store.listGrants()).filter((g) => g.module === 'access-profiles' && g.action === 'edit');
  assert.equal(adminGrants.length, 1);
});

// A carga (tudo ou nada, reexecução sem duplicar, trilha por registro e por lote, envios simultâneos) é testada sobre a
// composição real, com a conferência e a aprovação por outra pessoa (b4): tests/integration/initial-load-http.test.js.
