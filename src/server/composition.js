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
import { createPrismaAuditStore } from './adapters/prisma/prisma-audit-store.js';
import { createAuditTrail } from './core/audit/audit-trail.js';
import { DIRECT_GATE_ENVIRONMENTS, selectChangeGate } from './core/audit/change-gate.js';
import { createCollaboratorService } from './core/collaborators/collaborator-service.js';
import { collaboratorKey } from './core/collaborators/collaborator.js';
import { createCollaboratorHistoryService } from './core/collaborators/collaborator-history.js';
import { createAccessAdminService } from './core/access/access-admin-service.js';
import { createProfileListService } from './core/access/profile-list.js';
import { createProfileHistoryService } from './core/access/profile-history.js';
import { createProfileRoutes } from './http/profile-routes.js';
import { createImportRoutes } from './http/import-routes.js';
import { createPrismaImportExecutionStore } from './adapters/prisma/prisma-import-execution-store.js';
import { createCollaboratorImportPreview } from './collaborator-import-preview.js';
import { createEsocialRoutes } from './http/esocial-routes.js';
import { createEsocialCheckPreview } from './esocial-check-preview.js';

/**
 * Políticas obrigatórias do cadastro (F39) que dependem de decisão em aberto. SÓ em development/test, POLÍTICAS DE TESTE
 * declaradas — [ASSUNÇÃO TÉCNICA TEMPORÁRIA], nunca decisão: chave = matrícula (P-24/P-32) e unidade opcional (P-33/P-34).
 * Em qualquer outro ambiente: null → a escrita do cadastro fica indisponível (falha fechada) até a decisão.
 */
function collaboratorPoliciesFor(environment) {
  return DIRECT_GATE_ENVIRONMENTS.includes(environment) ? { keyOf: collaboratorKey, unitRequired: false } : null;
}

/**
 * @param {{ prisma: object, logger: object,
 *           config: { environment?: string, trustProxy: string, auth: { jwtSecret: string, sessionMinutes: number, maxSessionHours: number,
 *                     publicOrigin: string|null } } }} deps
 */
export function composeApp({ prisma, logger, config }) {
  const context = createPrismaContext(prisma);
  const accessStore = createPrismaAccessStore(context);
  const credentials = createPrismaCredentialStore(context);
  // P-47: união das permissões dos perfis ativos ([ASSUNÇÃO FUNCIONAL TEMPORÁRIA], a mesma do núcleo M0-B0).
  const authorizer = createAuthorizer({ store: accessStore, combineProfiles: unionOfActiveProfiles });
  const collaboratorStore = createPrismaCollaboratorStore(context);
  // D10: portão por ambiente — development/test aplica direto (NÃO cumpre D10); qualquer outro recusa toda escrita.
  const gate = selectChangeGate({ environment: config.environment });
  const policies = collaboratorPoliciesFor(config.environment);
  const writeService = policies
    ? createCollaboratorService({
        store: collaboratorStore,
        authorizer,
        gate,
        audit: createAuditTrail({ store: createPrismaAuditStore(context) }),
        transaction: context.transaction,
        ...policies,
      })
    : null;
  // F40 fase A: só a PRÉVIA, e só onde existem as políticas de TESTE do cadastro (development/test). Nos demais ambientes
  // a importação responde 503: o registro LGPD da carga ainda não existe (P-25/P-26). Sem política do lote (P-36).
  const importPreview = writeService
    ? createCollaboratorImportPreview({
        collaborators: writeService,
        keyLabel: 'Chave (CPF + empresa)', // v2.4, D55
        keyField: 'cpf',
        executions: createPrismaImportExecutionStore(context),
        authorizer,
        gate,
        audit: createAuditTrail({ store: createPrismaAuditStore(context) }),
        transaction: context.transaction,
        logger,
      })
    : { previewEngine: null, reportService: null };
  // F41 fase A: checagem eSocial só na leitura, com o leitor SINTÉTICO (não aprovado para XML real) e políticas de TESTE —
  // por isso só onde existem as políticas de teste do cadastro (development/test). Nos demais ambientes: 503.
  const esocialCheck = writeService
    ? createEsocialCheckPreview({ collaborators: writeService, executions: createPrismaImportExecutionStore(context), authorizer, logger })
    : null;
  const readUser = createCurrentUserReader({ accessStore, credentials, authorizer });
  // A tela mostra o aviso da D10 conforme o servidor (nunca por suposição do navegador). Nenhum modo cumpre D10.
  const d10 = {
    cumprida: gate.d10Compliant === true,
    modo: gate.kind === 'provisional-direct' ? 'aplica-direto-desenvolvimento' : 'recusa',
  };
  const describeUser = async (userId) => {
    const user = await readUser(userId);
    return user ? { ...user, d10 } : null;
  };

  return createApp({
    logger,
    trustProxy: config.trustProxy,
    apiRoutes: [
      createCollaboratorRoutes({
        listService: createCollaboratorListService({ store: collaboratorStore, authorizer }),
        writeService,
        historyService: createCollaboratorHistoryService({
          audit: createPrismaAuditStore(context),
          collaborators: collaboratorStore,
          authorizer,
          currentLoginOf: (userId) => credentials.findLoginByUserId(userId),
        }),
        authorizer,
        logger,
      }),
      // F35 fase A: perfis de acesso (mesmo portão D10 do cadastro: aplica direto em dev/teste, recusa nos demais).
      createProfileRoutes({
        adminService: createAccessAdminService({
          store: accessStore,
          authorizer,
          gate,
          audit: createAuditTrail({ store: createPrismaAuditStore(context) }),
          transaction: context.transaction,
        }),
        listService: createProfileListService({ store: accessStore, authorizer }),
        historyService: createProfileHistoryService({
          audit: createPrismaAuditStore(context),
          store: accessStore,
          authorizer,
          currentLoginOf: (userId) => credentials.findLoginByUserId(userId),
        }),
        authorizer,
        logger,
      }),
      createImportRoutes({ ...importPreview, authorizer, logger }),
      createEsocialRoutes({ checkService: esocialCheck, authorizer, logger }),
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
      describeUser,
      publicOrigin: config.auth.publicOrigin,
    },
  });
}
