// F35 fase A — matriz de permissões, gravação de uma vez, nome único, último administrador, perfis oficiais (P-63).
// Dados SINTÉTICOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERMISSION_MATRIX } from '../../../src/server/core/access/catalog.js';
import { createAccessAdminService } from '../../../src/server/core/access/access-admin-service.js';
import { createApprovalRequiredGate } from '../../../src/server/core/audit/change-gate.js';
import { ChangeNotApprovedError, ConcurrencyError, ValidationError } from '../../../src/server/core/shared/errors.js';
import { createAccessWorld } from '../../helpers/access-world.js';
import { sequentialIds } from '../../helpers/synthetic.js';

const service = (world, overrides = {}) =>
  createAccessAdminService({
    store: world.store,
    authorizer: world.authorizer,
    gate: world.gate,
    audit: world.audit,
    transaction: world.transaction,
    newId: sequentialIds('p'),
    ...overrides,
  });
const marked = (detail) =>
  detail.matrix.flatMap((entry) => entry.actions.filter((a) => a.granted).map((a) => `${entry.module}:${a.action}`));

test('F35-TC-030 a matriz vem do catálogo do código: 53 caixas (só ações usadas); "aprovar" nas aprovações (b1), no importador (b4) e na LGPD (b7); "excluir" não aparece', () => {
  assert.equal(
    PERMISSION_MATRIX.reduce((total, entry) => total + entry.actions.length, 0),
    53, // cargos e salários × ver, editar, exportar — 1.1-F8; organograma × ver — 1.1-D; + centros de custo (ver, exportar) e sincronização (ver, criar) — 1.1-A; 3 cadastros do RH × ver, editar, exportar — 1.1-B; gestores × exportar — QA da C; desligamento × criar, minha equipe × ver, aprovações (DP) × aprovar — 1.1-A1
  );
  assert.ok(PERMISSION_MATRIX.every((entry) => !entry.actions.includes('delete')));
  assert.deepEqual(
    PERMISSION_MATRIX.filter((entry) => entry.actions.includes('approve')).map((entry) => entry.module),
    ['approvals-hr', 'approvals-dp', 'approvals-access', 'lgpd', 'imports'], // 1.1-A1 (T-11): aprovações do DP
  );
  assert.deepEqual(PERMISSION_MATRIX.find((entry) => entry.module === 'collaborators').actions, ['view', 'create', 'edit', 'export']);
  assert.equal(PERMISSION_MATRIX.find((entry) => entry.module === 'audit-sensitive').sensitive, true);
});

test('F35-TC-031 detalhe: matriz marcada do perfil; ADMIN oficial não pode ser inativado; RH/DP sem acesso à tela', async () => {
  const world = await createAccessWorld();
  const admin = world.identity('admin');
  const dp = await service(world).getProfile(admin, world.profileIds.get('DP'));
  // 1.1-A1 (T-11, Q-T1): o DP aprova o cadastro (não cria nem edita), desliga e aprova a carga (não importa).
  assert.deepEqual(marked(dp).sort(), [
    'approvals-dp:approve',
    'audit:view',
    'collaborator-cpf:view',
    'collaborator-termination:create',
    'collaborators:export',
    'collaborators:view',
    'companies:edit',
    'companies:view',
    'cost-center-managers:export', // QA da C
    'cost-center-managers:view', // 1.1-C (P-127)
    'cost-centers:export', // 1.1-A (P-124)
    'cost-centers:view',
    'effect-types:export', // 1.1-B (P-125)
    'effect-types:view',
    'esocial:create',
    'esocial:view',
    'holidays:export',
    'holidays:view',
    'imports:approve',
    'imports:view',
    'job-titles:export', // 1.1-F8 (P-131)
    'job-titles:view',
    'org-chart:view', // 1.1-D (G10)
    'regime-tags:export',
    'regime-tags:view',
  ]);
  assert.deepEqual([dp.official, dp.canDeactivate, dp.canEdit], [true, true, true]);
  assert.equal((await service(world).getProfile(admin, world.profileIds.get('ADMIN'))).canDeactivate, false);
  for (const key of ['rh', 'dp', 'gestor', 'diretoria']) {
    await assert.rejects(service(world).getProfile(world.identity(key), world.profileIds.get('DP')), { code: 'access-denied' });
  }
});

test('F35-TC-032 salvar a matriz: concede e retira de uma vez, um item de auditoria por permissão, versão +1', async () => {
  const world = await createAccessWorld();
  const admin = world.identity('admin');
  const rh = world.profileIds.get('RH');
  const before = (await world.audit.list()).length;
  const result = await service(world).saveMatrix(
    admin,
    rh,
    [
      { module: 'parameters', action: 'view' }, // já tinha (F36)
      { module: 'collaborators', action: 'view' }, // já tinha (P-51)
      { module: 'collaborators', action: 'create' }, // já tinha (1.1-A1, T-11)
      { module: 'collaborators', action: 'edit' }, // já tinha (1.1-A1, T-11)
      { module: 'collaborator-cpf', action: 'view' }, // já tinha (P-83)
      { module: 'approvals-hr', action: 'approve' }, // já tinha (b1, D51)
      { module: 'cost-center-managers', action: 'view' }, // já tinha (b1, P-89)
      { module: 'cost-center-managers', action: 'edit' }, // já tinha (1.1-C, P-127)
      { module: 'cost-center-managers', action: 'export' }, // já tinha (QA da C)
      { module: 'org-chart', action: 'view' }, // já tinha (1.1-D, G10)
      ...['view', 'edit', 'export'].map((action) => ({ module: 'job-titles', action })), // já tinha (1.1-F8, P-131)
      ...['view', 'create'].map((action) => ({ module: 'imports', action })), // já tinha (b4; 1.1-A1, Q-T1: o RH importa, não aprova)
      { module: 'companies', action: 'view' }, // já tinha (b8, P-107)
      { module: 'cost-centers', action: 'view' }, // já tinha (1.1-A, P-124)
      { module: 'cost-centers', action: 'export' }, // já tinha (1.1-A, P-124)
      ...['regime-tags', 'holidays', 'effect-types'].flatMap((module) => ['view', 'edit', 'export'].map((action) => ({ module, action }))), // já tinha (1.1-B, P-125)
      { module: 'collaborators', action: 'export' }, // já tinha (T-13, Tadeu 19/10)
      { module: 'audit', action: 'view' }, // já tinha (T-15, P-111)
      { module: 'approvals-access', action: 'approve' }, // nova
      { module: 'esocial', action: 'view' }, // nova
    ], // "parâmetros × editar" foi desmarcada → retirada
    1,
    'c1',
  );
  assert.deepEqual([result.unchanged, result.granted, result.revoked, result.profile.version], [false, 2, 1, 2]);
  const entries = (await world.audit.list()).slice(before);
  assert.deepEqual(
    entries.map((entry) => [entry.operation, entry.after?.module ?? entry.before.module, entry.after?.action ?? entry.before.action]),
    [
      ['grant', 'approvals-access', 'approve'],
      ['grant', 'esocial', 'view'],
      ['revoke', 'parameters', 'edit'],
    ],
  );
  assert.equal(await world.authorizer.can({ userId: 'u-rh' }, 'esocial', 'view'), true); // efeito imediato
  assert.equal(await world.authorizer.can({ userId: 'u-rh' }, 'parameters', 'edit'), false);
});

test('F35-TC-033 salvar sem mudança não grava (nem trilha nem versão); versão desatualizada 409 sem gravar nada', async () => {
  const world = await createAccessWorld();
  const admin = world.identity('admin');
  const gestor = world.profileIds.get('GESTOR');
  const before = (await world.audit.list()).length;
  const same = await service(world).saveMatrix(
    admin,
    gestor,
    [
      { module: 'org-chart', action: 'view' }, // 1.1-D (G10)
      { module: 'collaborators-team', action: 'view' }, // 1.1-A1 (Q-T2)
    ],
    1,
    'c1',
  );
  assert.deepEqual([same.unchanged, same.profile.version], [true, 1]);
  assert.equal((await world.audit.list()).length, before);
  await assert.rejects(service(world).saveMatrix(admin, gestor, [{ module: 'audit', action: 'view' }], 9, 'c2'), ConcurrencyError);
  assert.equal(await world.authorizer.can({ userId: 'u-gestor' }, 'audit', 'view'), false);
  await assert.rejects(service(world).saveMatrix(admin, gestor, [{ module: 'audit', action: 'delete' }], 1, 'c3'), ValidationError);
});

test('F35-TC-034 matriz: o último administrador não perde "ver" nem "editar" perfis; nada é gravado na recusa', async () => {
  const world = await createAccessWorld();
  const admin = world.identity('admin');
  const adminProfile = world.profileIds.get('ADMIN');
  const keep = [
    { module: 'access-profiles', action: 'view' },
    { module: 'access-profiles', action: 'create' },
    { module: 'access-profiles', action: 'edit' },
    { module: 'collaborators', action: 'view' },
    { module: 'audit', action: 'view' },
  ];
  for (const removed of ['view', 'edit']) {
    await assert.rejects(
      service(world).saveMatrix(
        admin,
        adminProfile,
        keep.filter((g) => !(g.module === 'access-profiles' && g.action === removed)),
        1,
        'c',
      ),
      { code: 'last-administrator', message: 'Pelo menos um grupo ativo precisa administrar os grupos.' },
    );
  }

  assert.equal((await world.store.getProfile(adminProfile)).version, 1);
  assert.equal(await world.authorizer.can(admin, 'access-profiles', 'edit'), true);
});

test('F35-TC-035 D10 recusando: nada da matriz é gravado (transação desfeita, sem trilha)', async () => {
  const world = await createAccessWorld();
  const admin = world.identity('admin');
  const before = (await world.audit.list()).length;
  await assert.rejects(
    service(world, { gate: createApprovalRequiredGate() }).saveMatrix(
      admin,
      world.profileIds.get('GESTOR'),
      [{ module: 'audit', action: 'view' }],
      1,
      'c',
    ),
    ChangeNotApprovedError,
  );
  assert.equal((await world.store.getProfile(world.profileIds.get('GESTOR'))).version, 1);
  assert.equal((await world.audit.list()).length, before);
  assert.equal(await world.authorizer.can({ userId: 'u-gestor' }, 'audit', 'view'), false);
});

test('F35-TC-036 novo perfil: todos os erros de uma vez; nome único sem diferenciar maiúsculas nem espaços', async () => {
  const world = await createAccessWorld();
  const admin = world.identity('admin');
  await assert.rejects(service(world).createProfile(admin, { code: '', name: '' }, 'c'), (error) => {
    assert.deepEqual(
      error.details.errors.map((item) => item.message),
      ['Informe o código do grupo.', 'Informe o nome do grupo.'],
    );
    return true;
  });
  await assert.rejects(service(world).createProfile(admin, { code: 'OUTRO', name: '  departamento   PESSOAL ' }, 'c'), {
    code: 'duplicate-name',
  });
  await assert.rejects(service(world).createProfile(admin, { code: 'dp', name: 'Outro nome' }, 'c'), { code: 'duplicate-code' });
  const created = await service(world).createProfile(admin, { code: 'auditoria_int', name: '  Auditoria   interna ' }, 'c');
  assert.deepEqual([created.code, created.name, created.systemKey], ['AUDITORIA_INT', 'Auditoria interna', null]);
});

test('F35-TC-037 ativar/inativar sem mudança não grava; perfil inativo perde o acesso na próxima verificação', async () => {
  const world = await createAccessWorld();
  const admin = world.identity('admin');
  const dp = world.profileIds.get('DP');
  const before = (await world.audit.list()).length;
  assert.equal((await service(world).setProfileActive(admin, dp, true, 1, 'c')).version, 1); // já ativo
  assert.equal((await world.audit.list()).length, before);
  await service(world).setProfileActive(admin, dp, false, 1, 'c2');
  assert.equal(await world.authorizer.can({ userId: 'u-dp' }, 'collaborators', 'view'), false);
});

test('F35-TC-038 segregação (P-87): a matriz recusa um grupo com "Salário × ver" e "Grupos de usuários × editar"; nada é gravado', async () => {
  const world = await createAccessWorld();
  const admin = world.identity('admin');
  const adminProfile = world.profileIds.get('ADMIN');
  const keep = [
    { module: 'access-profiles', action: 'view' },
    { module: 'access-profiles', action: 'create' },
    { module: 'access-profiles', action: 'edit' },
    { module: 'access-profiles', action: 'export' },
    { module: 'collaborators', action: 'view' },
    { module: 'audit', action: 'view' },
  ];
  const before = (await world.audit.list()).length;
  await assert.rejects(service(world).saveMatrix(admin, adminProfile, [...keep, { module: 'salary', action: 'view' }], 1, 'c'), {
    code: 'segregation',
    message:
      '"Salário — ver" e "Grupos de usuários — editar" não podem ficar no mesmo grupo: quem administra os grupos não vê salário (P-87).',
  });
  assert.equal((await world.store.getProfile(adminProfile)).version, 1);
  assert.equal((await world.audit.list()).length, before);

  // Em um grupo que não administra grupos, o salário pode ser dado (quem recebe é decisão do Tadeu, S6).
  const dp = world.profileIds.get('DP');
  const dpGrants = [
    // 1.1-A1 (T-11, Q-T1): o DP vê e exporta o cadastro, aprova, desliga e aprova a carga.
    ...['view', 'export'].map((action) => ({ module: 'collaborators', action })),
    { module: 'collaborator-termination', action: 'create' },
    { module: 'approvals-dp', action: 'approve' },
    { module: 'collaborator-cpf', action: 'view' },
    { module: 'audit', action: 'view' },
    { module: 'imports', action: 'view' },
    { module: 'imports', action: 'approve' },
    { module: 'companies', action: 'view' },
    { module: 'companies', action: 'edit' },
    { module: 'esocial', action: 'view' },
    { module: 'esocial', action: 'create' },
    { module: 'cost-centers', action: 'view' }, // 1.1-A (P-124)
    { module: 'cost-centers', action: 'export' },
    ...['regime-tags', 'holidays', 'effect-types'].flatMap((module) => ['view', 'export'].map((action) => ({ module, action }))), // 1.1-B
    { module: 'cost-center-managers', action: 'view' }, // 1.1-C (P-127)
    { module: 'cost-center-managers', action: 'export' }, // QA da C
    { module: 'org-chart', action: 'view' }, // 1.1-D (G10)
    { module: 'job-titles', action: 'view' }, // 1.1-F8 (P-131)
    { module: 'job-titles', action: 'export' },
    { module: 'salary', action: 'view' },
  ];
  const result = await service(world).saveMatrix(admin, dp, dpGrants, 1, 'c2');
  assert.deepEqual([result.granted, result.revoked], [1, 0]);
});
