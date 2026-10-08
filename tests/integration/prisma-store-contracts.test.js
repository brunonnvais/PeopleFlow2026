// Contratos das portas com os adaptadores Prisma em MySQL 8.4 real (banco descartável pf_test_*, migrations aplicadas).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { defineStoreContracts } from '../contracts/store-contracts.js';
import { createTestDatabase } from '../helpers/test-database.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaAuditStore } from '../../src/server/adapters/prisma/prisma-audit-store.js';
import { createPrismaParameterStore } from '../../src/server/adapters/prisma/prisma-parameter-store.js';
import { createPrismaCollaboratorStore } from '../../src/server/adapters/prisma/prisma-collaborator-store.js';
import { createPrismaImportExecutionStore } from '../../src/server/adapters/prisma/prisma-import-execution-store.js';
import { createPrismaEsocialEventStore } from '../../src/server/adapters/prisma/prisma-esocial-event-store.js';

let database;
before(async () => {
  database = await createTestDatabase();
});
after(async () => {
  await database?.drop();
});

const TABLES = [
  'user_profiles',
  'profile_grants',
  'users',
  'profiles',
  'parameter_values',
  'collaborators',
  'import_executions',
  'esocial_events',
];

/** Cada contrato começa com tabelas vazias (a trilha de auditoria não pode ser apagada: recria-se o banco só para ela). */
async function clean() {
  for (const table of TABLES) {
    await database.prisma.$executeRawUnsafe(`DELETE FROM \`${table}\``);
  }
}

defineStoreContracts('prisma/mysql', async () => {
  await clean();
  const context = createPrismaContext(database.prisma);
  let audit = createPrismaAuditStore(context);
  // A trilha é append-only (trigger): para o contrato da auditoria, um banco novo isolado.
  let auditDatabase = null;
  return {
    access: createPrismaAccessStore(context),
    get audit() {
      return {
        async append(entry) {
          auditDatabase ??= await createTestDatabase();
          audit = createPrismaAuditStore(createPrismaContext(auditDatabase.prisma));
          return audit.append(entry);
        },
        list: (filter) => audit.list(filter),
      };
    },
    parameters: createPrismaParameterStore(context),
    collaborators: createPrismaCollaboratorStore(context),
    executions: createPrismaImportExecutionStore(context),
    esocial: createPrismaEsocialEventStore(context),
    cleanup: async () => auditDatabase?.drop(),
  };
});

test('[prisma/mysql] trilha append-only NO BANCO: UPDATE e DELETE por SQL direto são recusados', async () => {
  const store = createPrismaAuditStore(createPrismaContext(database.prisma));
  await store.append({
    id: 'a-sql',
    occurredAt: '2026-10-08T12:00:00.000Z',
    actorUserId: 'u1',
    operation: 'update',
    entityType: 'collaborator',
    entityId: 'c1',
    before: null,
    after: { salary: 5000 },
    sensitiveFields: ['salary'],
    correlationId: 'corr',
    context: {},
  });
  const sql = await database.sql();
  try {
    await assert.rejects(sql.query("UPDATE audit_entries SET actor_user_id = 'outro' WHERE id = 'a-sql'"), /append-only/);
    await assert.rejects(sql.query("DELETE FROM audit_entries WHERE id = 'a-sql'"), /append-only/);
  } finally {
    await sql.end();
  }

  assert.equal((await store.list({ entityId: 'c1' }))[0].actorUserId, 'u1');
});

test('[prisma/mysql] system_key imutável NO BANCO: UPDATE por SQL direto é recusado', async () => {
  await clean();
  const access = createPrismaAccessStore(createPrismaContext(database.prisma));
  await access.insertProfile({ id: 'p-dp', systemKey: 'system:dp', code: 'DP', name: 'DP', active: true, version: 1 });
  await access.insertProfile({ id: 'p-x', systemKey: null, code: 'X', name: 'X', active: true, version: 1 });
  const sql = await database.sql();
  try {
    await assert.rejects(sql.query("UPDATE profiles SET system_key = NULL WHERE id = 'p-dp'"), /imutavel/);
    await assert.rejects(sql.query("UPDATE profiles SET system_key = 'system:dp2' WHERE id = 'p-x'"), /imutavel/);
    await sql.query("UPDATE profiles SET name = 'DP renomeado' WHERE id = 'p-dp'");
  } finally {
    await sql.end();
  }
});
