// 1.1-S1 (T-16) — o Gestor vê o salário só da equipe, sobre HTTP (sessão real, seed de F35, repositórios em memória).
// Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withCollaboratorServer } from '../helpers/collaborator-http.js';
import { USERS } from '../helpers/access-world.js';
import { collaboratorKey } from '../../src/server/core/collaborators/collaborator.js';

const TEAM = '01.02.02.04'; // centro de custo dos colaboradores fictícios do servidor de teste

test('S1-TC-020 T-16: o Gestor vê o salário de quem é da equipe (na trilha); sem "Salário da minha equipe × ver", o campo nem vem; Cargos e salários fechado', async () => {
  await withCollaboratorServer(
    async ({ get, store, world, managerStore }) => {
      // AG-6 (Tadeu, 16/11): o alcance de equipe vem de um grupo próprio; aqui é dado ao GESTOR explicitamente
      await world.store.addGrant({ profileId: world.profileIds.get('GESTOR'), module: 'salary-team', action: 'view' });
      await managerStore.save({ costCenter: TEAM, userId: USERS.gestor.id, version: 1 }, 0);
      const current = await store.findById('c1');
      await store.update({ ...current, salary: 4500, version: 2 }, collaboratorKey(current), 1);

      const detail = await (await get('/api/colaboradores/c1', 'gestor')).json();
      assert.equal(detail.salario, 'R$ 4.500,00');
      const views = (await world.audit.list({ entityType: 'restricted-access' })).map((entry) => entry.after);
      assert.ok(views.some((view) => view.data === 'salary' && view.where === 'Detalhe do colaborador' && view.record === 'c1'));

      // Fora da equipe o Gestor nem acha o colaborador (A1): nada de salário.
      const other = await store.findById('c2');
      await store.update({ ...other, costCenter: '01.02.02.09', salary: 7000, version: 2 }, collaboratorKey(other), 1);
      const outside = await get('/api/colaboradores/c2', 'gestor');
      assert.equal(outside.status, 404);
      assert.ok(!JSON.stringify(await outside.json()).includes('7.000'));

      // A tela de cargos (salário praticado) continua sem acesso para o Gestor.
      assert.equal((await get('/api/usuarios/me', 'gestor')).status, 200);
      const me = await (await get('/api/usuarios/me', 'gestor')).json();
      assert.ok(me.permissions.includes('salary-team:view') && !me.permissions.includes('salary:view'));

      await world.store.removeGrant({ profileId: world.profileIds.get('GESTOR'), module: 'salary-team', action: 'view' });
      assert.equal('salario' in (await (await get('/api/colaboradores/c1', 'gestor')).json()), false);
    },
    { writable: true },
  );
});
