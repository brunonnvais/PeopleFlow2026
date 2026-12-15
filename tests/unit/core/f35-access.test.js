// F35 — perfis × módulos × ações, falha segura, união e administração de perfis. Critérios: docs/m0-b0-nucleo-headless.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, MODULES } from '../../../src/server/core/access/catalog.js';
import {
  INITIAL_GRANTS,
  INITIAL_PROFILES,
  RETIRED_PROFILE_KEYS,
  SYSTEM_PROFILE_KEYS,
  applyInitialAccessSeed,
} from '../../../src/server/core/access/seed.js';
import { createAuthorizer, unionOfActiveProfiles } from '../../../src/server/core/access/authorizer.js';
import { createAccessAdminService } from '../../../src/server/core/access/access-admin-service.js';
import { createApprovalRequiredGate } from '../../../src/server/core/audit/change-gate.js';
import { AccessDeniedError, ChangeNotApprovedError, ConcurrencyError } from '../../../src/server/core/shared/errors.js';
import { createAccessWorld, USERS } from '../../helpers/access-world.js';
import { sequentialIds } from '../../helpers/synthetic.js';

test('F35-TC-001 ações oficiais e grupos iniciais como dados (seed), não enum; COLABORADOR saiu (P-88)', async () => {
  assert.deepEqual(Object.keys(ACTIONS), ['view', 'create', 'edit', 'approve', 'delete', 'export']);
  assert.deepEqual(
    INITIAL_PROFILES.map((p) => p.code),
    ['ADMIN', 'RH', 'DP', 'GESTOR', 'DIRETORIA', 'GESTOR_AREA', 'VISUALIZA_SALARIO', 'SEGURANCA', 'GESTAO_PESSOAS'], // + Tadeu, 10/12
  );
  assert.equal(INITIAL_PROFILES.find((p) => p.code === 'GESTOR_AREA').name, 'Gestor de área');
  const world = await createAccessWorld();
  const stored = await world.store.listProfiles();
  assert.equal(stored.length, 9);
  assert.ok(stored.every((profile) => typeof profile.id === 'string' && profile.active === true));
  // Bruno, 14/12: Tadeu e AAV num grupo próprio, só com o "vê tudo de todos" do ponto e das ausências e "Presentes agora"
  assert.equal(INITIAL_PROFILES.find((p) => p.code === 'GESTAO_PESSOAS').name, 'Gestão de pessoas — Tadeu e AAV');
  assert.deepEqual(
    INITIAL_GRANTS.filter((grant) => grant.profile === 'GESTAO_PESSOAS').map((grant) => `${grant.module}:${grant.action}`),
    ['time-records:view', 'absences:view', 'presence-now:view', 'presence-now:export'],
  );
});

test('F35-TC-002 autorizado passa; sem permissão é negado', async () => {
  const { authorizer, identity } = await createAccessWorld();
  // 1.1-A1 (T-11): o RH cadastra; o DP não (só aprova).
  assert.equal(await authorizer.can(identity('rh'), 'collaborators', 'create'), true);
  assert.equal(await authorizer.can(identity('dp'), 'collaborators', 'create'), false);
  assert.equal(await authorizer.can(identity('gestor'), 'collaborators', 'create'), false);
  assert.equal(await authorizer.can(identity('dp'), 'collaborators', 'delete'), false);
  await assert.rejects(authorizer.ensure(identity('gestor'), 'collaborators', 'view'), AccessDeniedError);
  await assert.rejects(authorizer.ensure(identity('diretoria'), 'collaborators', 'export'), AccessDeniedError);
});

test('F35-TC-003 perfis oficiais têm identidade técnica estável (systemKey), imutável e exclusiva do seed', async () => {
  const world = await createAccessWorld();
  const official = await world.store.listProfiles();
  assert.deepEqual(
    official.map((profile) => profile.systemKey),
    INITIAL_PROFILES.map((profile) => profile.systemKey),
  );
  assert.ok(!official.some((profile) => RETIRED_PROFILE_KEYS.includes(profile.systemKey))); // retirado não é criado

  // Perfil criado pela aplicação nunca recebe systemKey, mesmo que a entrada tente enviar uma.
  const service = adminService(world);
  const custom = await service.createProfile(
    world.identity('admin'),
    { code: 'FOLHA', name: 'Folha', systemKey: SYSTEM_PROFILE_KEYS.dp },
    'c',
  );
  assert.equal(custom.systemKey, null);

  // A systemKey não pode ser trocada no repositório (nem para tirar nem para dar a identidade oficial).
  const dp = await world.store.getProfile(world.profileIds.get('DP'));
  await assert.rejects(world.store.updateProfile({ ...dp, systemKey: null, version: 2 }, 1), /systemKey/);
  await assert.rejects(world.store.updateProfile({ ...custom, systemKey: SYSTEM_PROFILE_KEYS.dp, version: 2 }, 1), /systemKey/);

  // O texto visível do perfil não importa: renomear o DP oficial mantém a identidade técnica.
  await world.store.updateProfile({ ...dp, name: 'Folha de Pagamento', code: 'FOLHA_PGTO', version: 2 }, 1);
  assert.equal((await world.store.getProfile(world.profileIds.get('DP'))).systemKey, SYSTEM_PROFILE_KEYS.dp);
});

test('F35-TC-018 múltiplos perfis: UNIÃO é [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (P-47), injetada e substituível', async () => {
  const world = await createAccessWorld();
  // Sem estratégia o autorizador não monta: a regra não está na baseline.
  assert.throws(
    () => createAuthorizer({ store: world.store }),
    (error) => error.details.question === 'P-47',
  );

  await world.store.saveUser({ id: 'u-duplo', active: true, profileIds: [world.profileIds.get('RH'), world.profileIds.get('DP')] });
  const duplo = { userId: 'u-duplo' };
  const union = createAuthorizer({ store: world.store, combineProfiles: unionOfActiveProfiles });
  assert.equal(await union.can(duplo, 'parameters', 'edit'), true); // vem do RH
  assert.equal(await union.can(duplo, 'collaborator-termination', 'create'), true); // vem do DP (1.1-A1, Q-T1)

  // Outra estratégia (ex.: "perfil principal" = primeiro da lista) entra sem mudar o autorizador.
  const primaryOnly = ({ user, activeProfiles, grants, module, action }) => {
    const primary = activeProfiles.find((profile) => profile.id === user.profileIds[0]);
    return Boolean(primary) && grants.some((g) => g.profileId === primary.id && g.module === module && g.action === action);
  };
  const byPrimary = createAuthorizer({ store: world.store, combineProfiles: primaryOnly });
  assert.equal(await byPrimary.can(duplo, 'parameters', 'edit'), true);
  assert.equal(await byPrimary.can(duplo, 'collaborator-termination', 'create'), false);
});

test('F35-TC-004 perfil inativo não concede; usuário inativo é negado mesmo com perfil válido', async () => {
  const { authorizer, identity, store, profileIds } = await createAccessWorld();
  const dpProfile = await store.getProfile(profileIds.get('DP'));
  await store.updateProfile({ ...dpProfile, active: false, version: 2 }, 1);
  assert.equal(await authorizer.can(identity('dp'), 'collaborators', 'view'), false);

  const world = await createAccessWorld();
  await world.store.saveUser({ id: USERS.dp.id, active: false, profileIds: [world.profileIds.get('DP')] });
  assert.equal(await world.authorizer.can(world.identity('dp'), 'collaborators', 'view'), false);
});

test('F35-TC-005 união ([ASSUNÇÃO FUNCIONAL TEMPORÁRIA] P-47): dois perfis ativos somam; perfil inativo sai da soma', async () => {
  const { authorizer, store, profileIds } = await createAccessWorld();
  await store.saveUser({ id: 'u-duplo', active: true, profileIds: [profileIds.get('RH'), profileIds.get('DP')] });
  const duplo = { userId: 'u-duplo' };
  assert.equal(await authorizer.can(duplo, 'parameters', 'edit'), true);
  assert.equal(await authorizer.can(duplo, 'collaborator-termination', 'create'), true); // do DP (1.1-A1, Q-T1)

  const rh = await store.getProfile(profileIds.get('RH'));
  await store.updateProfile({ ...rh, active: false, version: 2 }, 1);
  assert.equal(await authorizer.can(duplo, 'parameters', 'edit'), false);
  assert.equal(await authorizer.can(duplo, 'collaborator-termination', 'create'), true);
});

test('F35-TC-006 falha segura: identidade ausente, usuário inexistente, módulo/ação desconhecidos, sem perfil', async () => {
  const { authorizer, identity, store } = await createAccessWorld();
  for (const bad of [undefined, null, {}, { userId: '' }, { userId: 42 }, { userId: 'u-inexistente' }]) {
    assert.equal(await authorizer.can(bad, 'collaborators', 'view'), false, JSON.stringify(bad));
  }

  assert.equal(await authorizer.can(identity('dp'), 'modulo-inexistente', 'view'), false);
  assert.equal(await authorizer.can(identity('dp'), 'collaborators', 'apagar-tudo'), false);
  assert.equal(await authorizer.can(identity('dp'), 'constructor', 'view'), false);
  assert.equal(await authorizer.can(identity('dp'), 'collaborators', 'toString'), false);

  await store.saveUser({ id: 'u-sem-perfil', active: true, profileIds: [] });
  assert.equal(await authorizer.can({ userId: 'u-sem-perfil' }, 'collaborators', 'view'), false);
});

test('F35-TC-007 falha no repositório vira erro, nunca permissão', async () => {
  const failing = createAuthorizer({
    combineProfiles: unionOfActiveProfiles,
    store: {
      getUser: async () => ({ id: 'u', active: true, profileIds: ['p'] }),
      getProfiles: async () => {
        throw new Error('banco indisponível');
      },
      findGrants: async () => [],
    },
  });
  await assert.rejects(failing.ensure({ userId: 'u' }, 'collaborators', 'view'), /indisponível/);
});

test('F35-TC-008 a identidade não carrega permissões: perfis enviados pelo cliente são ignorados', async () => {
  const { authorizer, identity } = await createAccessWorld();
  const forged = {
    ...identity('diretoria'),
    profileIds: ['qualquer'],
    profiles: ['DP'],
    permissions: [{ module: 'collaborators', action: 'create' }],
  };
  assert.equal(await authorizer.can(forged, 'collaborators', 'create'), false);
});

test('F35-TC-009 sem cache: permissão removida deixa de valer na verificação seguinte', async () => {
  const { authorizer, identity, store, profileIds } = await createAccessWorld();
  // 1.1-A1 (Q-T1): quem importa a carga é o RH.
  assert.equal(await authorizer.can(identity('rh'), 'imports', 'create'), true);
  await store.removeGrant({ profileId: profileIds.get('RH'), module: 'imports', action: 'create' });
  assert.equal(await authorizer.can(identity('rh'), 'imports', 'create'), false);
});

function adminService(world, overrides = {}) {
  return createAccessAdminService({
    store: world.store,
    authorizer: world.authorizer,
    gate: world.gate,
    audit: world.audit,
    transaction: world.transaction,
    newId: sequentialIds('new-profile'),
    ...overrides,
  });
}

test('F35-TC-016 administração de perfis não monta sem transação (proteção do último administrador sob concorrência)', async () => {
  const world = await createAccessWorld();
  assert.throws(() => adminService(world, { transaction: undefined }), { code: 'transaction-required' });
});

test('F35-TC-017 duas revogações simultâneas não removem juntas os dois últimos administradores', async () => {
  const world = await createAccessWorld();
  const service = adminService(world);
  const admin = world.identity('admin');
  const backup = await service.createProfile(admin, { code: 'ADMIN_2', name: 'Administrador reserva' }, 'c1');
  // Administrar perfis = ver E editar perfis.
  await service.grant(admin, backup.id, 'access-profiles', 'view', 'c2a');
  await service.grant(admin, backup.id, 'access-profiles', 'edit', 'c2');
  await world.store.saveUser({ id: 'u-admin-2', active: true, profileIds: [backup.id] });

  const results = await Promise.allSettled([
    service.revoke(admin, world.profileIds.get('ADMIN'), 'access-profiles', 'edit', 'c3'),
    service.revoke({ userId: 'u-admin-2' }, backup.id, 'access-profiles', 'edit', 'c4'),
  ]);
  assert.deepEqual(
    results.map((result) => result.status),
    ['fulfilled', 'rejected'],
  );
  assert.equal(results[1].reason.code, 'last-administrator');
  const adminGrants = (await world.store.listGrants()).filter((g) => g.module === 'access-profiles' && g.action === 'edit');
  assert.equal(adminGrants.length, 1);
});

test('F35-TC-010 perfil novo criado como dado, com permissão concedida, passa pelo portão e é auditado', async () => {
  const world = await createAccessWorld();
  const service = adminService(world);
  const profile = await service.createProfile(world.identity('admin'), { code: 'auditor', name: 'Auditoria interna' }, 'corr-1');
  assert.equal(profile.code, 'AUDITOR');
  await service.grant(world.identity('admin'), profile.id, 'audit', 'view', 'corr-2');
  await world.store.saveUser({ id: 'u-auditor', active: true, profileIds: [profile.id] });
  assert.equal(await world.authorizer.can({ userId: 'u-auditor' }, 'audit', 'view'), true);

  assert.equal(world.gateRequests.length, 2);
  const trail = await world.audit.list();
  assert.deepEqual(
    trail.map((entry) => [entry.operation, entry.correlationId]),
    [
      ['create', 'corr-1'],
      ['grant', 'corr-2'],
    ],
  );
  assert.equal(trail[0].actorUserId, USERS.admin.id);
});

test('F35-TC-011 administração de perfis exige permissão; código duplicado, inválido e permissão fora do catálogo são recusados', async () => {
  const world = await createAccessWorld();
  const service = adminService(world);
  await assert.rejects(service.createProfile(world.identity('dp'), { code: 'X1', name: 'X' }, 'c'), AccessDeniedError);
  await assert.rejects(service.createProfile(world.identity('admin'), { code: 'dp', name: 'Outro DP' }, 'c'), { code: 'duplicate-code' });
  await assert.rejects(service.createProfile(world.identity('admin'), { code: '1abc', name: 'X' }, 'c'), { code: 'invalid-code' });
  await assert.rejects(service.grant(world.identity('admin'), world.profileIds.get('RH'), 'tudo', 'view', 'c'), {
    code: 'unknown-permission',
  });
  assert.equal((await world.audit.list()).length, 0);
});

test('F35-TC-012 nunca fica sem administrador (ver + editar perfis); o ADMIN oficial não é inativado (P-63)', async () => {
  const world = await createAccessWorld();
  const service = adminService(world);
  const admin = world.identity('admin');
  const adminProfileId = world.profileIds.get('ADMIN');
  await assert.rejects(service.setProfileActive(admin, adminProfileId, false, 1, 'c'), { code: 'protected-profile' });
  for (const action of ['edit', 'view']) {
    // O próprio ADMIN tirando de si "editar" ou "ver" perfis, sendo o último: recusado, com a mensagem combinada.
    await assert.rejects(service.revoke(admin, adminProfileId, 'access-profiles', action, 'c'), {
      code: 'last-administrator',
      message: 'Pelo menos um grupo ativo precisa administrar os grupos.',
    });
  }

  // Com um segundo administrador ativo em outro perfil, retirar do ADMIN é permitido.
  const backup = await service.createProfile(admin, { code: 'ADMIN_2', name: 'Administrador reserva' }, 'c1');
  await service.grant(admin, backup.id, 'access-profiles', 'view', 'c2a');
  await service.grant(admin, backup.id, 'access-profiles', 'edit', 'c2');
  await world.store.saveUser({ id: 'u-admin-2', active: true, profileIds: [backup.id] });
  await service.revoke(admin, adminProfileId, 'access-profiles', 'edit', 'c3');
  // Agora o reserva é o último administrador: inativá-lo é recusado.
  await assert.rejects(service.setProfileActive({ userId: 'u-admin-2' }, backup.id, false, 1, 'c4'), { code: 'last-administrator' });
});

test('F35-TC-013 concorrência: versão desatualizada é recusada', async () => {
  const world = await createAccessWorld();
  const service = adminService(world);
  await assert.rejects(service.setProfileActive(world.identity('admin'), world.profileIds.get('RH'), false, 7, 'c'), ConcurrencyError);
});

test('F35-TC-014 portão D10 recusando: perfil não é criado nem auditado', async () => {
  const world = await createAccessWorld();
  const service = adminService(world, { gate: createApprovalRequiredGate() });
  await assert.rejects(service.createProfile(world.identity('admin'), { code: 'NOVO', name: 'Novo' }, 'c'), ChangeNotApprovedError);
  assert.equal((await world.store.listProfiles()).length, 9);
  assert.equal((await world.audit.list()).length, 0);
});

test('F35-TC-015 todo módulo do catálogo pertence a uma funcionalidade da entrega 1.0 ou da 1.1 já iniciada (F03, entrega A; F43, F44 e F46, entrega B; F42, entrega C; F01, entrega D; F02, entrega F8; F32, F45 e F47, entrega C4) ou ao custo de pessoal (AA-18, Bruno 12/11) ou à Onda 2 (F04 e F05, trilho B aprovado pelo Bruno em 07/12; F08 só o relatório × presença, D41)', () => {
  for (const module of Object.values(MODULES)) {
    assert.ok(
      [
        'F35',
        'F36',
        'F37',
        'F39',
        'F40',
        'F41',
        'F03',
        'F43',
        'F44',
        'F46',
        'F42',
        'F01',
        'F02',
        'F32',
        'F45',
        'F47',
        'AA-18',
        'F05',
        'F04', // Onda 2 / B3-B4: férias, ausências e saldos
        'F08', // Onda 2 / B7: só o relatório de VA, refeição e VT × presença (D41)
        'F07', // Onda 3 / O3-1: pontos de acesso (Bruno, 08/12: seguir para a Onda 3)
        'F30', // Onda 3 / O3-2: painel do gestor
        'F06', // Onda 3 / O3-3: leitura do P2P e presença × ponto (Bruno, 09/12: seguir o O3-3 com o simulador)
      ].includes(module.feature),
      module.label,
    );
  }
});

test('F35-TC-019 seed só em repositório vazio; identidade técnica (systemKey) é única no repositório', async () => {
  const world = await createAccessWorld();
  await assert.rejects(applyInitialAccessSeed(world.store, sequentialIds('again')), /repositório sem perfis/);
  await assert.rejects(
    world.store.insertProfile({ id: 'p-x', systemKey: SYSTEM_PROFILE_KEYS.dp, code: 'X', name: 'X', active: true, version: 1 }),
    /systemKey/,
  );
  const official = (await world.store.listProfiles()).filter((profile) => profile.systemKey === SYSTEM_PROFILE_KEYS.dp);
  assert.equal(official.length, 1);
});

test('F35-TC-020 grupos novos (b6): DIRETORIA só vê a lista (P-85); GESTOR DE ÁREA vê os dados do DP e a parametrização (S7/S8, P-86)', async () => {
  const { authorizer, identity } = await createAccessWorld();
  assert.deepEqual(await authorizer.permissionsOf(identity('diretoria')), [
    'collaborators:view',
    'approvals-access:approve',
    'approvals-board:approve', // 1.1-C4.2 (45; Q-C4-1)
    'holiday-bridge:view',
    'holiday-bridge:export',
    'awaiting-items:view', // 1.1-F1 (AA-15)
    'awaiting-items:approve',
    'approval-matrix:view', // 1.1-C4 parte 4 (assunção)
    'lgpd:view',
    'lgpd:approve',
    // Bruno, 14/12: ponto, ausências e "Presentes agora" de Tadeu e AAV ficam no grupo Gestão de pessoas, não na Diretoria
    'org-chart:view',
    'cost-centers:view',
    'personnel-cost:view', // AA-18 (Diretoria, 12/11): conferência e tabela individual, só consulta
    'personnel-cost-individual:view',
    'salary:view',
  ]); // P-93 (b1); P-103 (b7); P-124 (1.1-A); G10 (1.1-D); Q-T4 (1.1-S1)
  assert.deepEqual((await authorizer.permissionsOf(identity('gestorArea'))).sort(), [
    'approval-matrix:view', // 1.1-C4 parte 4 (S8, assunção)
    'audit:view',
    'collaborators:view',
    'cost-center-managers:view', // P-127 (1.1-C)
    'cost-centers:view', // P-124 (1.1-A)
    'effect-types:view', // P-125 (1.1-B)
    'esocial:view',
    'holidays:view',
    'imports:view',
    'job-titles:view', // P-131 (1.1-F8)
    'manager-delegations:create', // 1.1-C4 parte 3 (47; 6.5 PC1): o gestor registrado de outro grupo
    'org-chart:view', // G10 (1.1-D)
    'parameters:view',
    'regime-tags:view',
  ]);
  // Gestor de área não administra o sistema nem vê salário por hierarquia (S7).
  assert.equal(await authorizer.can(identity('gestorArea'), 'access-profiles', 'view'), false);
  assert.equal(await authorizer.can(identity('gestorArea'), 'salary', 'view'), false);
});

test('F35-TC-021 "Salário × ver" (S1; Q-T4): o seed dá o alcance total a RH, DP, DIRETORIA e ADMIN e o de equipe ao GESTOR; administrar grupos não impede ver salário', async () => {
  const world = await createAccessWorld();
  // 1.1-S1 (Q-T4, T-16): alcance total para RH, DP, DIRETORIA e ADMIN; "Salário da minha equipe" só para o GESTOR.
  const total = ['admin', 'rh', 'rh2', 'dp', 'diretoria'];
  for (const key of Object.keys(USERS)) {
    assert.equal(await world.authorizer.can(world.identity(key), 'salary', 'view'), total.includes(key), key);
    // AG-6 (Tadeu, 16/11): ninguém recebe "Salário da minha equipe × ver" no seed (nem o GESTOR)
    assert.equal(await world.authorizer.can(world.identity(key), 'salary-team', 'view'), false, key);
  }

  const salaryGrants = (await world.store.listGrants()).filter((grant) => ['salary', 'salary-team'].includes(grant.module));
  const holders = [];
  for (const grant of salaryGrants) holders.push(`${(await world.store.getProfile(grant.profileId)).code}:${grant.module}:${grant.action}`);
  assert.deepEqual(holders.sort(), [
    'ADMIN:salary:view',
    'DIRETORIA:salary:view',
    'DP:salary:view',
    'RH:salary:view',
    'VISUALIZA_SALARIO:salary-team:view', // AG-6 (Tadeu, 16/11 e 10/12): o grupo próprio, nunca o GESTOR
  ]);

  // A segregação da P-87 saiu (Q-T4): o ADMIN administra grupos E vê salário, mesmo somando grupos.
  const salaryGroup = 'profile-salario';
  await world.store.insertProfile({ id: salaryGroup, systemKey: null, code: 'SALARIO', name: 'Salário', active: true, version: 1 });
  await world.store.addGrant({ profileId: salaryGroup, module: 'salary', action: 'view' });
  await world.store.saveUser({ id: 'u-admin', active: true, profileIds: [world.profileIds.get('ADMIN'), salaryGroup] });
  assert.equal(await world.authorizer.can(world.identity('admin'), 'salary', 'view'), true);
  assert.ok((await world.authorizer.permissionsOf(world.identity('admin'))).includes('salary:view'));
  assert.equal(await world.authorizer.can(world.identity('admin'), 'access-profiles', 'edit'), true);
});
