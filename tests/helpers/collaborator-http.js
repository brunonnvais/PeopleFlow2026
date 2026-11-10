// Servidor HTTP de teste da API de colaboradores (F38/F39): app real, sessão real (login próprio), seed de F35 e
// repositórios em memória. Usuários FICTÍCIOS (<perfil>.ficticio) com senha aleatória gerada no teste.
// Opções: store (repositório de colaboradores), writable (monta a escrita com POLÍTICAS DE TESTE), gate (portão D10, vale
// também para os perfis — F35), queue (b1: monta a FILA de aprovação como na composição — portão da fila, executores e
// rotas /api/aprovacoes e /api/gestores-centro-custo). As rotas de perfis (F35) são montadas sempre.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { createApp } from '../../src/server/http/app.js';
import { createLogger } from '../../src/server/logger.js';
import { createCollaboratorRoutes } from '../../src/server/http/collaborator-routes.js';
import { createJwtSessions } from '../../src/server/adapters/auth/jwt-sessions.js';
import { hashPassword } from '../../src/server/core/auth/password.js';
import { createAttemptLimiter } from '../../src/server/core/auth/attempt-limiter.js';
import { createAuthenticationService } from '../../src/server/core/auth/authentication-service.js';
import { createCurrentUserReader } from '../../src/server/core/auth/current-user.js';
import { createCollaboratorListService } from '../../src/server/core/collaborators/collaborator-list-service.js';
import { createCollaboratorService } from '../../src/server/core/collaborators/collaborator-service.js';
import { collaboratorKey } from '../../src/server/core/collaborators/collaborator.js';
import { createCollaboratorHistoryService } from '../../src/server/core/collaborators/collaborator-history.js';
import { createAccessAdminService } from '../../src/server/core/access/access-admin-service.js';
import { createProfileListService } from '../../src/server/core/access/profile-list.js';
import { createProfileHistoryService } from '../../src/server/core/access/profile-history.js';
import { createProfileRoutes } from '../../src/server/http/profile-routes.js';
import { createImportRoutes } from '../../src/server/http/import-routes.js';
import { createEsocialRoutes } from '../../src/server/http/esocial-routes.js';
import { createEsocialCheckPreview } from '../../src/server/esocial-check-preview.js';
import { createCollaboratorImportPreview } from '../../src/server/collaborator-import-preview.js';
import { initialLoadExecutor } from '../../src/server/core/import/import-engine.js';
import { createLgpdService, lgpdExecutor } from '../../src/server/core/lgpd/lgpd-service.js';
import { createRestrictedAccessListService, createRestrictedAccessLog } from '../../src/server/core/lgpd/restricted-access.js';
import { createRetentionJob } from '../../src/server/core/lgpd/retention.js';
import { createLgpdRoutes } from '../../src/server/http/lgpd-routes.js';
import { companyExecutor, createCompanyService } from '../../src/server/core/companies/company-service.js';
import { createCompanyRoutes } from '../../src/server/http/company-routes.js';
import { createMemoryParameterStore } from '../../src/server/adapters/memory/memory-parameter-store.js';
import { createMemoryImportExecutionStore } from '../../src/server/adapters/memory/memory-import-execution-store.js';
import { createMemoryCredentialStore } from '../../src/server/adapters/memory/memory-credential-store.js';
import { createMemoryCollaboratorStore } from '../../src/server/adapters/memory/memory-collaborator-store.js';
import { createAccessWorld, USERS } from './access-world.js';
import { createApprovalService } from '../../src/server/core/approvals/approval-service.js';
import { createParameterService, parameterExecutor } from '../../src/server/core/parameters/parameter-service.js';
import { CENTRAL_DEADLINE_DAYS, PARAMETER_CATALOG } from '../../src/server/core/parameters/parameter-definitions.js';
import { createParameterRoutes } from '../../src/server/http/parameter-routes.js';
import { createApprovalQueueGate } from '../../src/server/core/approvals/approval-queue-gate.js';
import { createApprovalListService } from '../../src/server/core/approvals/approval-list-service.js';
import { costCenterManagerExecutor, createCostCenterManagerService } from '../../src/server/core/approvals/cost-center-manager-service.js';
import { collaboratorExecutor } from '../../src/server/core/collaborators/collaborator-service.js';
import { accessAdminExecutor } from '../../src/server/core/access/access-admin-service.js';
import { createApprovalRoutes } from '../../src/server/http/approval-routes.js';
import { createMemoryApprovalStore } from '../../src/server/adapters/memory/memory-approval-store.js';
import { createMemoryCostCenterManagerStore } from '../../src/server/adapters/memory/memory-cost-center-manager-store.js';
import { createUserDirectory } from '../../src/server/user-directory.js';
import { createAccountService } from '../../src/server/core/auth/account-service.js';
import { createUserAdminService, userAdminExecutor } from '../../src/server/core/users/user-admin-service.js';
import { createUserRoutes } from '../../src/server/http/user-routes.js';
import { createMemoryOutbox, createMemoryResetTokenStore } from '../../src/server/adapters/memory/memory-account-stores.js';
import { testCostCenters, testRegimeTags } from './synthetic.js';
import { payrollFields } from './collaborator-fixtures.js';

export async function withCollaboratorServer(
  run,
  { store: customStore, writable = false, gate: customGate, queue = false, pickIndex = null } = {},
) {
  const world = await createAccessWorld();
  // b5: relógio das regras de senha com a data simulada (como em desenvolvimento/teste) e a caixa de saída de e-mails.
  let offsetDays = 0;
  const passwordClock = () => new Date(Date.now() + offsetDays * 86_400_000);
  const credentials = world.track(createMemoryCredentialStore({ accessStore: world.store }));
  const outbox = world.track(createMemoryOutbox());
  const password = `Senha-${randomBytes(9).toString('base64url')}`;
  const hash = await hashPassword(password);
  for (const [key, user] of Object.entries(USERS)) {
    await credentials.setCredentials(user.id, `${key.toLowerCase()}.ficticio`, hash);
  }

  const store = customStore ?? world.track(createMemoryCollaboratorStore());
  if (!customStore) {
    for (const [n, status] of [
      [1, 'active'],
      [2, 'on-leave'],
      [3, 'active'],
    ]) {
      const record = {
        id: `c${n}`,
        ...payrollFields(n, { name: `Pessoa Fictícia 00${n}` }),
        registration: `T-00${n}`,
        admissionDate: '2024-03-01',
        // 1.1-ajustes-rh: c3 com outra função e outro turno — na edição, função e turno só vêm do que já está no cadastro
        jobFunction: n === 3 ? 'Operador' : 'Função',
        ...(n === 3 ? { shift: '3º turno' } : {}),
        employmentType: 'CLT',
        unit: 'Unidade A',
        status,
        version: 1,
      };
      await store.insert(record, collaboratorKey(record));
    }
  }

  // b1: com queue, o portão é o da FILA (como na composição); sem ele, o portão dos testes que aplica direto.
  const users = createUserDirectory({ accessStore: world.store, credentials });
  const managerStore = world.track(createMemoryCostCenterManagerStore());
  const approvals = queue
    ? createApprovalService({
        store: world.track(createMemoryApprovalStore()),
        managers: managerStore,
        users,
        authorizer: world.authorizer,
        audit: world.audit,
        transaction: world.transaction,
        deadlineDays: async () => (await parameterService.effective(CENTRAL_DEADLINE_DAYS)).value, // 1.1-C4.1
      })
    : null;
  const gate = customGate ?? (approvals ? createApprovalQueueGate({ approvals }) : undefined);
  // 1.1-C4.1 (F36): parametrização pela fila (o prazo da Central)
  const parameterService = createParameterService({
    catalog: PARAMETER_CATALOG,
    store: world.track(createMemoryParameterStore()),
    authorizer: world.authorizer,
    gate: gate ?? world.gate,
    audit: world.audit,
    transaction: world.transaction,
  });
  approvals?.registerExecutor('parameters', parameterExecutor(parameterService));
  const writeService = writable
    ? createCollaboratorService({
        store,
        authorizer: world.authorizer,
        gate: gate ?? world.gate,
        audit: world.audit,
        transaction: world.transaction,
        keyOf: collaboratorKey, // v2.4, D55: CPF + código da empresa
        unitRequired: false, // POLÍTICA DE TESTE (P-34)
        regimeTags: testRegimeTags, // 1.1-B (46)
        costCenters: testCostCenters, // QA da C: a cópia dos centros de custo
      })
    : null;
  const userService = createUserAdminService({
    accessStore: world.store,
    credentials,
    collaborators: store,
    authorizer: world.authorizer,
    gate: gate ?? world.gate,
    audit: world.audit,
    transaction: world.transaction,
    emailSender: outbox,
    appOrigin: 'http://peopleflow.test',
    clock: passwordClock,
  });
  const accountService = createAccountService({
    credentials,
    resetTokens: world.track(createMemoryResetTokenStore()),
    emailSender: outbox,
    clock: passwordClock,
    appOrigin: 'http://peopleflow.test',
    requestLimiter: createAttemptLimiter({ maxAttempts: 5 }),
    resetLimiter: createAttemptLimiter({ maxAttempts: 10 }),
    audit: world.audit,
    transaction: world.transaction,
  });
  const adminService = createAccessAdminService({
    store: world.store,
    authorizer: world.authorizer,
    gate: gate ?? world.gate,
    audit: world.audit,
    transaction: world.transaction,
    users,
  });
  const managers = createCostCenterManagerService({
    store: managerStore,
    costCenters: testCostCenters, // 1.1-C
    auditReader: world.auditStore,
    pendingFor: async (lockKey) => (approvals ? approvals.pendingFor(lockKey) : null),
    users,
    authorizer: world.authorizer,
    gate: gate ?? world.gate,
    audit: world.audit,
    transaction: world.transaction,
  });
  const lines = [];
  const logger = createLogger({ sink: (line) => lines.push(line) });
  // b7: registro LGPD, trilha de acesso a dado restrito e limpeza por retenção (como na composição).
  const lgpdService = createLgpdService({
    store: world.track(createMemoryParameterStore()),
    authorizer: world.authorizer,
    gate: gate ?? world.gate,
    audit: world.audit,
    transaction: world.transaction,
    approvals,
  });
  const restrictedAccess = createRestrictedAccessLog({ audit: world.audit });
  // b8: empresas do grupo. As duas fictícias do ajudante (FIC-01 e FIC-02) já vêm cadastradas com raízes de CNPJ fictícias.
  const companyStore = world.track(createMemoryParameterStore());
  await companyStore.save(
    {
      key: 'companies.registry',
      value: {
        companies: [
          { code: 'FIC-01', cnpjRoot: '99999991', name: 'Empresa Fictícia 01' },
          { code: 'FIC-02', cnpjRoot: '99999992', name: 'Empresa Fictícia 02' },
        ],
      },
      active: true,
      version: 1,
    },
    0,
  );
  const companyService = createCompanyService({
    store: companyStore,
    authorizer: world.authorizer,
    gate: gate ?? world.gate,
    audit: world.audit,
    transaction: world.transaction,
  });
  const executions = world.track(createMemoryImportExecutionStore());
  const retentionJob = createRetentionJob({
    executions,
    lgpd: lgpdService,
    audit: world.audit,
    logger,
    systemActor: 'sistema-retencao-lgpd',
    keepLayouts: ['colaboradores-cadastro-minimo'], // T-10 (Tadeu, 19/10): as cargas de colaboradores ficam para sempre
  });
  // F40: importador só com a escrita montada (políticas de TESTE), como na composição real.
  const importPreview = writeService
    ? createCollaboratorImportPreview({
        collaborators: writeService,
        keyLabel: 'Chave (CPF + empresa)', // v2.4, D55
        keyField: 'cpf',
        executions,
        authorizer: world.authorizer,
        gate: gate ?? world.gate,
        audit: world.audit,
        transaction: world.transaction,
        logger,
        realDataGate: (options) => lgpdService.readiness(options), // 1.1-F2: pela origem, como na composição
        ...(pickIndex ? { pickIndex } : {}),
      })
    : { previewEngine: null, reportService: null };
  if (approvals) {
    approvals.registerExecutor('access-profiles', accessAdminExecutor(adminService));
    approvals.registerExecutor('cost-center-managers', costCenterManagerExecutor(managers));
    approvals.registerExecutor('users', userAdminExecutor(userService));
    approvals.registerExecutor('lgpd', lgpdExecutor(lgpdService));
    approvals.registerExecutor('companies', companyExecutor(companyService));
    if (writeService) approvals.registerExecutor('collaborators', collaboratorExecutor(writeService));
    if (importPreview.previewEngine) {
      const load = initialLoadExecutor(importPreview.previewEngine);
      approvals.registerExecutor('imports', load.execute, load.hooks);
    }
  }

  const app = createApp({
    logger,
    auth: {
      service: createAuthenticationService({
        credentials,
        accountLimiter: createAttemptLimiter({ maxAttempts: 50 }),
        originLimiter: createAttemptLimiter({ maxAttempts: 100 }),
        clock: passwordClock,
      }),
      sessions: createJwtSessions({ secret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10 }),
      sessionState: credentials,
      describeUser: createCurrentUserReader({ accessStore: world.store, credentials, authorizer: world.authorizer }),
      accountService,
      passwordClock,
    },
    apiRoutes: [
      createCollaboratorRoutes({
        restrictedAccess,
        listService: createCollaboratorListService({
          store,
          authorizer: world.authorizer,
          // 1.1-A1 (Q-T2): como na composição — os centros de custo de que o usuário é gestor (registro da entrega C).
          teamCostCenters: async (userId) =>
            (await managerStore.list()).filter((entry) => entry.userId === userId).map((entry) => entry.costCenter),
        }),
        writeService,
        approvals,
        historyService: createCollaboratorHistoryService({
          audit: world.auditStore,
          collaborators: store,
          authorizer: world.authorizer,
          currentLoginOf: (userId) => credentials.findLoginByUserId(userId),
        }),
        authorizer: world.authorizer,
        logger,
      }),
      createProfileRoutes({
        adminService,
        listService: createProfileListService({ store: world.store, authorizer: world.authorizer }),
        historyService: createProfileHistoryService({
          audit: world.auditStore,
          store: world.store,
          authorizer: world.authorizer,
          currentLoginOf: (userId) => credentials.findLoginByUserId(userId),
        }),
        authorizer: world.authorizer,
        logger,
      }),
      createImportRoutes({
        ...importPreview,
        authorizer: world.authorizer,
        logger,
        restrictedAccess,
        realDataReadiness: (options) => lgpdService.readiness(options), // 1.1-E (AA-Q2); 1.1-F2: por origem
      }),
      createCompanyRoutes({ companyService, authorizer: world.authorizer }),
      createLgpdRoutes({
        lgpdService,
        accessList: createRestrictedAccessListService({ audit: world.audit, authorizer: world.authorizer }),
        authorizer: world.authorizer,
        logger,
      }),
      // F41 fase A: checagem eSocial só com a escrita montada (políticas de TESTE), como na composição real.
      createEsocialRoutes({
        checkService: writeService
          ? createEsocialCheckPreview({
              collaborators: writeService,
              executions: world.track(createMemoryImportExecutionStore()),
              authorizer: world.authorizer,
              logger,
              companyRegistry: () => companyService.registry(), // 1.1-A14
              realDataGate: () => lgpdService.readiness(),
            })
          : null,
        authorizer: world.authorizer,
        logger,
        realDataReadiness: () => lgpdService.readiness(), // 1.1-E (AA-Q2)
      }),
      createUserRoutes({
        userService,
        authorizer: world.authorizer,
        logger,
        devTools: {
          outbox,
          getOffsetDays: () => offsetDays,
          setOffsetDays: (days) => {
            offsetDays = days;
          },
        },
      }),
      ...(approvals
        ? [
            createApprovalRoutes({
              approvals,
              restrictedAccess,
              listService: createApprovalListService({ approvals }),
              managers,
              authorizer: world.authorizer,
              logger,
            }),
            createParameterRoutes({
              parameterService,
              catalog: PARAMETER_CATALOG,
              authorizer: world.authorizer,
              pendingFor: (lockKey) => approvals.pendingFor(lockKey),
              logger,
            }),
          ]
        : []),
    ],
  });
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const sessions = new Map();
  const sessionOf = async (key) => {
    if (!sessions.has(key)) {
      const response = await fetch(`${base}/api/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: base },
        body: JSON.stringify({ login: `${key.toLowerCase()}.ficticio`, password }),
      });
      assert.equal(response.status, 204);
      sessions.set(key, response.headers.getSetCookie()[0].split(';')[0]);
    }

    return sessions.get(key);
  };
  const get = async (path, key, options = {}) =>
    fetch(`${base}${path}`, { ...options, headers: key ? { cookie: await sessionOf(key) } : {} });
  /** Escrita com sessão, mesma origem e JSON (como a tela). */
  const send = async (method, path, key, body, headers = {}) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: base, ...(key ? { cookie: await sessionOf(key) } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  /** Envio de arquivo como a tela: bytes no corpo, nome em X-Nome-Arquivo (encodeURIComponent). */
  const upload = async (path, key, bytes, { fileName = 'colaboradores.csv', type = 'text/csv', headers = {} } = {}) =>
    fetch(`${base}${path}`, {
      method: 'POST',
      headers: {
        'content-type': type,
        origin: base,
        ...(fileName === null ? {} : { 'x-nome-arquivo': encodeURIComponent(fileName) }),
        ...(key ? { cookie: await sessionOf(key) } : {}),
        ...headers,
      },
      body: bytes,
    });
  try {
    await run({
      get,
      send,
      upload,
      sessionOf, // 1.1-G2: cookie da sessão, para requisições feitas à mão (envio interrompido)
      lines,
      store,
      world,
      base,
      approvals,
      managerStore,
      credentials,
      outbox,
      password,
      executions,
      retentionJob,
      lgpdService,
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}
