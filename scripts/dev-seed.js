// SOMENTE DEVELOPMENT: perfis oficiais (seed de F35) e usuários FICTÍCIOS, um por perfil, para usar o login localmente.
// A senha vem de PF_DEV_USERS_PASSWORD (no .env, fora do Git) e nunca é exibida. Idempotente: rodar de novo só
// redefine a senha. Nenhum dado real. A lógica do seed está em lib/fictitious-users.js (também usada pelo teste).
import { randomUUID } from 'node:crypto';
import { loadConfig } from '../src/server/config.js';
import { createPrismaClient, createPrismaContext } from '../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from '../src/server/adapters/prisma/prisma-credential-store.js';
import { seedFictitiousUsers } from './lib/fictitious-users.js';
import { seedFictitiousCompanies } from './lib/fictitious-collaborators.js';

const config = loadConfig();
// b10: também na homologação (primeiro acesso de quem administra; senha própria do .env da homologação).
if (config.environment !== 'development' && config.environment !== 'homologacao') {
  console.error('ABORTADO: o seed de usuários fictícios só roda com PF_ENV=development ou homologacao.');
  process.exit(1);
}

const prisma = createPrismaClient(config);
try {
  const context = createPrismaContext(prisma);
  await seedFictitiousUsers({
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    password: process.env.PF_DEV_USERS_PASSWORD ?? '',
    newId: randomUUID,
    log: (line) => console.log(line),
  });
  // b8: empresas fictícias (FIC-01, FIC-02) em "Empresas do grupo", se ainda não houver nenhuma.
  if (await seedFictitiousCompanies({ prisma, environment: config.environment }))
    console.log('Empresas fictícias cadastradas (FIC-01, FIC-02).');
  console.log('Senha: a de PF_DEV_USERS_PASSWORD no seu .env (não exibida).');
} catch (error) {
  console.error('Seed não concluído:', error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
