// Casos de uso do núcleo sobre Prisma/MySQL real: transação serializável, atomicidade, concorrência e trilha no banco.
// Dados SINTÉTICOS. Banco descartável pf_test_* (nunca Development).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTestDatabase } from '../helpers/test-database.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaAuditStore } from '../../src/server/adapters/prisma/prisma-audit-store.js';
import { createPrismaCollaboratorStore } from '../../src/server/adapters/prisma/prisma-collaborator-store.js';
import { createPrismaImportExecutionStore } from '../../src/server/adapters/prisma/prisma-import-execution-store.js';
import { createAuthorizer, unionOfActiveProfiles } from '../../src/server/core/access/authorizer.js';
import { applyInitialAccessSeed } from '../../src/server/core/access/seed.js';
import { createAccessAdminService } from '../../src/server/core/access/access-admin-service.js';
import { createAuditTrail } from '../../src/server/core/audit/audit-trail.js';
import { createProvisionalDirectGate } from '../../src/server/core/audit/change-gate.js';
import { createCollaboratorService } from '../../src/server/core/collaborators/collaborator-service.js';
import { collaboratorKey } from '../../src/server/core/collaborators/collaborator.js';
import { createImportEngine } from '../../src/server/core/import/import-engine.js';
import { COLLABORATOR_LAYOUT, createCollaboratorImportTarget } from '../../src/server/core/import/collaborator-import.js';
import { csvTableReader } from '../../src/server/adapters/csv/csv-table-reader.js';
import { ChangeNotApprovedError } from '../../src/server/core/shared/errors.js';
import { sequentialIds } from '../helpers/synthetic.js';

const FIXTURE = readFileSync(new URL('../fixtures/import/colaboradores-sinteticos.csv', import.meta.url), 'utf8');
const source = (content) => ({ fileName: 'colaboradores.csv', format: 'csv', origin: 'synthetic', content });
const confirmation = { declaredCount: 5, sampleReviewed: true };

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

function importStack(world, commitPolicy, gate = world.deps.gate) {
  const collaborators = createCollaboratorService({
    ...world.deps,
    gate,
    store: createPrismaCollaboratorStore(world.context),
    newId: sequentialIds(`${world.prefix}-colab`),
    keyOf: collaboratorKey, // v2.4, D55
    unitRequired: false, // política de TESTE (P-34)
  });
  const engine = createImportEngine({
    ...world.deps,
    gate,
    layout: COLLABORATOR_LAYOUT,
    target: createCollaboratorImportTarget(collaborators),
    commitPolicy,
    executions: createPrismaImportExecutionStore(world.context),
    tableReader: csvTableReader,
    newId: sequentialIds(`${world.prefix}-exec`),
  });
  return { collaborators, engine };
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

test('[prisma/mysql] "tudo ou nada": portão recusa a 3ª linha → rollback de linhas, auditoria e situação da execução', async () => {
  const world = await prismaWorld();
  let count = 0;
  const refusingThird = {
    kind: 'test-refusing-nth',
    d10Compliant: false,
    async ensureCanApplyNow(request) {
      if (request.module === 'collaborators' && (count += 1) === 3) throw new ChangeNotApprovedError();
      return { approvalRef: null };
    },
  };
  const { engine } = importStack(world, 'all-or-nothing', refusingThird);
  const auditBefore = (await world.deps.audit.list()).length;
  const { executionId } = await engine.preview({ userId: 'u-dp' }, source(FIXTURE));
  await assert.rejects(engine.confirm({ userId: 'u-dp' }, executionId, confirmation, 'c'), ChangeNotApprovedError);

  assert.equal(await database.prisma.collaborator.count(), 0);
  assert.equal((await world.deps.audit.list()).length, auditBefore);
  assert.equal((await database.prisma.importExecution.findUnique({ where: { id: executionId } })).status, 'previewed');
});

test('[prisma/mysql] importação completa, reexecução idempotente e trilha no banco por registro e por lote', async () => {
  const world = await prismaWorld();
  const { engine } = importStack(world, 'all-or-nothing');
  const dp = { userId: 'u-dp' };
  const first = await engine.preview(dp, source(FIXTURE));
  const result = await engine.confirm(dp, first.executionId, confirmation, 'corr-lote');
  assert.equal(result.created, 5);
  assert.equal(await database.prisma.collaborator.count(), 5);

  const again = await engine.preview(dp, source(FIXTURE));
  assert.equal(again.alreadyCommittedExecutionId, first.executionId);
  assert.equal((await engine.confirm(dp, again.executionId, confirmation, 'c2')).created, 0);
  assert.equal(await database.prisma.collaborator.count(), 5);

  const trail = await world.deps.audit.list({ correlationId: 'corr-lote' });
  assert.equal(trail.filter((e) => e.entityType === 'collaborator').length, 5);
  assert.equal(trail.filter((e) => e.entityType === 'import-execution').length, 1);
  assert.ok(trail.every((e) => e.context.batchId === first.executionId));
});

test('[prisma/mysql] duas confirmações simultâneas da mesma prévia: só uma grava', async () => {
  const world = await prismaWorld();
  const { engine } = importStack(world, 'valid-rows-only');
  const dp = { userId: 'u-dp' };
  const { executionId } = await engine.preview(dp, source(FIXTURE));
  const results = await Promise.allSettled([
    engine.confirm(dp, executionId, confirmation, 'c1'),
    engine.confirm(dp, executionId, confirmation, 'c2'),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const rejected = results.find((r) => r.status === 'rejected');
  assert.ok(['already-committed', 'concurrency-conflict'].includes(rejected.reason.code), rejected.reason.message);
  assert.equal(await database.prisma.collaborator.count(), 5);
});
