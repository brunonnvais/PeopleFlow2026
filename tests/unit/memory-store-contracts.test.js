// Contratos das portas com os repositórios em memória (os mesmos rodam com Prisma em tests/integration).
import { defineCredentialContracts, defineStoreContractRegressions, defineStoreContracts } from '../contracts/store-contracts.js';
import { defineCollaboratorQueryContracts } from '../contracts/collaborator-query-contracts.js';
import { createMemoryCredentialStore } from '../../src/server/adapters/memory/memory-credential-store.js';
import { createMemoryAccessStore } from '../../src/server/adapters/memory/memory-access-store.js';
import { createMemoryAuditStore } from '../../src/server/adapters/memory/memory-audit-store.js';
import { createMemoryParameterStore } from '../../src/server/adapters/memory/memory-parameter-store.js';
import { createMemoryCollaboratorStore } from '../../src/server/adapters/memory/memory-collaborator-store.js';
import { createMemoryImportExecutionStore } from '../../src/server/adapters/memory/memory-import-execution-store.js';
import { createMemoryEsocialEventStore } from '../../src/server/adapters/memory/memory-esocial-event-store.js';

const memoryStores = async () => ({
  access: createMemoryAccessStore(),
  audit: createMemoryAuditStore(),
  parameters: createMemoryParameterStore(),
  collaborators: createMemoryCollaboratorStore(),
  executions: createMemoryImportExecutionStore(),
  esocial: createMemoryEsocialEventStore(),
});

defineStoreContracts('memória', memoryStores);
defineStoreContractRegressions('memória', memoryStores);
defineCredentialContracts('memória', async () => {
  const access = createMemoryAccessStore();
  return { access, credentials: createMemoryCredentialStore({ accessStore: access }) };
});

defineCollaboratorQueryContracts('memória', async () => ({ collaborators: createMemoryCollaboratorStore() }));
