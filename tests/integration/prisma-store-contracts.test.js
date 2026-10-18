// Contratos das portas com os adaptadores Prisma em MySQL 8.4 real (banco descartável pf_test_*, migrations aplicadas).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { defineCredentialContracts, defineStoreContractRegressions, defineStoreContracts } from '../contracts/store-contracts.js';
import { defineCollaboratorQueryContracts } from '../contracts/collaborator-query-contracts.js';
import { createPrismaCredentialStore } from '../../src/server/adapters/prisma/prisma-credential-store.js';
import { ConcurrencyError } from '../../src/server/core/shared/errors.js';
import { createTestDatabase } from '../helpers/test-database.js';
import { TEST_REGIME_TAGS } from '../helpers/synthetic.js';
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

  // 1.1-B (46): as etiquetas de regime fictícias das massas (o nome do regime vem delas).
  await database.prisma.$executeRawUnsafe("DELETE FROM `hr_records` WHERE `register` = 'regime-tags'");
  await database.prisma.hrRecord.createMany({
    data: TEST_REGIME_TAGS.map((tag) => ({
      ...tag,
      register: 'regime-tags',
      uniqueKey: tag.name.toUpperCase(),
      active: true,
      data: {},
      version: 1,
    })),
  });
}

const prismaStores = async () => {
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
        listPage: (filter) => audit.listPage(filter),
      };
    },
    parameters: createPrismaParameterStore(context),
    collaborators: createPrismaCollaboratorStore(context),
    executions: createPrismaImportExecutionStore(context),
    esocial: createPrismaEsocialEventStore(context),
    cleanup: async () => auditDatabase?.drop(),
  };
};

defineStoreContracts('prisma/mysql', prismaStores);
defineStoreContractRegressions('prisma/mysql', prismaStores);
defineCredentialContracts('prisma/mysql', async () => {
  await clean();
  const context = createPrismaContext(database.prisma);
  return { access: createPrismaAccessStore(context), credentials: createPrismaCredentialStore(context) };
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

test('[prisma/mysql] dois contextos sobre o mesmo cliente enxergam a MESMA transação (rollback desfaz as duas escritas)', async () => {
  await clean();
  const first = createPrismaContext(database.prisma);
  const second = createPrismaContext(database.prisma);
  assert.equal(first, second);
  const parameters = createPrismaParameterStore(second);
  await assert.rejects(
    first.transaction(async () => {
      await parameters.save({ key: 'teste.tx', value: 1, active: true, version: 1 }, 0);
      throw new Error('falha depois de gravar');
    }),
    /falha depois de gravar/,
  );
  assert.equal(await parameters.get('teste.tx'), null);
});

test('[prisma/mysql] erro comum com "1205"/"deadlock" no texto NÃO vira conflito de concorrência', async () => {
  const context = createPrismaContext(database.prisma);
  await assert.rejects(
    context.transaction(async () => {
      throw new Error('Linha 1205: valor inválido (deadlock no texto do usuário)');
    }),
    (error) => !(error instanceof ConcurrencyError) && /Linha 1205/.test(error.message),
  );
});

test('[prisma/mysql] triggers append-only instalados; TRUNCATE/DROP TRIGGER só são barrados por usuário de menor privilégio (limite documentado em db/README.md)', async () => {
  const sql = await database.sql();
  try {
    const [[{ triggers }]] = await sql.query(
      "SELECT COUNT(*) AS triggers FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() AND EVENT_OBJECT_TABLE = 'audit_entries'",
    );
    assert.equal(Number(triggers), 2);
  } finally {
    await sql.end();
  }
});

defineCollaboratorQueryContracts('MySQL', async () => {
  await clean();
  return { collaborators: createPrismaCollaboratorStore(createPrismaContext(database.prisma)) };
});
