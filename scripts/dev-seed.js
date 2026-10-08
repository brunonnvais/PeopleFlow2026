// SOMENTE DEVELOPMENT: perfis oficiais (seed de F35) e usuários FICTÍCIOS, um por perfil, para usar o login localmente.
// A senha vem de PF_DEV_USERS_PASSWORD (no .env, fora do Git) e nunca é exibida. Idempotente: rodar de novo só
// redefine a senha. Nenhum dado real.
import { randomUUID } from 'node:crypto';
import { loadConfig } from '../src/server/config.js';
import { createPrismaClient, createPrismaContext } from '../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from '../src/server/adapters/prisma/prisma-credential-store.js';
import { applyInitialAccessSeed } from '../src/server/core/access/seed.js';
import { hashPassword } from '../src/server/core/auth/password.js';

const FICTITIOUS_USERS = [
  { login: 'admin.ficticio', profile: 'ADMIN' },
  { login: 'rh.ficticio', profile: 'RH' },
  { login: 'dp.ficticio', profile: 'DP' },
  { login: 'gestor.ficticio', profile: 'GESTOR' },
  { login: 'colaborador.ficticio', profile: 'COLABORADOR' },
];

const config = loadConfig();
if (config.environment !== 'development') {
  console.error('ABORTADO: o seed de usuários fictícios só roda com PF_ENV=development.');
  process.exit(1);
}

const password = process.env.PF_DEV_USERS_PASSWORD ?? '';
const prisma = createPrismaClient(config);
try {
  const context = createPrismaContext(prisma);
  const access = createPrismaAccessStore(context);
  const credentials = createPrismaCredentialStore(context);
  const passwordHash = await hashPassword(password); // aplica a política mínima (12+ caracteres)

  if ((await access.listProfiles()).length === 0) {
    await applyInitialAccessSeed(access, randomUUID);
    console.log('Perfis oficiais criados (ADMIN, RH, DP, GESTOR, COLABORADOR).');
  }

  const profileIdByCode = new Map((await access.listProfiles()).map((profile) => [profile.code, profile.id]));
  for (const { login, profile } of FICTITIOUS_USERS) {
    const existing = await credentials.findByLogin(login);
    const userId = existing?.userId ?? randomUUID();
    await access.saveUser({ id: userId, active: true, profileIds: [profileIdByCode.get(profile)] });
    await credentials.setCredentials(userId, login, passwordHash);
    console.log(`${existing ? 'Atualizado' : 'Criado'}: ${login} (${profile})`);
  }

  console.log('Senha: a de PF_DEV_USERS_PASSWORD no seu .env (não exibida).');
} catch (error) {
  console.error('Seed não concluído:', error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
