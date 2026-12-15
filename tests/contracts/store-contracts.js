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

    // F35: nome do perfil único SEM diferenciar maiúsculas (índice do banco com collation as_ci; migração 20261009150000).
    await assert.rejects(access.insertProfile({ id: 'p9', systemKey: null, code: 'FOLHA2', name: 'FOLHA', active: true, version: 1 }), {
      code: 'duplicate-name',
    });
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
    // F37: página da trilha de UM registro, mais recente primeiro, com o total.
    await audit.append(entry(3));
    await audit.append(entry(4));
    const first = await audit.listPage({ entityType: 'collaborator', entityId: 'c1', offset: 0, limit: 2 });
    assert.deepEqual([first.total, first.entries.map((e) => e.id)], [3, ['a-4', 'a-3']]);
    const second = await audit.listPage({ entityType: 'collaborator', entityId: 'c1', offset: 2, limit: 2 });
    assert.deepEqual(
      second.entries.map((e) => e.id),
      ['a-1'],
    );
    assert.deepEqual(await audit.listPage({ entityType: 'collaborator', entityId: 'nao-existe', offset: 0, limit: 20 }), {
      total: 0,
      entries: [],
    });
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
      cpf: '00000000191',
      companyCode: 'FIC-01',
      name: 'Pessoa Fictícia 001',
      registration: 'T-0001',
      admissionDate: '2026-01-10',
      jobFunction: 'Líder de Turno "B"',
      level: 'Pleno', // 1.1-C2: o nível vai e volta igual nos dois repositórios
      costCenter: 'FIC.01.001',
      department: 'Armazenagem',
      shift: '1º turno',
      employmentType: 'CLT (teste)',
      regimeTagId: 'tag-clt-teste', // 1.1-B (46): etiqueta fictícia (TEST_REGIME_TAGS)
      unit: null,
      provider: 'Prestadora Fictícia', // 1.1-F2: a prestadora vai e volta igual nos dois repositórios
      status: 'active',
      salary: 9070.47, // 1.1-A6: DECIMAL(12,2) volta como número, sem perder centavos
      timeClockExempt: false, // ponto (Bruno, 11/12)
      version: 1,
    };
    await collaborators.insert(record, 'T-0001');
    assert.deepEqual(await collaborators.findById('c1'), record);
    assert.deepEqual(await collaborators.findByKey('T-0001'), record);
    await assert.rejects(collaborators.insert({ ...record, id: 'c2' }, 'T-0001'), { code: 'duplicate-key' });
    await collaborators.insert({ ...record, id: 'c2', registration: 'T-0002', salary: null }, 'T-0002');
    assert.equal((await collaborators.findById('c2')).salary, null);
    // ponto (Bruno, 11/12): a dispensa vai e volta; sem o campo, vale "não" nos dois repositórios
    await collaborators.update(
      { ...record, id: 'c2', registration: 'T-0002', salary: null, timeClockExempt: true, version: 2 },
      'T-0002',
      1,
    );
    assert.equal((await collaborators.findById('c2')).timeClockExempt, true);
    const withoutExemption = { ...record };
    delete withoutExemption.timeClockExempt;
    await collaborators.insert({ ...withoutExemption, id: 'c3', registration: 'T-0003' }, 'T-0003');
    assert.equal((await collaborators.findById('c3')).timeClockExempt, false);

    await collaborators.update({ ...record, registration: 'T-0009', version: 2 }, 'T-0009', 1);
    assert.equal(await collaborators.findByKey('T-0001'), null);
    assert.equal((await collaborators.findByKey('T-0009')).version, 2);
    await assert.rejects(collaborators.update({ ...record, version: 3 }, 'T-0009', 1), ConcurrencyError);
    await assert.rejects(collaborators.update({ ...record, version: 3 }, 'T-0002', 2), { code: 'duplicate-key' });
    assert.equal((await collaborators.list()).length, 3);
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
      version: 1,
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

  withStores(
    'execuções do importador (b4): conferência guardada; versão no compare-and-set (conferências simultâneas)',
    async ({ executions }) => {
      const base = {
        id: 'e2',
        layout: 'colaboradores',
        fileName: 'carga.xlsx',
        origin: 'synthetic',
        fingerprint: 'a'.repeat(64),
        createdBy: 'u1',
        createdAt: '2026-10-08T12:00:00.000Z',
        status: 'previewed',
        rows: [],
        totals: { lines: 0, toCreate: 0, unchanged: 0, invalid: 0, blankLines: 0 },
      };
      await executions.insert(base);
      assert.equal((await executions.get('e2')).version, 1);
      const review = {
        requestId: 'r1',
        newLines: [2, 3],
        sampleLines: [3],
        full: false,
        checks: {},
        companies: [{ company: 'FIC-01', total: 2, sample: 1 }],
      };
      await executions.update({ ...base, status: 'in-review', review, version: 2 }, 'previewed');
      const checked = { ...review, checks: { 3: { line: 3, correct: true, by: 'u2', byLogin: 'rh', at: '2026-10-08T12:05:00.000Z' } } };
      await executions.update({ ...base, status: 'in-review', review: checked, version: 3 }, 'in-review', 2);
      await assert.rejects(executions.update({ ...base, status: 'in-review', review, version: 3 }, 'in-review', 2), ConcurrencyError);
      const stored = await executions.get('e2');
      assert.deepEqual([stored.version, stored.review], [3, checked]);
    },
  );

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

/** Regressões da revisão da M0-A2 (comparação exata, atomicidade, substituição integral). */
export function defineStoreContractRegressions(label, createStores) {
  const withStores = (name, run) =>
    test(`[${label}] ${name}`, async () => {
      const stores = await createStores();
      try {
        await run(stores);
      } finally {
        await stores.cleanup?.();
      }
    });

  withStores(
    'chaves comparadas EXATAMENTE (maiúsculas e espaço no fim contam), exceto a chave do colaborador: sem diferenciar maiúsculas',
    async ({ access, collaborators, esocial }) => {
      const record = {
        id: 'c1',
        registration: 'T-0001',
        admissionDate: '2026-01-10',
        jobFunction: 'X',
        employmentType: 'CLT',
        regimeTagId: null, // CLT: sem etiqueta
        unit: null,
        status: 'active',
        version: 1,
      };
      // Chave do colaborador: SEM diferenciar maiúsculas (decisão do QA de 09/10/2026; migração 20261009120000).
      // Espaço no fim continua contando aqui na porta — o núcleo já remove espaços nas pontas antes de gravar.
      await collaborators.insert(record, 'T-0001');
      assert.equal((await collaborators.findByKey('t-0001'))?.id, 'c1');
      assert.equal(await collaborators.findByKey('T-0001 '), null);
      await assert.rejects(collaborators.insert({ ...record, id: 'c2', registration: 't-0001' }, 't-0001'), { code: 'duplicate-key' });
      await collaborators.insert({ ...record, id: 'c3', registration: 'T-0001 ' }, 'T-0001 ');
      assert.equal((await collaborators.list()).length, 2);

      await access.insertProfile({ id: 'p1', systemKey: null, code: 'DP', name: 'DP', active: true, version: 1 });
      await access.insertProfile({ id: 'p2', systemKey: null, code: 'Dp', name: 'Outro', active: true, version: 1 });
      await assert.rejects(access.insertProfile({ id: 'p3', systemKey: null, code: 'DP', name: 'Repetido', active: true, version: 1 }), {
        code: 'duplicate-code',
      });

      const event = {
        type: 'S-2299',
        eventId: 'ID-1',
        employer: null,
        signatureVerified: false,
        cpf: '1',
        registration: 'R',
        terminationDate: '2026-01-01',
        reasonCode: null,
      };
      await esocial.insert(event);
      assert.equal(await esocial.has('id-1'), false);
    },
  );

  withStores('saveUser com perfil inexistente é recusado sem tocar nos vínculos atuais', async ({ access }) => {
    await access.insertProfile({ id: 'p1', systemKey: null, code: 'A', name: 'A', active: true, version: 1 });
    await access.saveUser({ id: 'u1', active: true, profileIds: ['p1'] });
    await assert.rejects(access.saveUser({ id: 'u1', active: true, profileIds: ['p1', 'nao-existe'] }), /Perfil inexistente/);
    assert.deepEqual((await access.getUser('u1')).profileIds, ['p1']);
  });

  withStores(
    'execução do importador: a situação nova substitui a anterior por inteiro (resultado antigo não fica)',
    async ({ executions }) => {
      const base = {
        id: 'e1',
        layout: 'colaboradores',
        fileName: 'a.csv',
        origin: 'synthetic',
        fingerprint: 'a'.repeat(64),
        createdBy: 'u1',
        createdAt: '2026-10-08T12:00:00.000Z',
        status: 'committing',
        rows: [],
        totals: { lines: 0, toCreate: 0, unchanged: 0, invalid: 0, blankLines: 0 },
        result: { created: 1 },
      };
      await executions.insert(base);
      const withoutResult = { ...base };
      delete withoutResult.result;
      await executions.update({ ...withoutResult, status: 'previewed' }, 'committing');
      assert.equal((await executions.get('e1')).result, undefined);
    },
  );
}

/** Credenciais do login próprio (F-01): login único e exato, situação do usuário, troca de login. */
export function defineCredentialContracts(label, createStores) {
  test(`[${label}] credenciais: login único e exato; usuário inativo; troca de login; usuário inexistente`, async () => {
    const { access, credentials, cleanup } = await createStores();
    try {
      await access.insertProfile({ id: 'p1', systemKey: null, code: 'A', name: 'A', active: true, version: 1 });
      await access.saveUser({ id: 'u1', active: true, profileIds: ['p1'] });
      await access.saveUser({ id: 'u2', active: false, profileIds: ['p1'] });
      assert.equal(await credentials.findByLogin('dp.ficticio'), null);
      assert.equal(await credentials.findLoginByUserId('u1'), null);

      await credentials.setCredentials('u1', 'dp.ficticio', 'hash-1');
      await credentials.setCredentials('u2', 'inativo.ficticio', 'hash-2');
      const pick = ({ userId, login, passwordHash, active, sessionVersion, mustChangePassword }) => ({
        userId,
        login,
        passwordHash,
        active,
        sessionVersion,
        mustChangePassword,
      });
      assert.deepEqual(pick(await credentials.findByLogin('dp.ficticio')), {
        userId: 'u1',
        login: 'dp.ficticio',
        passwordHash: 'hash-1',
        active: true,
        sessionVersion: 0,
        mustChangePassword: false, // b5: senha definida pelo seed é definitiva
      });
      assert.ok((await credentials.findByLogin('dp.ficticio')).passwordChangedAt); // b5: a contagem dos 90 dias começa
      // Versão de sessão: "Sair" incrementa e invalida os tokens anteriores do usuário.
      const session = async (id) =>
        (({ active, sessionVersion, login }) => ({ active, sessionVersion, login }))(await credentials.getSessionState(id));
      assert.deepEqual(await session('u1'), { active: true, sessionVersion: 0, login: 'dp.ficticio' });
      await credentials.bumpSessionVersion('u1');
      assert.deepEqual(await session('u1'), { active: true, sessionVersion: 1, login: 'dp.ficticio' });
      assert.equal((await credentials.findByLogin('dp.ficticio')).sessionVersion, 1);
      assert.equal(await credentials.getSessionState('nao-existe'), null);
      assert.equal((await credentials.findByLogin('inativo.ficticio')).active, false);
      assert.equal(await credentials.findByLogin('DP.Ficticio'), null);
      assert.equal(await credentials.findByLogin('dp.ficticio '), null);

      await assert.rejects(credentials.setCredentials('u2', 'dp.ficticio', 'h'), { code: 'duplicate-login' });
      await credentials.setCredentials('u1', 'dp.novo', 'hash-3');
      assert.equal(await credentials.findByLogin('dp.ficticio'), null);
      assert.equal(await credentials.findLoginByUserId('u1'), 'dp.novo');
      await assert.rejects(credentials.setCredentials('nao-existe', 'x', 'h'), /inexistente/);
    } finally {
      await cleanup?.();
    }
  });

  test(`[${label}] credenciais (b5): senha provisória, histórico, data da troca e vínculo único ao colaborador`, async () => {
    const { access, credentials, cleanup } = await createStores();
    try {
      await access.insertProfile({ id: 'p1', systemKey: null, code: 'A', name: 'A', active: true, version: 1 });
      await access.saveUser({ id: 'u1', active: true, profileIds: ['p1'] });
      await access.saveUser({ id: 'u2', active: true, profileIds: ['p1'] });
      await credentials.setCredentials('u1', 'nova@empresa.example', 'hash-provisorio');
      await credentials.setCredentials('u2', 'outra@empresa.example', 'hash-2');
      await credentials.setPassword('u1', {
        passwordHash: 'hash-provisorio',
        passwordHistory: [],
        passwordChangedAt: null,
        mustChangePassword: true,
        temporaryPasswordExpiresAt: '2026-10-16T12:00:00.000Z',
      });
      const provisional = await credentials.findAccount('u1');
      assert.deepEqual(
        [provisional.mustChangePassword, provisional.passwordChangedAt, provisional.temporaryPasswordExpiresAt],
        [true, null, '2026-10-16T12:00:00.000Z'],
      );
      assert.equal((await credentials.getSessionState('u1')).mustChangePassword, true);

      await credentials.setPassword('u1', {
        passwordHash: 'hash-novo',
        passwordHistory: ['hash-provisorio'],
        passwordChangedAt: '2026-10-15T12:00:00.000Z',
        mustChangePassword: false,
        temporaryPasswordExpiresAt: null,
      });
      const changed = await credentials.findByLogin('nova@empresa.example');
      assert.deepEqual(
        [changed.passwordHash, changed.passwordHistory, changed.passwordChangedAt, changed.mustChangePassword],
        ['hash-novo', ['hash-provisorio'], '2026-10-15T12:00:00.000Z', false],
      );

      await credentials.setCollaborator('u1', 'colab-1');
      assert.equal(await credentials.findByCollaborator('colab-1'), 'u1');
      await assert.rejects(credentials.setCollaborator('u2', 'colab-1'), { code: 'collaborator-linked' });
      await credentials.setCollaborator('u1', null);
      assert.equal(await credentials.findByCollaborator('colab-1'), null);
      await credentials.setCollaborator('u2', 'colab-1');
      assert.equal((await credentials.findAccount('u2')).collaboratorId, 'colab-1');
    } finally {
      await cleanup?.();
    }
  });
}
