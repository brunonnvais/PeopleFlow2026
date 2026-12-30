// NSI-360 (decisão do Tadeu, 28/12/2026; LGPD): GESTOR DE ÁREA NÃO VÊ SALÁRIO — a permissão de ver salário não pode sequer ser
// dada ao grupo Gestor de área, pela tela, pela API, nem aprovando um pedido da fila. Dados SINTÉTICOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isMatrixPermission } from '../../../src/server/core/access/catalog.js';
import { accessAdminExecutor, createAccessAdminService } from '../../../src/server/core/access/access-admin-service.js';
import {
  FORBIDDEN_GRANTS_BY_SYSTEM_PROFILE,
  GESTOR_AREA_SALARY_MESSAGE,
  SALARY_VISIBILITY_MODULES,
  forbiddenGrantReason,
} from '../../../src/server/core/access/forbidden-grants.js';
import { INITIAL_GRANTS, INITIAL_PROFILES, SYSTEM_PROFILE_KEYS } from '../../../src/server/core/access/seed.js';
import { createAccessWorld } from '../../helpers/access-world.js';
import { sequentialIds } from '../../helpers/synthetic.js';

const MIGRATION = new URL('../../../prisma/migrations/20261230090000_salario_sem_gestor_area/migration.sql', import.meta.url);

const service = (world) =>
  createAccessAdminService({
    store: world.store,
    authorizer: world.authorizer,
    gate: world.gate,
    audit: world.audit,
    transaction: world.transaction,
    newId: sequentialIds('p'),
  });

const salaryPermissions = () =>
  SALARY_VISIBILITY_MODULES.flatMap((module) => [
    { module, action: 'view' },
    { module, action: 'export' },
  ]).filter(({ module, action }) => isMatrixPermission(module, action));

test('NSI360-TC-001 a regra fica num lugar só, pela identidade técnica do Gestor de área: salário total, da equipe e a visão individual do custo', () => {
  assert.deepEqual(Object.keys(FORBIDDEN_GRANTS_BY_SYSTEM_PROFILE), [SYSTEM_PROFILE_KEYS.gestorArea]);
  assert.deepEqual(SALARY_VISIBILITY_MODULES, ['salary', 'salary-team', 'personnel-cost-individual']);
  const gestorArea = { systemKey: SYSTEM_PROFILE_KEYS.gestorArea };
  for (const { module, action } of salaryPermissions()) {
    assert.equal(forbiddenGrantReason(gestorArea, { module, action }), GESTOR_AREA_SALARY_MESSAGE);
  }

  assert.equal(forbiddenGrantReason(gestorArea, { module: 'collaborators', action: 'view' }), null);
  // Outros grupos (oficiais ou criados na tela) continuam podendo receber salário; código/nome visível não importa.
  for (const systemKey of [SYSTEM_PROFILE_KEYS.diretoria, SYSTEM_PROFILE_KEYS.admin, SYSTEM_PROFILE_KEYS.gestor, null]) {
    assert.equal(forbiddenGrantReason({ systemKey, code: 'GESTOR_AREA' }, { module: 'salary', action: 'view' }), null);
  }
});

test('NSI360-TC-002 o seed nunca dá salário ao Gestor de área', () => {
  const code = INITIAL_PROFILES.find((profile) => profile.systemKey === SYSTEM_PROFILE_KEYS.gestorArea).code;
  assert.deepEqual(
    INITIAL_GRANTS.filter((grant) => grant.profile === code && SALARY_VISIBILITY_MODULES.includes(grant.module)),
    [],
  );
});

test('NSI360-TC-003 tela e API recusam salário no Gestor de área (matriz inteira e permissão avulsa), com a mensagem; nada é gravado; a caixa vem travada', async () => {
  const world = await createAccessWorld();
  const admin = world.identity('admin');
  const gestorArea = world.profileIds.get('GESTOR_AREA');
  const keep = (await world.store.findGrants([gestorArea]))
    .filter((grant) => isMatrixPermission(grant.module, grant.action))
    .map(({ module, action }) => ({ module, action }));
  const auditBefore = (await world.audit.list()).length;
  for (const permission of salaryPermissions()) {
    await assert.rejects(service(world).saveMatrix(admin, gestorArea, [...keep, permission], 1, 'c'), {
      code: 'forbidden-grant',
      message: GESTOR_AREA_SALARY_MESSAGE,
    });
    await assert.rejects(service(world).grant(admin, gestorArea, permission.module, permission.action, 'c'), {
      code: 'forbidden-grant',
      message: GESTOR_AREA_SALARY_MESSAGE,
    });
  }

  assert.equal((await world.store.getProfile(gestorArea)).version, 1);
  assert.equal((await world.audit.list()).length, auditBefore);
  assert.equal(world.gateRequests.length, 0, 'nem chega a virar pedido na fila');
  const gestorAreaUser = world.identity('gestorArea');
  for (const module of SALARY_VISIBILITY_MODULES) assert.equal(await world.authorizer.can(gestorAreaUser, module, 'view'), false);

  // A tela mostra a caixa travada, com o motivo; nos outros grupos, não.
  const detail = await service(world).getProfile(admin, gestorArea);
  const blocked = detail.matrix.flatMap((entry) =>
    entry.actions.filter((item) => item.forbiddenReason).map((item) => `${entry.module}:${item.action}`),
  );
  assert.deepEqual(
    blocked.sort(),
    salaryPermissions()
      .map(({ module, action }) => `${module}:${action}`)
      .sort(),
  );
  const diretoria = await service(world).getProfile(admin, world.profileIds.get('DIRETORIA'));
  assert.ok(diretoria.matrix.every((entry) => entry.actions.every((item) => !item.forbiddenReason)));

  // O resto da matriz do Gestor de área continua editável; outro grupo continua recebendo salário.
  await service(world).saveMatrix(admin, gestorArea, [...keep, { module: 'holiday-bridge', action: 'view' }], 1, 'c');
  await service(world).grant(admin, world.profileIds.get('GESTOR'), 'salary-team', 'view', 'c');
});

test('NSI360-TC-004 aprovar um pedido pendente da fila (gerado antes da regra) também é recusado: o executor reaplica pelo mesmo caso de uso', async () => {
  const world = await createAccessWorld();
  const gestorArea = world.profileIds.get('GESTOR_AREA');
  const execute = accessAdminExecutor(service(world));
  const request = (replay) => ({ requestedBy: 'u-admin', requestedByLogin: 'admin.ficticio', correlationId: 'c', replay });
  await assert.rejects(
    execute(request({ action: 'grant', args: { profileId: gestorArea, module: 'salary', action: 'view' } }), { requestId: 'r1' }),
    { code: 'forbidden-grant', message: GESTOR_AREA_SALARY_MESSAGE },
  );
  await assert.rejects(
    execute(
      request({
        action: 'saveMatrix',
        args: { profileId: gestorArea, desired: [{ module: 'salary-team', action: 'view' }], expectedVersion: 1 },
      }),
      { requestId: 'r2' },
    ),
    { code: 'forbidden-grant' },
  );
  assert.equal(await world.authorizer.can(world.identity('gestorArea'), 'salary-team', 'view'), false);
});

test('NSI360-TC-005 o banco repete a mesma lista: a migração bloqueia exatamente os módulos da regra, no Gestor de área (system_key)', async () => {
  const sql = await readFile(MIGRATION, 'utf8');
  const lists = [...sql.matchAll(/`module` IN \(([^)]*)\)/g)].map((match) =>
    match[1].split(',').map((item) => item.trim().replaceAll("'", '')),
  );
  assert.ok(lists.length >= 3, 'DELETE e os dois triggers');
  for (const list of lists) assert.deepEqual(list, SALARY_VISIBILITY_MODULES);
  assert.equal((sql.match(new RegExp(`'${SYSTEM_PROFILE_KEYS.gestorArea}'`, 'g')) ?? []).length >= 3, true);
  assert.match(sql, /BEFORE INSERT ON `profile_grants`/);
  assert.match(sql, /BEFORE UPDATE ON `profile_grants`/);
});
