// 1.1-A14, ajuste b (P-86, Tadeu 20/10): o Gestor de área vê só parte do CPF — na lista e no detalhe. Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withCollaboratorServer } from '../helpers/collaborator-http.js';

const MASKED = /^\*{3}\.\d{3}\.\d{3}-\*{2}$/;

test('A14-TC-010 P-86: o Gestor de área vê o CPF mascarado na lista e no detalhe, e nada vai para a trilha de CPF', async () => {
  await withCollaboratorServer(async ({ get, world }) => {
    const list = await (await get('/api/colaboradores', 'gestorArea')).json();
    assert.ok(list.itens.length > 0 && list.itens.every((item) => MASKED.test(item.cpf)));
    const detail = await (await get('/api/colaboradores/c1', 'gestorArea')).json();
    assert.match(detail.cpf, MASKED);
    assert.equal(detail.podeVerCpf, false);
    const cpfViews = (await world.audit.list({ entityType: 'restricted-access' })).filter((entry) => entry.after.data === 'cpf');
    assert.deepEqual(cpfViews, []);
  });
});
