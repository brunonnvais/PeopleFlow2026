// Onda 2 / B2 — contrato do repositório de marcações no adaptador em memória.
import { test } from 'node:test';
import { defineTimePunchStoreContracts } from '../contracts/time-punch-store-contracts.js';
import { createMemoryTimePunchStore } from '../../src/server/adapters/memory/memory-time-punch-store.js';

defineTimePunchStoreContracts(test, async () => createMemoryTimePunchStore());
