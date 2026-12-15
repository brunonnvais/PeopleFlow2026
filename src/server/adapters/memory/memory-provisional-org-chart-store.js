// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Organograma provisório em memória (testes rápidos), mesmo contrato do adaptador Prisma.
import { ConcurrencyError } from '../../core/shared/errors.js';
import { transactional } from './memory-transaction.js';

export function createMemoryProvisionalOrgChartStore() {
  const rows = new Map();

  return Object.freeze({
    ...transactional([rows]),
    async get() {
      return rows.has('atual') ? structuredClone(rows.get('atual')) : null;
    },
    async save(record, expectedVersion) {
      if ((rows.get('atual')?.version ?? 0) !== expectedVersion) throw new ConcurrencyError();
      rows.set(
        'atual',
        structuredClone({ document: record.document ?? null, source: record.source, appliedAt: record.appliedAt, version: record.version }),
      );
    },
  });
}
