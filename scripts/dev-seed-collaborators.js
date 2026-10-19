// SOMENTE DEVELOPMENT: colaboradores FICTÍCIOS para o QA da lista (F38). Cadastrados pelo caso de uso real, em nome do
// usuário fictício rh.ficticio, que cadastra (1.1-A1, T-11); os desligamentos em nome do dp.ficticio (rode antes
// `npm run db:seed:dev`). Idempotente. Nenhum dado real.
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
  const credentials = createPrismaCredentialStore(createPrismaContext(prisma));
  const rh = await credentials.findByLogin('rh.ficticio');
  const dp = await credentials.findByLogin('dp.ficticio');
  if (!rh || !dp) {
    throw new Error('Usuários rh.ficticio e dp.ficticio não existem: rode antes "npm run db:seed:dev".');
  }

  await seedFictitiousCollaborators({
    prisma,
    environment: config.environment,
    rhUserId: rh.userId,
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
