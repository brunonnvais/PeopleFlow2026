// Ambiente de teste da fila de aprovação (b1): seed de F35, usuários FICTÍCIOS (<chave>.ficticio), repositórios em memória
// e o portão da FILA (não o que aplica direto). Os casos de uso registram os executores como na composição.
import { createAccessWorld, USERS } from './access-world.js';
import { createApprovalService } from '../../src/server/core/approvals/approval-service.js';
import { createApprovalQueueGate } from '../../src/server/core/approvals/approval-queue-gate.js';
import { costCenterManagerExecutor, createCostCenterManagerService } from '../../src/server/core/approvals/cost-center-manager-service.js';
import { collaboratorExecutor, createCollaboratorService } from '../../src/server/core/collaborators/collaborator-service.js';
import { collaboratorKey } from '../../src/server/core/collaborators/collaborator.js';
import { accessAdminExecutor, createAccessAdminService } from '../../src/server/core/access/access-admin-service.js';
import { createMemoryApprovalStore } from '../../src/server/adapters/memory/memory-approval-store.js';
import { createMemoryCostCenterManagerStore } from '../../src/server/adapters/memory/memory-cost-center-manager-store.js';
import { createMemoryCollaboratorStore } from '../../src/server/adapters/memory/memory-collaborator-store.js';
import { sequentialIds, testCostCenters, testRegimeTags } from './synthetic.js';
import { createMemoryCredentialStore } from '../../src/server/adapters/memory/memory-credential-store.js';
import { createMemoryOutbox } from '../../src/server/adapters/memory/memory-account-stores.js';
import { createUserAdminService, userAdminExecutor } from '../../src/server/core/users/user-admin-service.js';
import { createManagerDelegationService, managerDelegationExecutor } from '../../src/server/core/approvals/manager-delegation-service.js';
import { createMemoryManagerDelegationStore } from '../../src/server/adapters/memory/memory-manager-delegation-store.js';
import { collaboratorRequestHasSalary } from '../../src/server/core/collaborators/salary-access.js';
import { approvalMatrixExecutor, createApprovalMatrixService } from '../../src/server/core/approvals/approval-matrix-service.js';
import { createMemoryApprovalMatrixStore } from '../../src/server/adapters/memory/memory-approval-matrix-store.js';

const loginOfKey = Object.fromEntries(Object.entries(USERS).map(([key, user]) => [user.id, `${key}.ficticio`]));

/**
 * @param {{ now?: () => Date, approvalClock?: () => Date, deadlineDays?: () => Promise<number|null>, notifier?: object }} [options] now: relógio das
 *   regras de senha (b5), para testar validade e expiração. approvalClock e deadlineDays: relógio e prazo da fila (1.1-C4.1).
 */
export async function createApprovalWorld({
  now = () => new Date('2026-10-15T12:00:00.000Z'),
  approvalClock = undefined,
  deadlineDays = undefined,
  notifier = undefined, // NSI-364: aviso por e-mail de pendência na Central (o teste grava o que seria enviado)
} = {}) {
  const world = await createAccessWorld();
  const approvalStore = world.track(createMemoryApprovalStore());
  const managerStore = world.track(createMemoryCostCenterManagerStore());
  const collaboratorStore = world.track(createMemoryCollaboratorStore());
  const delegationStore = world.track(createMemoryManagerDelegationStore()); // 1.1-C4 parte 3
  let delegations = null;
  const matrixStore = world.track(createMemoryApprovalMatrixStore()); // 1.1-C4 parte 4
  let matrix = null;
  const users = {
    loginOf: async (userId) => loginOfKey[userId] ?? null,
    isActive: async (userId) => (await world.store.getUser(userId))?.active === true,
    listActive: async () => Object.values(USERS).map((user) => ({ userId: user.id, login: loginOfKey[user.id] })),
  };
  const approvals = createApprovalService({
    store: approvalStore,
    managers: managerStore,
    users,
    authorizer: world.authorizer,
    audit: world.audit,
    transaction: world.transaction,
    newId: sequentialIds('pedido'),
    ...(approvalClock ? { clock: approvalClock } : {}),
    ...(deadlineDays ? { deadlineDays } : {}),
    ...(notifier ? { notifier } : {}),
    delegations: { activeFor: (managerUserId, at) => delegations.activeFor(managerUserId, at) },
    salaryInvolved: collaboratorRequestHasSalary,
    matrix: { resolve: (routing) => matrix.resolve(routing) },
    // P-78 (⚠️ 5): o nível acima = o gestor do centro de custo em que o usuário está como colaborador
    hierarchy: {
      async managerAbove(userId) {
        const collaboratorId = (await world.store.getUser(userId))?.collaboratorId ?? null;
        const person = collaboratorId ? await collaboratorStore.findById(collaboratorId) : null;
        const entry = person?.costCenter ? await managerStore.find(person.costCenter) : null;
        return entry && entry.userId !== userId ? { userId: entry.userId, costCenter: entry.costCenter } : null;
      },
    },
  });
  const gate = createApprovalQueueGate({ approvals });
  const deps = { authorizer: world.authorizer, gate, audit: world.audit, transaction: world.transaction };
  const collaborators = createCollaboratorService({
    ...deps,
    store: collaboratorStore,
    newId: sequentialIds('colab'),
    keyOf: collaboratorKey,
    unitRequired: false,
    regimeTags: testRegimeTags, // 1.1-B (46)
    costCenters: testCostCenters, // QA da C: a cópia dos centros de custo
  });
  const access = createAccessAdminService({ ...deps, store: world.store, users });
  const managers = createCostCenterManagerService({
    ...deps,
    store: managerStore,
    users,
    costCenters: testCostCenters,
    auditReader: world.auditStore,
    pendingFor: (lockKey) => approvals.pendingFor(lockKey),
  });
  approvals.registerExecutor('collaborators', collaboratorExecutor(collaborators));
  approvals.registerExecutor('access-profiles', accessAdminExecutor(access));
  approvals.registerExecutor('cost-center-managers', costCenterManagerExecutor(managers));
  // 1.1-C4 parte 3 (47): procurações de gestor, com o mesmo relógio da fila
  delegations = createManagerDelegationService({
    ...deps,
    store: delegationStore,
    managers: managerStore,
    users,
    newId: sequentialIds('procuracao'),
    pendingFor: (lockKey) => approvals.pendingFor(lockKey),
    ...(approvalClock ? { clock: approvalClock } : {}),
  });
  approvals.registerExecutor('manager-delegations', managerDelegationExecutor(delegations));
  // 1.1-C4 parte 4 (9.1): matriz de aprovadores
  matrix = createApprovalMatrixService({
    ...deps,
    store: matrixStore,
    costCenters: testCostCenters,
    pendingFor: (lockKey) => approvals.pendingFor(lockKey),
    newId: sequentialIds('matriz'),
  });
  approvals.registerExecutor('approval-matrix', approvalMatrixExecutor(matrix));
  // b5: usuários (credenciais em memória, caixa de saída como envio de e-mail).
  const credentials = world.track(createMemoryCredentialStore({ accessStore: world.store, clock: now }));
  const outbox = world.track(createMemoryOutbox({ clock: now }));
  const usersService = createUserAdminService({
    ...deps,
    accessStore: world.store,
    credentials,
    collaborators: collaboratorStore,
    emailSender: outbox,
    appOrigin: 'http://peopleflow.test',
    clock: now,
    newId: sequentialIds('usuario'),
  });
  approvals.registerExecutor('users', userAdminExecutor(usersService));

  /** Identidade com o login (como a sessão real). */
  const as = (key) => ({ userId: USERS[key].id, login: `${key}.ficticio` });
  return {
    world,
    approvals,
    approvalStore,
    managerStore,
    collaboratorStore,
    collaborators,
    access,
    managers,
    delegations,
    delegationStore,
    matrix,
    matrixStore,
    gate,
    users,
    as,
    credentials,
    outbox,
    usersService,
  };
}
