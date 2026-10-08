// Prepara o banco do E2E (pf_test_e2e — banco de TESTE descartável, nunca Development): migrations do Prisma,
// perfis oficiais e um usuário FICTÍCIO com senha aleatória gerada a cada execução (nada no Git).
// O servidor do Playwright conecta só na primeira consulta, então a ordem entre este setup e o servidor não importa.
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { assertDatabaseMatchesEnvironment } from '../../src/server/db-guard.js';
import { createPrismaClient, createPrismaContext, databaseUrl } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from '../../src/server/adapters/prisma/prisma-credential-store.js';
import { applyInitialAccessSeed } from '../../src/server/core/access/seed.js';
import { hashPassword } from '../../src/server/core/auth/password.js';
import { E2E_DATABASE, e2eDatabase } from './e2e-database.js';

export default async function globalSetup() {
  assertDatabaseMatchesEnvironment('test', E2E_DATABASE);
  const database = e2eDatabase();
  const admin = await mysql.createConnection({
    host: database.host,
    port: database.port,
    user: database.user,
    password: database.password,
  });
  await admin.query(`CREATE DATABASE IF NOT EXISTS \`${E2E_DATABASE}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin`);
  await admin.end();

  execFileSync(
    process.execPath,
    [fileURLToPath(new URL('../../node_modules/prisma/build/index.js', import.meta.url)), 'migrate', 'deploy'],
    {
      cwd: fileURLToPath(new URL('../../', import.meta.url)),
      env: { ...process.env, DATABASE_URL: databaseUrl(database) },
      stdio: 'pipe',
    },
  );

  const prisma = createPrismaClient({ environment: 'test', database });
  try {
    for (const table of ['user_profiles', 'profile_grants', 'users', 'profiles']) {
      await prisma.$executeRawUnsafe(`DELETE FROM \`${table}\``);
    }

    const context = createPrismaContext(prisma);
    const access = createPrismaAccessStore(context);
    const profileIds = await applyInitialAccessSeed(access, randomUUID);
    const password = `E2e-${randomBytes(12).toString('base64url')}`;
    const userId = randomUUID();
    await access.saveUser({ id: userId, active: true, profileIds: [profileIds.get('DP')] });
    await createPrismaCredentialStore(context).setCredentials(userId, 'e2e.dp', await hashPassword(password));
    process.env.PF_E2E_LOGIN = 'e2e.dp';
    process.env.PF_E2E_PASSWORD = password;
  } finally {
    await prisma.$disconnect();
  }
}
