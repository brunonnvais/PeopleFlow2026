// F37 — GET /api/colaboradores/:id/historico sobre HTTP (sessão real, seed de F35, repositórios em memória).
// P-40 (provisória): ADMIN e DP veem; RH, GESTOR e DIRETORIA → 403. Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withCollaboratorServer } from '../helpers/collaborator-http.js';
import { fictitiousCpf, payrollApiFields } from '../helpers/collaborator-fixtures.js';

const NEW = {
  ...payrollApiFields(300),
  matricula: 'H-0001',
  admissao: '2025-02-03',
  funcao: 'Conferente',
  vinculo: 'CLT',
  unidade: '',
  situacao: 'ativo',
};
const DATE_TIME = /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/;

test('F37-TC-030 os perfis: ADMIN, DP e RH (T-15, P-111) veem o histórico; GESTOR e DIRETORIA recebem 403; sem sessão 401', async () => {
  await withCollaboratorServer(async ({ get }) => {
    for (const key of ['admin', 'dp', 'rh']) assert.equal((await get('/api/colaboradores/c1/historico', key)).status, 200, key);
    for (const key of ['gestor', 'diretoria']) assert.equal((await get('/api/colaboradores/c1/historico', key)).status, 403, key);
    assert.equal((await get('/api/colaboradores/c1/historico')).status, 401);
    // Sem trilha (registro gravado sem auditoria, como um seed antigo): lista vazia, sem erro.
    assert.deepEqual(await (await get('/api/colaboradores/c1/historico', 'dp')).json(), { itens: [], total: 0, temMais: false, pagina: 1 });
  });
});

test('F37-TC-031 cadastro → alteração → desligamento: mais recente primeiro, login gravado, "aplicada direto", só o que mudou', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      const { id } = await (await send('POST', '/api/colaboradores', 'rh', NEW)).json();
      await send('PUT', `/api/colaboradores/${id}`, 'rh', { situacao: 'afastado', versao: 1 });
      await send('POST', `/api/colaboradores/${id}/desligar`, 'dp', { versao: 2 });

      const body = await (await get(`/api/colaboradores/${id}/historico`, 'admin')).json();
      assert.equal(body.total, 3);
      assert.deepEqual(
        body.itens.map((item) => item.operacao),
        ['Desligamento', 'Alteração', 'Cadastro'],
      );
      // 1.1-A1 (T-11, Q-T1): o RH cadastra e altera; o DP desliga.
      assert.deepEqual(
        body.itens.map((item) => item.quem), // login de quem alterou, gravado no momento — nunca o id
        ['dp.ficticio', 'rh.ficticio', 'rh.ficticio'],
      );
      for (const item of body.itens) {
        assert.equal(item.aplicadaDireto, true);
        assert.match(item.quando, DATE_TIME);
      }

      assert.deepEqual(body.itens[0].mudancas, [{ campo: 'Situação', antes: 'Afastado', depois: 'Desligado' }]);
      assert.deepEqual(body.itens[1].mudancas, [{ campo: 'Situação', antes: 'Ativo', depois: 'Afastado' }]);
      assert.equal(body.itens[2].mudancas.length, 13); // cadastro: valores iniciais (1.1-C2: + Nível; a prestadora vazia não aparece)
      assert.ok(!JSON.stringify(body).includes('u-dp') && !JSON.stringify(body).includes('u-rh'));
      // CPF no histórico: o ADMIN não tem "CPF do colaborador × ver" (P-83) → mascarado; o DP vê formatado.
      const cpfOf = (history) => history.itens[2].mudancas.find((change) => change.campo === 'CPF').depois;
      assert.equal(cpfOf(body), '***.000.300-**');
      assert.ok(!JSON.stringify(body).includes(fictitiousCpf(300)));
      const dp = await (await get(`/api/colaboradores/${id}/historico`, 'dp')).json();
      assert.equal(cpfOf(dp), `000.000.300-${fictitiousCpf(300).slice(9)}`);
    },
    { writable: true },
  );
});

test('F37-TC-032 20 por página no servidor; "temMais" até a última; página e parâmetros validados; inexistente 404', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      const { id } = await (await send('POST', '/api/colaboradores', 'rh', NEW)).json();
      for (let version = 1; version <= 24; version += 1) {
        const response = await send('PUT', `/api/colaboradores/${id}`, 'rh', {
          funcao: version % 2 ? 'Operador' : 'Função',
          versao: version,
        });
        assert.equal(response.status, 200);
      }

      const first = await (await get(`/api/colaboradores/${id}/historico`, 'dp')).json();
      assert.deepEqual([first.total, first.itens.length, first.temMais], [25, 20, true]);
      assert.deepEqual(first.itens[0].mudancas, [{ campo: 'Função', antes: 'Operador', depois: 'Função' }]);
      const second = await (await get(`/api/colaboradores/${id}/historico?pagina=2`, 'dp')).json();
      assert.deepEqual([second.itens.length, second.temMais, second.itens.at(-1).operacao], [5, false, 'Cadastro']);

      assert.equal((await get(`/api/colaboradores/${id}/historico?pagina=0`, 'dp')).status, 400);
      assert.equal((await get(`/api/colaboradores/${id}/historico?pagina=x`, 'dp')).status, 400);
      assert.equal((await get(`/api/colaboradores/${id}/historico?ordem=asc`, 'dp')).status, 400);
      assert.equal((await get('/api/colaboradores/nao-existe/historico', 'dp')).status, 404);
      assert.equal((await get('/api/colaboradores/nao-existe/historico', 'gestor')).status, 403); // sem permissão: 403 antes do 404
    },
    { writable: true },
  );
});

test('F37-TC-033 /api/usuarios/me informa "audit:view" só para quem vê o histórico (a tela decide mostrar a seção)', async () => {
  await withCollaboratorServer(async ({ get }) => {
    for (const [key, sees] of [
      ['admin', true],
      ['dp', true],
      ['rh', true], // T-15 (Tadeu, 19/10; P-111)
      ['gestor', false],
      ['diretoria', false],
    ]) {
      const me = await (await get('/api/usuarios/me', key)).json();
      assert.equal(me.permissions.includes('audit:view'), sees, key);
    }
  });
});

test('F37-TC-034 salvar sem mudança: 200 com semMudanca, mesma versão e nenhum item novo no histórico', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      const { id } = await (await send('POST', '/api/colaboradores', 'rh', NEW)).json();
      const same = await send('PUT', `/api/colaboradores/${id}`, 'rh', { ...NEW, funcao: '  Conferente ', versao: 1 });
      assert.equal(same.status, 200);
      const body = await same.json();
      assert.deepEqual([body.semMudanca, body.versao], [true, 1]);
      assert.equal((await (await get(`/api/colaboradores/${id}/historico`, 'dp')).json()).total, 1); // só o cadastro
      const changed = await (await send('PUT', `/api/colaboradores/${id}`, 'rh', { funcao: 'Operador', versao: 1 })).json();
      assert.deepEqual([changed.semMudanca, changed.versao], [false, 2]);
    },
    { writable: true },
  );
});

test('P-111 (T-15, Tadeu 19/10): o RH lê o histórico do colaborador (e, desde a 1.1-A1, altera o cadastro)', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      const id = (await (await get('/api/colaboradores?tamanho=5', 'rh')).json()).itens[0].id;
      assert.equal((await get(`/api/colaboradores/${id}/historico`, 'rh')).status, 200);
      // 1.1-A1 (T-11): o RH passou a alterar o cadastro; a alteração aparece no histórico que ele lê.
      assert.equal((await send('PUT', `/api/colaboradores/${id}`, 'rh', { funcao: 'Operador', versao: 1 })).status, 200);
      assert.equal((await (await get(`/api/colaboradores/${id}/historico`, 'rh')).json()).itens[0].quem, 'rh.ficticio');
    },
    { writable: true },
  );
});
