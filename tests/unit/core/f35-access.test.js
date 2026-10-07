// F35 — perfis × módulos × ações, falha segura, união e administração de perfis. Critérios: docs/m0-b0-nucleo-headless.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, MODULES } from '../../../src/server/core/access/catalog.js';
import { INITIAL_PROFILES } from '../../../src/server/core/access/seed.js';
import { createAuthorizer } from '../../../src/server/core/access/authorizer.js';
import { createAccessAdminService } from '../../../src/server/core/access/access-admin-service.js';
import { createApprovalRequiredGate } from '../../../src/server/core/audit/change-gate.js';
import { AccessDeniedError, ChangeNotApprovedError, ConcurrencyError } from '../../../src/server/core/shared/errors.js';
import { createAccessWorld, USERS } from '../../helpers/access-world.js';
import { sequentialIds } from '../../helpers/synthetic.js';

test('F35-TC-001 ações oficiais e perfis iniciais como dados (seed), não enum', async () => {
  assert.deepEqual(Object.keys(ACTIONS), ['view', 'create', 'edit', 'approve', 'delete', 'export']);
  assert.deepEqual(
    INITIAL_PROFILES.map((p) => p.code),
    ['ADMIN', 'RH', 'DP', 'GESTOR', 'COLABORADOR'],
  );
  const world = await createAccessWorld();
  const stored = await world.store.listProfiles();
  assert.equal(stored.length, 5);
  assert.ok(stored.every((profile) => typeof profile.id === 'string' && profile.active === true));
});

test('F35-TC-002 autorizado passa; sem permissão é negado', async () => {
  const { authorizer, identity } = await createAccessWorld();
  assert.equal(await authorizer.can(identity('dp'), 'collaborators', 'create'), true);
  assert.equal(await authorizer.can(identity('gestor'), 'collaborators', 'create'), false);
  assert.equal(await authorizer.can(identity('dp'), 'collaborators', 'delete'), false);
  await assert.rejects(authorizer.ensure(identity('colaborador'), 'collaborators', 'view'), AccessDeniedError);
});

test('F35-TC-003 salário do S-1200 por permissão concedida ao DP, não pelo nome do perfil', async () => {
  const world = await createAccessWorld();
  const { authorizer, identity, store } = world;
  assert.equal(await authorizer.can(identity('dp'), 'esocial-remuneration', 'view'), true);
  assert.equal(await authorizer.can(identity('rh'), 'esocial-remuneration', 'view'), false);
  assert.equal(await authorizer.can(identity('admin'), 'esocial-remuneration', 'view'), false);

  // Um perfil novo, com outro nome, recebe a mesma permissão como dado e passa a ver; nenhum código mudou.
  await store.insertProfile({ id: 'p-folha', code: 'FOLHA', name: 'Folha', active: true, version: 1 });
  await store.addGrant({ profileId: 'p-folha', module: 'esocial-remuneration', action: 'view' });
  await store.saveUser({ id: 'u-folha', active: true, profileIds: ['p-folha'] });
  assert.equal(await authorizer.can({ userId: 'u-folha' }, 'esocial-remuneration', 'view'), true);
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

test('F35-TC-005 união: usuário com dois perfis ativos tem a soma; perfil inativo sai da soma', async () => {
  const { authorizer, store, profileIds } = await createAccessWorld();
  await store.saveUser({ id: 'u-duplo', active: true, profileIds: [profileIds.get('RH'), profileIds.get('DP')] });
  const duplo = { userId: 'u-duplo' };
  assert.equal(await authorizer.can(duplo, 'parameters', 'edit'), true);
  assert.equal(await authorizer.can(duplo, 'collaborators', 'create'), true);

  const rh = await store.getProfile(profileIds.get('RH'));
  await store.updateProfile({ ...rh, active: false, version: 2 }, 1);
  assert.equal(await authorizer.can(duplo, 'parameters', 'edit'), false);
  assert.equal(await authorizer.can(duplo, 'collaborators', 'create'), true);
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
    ...identity('colaborador'),
    profileIds: ['qualquer'],
    profiles: ['DP'],
    permissions: [{ module: 'collaborators', action: 'create' }],
  };
  assert.equal(await authorizer.can(forged, 'collaborators', 'create'), false);
});

test('F35-TC-009 sem cache: permissão removida deixa de valer na verificação seguinte', async () => {
  const { authorizer, identity, store, profileIds } = await createAccessWorld();
  assert.equal(await authorizer.can(identity('dp'), 'imports', 'create'), true);
  await store.removeGrant({ profileId: profileIds.get('DP'), module: 'imports', action: 'create' });
  assert.equal(await authorizer.can(identity('dp'), 'imports', 'create'), false);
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

test('F35-TC-012 nunca fica sem administrador: inativar o último perfil admin ou revogar sua permissão é recusado', async () => {
  const world = await createAccessWorld();
  const service = adminService(world);
  const adminProfileId = world.profileIds.get('ADMIN');
  await assert.rejects(service.setProfileActive(world.identity('admin'), adminProfileId, false, 1, 'c'), { code: 'last-administrator' });
  await assert.rejects(service.revoke(world.identity('admin'), adminProfileId, 'access-profiles', 'edit', 'c'), {
    code: 'last-administrator',
  });

  // Com um segundo administrador ativo em outro perfil, a mesma operação é permitida.
  const backup = await service.createProfile(world.identity('admin'), { code: 'ADMIN_2', name: 'Administrador reserva' }, 'c1');
  await service.grant(world.identity('admin'), backup.id, 'access-profiles', 'edit', 'c2');
  await world.store.saveUser({ id: 'u-admin-2', active: true, profileIds: [backup.id] });
  const updated = await service.setProfileActive(world.identity('admin'), adminProfileId, false, 1, 'c3');
  assert.equal(updated.active, false);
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
  assert.equal((await world.store.listProfiles()).length, 5);
  assert.equal((await world.audit.list()).length, 0);
});

test('F35-TC-015 todo módulo do catálogo pertence a uma funcionalidade da entrega 1.0', () => {
  for (const module of Object.values(MODULES)) {
    assert.ok(['F35', 'F36', 'F37', 'F39', 'F40', 'F41'].includes(module.feature), module.label);
  }
});
