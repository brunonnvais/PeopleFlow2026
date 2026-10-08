// Ponto de entrada do servidor (Express — padrão da casa). Raiz de composição: liga configuração, Prisma/MySQL,
// repositórios e casos de uso. Runtime: Node.js (padrão da casa; formalizar D30 com o Tadeu). Versão 24 LTS mantida.
import { createServer } from 'node:http';
import { loadConfig } from './config.js';
import { createLogger } from './logger.js';
import { createApp } from './http/app.js';
import { createPrismaClient, createPrismaContext } from './adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from './adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from './adapters/prisma/prisma-credential-store.js';
import { createJwtSessions } from './adapters/auth/jwt-sessions.js';
import { createAttemptLimiter } from './core/auth/attempt-limiter.js';
import { createAuthenticationService } from './core/auth/authentication-service.js';
import { createCurrentUserReader } from './core/auth/current-user.js';

const logger = createLogger({ level: process.env.PF_LOG_LEVEL ?? 'info' });

let config;
try {
  config = loadConfig();
  if (!config.auth.jwtSecret) {
    throw new Error('PF_JWT_SECRET ausente: o login não funciona sem ele (veja .env.example).');
  }
} catch (error) {
  logger.error('Configuração inválida; o servidor não foi iniciado.', { error });
  process.exit(1);
}

const prisma = createPrismaClient(config);
const context = createPrismaContext(prisma);
const accessStore = createPrismaAccessStore(context);
const credentials = createPrismaCredentialStore(context);

const app = createApp({
  logger,
  trustProxy: config.trustProxy,
  auth: {
    service: createAuthenticationService({
      credentials,
      accountLimiter: createAttemptLimiter({ maxAttempts: 5 }), // por origem + login
      originLimiter: createAttemptLimiter({ maxAttempts: 30 }), // por origem, qualquer login
    }),
    sessions: createJwtSessions({
      secret: config.auth.jwtSecret,
      sessionMinutes: config.auth.sessionMinutes,
      maxSessionHours: config.auth.maxSessionHours,
    }),
    sessionState: credentials,
    describeUser: createCurrentUserReader({ accessStore, credentials }),
    publicOrigin: config.auth.publicOrigin,
  },
});

const server = createServer(app);
server.listen(config.port, '127.0.0.1', () => {
  logger.info('PeopleFlow iniciado.', { environment: config.environment, port: config.port });
});

const shutdown = (signal) => {
  logger.info('Encerrando.', { signal });
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
