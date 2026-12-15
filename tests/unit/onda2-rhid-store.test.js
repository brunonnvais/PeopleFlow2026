// Onda 2 / B2b — contrato do repositório do RHiD no adaptador em memória.
import { test } from 'node:test';
import { defineRhidStoreContracts } from '../contracts/rhid-store-contracts.js';
import { createMemoryRhidStore } from '../../src/server/adapters/memory/memory-rhid-store.js';

defineRhidStoreContracts(test, async () => createMemoryRhidStore());
