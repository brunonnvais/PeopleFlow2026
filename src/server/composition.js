// Montagem da aplicação sobre Prisma/MySQL: repositórios, login e app Express. Usada pelo ponto de entrada (index.js) e
// pelo teste de integração dos usuários fictícios, para que o teste exercite a mesma composição do servidor real.
import { createApp } from './http/app.js';
import { createPrismaContext } from './adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from './adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from './adapters/prisma/prisma-credential-store.js';
import { createJwtSessions } from './adapters/auth/jwt-sessions.js';
import { createAttemptLimiter } from './core/auth/attempt-limiter.js';
import { createAuthenticationService } from './core/auth/authentication-service.js';
import { createCurrentUserReader } from './core/auth/current-user.js';
import { createAuthorizer, unionOfActiveProfiles } from './core/access/authorizer.js';
import { createPrismaCollaboratorStore } from './adapters/prisma/prisma-collaborator-store.js';
import { createCollaboratorListService } from './core/collaborators/collaborator-list-service.js';
import { createCollaboratorRoutes } from './http/collaborator-routes.js';

/**
 * @param {{ prisma: object, logger: object,
 *           config: { trustProxy: string, auth: { jwtSecret: string, sessionMinutes: number, maxSessionHours: number,
 *                     publicOrigin: string|null } } }} deps
 */
export function composeApp({ prisma, logger, config }) {
  const context = createPrismaContext(prisma);
  const accessStore = createPrismaAccessStore(context);
  const credentials = createPrismaCredentialStore(context);
  // P-47: união das permissões dos perfis ativos ([ASSUNÇÃO FUNCIONAL TEMPORÁRIA], a mesma do núcleo M0-B0).
  const authorizer = createAuthorizer({ store: accessStore, combineProfiles: unionOfActiveProfiles });

  return createApp({
    logger,
    trustProxy: config.trustProxy,
    apiRoutes: [
      createCollaboratorRoutes({
        listService: createCollaboratorListService({ store: createPrismaCollaboratorStore(context), authorizer }),
        logger,
      }),
    ],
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
      describeUser: createCurrentUserReader({ accessStore, credentials, authorizer }),
      publicOrigin: config.auth.publicOrigin,
    },
  });
}
