// Contratos das portas de persistência do núcleo. A MESMA suíte roda com os repositórios em memória (testes rápidos)
// e com os adaptadores Prisma em MySQL real (integração), para que trocar o adaptador não mude o comportamento.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConcurrencyError } from '../../src/server/core/shared/errors.js';

/**
 * @param {string} label
 * @param {() => Promise<{ access, audit, parameters, collaborators, executions, esocial, cleanup?: () => Promise<void> }>} createStores
 */
export function defineStoreContracts(label, createStores) {
  const withStores = (name, run) =>
    test(`[${label}] ${name}`, async () => {
      const stores = await createStores();
      try {
        await run(stores);
      } finally {
        await stores.cleanup?.();
      }
    });

  withStores('acesso: usuário com perfis, perfis, permissões; systemKey única e imutável; versão', async ({ access }) => {
    await access.insertProfile({ id: 'p1', systemKey: 'system:dp', code: 'DP', name: 'Departamento Pessoal', active: true, version: 1 });
    await access.insertProfile({ id: 'p2', systemKey: null, code: 'FOLHA', name: 'Folha', active: true, version: 1 });
    await assert.rejects(
      access.insertProfile({ id: 'p3', systemKey: 'system:dp', code: 'X', name: 'X', active: true, version: 1 }),
      /systemKey/,
    );

    await access.saveUser({ id: 'u1', active: true, profileIds: ['p2', 'p1'] });
    // A ordem dos perfis do usuário não tem significado ("perfil principal" exigiria campo próprio — P-47).
    const user = await access.getUser('u1');
    assert.deepEqual({ ...user, profileIds: [...user.profileIds].sort() }, { id: 'u1', active: true, profileIds: ['p1', 'p2'] });
    assert.equal(await access.getUser('nao-existe'), null);
    await access.saveUser({ id: 'u1', active: false, profileIds: ['p1'] });
    assert.deepEqual(await access.getUser('u1'), { id: 'u1', active: false, profileIds: ['p1'] });

    const p1 = await access.getProfile('p1');
    await access.updateProfile({ ...p1, name: 'DP renomeado', version: 2 }, 1);
    await assert.rejects(access.updateProfile({ ...p1, version: 3 }, 1), ConcurrencyError);
    await assert.rejects(access.updateProfile({ ...p1, systemKey: null, version: 3 }, 2), /systemKey/);
    assert.equal((await access.getProfile('p1')).systemKey, 'system:dp');

    await access.addGrant({ profileId: 'p1', module: 'collaborators', action: 'view' });
    await access.addGrant({ profileId: 'p1', module: 'collaborators', action: 'view' });
    await access.addGrant({ profileId: 'p2', module: 'imports', action: 'create' });
    assert.equal((await access.findGrants(['p1'])).length, 1);
    await access.removeGrant({ profileId: 'p1', module: 'collaborators', action: 'view' });
    assert.deepEqual(await access.findGrants(['p1']), []);
    assert.equal((await access.listGrants()).length, 1);
    assert.equal((await access.getProfiles(['p1', 'p2', 'x'])).length, 2);
  });

  withStores('auditoria: append e list na ordem, filtros, registros imutáveis, sem update/delete', async ({ audit }) => {
    const entry = (n, extra = {}) => ({
      id: `a-${n}`,
      occurredAt: `2026-10-08T12:00:0${n}.000Z`,
      actorUserId: 'u1',
      operation: 'update',
      entityType: 'collaborator',
      entityId: 'c1',
      before: { salary: 4000 },
      after: { salary: 5000, unit: 'U' },
      sensitiveFields: ['salary'],
      correlationId: 'corr-1',
      context: { gate: 'provisional-direct' },
      ...extra,
    });
    await audit.append(entry(1));
    await audit.append(entry(2, { entityId: 'c2', before: null, correlationId: 'corr-2' }));
    const all = await audit.list();
    assert.deepEqual(
      all.map((e) => e.id),
      ['a-1', 'a-2'],
    );
    assert.deepEqual(all[0], entry(1));
    assert.equal(all[1].before, null);
    assert.deepEqual(
      (await audit.list({ entityId: 'c2' })).map((e) => e.id),
      ['a-2'],
    );
    assert.deepEqual(
      (await audit.list({ correlationId: 'corr-1' })).map((e) => e.id),
      ['a-1'],
    );
    assert.throws(() => {
      all[0].after.salary = 1;
    }, TypeError);
    assert.equal(typeof audit.update, 'undefined');
    assert.equal(typeof audit.delete, 'undefined');
  });

  withStores('parâmetros: versão 0 cria; versão desatualizada é recusada', async ({ parameters }) => {
    assert.equal(await parameters.get('teste.x'), null);
    await parameters.save({ key: 'teste.x', value: 30, active: true, version: 1 }, 0);
    await assert.rejects(parameters.save({ key: 'teste.x', value: 31, active: true, version: 1 }, 0), ConcurrencyError);
    await parameters.save({ key: 'teste.x', value: { texto: 'ação' }, active: false, version: 2 }, 1);
    await assert.rejects(parameters.save({ key: 'teste.x', value: 1, active: true, version: 2 }, 1), ConcurrencyError);
    assert.deepEqual(await parameters.get('teste.x'), { key: 'teste.x', value: { texto: 'ação' }, active: false, version: 2 });
  });

  withStores('colaboradores: chave única, data de admissão, versão, troca de chave', async ({ collaborators }) => {
    const record = {
      id: 'c1',
      registration: 'T-0001',
      admissionDate: '2026-01-10',
      jobFunction: 'Líder de Turno "B"',
      employmentType: 'CLT (teste)',
      unit: null,
      status: 'active',
      version: 1,
    };
    await collaborators.insert(record, 'T-0001');
    assert.deepEqual(await collaborators.findById('c1'), record);
    assert.deepEqual(await collaborators.findByKey('T-0001'), record);
    await assert.rejects(collaborators.insert({ ...record, id: 'c2' }, 'T-0001'), { code: 'duplicate-key' });
    await collaborators.insert({ ...record, id: 'c2', registration: 'T-0002' }, 'T-0002');

    await collaborators.update({ ...record, registration: 'T-0009', version: 2 }, 'T-0009', 1);
    assert.equal(await collaborators.findByKey('T-0001'), null);
    assert.equal((await collaborators.findByKey('T-0009')).version, 2);
    await assert.rejects(collaborators.update({ ...record, version: 3 }, 'T-0009', 1), ConcurrencyError);
    await assert.rejects(collaborators.update({ ...record, version: 3 }, 'T-0002', 2), { code: 'duplicate-key' });
    assert.equal((await collaborators.list()).length, 2);
  });

  withStores('execuções do importador: compare-and-set da situação; busca por impressão digital gravada', async ({ executions }) => {
    const execution = {
      id: 'e1',
      layout: 'colaboradores',
      fileName: 'a.csv',
      origin: 'synthetic',
      fingerprint: 'f'.repeat(64),
      createdBy: 'u1',
      createdAt: '2026-10-08T12:00:00.000Z',
      status: 'previewed',
      rows: [{ line: 2, status: 'new', data: { registration: 'T-1' }, key: 'T-1', errors: [] }],
      totals: { lines: 1, toCreate: 1, unchanged: 0, invalid: 0, blankLines: 0 },
    };
    await executions.insert(execution);
    assert.deepEqual(await executions.get('e1'), execution);
    assert.equal(await executions.findCommittedByFingerprint('f'.repeat(64), 'colaboradores'), null);
    await executions.update({ ...execution, status: 'committing' }, 'previewed');
    await assert.rejects(executions.update({ ...execution, status: 'committing' }, 'previewed'), ConcurrencyError);
    const committed = {
      ...execution,
      status: 'committed',
      committedAt: '2026-10-08T12:01:00.000Z',
      committedBy: 'u1',
      result: { created: 1 },
    };
    await executions.update(committed, 'committing');
    assert.deepEqual(await executions.get('e1'), committed);
    assert.equal((await executions.findCommittedByFingerprint('f'.repeat(64), 'colaboradores')).id, 'e1');
    assert.equal(await executions.findCommittedByFingerprint('f'.repeat(64), 'outro-leiaute'), null);
  });

  withStores('eventos do eSocial: existência por Id e conteúdo normalizado preservado (decimais)', async ({ esocial }) => {
    const event = {
      type: 'S-1200',
      eventId: 'ID-1',
      employer: null,
      signatureVerified: false,
      cpf: '11111111111',
      period: '2026-09',
      items: [{ registration: 'T-1', rubric: '1000', rubricTable: null, amount: 3187.55 }],
    };
    assert.equal(await esocial.has('ID-1'), false);
    await esocial.insert(event);
    assert.equal(await esocial.has('ID-1'), true);
    assert.deepEqual(await esocial.list(), [event]);
  });
}
