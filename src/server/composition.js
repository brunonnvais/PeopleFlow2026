// Montagem da aplicação sobre Prisma/MySQL: repositórios, login e app Express. Usada pelo ponto de entrada (index.js) e
// pelo teste de integração dos usuários fictícios, para que o teste exercite a mesma composição do servidor real.
import { createApp } from './http/app.js';
import { createPrismaContext } from './adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from './adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from './adapters/prisma/prisma-credential-store.js';
import { createJwtSessions } from './adapters/auth/jwt-sessions.js';
import { createAttemptLimiter, createProgressiveDelay } from './core/auth/attempt-limiter.js';
import { createAuthenticationService } from './core/auth/authentication-service.js';
import { createCurrentUserReader } from './core/auth/current-user.js';
import { createAuthorizer, unionOfActiveProfiles } from './core/access/authorizer.js';
import { createPrismaCollaboratorStore } from './adapters/prisma/prisma-collaborator-store.js';
import { createCollaboratorListService } from './core/collaborators/collaborator-list-service.js';
import { createCollaboratorRoutes } from './http/collaborator-routes.js';
import { createPrismaAuditStore } from './adapters/prisma/prisma-audit-store.js';
import { createAuditTrail } from './core/audit/audit-trail.js';
import { DIRECT_GATE_ENVIRONMENTS } from './core/audit/change-gate.js';
import { collaboratorExecutor, createCollaboratorService } from './core/collaborators/collaborator-service.js';
import { collaboratorKey } from './core/collaborators/collaborator.js';
import { createCollaboratorHistoryService } from './core/collaborators/collaborator-history.js';
import { collaboratorRequestHasSalary, createSalaryAccess } from './core/collaborators/salary-access.js';
import { createManagerDelegationService, managerDelegationExecutor } from './core/approvals/manager-delegation-service.js';
import { createPrismaManagerDelegationStore } from './adapters/prisma/prisma-manager-delegation-store.js';
import { createManagerDelegationRoutes } from './http/manager-delegation-routes.js';
import { approvalMatrixExecutor, createApprovalMatrixService } from './core/approvals/approval-matrix-service.js';
import { createPrismaApprovalMatrixStore } from './adapters/prisma/prisma-approval-matrix-store.js';
import { createApprovalMatrixRoutes } from './http/approval-matrix-routes.js';
import { accessAdminExecutor, createAccessAdminService } from './core/access/access-admin-service.js';
import { createProfileListService } from './core/access/profile-list.js';
import { createProfileHistoryService } from './core/access/profile-history.js';
import { createProfileRoutes } from './http/profile-routes.js';
import { createImportRoutes } from './http/import-routes.js';
import { createPrismaImportExecutionStore } from './adapters/prisma/prisma-import-execution-store.js';
import { createCollaboratorImportPreview } from './collaborator-import-preview.js';
import { initialLoadExecutor } from './core/import/import-engine.js';
import { createLgpdService, lgpdExecutor } from './core/lgpd/lgpd-service.js';
import { createRestrictedAccessListService, createRestrictedAccessLog } from './core/lgpd/restricted-access.js';
import { createRetentionJob } from './core/lgpd/retention.js';
import { scramblingFor } from './core/lgpd/scrambler.js';
import { createSalaryReadMask } from './core/lgpd/salary-read-mask.js';
import { createLgpdRoutes } from './http/lgpd-routes.js';
import { companyExecutor, createCompanyService } from './core/companies/company-service.js';
import { createCompanyRoutes } from './http/company-routes.js';
import { createPendingRoutes } from './http/pending-routes.js';
import { createPendingItemsService } from './core/pending/pending-items-service.js';
import { createPrismaParameterStore } from './adapters/prisma/prisma-parameter-store.js';
import { createEsocialRoutes } from './http/esocial-routes.js';
import { createCostRoutes } from './http/cost-routes.js';
import { costExecutor, createCostService } from './core/personnel-cost/cost-service.js';
import { createSealer } from './core/personnel-cost/cost-values.js';
import { DEV_COST_KEY, IP_LIMIT_DEFAULTS } from './config.js';
import { createPrismaCostStore } from './adapters/prisma/prisma-cost-store.js';
import { readCostPackage } from './adapters/esocial-xml/esocial-cost-package.js';
import { createEsocialCheckPreview } from './esocial-check-preview.js';
import { createApprovalService } from './core/approvals/approval-service.js';
import { createApprovalQueueGate } from './core/approvals/approval-queue-gate.js';
import { createApprovalListService } from './core/approvals/approval-list-service.js';
import { costCenterManagerExecutor, createCostCenterManagerService } from './core/approvals/cost-center-manager-service.js';
import { createPrismaApprovalStore } from './adapters/prisma/prisma-approval-store.js';
import { createPrismaCostCenterManagerStore } from './adapters/prisma/prisma-cost-center-manager-store.js';
import { createApprovalRoutes } from './http/approval-routes.js';
import { createUserDirectory } from './user-directory.js';
import { createAccountService } from './core/auth/account-service.js';
import { createUserAdminService, userAdminExecutor } from './core/users/user-admin-service.js';
import { createPrismaOutbox, createPrismaResetTokenStore } from './adapters/prisma/prisma-account-stores.js';
import { createEmailDelivery } from './core/email/email-delivery.js';
import { createCentralNotifier } from './core/email/central-notice.js';
import { createSmtpTransport } from './adapters/email/smtp-transport.js';
import { createGraphTransport } from './adapters/email/graph-transport.js';
import { createUserRoutes } from './http/user-routes.js';
import { createPrismaCostCenterStore } from './adapters/prisma/prisma-cost-center-store.js';
import { createSimulatedCostCenterSource } from './adapters/cost-centers/simulated-cost-center-source.js';
import { createVerticeCostCenterSource } from './adapters/cost-centers/vertice-cost-center-source.js';
import { existsSync } from 'node:fs';

/** 1.1-B2 (B2-Q2): certificado da autoridade do Vértice, se for interna (pasta "certificado" do pacote do TI). */
const VERTICE_CA_FILE = '/certificado/vertice-ca.pem';
import { createCostCenterSync } from './core/cost-centers/cost-center-sync.js';
import { createCostCenterService } from './core/cost-centers/cost-center-service.js';
import { createCostCenterRoutes } from './http/cost-center-routes.js';
import { createOrgChartRoutes } from './http/org-chart-routes.js';
import { createJobTitleRoutes } from './http/job-title-routes.js';
import { createJobTitleService, jobTitleExecutor } from './core/job-titles/job-title-service.js';
import { createOrgChartService } from './core/org-chart/org-chart-service.js';
import { createProvisionalOrgChartService, provisionalOrgChartExecutor } from './core/org-chart/provisional-org-chart-service.js';
import { createPrismaProvisionalOrgChartStore } from './adapters/prisma/prisma-provisional-org-chart-store.js';
import { createManagerPeopleService, managerPeopleExecutor, MANAGER_PEOPLE_QUEUE_MODULE } from './core/org-chart/manager-people-service.js';
import { createPrismaCostCenterManagerPersonStore } from './adapters/prisma/prisma-cost-center-manager-person-store.js';
import { createFictitiousOrgChartSource } from './adapters/org-chart/fictitious-org-chart-source.js';
import { COST_CENTER_ORG_SOURCE, createCostCenterOrgChartSource } from './core/org-chart/cost-center-hierarchy.js';
import { createParameterService, parameterExecutor } from './core/parameters/parameter-service.js';
import { CENTRAL_DEADLINE_DAYS, ORG_CHART_CUT_LEVEL, PARAMETER_CATALOG } from './core/parameters/parameter-definitions.js';
import { createParameterRoutes } from './http/parameter-routes.js';
import {
  createHolidayBridgeService,
  holidayBridgeExecutor,
  holidayBridgeFormExecutor,
} from './core/holiday-bridge/holiday-bridge-service.js';
import { createPrismaHolidayBridgeStore } from './adapters/prisma/prisma-holiday-bridge-store.js';
import { createHolidayBridgeRoutes } from './http/holiday-bridge-routes.js';
import { createPrismaHrRecordStore } from './adapters/prisma/prisma-hr-record-store.js';
import { createHrRegisterService, hrRegisterExecutor } from './core/hr-registers/hr-register-service.js';
import { createHrRecordHistoryService } from './core/hr-registers/hr-register-history.js';
import { HR_REGISTER_MODULES } from './core/hr-registers/hr-register-definitions.js';
import { COLLABORATOR_LAYOUT } from './core/import/collaborator-import.js';
import { createHrRegisterRoutes } from './http/hr-register-routes.js';
import { createAwaitingRoutes } from './http/awaiting-routes.js';
import { ABSENCE_MODULE, absenceExecutor, createAbsenceService } from './core/absences/absence-service.js';
import { BALANCE_MODULE, createVacationBalanceService, vacationBalanceExecutor } from './core/absences/vacation-balance-service.js';
import { createPrismaAbsenceStore } from './adapters/prisma/prisma-absence-store.js';
import { createAbsenceRoutes } from './http/absence-routes.js';
import { PUNCH_MODULE, createPunchImportService, punchImportExecutor } from './core/time-clock/punch-import.js';
import { TIME_RECORDS_MODULE, createTimeRecordService, timeJustificationExecutor } from './core/time-clock/time-record-service.js';
import { punchPolicy } from './core/time-clock/timeline.js';
import { createPrismaTimePunchStore } from './adapters/prisma/prisma-time-punch-store.js';
import { createTimeRecordRoutes } from './http/time-record-routes.js';
import { createTimelineReader } from './core/time-clock/timeline-reader.js';
import { isoOfBrazilianDay } from './core/time-clock/flit-bridge-reader.js';
import { createBenefitPresenceReport } from './core/benefits/benefit-presence-report.js';
import { createBenefitReportRoutes } from './http/benefit-report-routes.js';
import { createManagerPanelService } from './core/manager-panel/manager-panel-service.js';
import { createManagerPanelRoutes } from './http/manager-panel-routes.js';
import { randomBytes } from 'node:crypto';
import { createP2pApiSource } from './adapters/p2p/p2p-api-source.js';
import { SIMULATED_UNIT, createSimulatedP2pTransport } from './adapters/p2p/simulated-p2p-transport.js';
import { fictitiousDayEvents } from './adapters/p2p/simulated-p2p-day.js';
import { createPrismaP2pStore } from './adapters/prisma/prisma-p2p-store.js';
import { createP2pSyncService } from './core/presence/p2p-sync-service.js';
// NSI-12: leitura do RHiD (Control iD) pela API ou pelo simulador
import { createRhidApiSource } from './adapters/rhid/rhid-api-source.js';
import { createSimulatedRhidTransport } from './adapters/rhid/simulated-rhid-transport.js';
import { fictitiousRhidDay } from './adapters/rhid/simulated-rhid-day.js';
import { createPrismaRhidStore } from './adapters/prisma/prisma-rhid-store.js';
import { createRhidSyncService } from './core/rhid/rhid-sync-service.js';
import { PRESENCE_CHECK_TEAM_MODULE, createPresenceService, presenceJustificationExecutor } from './core/presence/presence-service.js';
import { createPresenceRoutes } from './http/presence-routes.js';
import { P2P_LINKS_MODULE, createP2pLinkService, p2pLinkExecutor } from './core/presence/p2p-link-service.js';
import {
  PUNCH_FLIT_LAST_DAY,
  PUNCH_DAILY_TOLERANCE,
  PUNCH_LATE_TOLERANCE,
  VACATION_ACCUMULATION_LIMIT,
} from './core/parameters/parameter-definitions.js';

/**
 * Onda 3 / O3-3 (AK-1, AK-4): origem dos eventos do P2P. Sem PF_P2P_SOURCE, desligada. "simulador" (fora de produção, já
 * recusado na configuração) entra no MESMO adaptador da API como transporte, com uma chave fictícia gerada na subida; só em
 * desenvolvimento e teste ganha o dia fictício de hoje com as matrículas do cadastro de desenvolvimento (na homologação, com
 * dado real, ficaria ligado a pessoas reais). "api": a API como entregue (a leitura espera o registro LGPD, AK-6).
 */
function p2pSourceFor(config, people) {
  const settings = config.p2p ?? null;
  if (settings === null) return { source: null, kind: null };
  if (settings.source === 'api') {
    return { source: createP2pApiSource({ baseUrl: settings.baseUrl, token: settings.token, unitId: settings.unitId }), kind: 'api' };
  }

  const token = `simulador-${randomBytes(16).toString('base64url')}`;
  const local = config.environment === 'development' || config.environment === 'test';
  const simulator = createSimulatedP2pTransport({
    token,
    extraEvents: local ? async () => fictitiousDayEvents(await people(), new Date()) : () => [],
  });
  return {
    source: createP2pApiSource({
      baseUrl: 'https://simulador.invalid/v1',
      token,
      unitId: SIMULATED_UNIT,
      transport: simulator.transport,
      kind: 'simulador',
      minIntervalMs: 0,
    }),
    kind: 'simulador',
  };
}

/**
 * NSI-12 (D28): origem da leitura do RHiD. Sem PF_RHID_SOURCE, desligada. "simulador": dados fictícios (fora de produção),
 * com uma credencial fictícia gerada a cada partida (só o simulador a aceita). "api": a API como documentada; a leitura de
 * dado real espera o registro LGPD do ponto (P-151). Em desenvolvimento e teste, o simulador ganha também o "dia fictício"
 * (ontem e hoje) com os CPFs do cadastro fictício de uma empresa fictícia; na homologação, não (ligaria a pessoas reais).
 */
function rhidSourceFor(config, companies, people) {
  const settings = config.rhid ?? null;
  if (settings === null) return { source: null, kind: null };
  if (settings.source === 'api') {
    return {
      source: createRhidApiSource({
        baseUrl: settings.baseUrl,
        email: settings.email,
        password: settings.password,
        domain: settings.domain,
      }),
      kind: 'api',
    };
  }

  const email = 'operador.simulador@exemplo.invalid';
  const password = `simulador-${randomBytes(16).toString('base64url')}`;
  const local = config.environment === 'development' || config.environment === 'test';
  const simulator = createSimulatedRhidTransport({
    email,
    password,
    perMinute: 1000,
    extraDay: local ? async () => fictitiousRhidDay(await companies(), await people(), new Date()) : null,
  });
  return {
    source: createRhidApiSource({
      baseUrl: 'https://simulador.invalid/v2/api.svc',
      email,
      password,
      transport: simulator.transport,
      kind: 'simulador',
      minIntervalMs: 0,
    }),
    kind: 'simulador',
  };
}

/**
 * Políticas obrigatórias do cadastro (F39) que dependem de decisão em aberto. SÓ em development/test, POLÍTICAS DE TESTE
 * declaradas — [ASSUNÇÃO TÉCNICA TEMPORÁRIA], nunca decisão: chave = matrícula (P-24/P-32) e unidade opcional (P-33/P-34).
 * Em qualquer outro ambiente: null → a escrita do cadastro fica indisponível (falha fechada) até a decisão.
 */
function collaboratorPoliciesFor(environment) {
  // b10: a homologação usa as mesmas políticas: chave CPF + empresa (D55, decidida) e unidade opcional (P-34 em aberto).
  return DIRECT_GATE_ENVIRONMENTS.includes(environment) || environment === 'homologacao'
    ? { keyOf: collaboratorKey, unitRequired: false }
    : null;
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
  // 1.1-B (36, 46): itens dos cadastros do RH; as etiquetas de regime ativas alimentam o regime do colaborador.
  const hrRecordStore = createPrismaHrRecordStore(context);
  const regimeTags = {
    activeTags: async () => (await hrRecordStore.list('regime-tags')).filter((tag) => tag.active).map(({ id, name }) => ({ id, name })),
  };
  // D10 (b1): toda gravação vira pedido na fila de aprovação, em todos os ambientes; o dado só muda quando o pedido é
  // aprovado por outra pessoa (D51). Os casos de uso registram como reexecutar o pedido aprovado (executores).
  const audit = createAuditTrail({ store: createPrismaAuditStore(context) });
  const users = createUserDirectory({ accessStore, credentials });
  const costCenterManagerStore = createPrismaCostCenterManagerStore(context);
  // 1.1-A: cópia somente leitura dos centros de custo (o registro de gestores da 1.1-C vale sobre ela).
  const costCenterStore = createPrismaCostCenterStore(context);
  // NSI-364: o notificador depende da caixa de saída, montada mais abaixo; até lá (e sem envio de e-mail), nada é avisado
  let centralNotifier = null;
  const approvals = createApprovalService({
    notifier: {
      stepPending: (notice) => centralNotifier?.stepPending(notice),
      questionAsked: (notice) => centralNotifier?.questionAsked(notice),
      reportError: (error) => (centralNotifier ? centralNotifier.reportError(error) : logger.error('E-mail: aviso da Central.', { error })),
    },
    store: createPrismaApprovalStore(context),
    managers: costCenterManagerStore,
    users,
    authorizer,
    audit,
    transaction: context.transaction,
    // 1.1-C4.1 (X-3): prazo da etapa, do parâmetro (o serviço de parâmetros é montado abaixo; só é lido a cada pedido)
    deadlineDays: async () => (await parameterService.effective(CENTRAL_DEADLINE_DAYS)).value,
    // 1.1-C4 parte 3 (47; P3-Q1): a etapa do gestor com procuração vigente vai ao procurador (o serviço é montado abaixo)
    delegations: { activeFor: (managerUserId, at) => delegationService.activeFor(managerUserId, at) },
    salaryInvolved: collaboratorRequestHasSalary, // P3-Q5: cadastro de colaborador com salário
    // 1.1-C4 parte 4 (9.1): a matriz troca as etapas padrão (montada abaixo; só é lida ao criar um pedido)
    matrix: { resolve: (routing) => approvalMatrix.resolve(routing) },
    // P-78 (⚠️ 5): o nível acima de um usuário = o gestor do centro de custo em que ele está como colaborador (vínculo L8)
    hierarchy: {
      async managerAbove(userId) {
        const collaboratorId = (await accessStore.getUser(userId))?.collaboratorId ?? null;
        const person = collaboratorId ? await collaboratorStore.findById(collaboratorId) : null;
        const entry = person?.costCenter ? await costCenterManagerStore.find(person.costCenter) : null;
        return entry && entry.userId !== userId ? { userId: entry.userId, costCenter: entry.costCenter } : null;
      },
    },
  });
  const gate = createApprovalQueueGate({ approvals });
  // b7 (D56): registro LGPD (base legal confirmada pelo encarregado, retenção provisória P-104) e trilha de acesso a dado
  // restrito (Seção 11). O registro completo libera a origem com dado real na importação.
  const lgpdService = createLgpdService({
    store: createPrismaParameterStore(context),
    authorizer,
    gate,
    audit,
    transaction: context.transaction,
    approvals, // b8: pedido pendente de cada linha do registro
    // 1.1-ajustes-visualizacao: o item "Remuneração" diz como o salário entra neste ambiente (AA-2, AA-17)
    dataPolicy: { environment: config.environment, scrambleRealData: config.scrambleRealData, maskSalary: config.maskSalary },
  });
  approvals.registerExecutor('lgpd', lgpdExecutor(lgpdService));
  const restrictedAccess = createRestrictedAccessLog({ audit });
  // b8 (D55; P-107): empresas do grupo (código × raiz do CNPJ) para a chave CPF + código da empresa na checagem eSocial.
  const companyService = createCompanyService({
    store: createPrismaParameterStore(context),
    authorizer,
    gate,
    audit,
    transaction: context.transaction,
  });
  approvals.registerExecutor('companies', companyExecutor(companyService));
  const policies = collaboratorPoliciesFor(config.environment);
  const writeService = policies
    ? createCollaboratorService({
        store: collaboratorStore,
        authorizer,
        gate,
        audit: createAuditTrail({ store: createPrismaAuditStore(context) }),
        transaction: context.transaction,
        regimeTags,
        costCenters: () => costCenterStore.list(), // QA da C: o centro de custo vem da cópia
        companies: () => companyService.registry(), // 1.2.2: a empresa vem de "Empresas do grupo"
        ...policies,
      })
    : null;
  // F40 fase A: só a PRÉVIA, e só onde existem as políticas de TESTE do cadastro (development/test). Nos demais ambientes
  // a importação responde 503: o registro LGPD da carga ainda não existe (P-25/P-26). Sem política do lote (P-36).
  // 1.1-A5 (P-112, Q-T3): fora de produção, dado real só entra embaralhado (chave PF_SCRAMBLE_KEY; sem ela, recusa) —
  // a não ser com PF_EMBARALHAR_DADO_REAL=nao (1.1-E, AA-2: homologação com CPF e salário reais).
  const scrambling = scramblingFor(config);
  // 1.2.8 (AA-17 na leitura; Bruno, 24/11): com a máscara ligada, todo salário do cadastro sai mascarado, inclusive o gravado
  // antes de 23/11. O custo de pessoal do eSocial não usa esta máscara (P-161).
  const salaryMask = createSalaryReadMask(scrambling);
  // 1.2-esocial-custo (AA-18): custo de pessoal pelo eSocial. Valores individuais: dado real fora de produção embaralhado (P-112,
  // CPF e valores); senão, reais e cifrados (PF_COST_KEY). P-161 (Bruno, 23/11): a máscara (AA-17) vale só para o salário do
  // cadastro; com ela ligada, o custo continua real e cifrado (a Meire e a Controladoria conferem valores reais).
  const costSealerFor = ({ costKey, environment }) => {
    const key = costKey === undefined ? (['development', 'test'].includes(environment) ? DEV_COST_KEY : null) : costKey;
    return key ? createSealer(key) : null;
  };
  const costValuePolicy = Object.freeze({
    mode: scrambling.required ? 'masked' : 'sealed',
    scrambleCpf: scrambling.required,
    scrambler: scrambling.scrambler,
    sealer: costSealerFor(config),
  });
  const costService = createCostService({
    store: createPrismaCostStore(context),
    authorizer,
    gate,
    audit,
    approvals,
    transaction: context.transaction,
    readPackage: readCostPackage,
    maxUploadBytes: config.costMaxUploadBytes ?? 250 * 1024 * 1024,
    collaborators: () =>
      prisma.collaborator.findMany({
        select: {
          id: true,
          cpf: true,
          registration: true,
          companyCode: true,
          admissionDate: true, // desempate de vínculos (1.2-esocial-custo)
          name: true,
          department: true,
          costCenter: true,
          jobFunction: true,
        },
      }),
    companies: () => companyService.registry(),
    valuePolicy: costValuePolicy,
    realDataGate: () => lgpdService.readiness(),
    restrictedAccess,
    logger,
  });
  approvals.registerExecutor('personnel-cost', costExecutor(costService), {
    beforeApprove: (request) => costService.beforeApprove(request),
    onReject: (request) => costService.onReject(request),
  });
  const importPreview = writeService
    ? createCollaboratorImportPreview({
        collaborators: writeService,
        keyLabel: 'Chave (CPF + empresa)', // v2.4, D55
        keyField: 'cpf',
        departmentMappings: () => hrRegisterService.departmentMappings(), // 1.1-A10 (DP-4); chamado só depois de montado
        executions: createPrismaImportExecutionStore(context),
        authorizer,
        gate,
        audit: createAuditTrail({ store: createPrismaAuditStore(context) }),
        transaction: context.transaction,
        logger,
        realDataGate: (options) => lgpdService.readiness(options), // 1.1-F2: pela origem do envio
        scrambling, // 1.1-A5 (P-112)
      })
    : { previewEngine: null, reportService: null };
  // F41 fase A: checagem eSocial só na leitura, com o leitor SINTÉTICO (não aprovado para XML real) e políticas de TESTE —
  // por isso só onde existem as políticas de teste do cadastro (development/test). Nos demais ambientes: 503.
  const esocialCheck = writeService
    ? createEsocialCheckPreview({
        collaborators: writeService,
        executions: createPrismaImportExecutionStore(context),
        authorizer,
        logger,
        companyRegistry: () => companyService.registry(), // 1.1-A14: por estabelecimento
        realDataGate: () => lgpdService.readiness(),
        scrambling, // 1.1-A5 (P-112): a mesma chave da carga
      })
    : null;
  // 1.1-E (AA-Q2, revisão): o aviso só diz "dados reais aceitos" quando o envio passaria: registro LGPD completo e, se o
  // ambiente ainda exige embaralhar (P-112), a chave configurada.
  const noticeReadiness = async (options) => {
    const readiness = await lgpdService.readiness(options); // 1.1-F2: por origem (a carga por IA exige mais)
    if (!readiness.ready || !(scrambling.required && !scrambling.scrambler)) return readiness;
    return { ready: false, missing: [...readiness.missing, 'chave de embaralhamento no servidor (P-112)'] };
  };
  const readUser = createCurrentUserReader({ accessStore, credentials, authorizer });
  // A tela mostra o aviso da D10 conforme o servidor (nunca por suposição do navegador): b1 = fila de aprovação.
  const d10 = { cumprida: gate.d10Compliant === true, modo: 'fila-de-aprovacao' };
  const adminService = createAccessAdminService({
    store: accessStore,
    authorizer,
    gate,
    audit,
    transaction: context.transaction,
    users,
  });
  const costCenterManagers = createCostCenterManagerService({
    store: costCenterManagerStore,
    costCenters: () => costCenterStore.list(), // 1.1-C: só centro de custo ativo da cópia
    auditReader: createPrismaAuditStore(context),
    pendingFor: (lockKey) => approvals.pendingFor(lockKey), // QA da C
    users,
    authorizer,
    gate,
    audit,
    transaction: context.transaction,
  });
  // 1.1-C4 parte 3 (47; 6.5 PC1; P3-Q3): procuração de gestor — pedida pelo gestor (para si) ou pelo RH; o RH aprova.
  const delegationService = createManagerDelegationService({
    store: createPrismaManagerDelegationStore(context),
    managers: costCenterManagerStore,
    users,
    authorizer,
    gate,
    audit,
    transaction: context.transaction,
    pendingFor: (lockKey) => approvals.pendingFor(lockKey),
  });
  approvals.registerExecutor('manager-delegations', managerDelegationExecutor(delegationService));
  // 1.1-C4 parte 4 (9.1): matriz de aprovadores (o RH mantém; ⚠️ 3: outra pessoa do RH aprova).
  const approvalMatrix = createApprovalMatrixService({
    store: createPrismaApprovalMatrixStore(context),
    costCenters: () => costCenterStore.list(),
    authorizer,
    gate,
    audit,
    transaction: context.transaction,
    pendingFor: (lockKey) => approvals.pendingFor(lockKey),
  });
  approvals.registerExecutor('approval-matrix', approvalMatrixExecutor(approvalMatrix));
  approvals.registerExecutor('access-profiles', accessAdminExecutor(adminService));
  approvals.registerExecutor('cost-center-managers', costCenterManagerExecutor(costCenterManagers));
  if (writeService) approvals.registerExecutor('collaborators', collaboratorExecutor(writeService));
  // b4: a carga inicial conferida e aprovada (6.8 C5–C7).
  if (importPreview.previewEngine) {
    const load = initialLoadExecutor(importPreview.previewEngine);
    approvals.registerExecutor('imports', load.execute, load.hooks);
  }
  // b5: relógio das regras de senha (90 dias, validade da provisória e do link). Em desenvolvimento/teste o ADMIN pode
  // avançar a data ("Ferramentas de teste"); nos demais ambientes é sempre o relógio real. A trilha usa o relógio real.
  const devMode = DIRECT_GATE_ENVIRONMENTS.includes(config.environment);
  // 1.2.2: limites por IP do login, do "esqueci a senha" e do link (config.js; 0 desliga)
  const ipLimits = config.ipLimits ?? IP_LIMIT_DEFAULTS;
  let offsetDays = 0;
  const passwordClock = devMode ? () => new Date(Date.now() + offsetDays * 86_400_000) : () => new Date();
  // D53: em desenvolvimento/teste sem SMTP, a caixa de saída no banco faz o papel do e-mail. 1.1-A7 (U-4): com o SMTP
  // configurado (PF_SMTP_*), o e-mail é gravado como pendente na transação de quem envia e entregue DEPOIS do commit.
  // NSI-364: a forma de envio (PF_EMAIL_MODO) só troca o transporte: Graph (API do Microsoft 365) ou SMTP; o resto é o mesmo
  const mail = config.graph
    ? { transport: createGraphTransport(config.graph), from: config.graph.mailbox }
    : config.smtp
      ? { transport: createSmtpTransport(config.smtp), from: config.smtp.from }
      : null;
  const outboxStore = mail || devMode ? createPrismaOutbox(context, { deliver: Boolean(mail), root: prisma }) : null;
  const emailDelivery = mail
    ? createEmailDelivery({
        outbox: outboxStore,
        transport: mail.transport,
        from: mail.from,
        logger,
        // NSI-364: cada tentativa na trilha (para quem, assunto, tipo, resultado; sem o texto). SEMPRE pelo cliente raiz, como a
        // caixa de saída: a rodada "logo depois" (soon) herda o contexto da transação de quem gravou o e-mail, que já fechou —
        // pelo contexto comum, a linha da trilha cairia nessa transação encerrada e se perderia (achado do NSI364-TC-051).
        audit: createAuditTrail({ store: createPrismaAuditStore({ db: () => prisma }) }),
      })
    : null;
  /**
   * QA da A7: depois de criar (aprovação) ou reenviar o acesso, a tela diz "enviado" só com a entrega confirmada. Com SMTP,
   * tenta entregar já (até 5 s) e lê a situação do último e-mail da pessoa: 'enviado' | 'fila'. Sem SMTP (desenvolvimento e
   * teste), o e-mail fica na caixa de saída de teste: 'caixa-de-saida'.
   */
  const accessEmailStatus = outboxStore
    ? async (to) => {
        if (!emailDelivery) return 'caixa-de-saida';
        await Promise.race([emailDelivery.deliverDue().catch(() => null), new Promise((resolve) => setTimeout(resolve, 5000).unref())]);
        // revisão: só os e-mails de acesso (um "esqueci a senha" da mesma pessoa não conta)
        return (await outboxStore.latestStatus(to, ['acesso', 'reenvio-acesso'])) === 'sent' ? 'enviado' : 'fila';
      }
    : null;
  const outbox = outboxStore
    ? {
        async send(message) {
          await outboxStore.send(message);
          emailDelivery?.soon(); // a rodada periódica pega o que a transação ainda não confirmou
        },
        list: () => outboxStore.list(),
        supersede: (to, kinds) => outboxStore.supersede(to, kinds),
      }
    : null;
  const appOrigin = config.auth.publicOrigin ?? `http://localhost:${config.port ?? 5080}`;
  // NSI-364: aviso de pendência na Central pela mesma caixa de saída (a fila de aprovações, montada antes, chama pelo atalho)
  centralNotifier = outbox ? createCentralNotifier({ emailSender: outbox, appOrigin, logger }) : null;
  const accountService = createAccountService({
    credentials,
    resetTokens: createPrismaResetTokenStore(context),
    emailSender: outbox,
    clock: passwordClock,
    appOrigin,
    // 1.2.2: por IP configurável (0 desliga — config.js, parseIpLimits); por e-mail, 5, sempre
    requestLimiter: createAttemptLimiter({ maxAttempts: ipLimits.forgotPassword }), // "esqueci a senha": por origem
    emailLimiter: createAttemptLimiter({ maxAttempts: 5 }), // "esqueci a senha": por e-mail
    resetLimiter: createAttemptLimiter({ maxAttempts: ipLimits.resetLink }), // redefinir pelo link: por origem
    logger,
    audit, // F37: a troca de senha altera o cadastro do usuário (sem a senha nem o hash na trilha)
    transaction: context.transaction,
  });
  const userService = createUserAdminService({
    accessStore,
    credentials,
    collaborators: collaboratorStore,
    authorizer,
    gate,
    audit,
    transaction: context.transaction,
    emailSender: outbox,
    appOrigin,
    clock: passwordClock,
  });
  approvals.registerExecutor('users', userAdminExecutor(userService));
  const describeUser = async (userId) => {
    const user = await readUser(userId);
    if (!user) return null;
    // Fora de desenvolvimento/teste as "Ferramentas de teste" não existem (/api/dev/* = 404): o menu não as mostra.
    const permissions = devMode ? user.permissions : user.permissions.filter((permission) => !permission.startsWith('dev-tools:'));
    return { ...user, permissions, d10 };
  };

  // b7: limpeza diária das linhas lidas; quem agenda é o index.js (os testes rodam à mão). T-10 (Tadeu, 19/10): as cargas
  // de colaboradores ficam para sempre; a limpeza vale só para os relatórios da checagem do eSocial (P-133).
  const retentionJob = createRetentionJob({
    executions: createPrismaImportExecutionStore(context),
    lgpd: lgpdService,
    audit,
    logger,
    systemActor: 'sistema-retencao-lgpd',
    keepLayouts: [COLLABORATOR_LAYOUT.name],
  });

  // 1.1-A (03; 7.1): cópia somente leitura dos centros de custo. Origem pela configuração (PF_CC_SOURCE): simulador
  // (fictício; dev/teste por padrão, homologação só se configurado, nunca produção) ou nenhuma (sincronização desligada).
  // Quem agenda é o index.js (de hora em hora; completa uma vez por dia); os testes rodam à mão.
  // 1.1-B2 (D26 respondida, 22/10): a API do Vértice quando configurada (PF_VERTICE_*).
  const costCenterSource =
    config.costCenterSource === 'simulador'
      ? createSimulatedCostCenterSource()
      : config.costCenterSource === 'vertice'
        ? createVerticeCostCenterSource({
            ...config.vertice,
            // B2-Q2: autoridade interna — o pacote do TI lê o arquivo certificado/vertice-ca.pem, se existir
            caFile: config.vertice.caFile ?? (existsSync(VERTICE_CA_FILE) ? VERTICE_CA_FILE : null),
          })
        : null;
  const costCenterSync = createCostCenterSync({
    source: costCenterSource,
    store: costCenterStore,
    audit,
    transaction: context.transaction,
    logger,
  });
  const costCenterService = createCostCenterService({
    store: costCenterStore,
    sync: costCenterSync,
    authorizer,
    loginOf: (userId) => credentials.findLoginByUserId(userId),
  });

  // 1.1-B (36): cadastros do RH em lista (etiquetas de regime, tipos de feriado, feriados, tipos de efeito), pela fila (D10;
  // outra pessoa do RH aprova — P-125). A abrangência do feriado vem da cópia dos centros de custo (só os ativos).
  const hrRegisterService = createHrRegisterService({
    store: hrRecordStore,
    authorizer,
    gate,
    audit,
    transaction: context.transaction,
    costCenters: () => costCenterStore.list(), // 1.1-A10: o DE → PARA aponta para um centro de custo ativo da cópia
    scopeOptions: async () => {
      const active = (await costCenterStore.list()).filter((record) => record.status === 'ATIVO');
      const distinct = (pairs) =>
        [...new Map(pairs).entries()].map(([code, label]) => ({ code, label })).sort((a, b) => a.code.localeCompare(b.code));
      return {
        empresa: distinct(active.map((record) => [record.companyCode, `${record.companyCode} — ${record.companyName}`])),
        filial: distinct(
          active.map((record) => [
            `${record.companyCode}.${record.branchCode}`,
            `${record.companyCode}.${record.branchCode} — ${record.branchName}`,
          ]),
        ),
        local: distinct(active.map((record) => [record.locationCode, `${record.locationCode} — ${record.locationName}`])),
      };
    },
  });
  for (const module of HR_REGISTER_MODULES) approvals.registerExecutor(module, hrRegisterExecutor(hrRegisterService));

  // F36: parametrização (catálogo em código; valor no banco), pela fila — o RH pede, outra pessoa do RH aprova (P-94).
  const parameterService = createParameterService({
    catalog: PARAMETER_CATALOG,
    store: createPrismaParameterStore(context),
    authorizer,
    gate,
    audit,
    transaction: context.transaction,
  });
  approvals.registerExecutor('parameters', parameterExecutor(parameterService));
  // 1.1-C4.2 (45): emenda de feriados — a campanha pela fila (E-Q1) e o formulário do gestor RH → Diretoria; revisar ou
  // reprovar devolve o formulário ao gestor (E-Q3).
  const holidayBridgeService = createHolidayBridgeService({
    store: createPrismaHolidayBridgeStore(context),
    hrRecords: hrRecordStore,
    costCenters: () => costCenterStore.list(),
    managers: costCenterManagerStore,
    collaborators: collaboratorStore,
    users,
    collaboratorOfUser: async (userId) => (await accessStore.getUser(userId))?.collaboratorId ?? null,
    pendingFor: (lockKey) => approvals.pendingFor(lockKey),
    pendingCampaigns: () => approvals.pendingOfModule('holiday-bridge'), // E-Q5
    delegations: delegationService, // 1.1-C4 parte 3 (P3-Q2): o formulário do gestor passa ao procurador no período
    authorizer,
    gate,
    audit,
    transaction: context.transaction,
  });
  approvals.registerExecutor('holiday-bridge', holidayBridgeExecutor(holidayBridgeService));
  approvals.registerExecutor('holiday-bridge-forms', holidayBridgeFormExecutor(holidayBridgeService), {
    onReject: (request) => holidayBridgeService.returnForm(request),
    canView: (request, identity) => holidayBridgeService.isFormOwner(request, identity), // QA da parte 3 (F3)
  });
  // 1.1-F8 (02): cargos e salários, na tabela genérica dos cadastros do RH; o salário só com "Salário × ver" e cada
  // visualização na trilha de acesso a dado restrito (P-105).
  const jobTitleService = createJobTitleService({
    store: hrRecordStore,
    authorizer,
    gate,
    audit,
    auditReader: createPrismaAuditStore(context),
    transaction: context.transaction,
    restrictedAccess,
    currentLoginOf: (userId) => credentials.findLoginByUserId(userId),
    salaryMask,
  });
  approvals.registerExecutor('job-titles', jobTitleExecutor(jobTitleService));
  // 1.1-D (01): árvore do organograma. A hierarquia vem de uma fonte trocável (PF_ORG_SOURCE): a fictícia em
  // desenvolvimento e teste; nos demais, a do gestor do centro de custo (P-78 decidida). Nome, função e regime vêm do
  // cadastro; o nível de corte é o parâmetro da G6.
  const orgChartSources = {
    ficticia: () => createFictitiousOrgChartSource(),
    [COST_CENTER_ORG_SOURCE]: () =>
      createCostCenterOrgChartSource({
        collaborators: collaboratorStore,
        managers: costCenterManagerStore,
        userOf: (userId) => accessStore.getUser(userId),
      }),
  };
  const orgChartSource = orgChartSources[config.orgChartSource]?.() ?? null;
  const orgChartService = createOrgChartService({
    source: orgChartSource,
    collaborators: collaboratorStore,
    authorizer,
    cutLevel: {
      read: () => parameterService.effective(ORG_CHART_CUT_LEVEL),
      update: (identity, value, version, correlationId) =>
        parameterService.update(identity, ORG_CHART_CUT_LEVEL, { value }, version, correlationId),
    },
    pendingFor: (lockKey) => approvals.pendingFor(lockKey),
  });
  // Organograma provisório (Tadeu, 26/11): o de áreas da Diretoria, até os gestores e os PJ estarem completos. O automático
  // (P-78) só pode ser escolhido com pelo menos uma caixa no topo (gestor de centro de custo com o usuário ligado à ficha).
  const provisionalOrgChart = createProvisionalOrgChartService({
    store: createPrismaProvisionalOrgChartStore(context),
    authorizer,
    gate,
    audit,
    transaction: context.transaction,
    automaticAvailable: async () => {
      if (!orgChartSource) return false;
      const loaded = await orgChartSource.positions();
      const positions = Array.isArray(loaded) ? loaded : loaded.positions;
      return positions.some((position) => position.parentKey === null);
    },
    pendingFor: (lockKey) => approvals.pendingFor(lockKey),
  });
  approvals.registerExecutor('org-chart-provisional', provisionalOrgChartExecutor(provisionalOrgChart));
  // 1.2.10 (Bruno, 07/12): a pessoa gestora de cada centro de custo (ficha ou nome provisório), para o quadro "Gestores".
  const managerPeople = createManagerPeopleService({
    store: createPrismaCostCenterManagerPersonStore(context),
    costCenters: () => costCenterStore.list(),
    collaborators: collaboratorStore,
    managers: costCenterManagerStore,
    userOf: async (userId) => {
      const user = await accessStore.getUser(userId);
      return user ? { ...user, login: await credentials.findLoginByUserId(userId) } : null;
    },
    authorizer,
    gate,
    audit,
    transaction: context.transaction,
    pendingFor: (lockKey) => approvals.pendingFor(lockKey),
  });
  approvals.registerExecutor(MANAGER_PEOPLE_QUEUE_MODULE, managerPeopleExecutor(managerPeople));
  const hrHistoryServices = Object.fromEntries(
    HR_REGISTER_MODULES.map((module) => [
      module,
      createHrRecordHistoryService({
        audit: createPrismaAuditStore(context),
        authorizer,
        currentLoginOf: (userId) => credentials.findLoginByUserId(userId),
        module,
        exists: (id) => hrRegisterService.exists(id),
      }),
    ]),
  );

  // 1.1-A1 (Q-T2) e 1.1-S1 (T-16): os centros de custo de que o usuário é gestor (registro da entrega C) e o salário por
  // alcance (total, ou só da equipe).
  const teamCostCenters = async (userId) =>
    (await costCenterManagerStore.list()).filter((entry) => entry.userId === userId).map((entry) => entry.costCenter);
  const salaryAccess = createSalaryAccess({ authorizer, teamCostCenters });
  // Onda 2 / B3-B4 (04; 9.1): pedidos de ausência (gestor ou RH → DP, na Central) e saldos de férias (carga do DP). Sem
  // permissão concedida a ninguém nas sementes: os grupos recebem pela tela Grupos (ON2 e P-158 em aberto).
  const absenceStore = createPrismaAbsenceStore(context);
  const pendingAbsences = () => approvals.pendingOfModule(ABSENCE_MODULE);
  const balanceService = createVacationBalanceService({
    store: absenceStore,
    collaborators: collaboratorStore,
    pendingRequests: pendingAbsences,
    limitDays: async () => (await parameterService.effective(VACATION_ACCUMULATION_LIMIT)).value ?? null, // ON2-5
    teamCostCenters,
    authorizer,
    gate,
    audit,
    transaction: context.transaction,
  });
  const absenceService = createAbsenceService({
    store: absenceStore,
    hrRecords: hrRecordStore,
    collaborators: collaboratorStore,
    costCenters: () => costCenterStore.list(),
    bridge: createPrismaHolidayBridgeStore(context),
    teamCostCenters,
    pendingRequests: pendingAbsences,
    balances: balanceService,
    canViewRequest: async (identity, requestId) => Boolean(await approvals.get(identity, requestId).catch(() => null)),
    collaboratorOfUser: async (userId) => (await accessStore.getUser(userId))?.collaboratorId ?? null,
    restrictedAccess,
    authorizer,
    gate,
    audit,
    transaction: context.transaction,
  });
  approvals.registerExecutor(ABSENCE_MODULE, absenceExecutor(absenceService));
  approvals.registerExecutor(BALANCE_MODULE, vacationBalanceExecutor(balanceService));
  // Onda 2 / B5 (05): arquivo de ponto (só fictício até a P-151), linha do tempo, ocorrências e justificativas (DP aprova,
  // ON2-7 e ON2-13). Falta e atraso só com os parâmetros da jornada (ON2-12); sem valor, não são calculados.
  const timePunchStore = createPrismaTimePunchStore(context);
  const parameterValue = async (key) => (await parameterService.effective(key)).value ?? null;
  const punchImportService = createPunchImportService({
    store: timePunchStore,
    companies: () => companyService.registry(),
    collaborators: () => collaboratorStore.list(),
    authorizer,
    gate,
    audit,
    transaction: context.transaction,
    // Onda 2 / B6: último dia aceito do CSV da ponte do FLIT (P-152); sem valor, não corta
    flitLastDay: async () => isoOfBrazilianDay(String((await parameterValue(PUNCH_FLIT_LAST_DAY)) ?? '')),
  });
  const timelineDeps = {
    store: timePunchStore,
    absenceStore,
    hrRecords: hrRecordStore,
    costCenters: () => costCenterStore.list(),
    bridge: createPrismaHolidayBridgeStore(context),
    policy: async () =>
      punchPolicy({
        lateToleranceMinutes: await parameterValue(PUNCH_LATE_TOLERANCE),
        dailyToleranceMinutes: await parameterValue(PUNCH_DAILY_TOLERANCE),
      }),
  };
  const timeRecordService = createTimeRecordService({
    ...timelineDeps,
    collaborators: collaboratorStore,
    teamCostCenters,
    pendingRequests: () => approvals.pendingOfModule(TIME_RECORDS_MODULE),
    authorizer,
    gate,
    audit,
    transaction: context.transaction,
    validator: config.timeJustificationValidator ?? 'dp', // AM-12: desligada (DP) até a decisão do Bruno
  });
  // Onda 2 / B7 (08, D41): VA, refeição e VT × presença; a regra D5 são parâmetros sem valor (só conta os dias até lá)
  const benefitReport = createBenefitPresenceReport({
    reader: createTimelineReader(timelineDeps),
    collaborators: collaboratorStore,
    parameterValue,
    authorizer,
  });
  // Onda 3 / O3-3 (06, 07; AK-1 a AK-6): leitura do P2P (API como entregue ou simulador), ligação com o cadastro (AK-5),
  // presentes agora e presença × ponto. Dado real só com o tratamento P2P confirmado no registro LGPD (AK-6).
  const p2pStore = createPrismaP2pStore(context);
  const p2p = p2pSourceFor(config, () => collaboratorStore.list());
  const p2pSync = createP2pSyncService({
    source: p2p.source,
    sourceKind: p2p.kind,
    store: p2pStore,
    collaborators: collaboratorStore,
    hrRecords: hrRecordStore,
    lgpdReadiness: (options) => lgpdService.readiness(options),
    authorizer,
    initialDays: config.p2p?.initialDays ?? 7,
    logger,
  });
  const presenceService = createPresenceService({
    p2pStore,
    reader: createTimelineReader(timelineDeps),
    collaborators: collaboratorStore,
    hrRecords: hrRecordStore,
    managers: () => costCenterManagerStore.list(),
    users: () => accessStore.listUsers(),
    parameterValue,
    authorizer,
    audit,
    // NSI-12: justificativa do gestor direto (Central, etapa do RH), gravada em time_justifications com o tipo "presenca"
    justifications: timePunchStore,
    pendingRequests: () => approvals.pendingOfModule(PRESENCE_CHECK_TEAM_MODULE),
    gate,
    transaction: context.transaction,
  });
  approvals.registerExecutor(PRESENCE_CHECK_TEAM_MODULE, presenceJustificationExecutor(presenceService));
  // Onda 3 / O3-4 (AK-5): passagens ambíguas ligadas à mão pelo RH (outra pessoa do RH aprova)
  const p2pLinkService = createP2pLinkService({
    p2pStore,
    collaborators: collaboratorStore,
    hrRecords: hrRecordStore,
    pendingRequests: () => approvals.pendingOfModule(P2P_LINKS_MODULE),
    authorizer,
    gate,
    audit,
    transaction: context.transaction,
  });
  approvals.registerExecutor(P2P_LINKS_MODULE, p2pLinkExecutor(p2pLinkService));
  // NSI-12 (05; D28): leitura do RHiD (Control iD) — marcações (AFD por NSR) e justificativas. Dado real só com o tratamento
  // "Registro de ponto (RHiD)" confirmado no registro LGPD (P-151).
  const rhid = rhidSourceFor(
    config,
    () => companyService.registry(),
    () => collaboratorStore.list(),
  );
  const rhidSync = createRhidSyncService({
    source: rhid.source,
    sourceKind: rhid.kind,
    store: createPrismaRhidStore(context),
    punches: timePunchStore,
    companies: () => companyService.registry(),
    collaborators: () => collaboratorStore.list(),
    lgpdReadiness: (options) => lgpdService.readiness(options),
    authorizer,
    initialDays: config.rhid?.initialDays ?? 7,
    logger,
  });
  approvals.registerExecutor(PUNCH_MODULE, punchImportExecutor(punchImportService));
  approvals.registerExecutor(TIME_RECORDS_MODULE, timeJustificationExecutor(timeRecordService));
  const app = createApp({
    environmentInfo: { environment: config.environment, version: config.version ?? null },
    logger,
    trustProxy: config.trustProxy,
    apiRoutes: [
      createCollaboratorRoutes({
        salaryMask, // AA-17 (1.2.8: na leitura)
        restrictedAccess,
        // 1.1-S1 (T-16): o salário por alcance (total ou da equipe), o mesmo para o detalhe e o histórico.
        // 1.1-B (QA): o filtro "Regime" lista CLT e todas as etiquetas (ativas e inativas).
        listService: createCollaboratorListService({
          store: collaboratorStore,
          authorizer,
          regimeNames: async () => (await hrRecordStore.list('regime-tags')).map((tag) => tag.name),
          // 1.1-A1 (Q-T2): os centros de custo de que o usuário é gestor (registro da entrega C).
          teamCostCenters,
          salaryAccess,
        }),
        writeService,
        approvals,
        historyService: createCollaboratorHistoryService({
          audit: createPrismaAuditStore(context),
          collaborators: collaboratorStore,
          authorizer,
          currentLoginOf: (userId) => credentials.findLoginByUserId(userId),
          salaryAccess,
          salaryMask,
        }),
        authorizer,
        logger,
      }),
      // F35: grupos de usuários (mesma fila de aprovação do cadastro).
      createProfileRoutes({
        adminService,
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
      createImportRoutes({
        ...importPreview,
        authorizer,
        logger,
        restrictedAccess,
        realDataReadiness: noticeReadiness, // 1.1-E (AA-Q2): aviso da tela
        salaryMask,
      }),
      createCompanyRoutes({ companyService, authorizer, logger }),
      // 1.1-A9 (P-118, T-08): pendências da Central provisória, calculadas do cadastro e da cópia dos centros de custo.
      createPendingRoutes({
        pendingService: createPendingItemsService({
          authorizer,
          collaborators: () => collaboratorStore.list(),
          costCenters: () => costCenterStore.list(),
          audit, // QA da A10: "Desde" de "Sem centro de custo"
        }),
        logger,
      }),
      createHrRegisterRoutes({ hrRegisterService, historyServices: hrHistoryServices, authorizer, logger }),
      createAwaitingRoutes({ hrRegisterService }), // 1.1-F1 (AA-15): avisos "Aguardando" das telas
      createOrgChartRoutes({ orgChartService, provisionalService: provisionalOrgChart, managerPeopleService: managerPeople, logger }),
      createHolidayBridgeRoutes({ holidayBridgeService, logger }), // 1.1-C4.2 (45)
      createAbsenceRoutes({ absenceService, balanceService, authorizer, logger }), // Onda 2 / B3-B4
      createTimeRecordRoutes({ timeRecordService, punchImportService, rhidSync, authorizer, logger }), // Onda 2 / B5; NSI-12: RHiD
      createBenefitReportRoutes({ benefitReport, logger }), // Onda 2 / B7
      // Onda 3 / O3-2 (30): painel do gestor — hierarquia pela regra da P-78 (C4.4-5), lida ao contrário
      createManagerPanelRoutes({
        managerPanelService: createManagerPanelService({
          authorizer,
          managers: () => costCenterManagerStore.list(),
          users: () => accessStore.listUsers(),
          collaborators: collaboratorStore,
          absenceStore,
          hrRecords: hrRecordStore,
          pendingAbsences,
          audit: createPrismaAuditStore(context),
        }),
      }),
      createPresenceRoutes({ presenceService, p2pSync, linkService: p2pLinkService, logger }), // Onda 3 / O3-3
      createManagerDelegationRoutes({ delegationService, logger }), // 1.1-C4 parte 3 (47)
      // 1.1-C4 parte 4 (9.1): matriz; "Escalonar agora" (considera vencido) só em desenvolvimento/teste
      createApprovalMatrixRoutes({
        matrixService: approvalMatrix,
        authorizer,
        logger,
        devEscalation: devMode ? () => approvals.escalateOverdue({ force: true }) : null,
      }),
      // 1.1-C4.1 (F36): tela de parametrização (o prazo da Central e o corte do organograma), pela fila
      createParameterRoutes({
        parameterService,
        catalog: PARAMETER_CATALOG,
        authorizer,
        pendingFor: (lockKey) => approvals.pendingFor(lockKey),
        logger,
      }),
      createJobTitleRoutes({ jobTitleService, authorizer, logger }),
      createCostCenterRoutes({
        costCenterService,
        authorizer,
        logger,
        simulator: devMode && costCenterSource?.kind === 'simulador' ? costCenterSource : null,
      }),
      createLgpdRoutes({ lgpdService, accessList: createRestrictedAccessListService({ audit, authorizer }), authorizer, logger }),
      createCostRoutes({ costService, logger }),
      createEsocialRoutes({
        checkService: esocialCheck,
        authorizer,
        logger,
        realDataReadiness: noticeReadiness, // 1.1-E (AA-Q2): aviso da tela
      }),
      createApprovalRoutes({
        approvals,
        accessEmailStatus, // QA da A7: aprovar a criação de usuário diz se o e-mail já saiu
        restrictedAccess,
        salaryAccess,
        salaryMask,
        listService: createApprovalListService({ approvals }),
        managers: costCenterManagers,
        authorizer,
        logger,
      }),
      createUserRoutes({
        userService,
        authorizer,
        logger,
        emailStatus: emailDelivery ? () => outboxStore.recent(50) : null, // 1.1-A7 (A7-6): sem o texto
        accessEmailStatus, // QA da A7: aviso "enviado" × "na fila de envio"
        devTools: devMode
          ? {
              outbox,
              getOffsetDays: () => offsetDays,
              setOffsetDays: (days) => {
                offsetDays = days;
              },
            }
          : null,
      }),
    ],
    auth: {
      service: createAuthenticationService({
        credentials,
        accountLimiter: createProgressiveDelay(), // 1.2.2: por conta, espera progressiva (sem trancar)
        originLimiter: createAttemptLimiter({ maxAttempts: ipLimits.login }), // por origem, qualquer login (0 desliga)
        clock: passwordClock,
        audit, // 1.1-login-trilha: logins aceitos e recusados na trilha
        logger,
      }),
      sessions: createJwtSessions({
        secret: config.auth.jwtSecret,
        sessionMinutes: config.auth.sessionMinutes,
        maxSessionHours: config.auth.maxSessionHours,
      }),
      sessionState: credentials,
      describeUser,
      publicOrigin: config.auth.publicOrigin,
      accountService,
      passwordClock,
    },
  });
  app.locals.retentionJob = retentionJob;
  app.locals.emailDelivery = emailDelivery; // 1.1-A7: rodada periódica no index.js (null sem SMTP)
  app.locals.costCenterSync = costCenterSync;
  app.locals.p2pSync = p2pSync; // Onda 3 / O3-3: leitura agendada no index.js (sem origem, ou sem o registro LGPD, nada)
  app.locals.p2pIntervalMinutes = config.p2p?.intervalMinutes ?? null;
  app.locals.rhidSync = rhidSync; // NSI-12: leitura agendada no index.js (sem origem, ou sem o registro LGPD, nada)
  app.locals.rhidIntervalMinutes = config.rhid?.intervalMinutes ?? null;
  app.locals.escalation = () => approvals.escalateOverdue(); // 1.1-C4 parte 4: rodada agendada no index.js
  return app;
}
