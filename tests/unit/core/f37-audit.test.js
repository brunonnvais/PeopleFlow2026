// F37 — trilha de auditoria e portão de alteração (D10). Critérios: docs/m0-b0-nucleo-headless.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAuditTrail, MASK } from '../../../src/server/core/audit/audit-trail.js';
import { createApprovalRequiredGate, createProvisionalDirectGate } from '../../../src/server/core/audit/change-gate.js';
import { applyChange } from '../../../src/server/core/shared/apply-change.js';
import { AccessDeniedError, ChangeNotApprovedError } from '../../../src/server/core/shared/errors.js';
import { createMemoryAuditStore } from '../../../src/server/adapters/memory/memory-audit-store.js';
import { createMemoryParameterStore } from '../../../src/server/adapters/memory/memory-parameter-store.js';
import { createAuditQueryService } from '../../../src/server/core/audit/audit-query-service.js';
import { createAccessWorld } from '../../helpers/access-world.js';

const fixedClock = () => new Date('2026-10-07T15:30:00-03:00');

function newTrail() {
  const store = createMemoryAuditStore();
  let sequence = 0;
  return { store, audit: createAuditTrail({ store, clock: fixedClock, newId: () => `audit-${(sequence += 1)}` }) };
}

const baseEntry = {
  actorUserId: 'user-dp',
  operation: 'update',
  entityType: 'collaborator',
  entityId: 'c-1',
  correlationId: 'corr-1',
};

test('F37-TC-001 registra ator, instante UTC, operação, entidade, identificador, antes, depois e correlation ID', async () => {
  const { audit } = newTrail();
  const entry = await audit.record({ ...baseEntry, before: { unit: 'Ceagesp' }, after: { unit: 'Anhanguera' } });

  assert.equal(entry.actorUserId, 'user-dp');
  assert.equal(entry.occurredAt, '2026-10-07T18:30:00.000Z');
  assert.equal(entry.operation, 'update');
  assert.equal(entry.entityType, 'collaborator');
  assert.equal(entry.entityId, 'c-1');
  assert.deepEqual(entry.before, { unit: 'Ceagesp' });
  assert.deepEqual(entry.after, { unit: 'Anhanguera' });
  assert.equal(entry.correlationId, 'corr-1');
});

test('F37-TC-002 correlation ID, ator e operação são obrigatórios', async () => {
  const { audit } = newTrail();
  await assert.rejects(audit.record({ ...baseEntry, correlationId: ' ' }), /correlation ID/);
  await assert.rejects(audit.record({ ...baseEntry, actorUserId: '' }), /ator/);
  await assert.rejects(audit.record({ ...baseEntry, operation: 'drop' }), /desconhecida/);
});

test('F37-TC-003 append-only: a porta não tem update/delete e os registros são imutáveis', async () => {
  const { store, audit } = newTrail();
  const entry = await audit.record({ ...baseEntry, after: { unit: 'Ceagesp' } });

  assert.equal(typeof store.update, 'undefined');
  assert.equal(typeof store.delete, 'undefined');
  assert.throws(() => {
    entry.after.unit = 'adulterado';
  }, TypeError);

  const [stored] = await audit.list({ entityId: 'c-1' });
  assert.throws(() => {
    stored.actorUserId = 'outro';
  }, TypeError);
  assert.equal((await audit.list()).length, 1);
});

test('F37-TC-004 campos sensíveis são mascarados no antes/depois; o original não muda', async () => {
  const { audit } = newTrail();
  const after = { unit: 'Ceagesp', salary: 4321.98 };
  const entry = await audit.record({ ...baseEntry, before: null, after, sensitiveFields: ['salary'] });

  assert.equal(entry.after.salary, MASK);
  assert.equal(entry.after.unit, 'Ceagesp');
  assert.equal(after.salary, 4321.98);
  assert.ok(!JSON.stringify(entry).includes('4321'));
});

test('F37-TC-005 a trilha é separada do log técnico (não depende do logger)', async () => {
  const { audit } = newTrail();
  const logLines = [];
  const originalWrite = process.stdout.write;
  process.stdout.write = (line) => logLines.push(String(line)) && true;
  try {
    await audit.record({ ...baseEntry, after: { unit: 'Ceagesp' } });
  } finally {
    process.stdout.write = originalWrite;
  }

  assert.deepEqual(logLines, []);
});

test('F37-TC-006 portão obrigatório: escrita aprovada grava e audita, com o tipo de portão no contexto', async () => {
  const { audit } = newTrail();
  const requests = [];
  const gate = createProvisionalDirectGate({ onRequest: (request) => requests.push(request) });
  let persisted = false;

  await applyChange({ gate, audit }, { ...baseEntry, module: 'collaborators', batchId: 'lote-1' }, async () => {
    persisted = true;
    return { before: null, after: { unit: 'Ceagesp' } };
  });

  assert.equal(persisted, true);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].batchId, 'lote-1');
  const [entry] = await audit.list();
  assert.equal(entry.context.gate, 'provisional-direct');
  assert.equal(entry.context.batchId, 'lote-1');
});

test('F37-TC-007 portão recusa: nada é gravado nem auditado', async () => {
  const { audit } = newTrail();
  let persisted = false;

  await assert.rejects(
    applyChange({ gate: createApprovalRequiredGate(), audit }, { ...baseEntry, module: 'collaborators' }, async () => {
      persisted = true;
      return { before: null, after: {} };
    }),
    ChangeNotApprovedError,
  );

  assert.equal(persisted, false);
  assert.equal((await audit.list()).length, 0);
});

test('F37-TC-008 nenhuma implementação do portão declara cumprir D10', () => {
  assert.equal(createProvisionalDirectGate().d10Compliant, false);
  assert.equal(createApprovalRequiredGate().d10Compliant, false);
});

test('F37-TC-009 consulta da trilha só com a permissão "auditoria × ver" (nenhum perfil inicial a tem: P-40)', async () => {
  const world = await createAccessWorld();
  const query = createAuditQueryService({ audit: world.audit, authorizer: world.authorizer });
  for (const key of ['admin', 'rh', 'dp', 'gestor', 'colaborador']) {
    await assert.rejects(query.list(world.identity(key)), AccessDeniedError);
  }

  await world.store.addGrant({ profileId: world.profileIds.get('RH'), module: 'audit', action: 'view' });
  assert.deepEqual(await query.list(world.identity('rh')), []);
});

test('F37-TC-010 transação: falha depois de gravar desfaz a gravação e o registro de auditoria', async () => {
  const world = await createAccessWorld();
  const items = world.track(createMemoryParameterStore());
  await assert.rejects(
    applyChange(
      { gate: world.gate, audit: world.audit, transaction: world.transaction },
      { ...baseEntry, module: 'parameters' },
      async () => {
        await items.save({ key: 'teste.x', value: 1, active: true, version: 1 }, 0);
        await world.audit.record({ ...baseEntry, after: { value: 1 } });
        throw new Error('falha simulada depois de gravar');
      },
    ),
    /falha simulada/,
  );
  assert.equal(await items.get('teste.x'), null);
  assert.equal((await world.audit.list()).length, 0);
});
