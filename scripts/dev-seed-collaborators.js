// SOMENTE DEVELOPMENT: colaboradores FICTÍCIOS para o QA da lista (F38). Cadastrados pelo caso de uso real, em nome do
// usuário fictício dp.ficticio (rode antes `npm run db:seed:dev`). Idempotente. Nenhum dado real.
import { loadConfig } from '../src/server/config.js';
import { createPrismaClient, createPrismaContext } from '../src/server/adapters/prisma/prisma-context.js';
import { createPrismaCredentialStore } from '../src/server/adapters/prisma/prisma-credential-store.js';
import { seedFictitiousCollaborators } from './lib/fictitious-collaborators.js';

const config = loadConfig();
if (config.environment !== 'development') {
  console.error('ABORTADO: o seed de colaboradores fictícios só roda com PF_ENV=development.');
  process.exit(1);
}

const prisma = createPrismaClient(config);
try {
  const dp = await createPrismaCredentialStore(createPrismaContext(prisma)).findByLogin('dp.ficticio');
  if (!dp) {
    throw new Error('Usuário dp.ficticio não existe: rode antes "npm run db:seed:dev".');
  }

  await seedFictitiousCollaborators({
    prisma,
    environment: config.environment,
    dpUserId: dp.userId,
    count: 60,
    log: (line) => console.log(line),
  });
} catch (error) {
  console.error('Seed não concluído:', error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
