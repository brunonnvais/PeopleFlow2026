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

test('F37-TC-030 os 5 perfis: ADMIN e DP veem o histórico; RH, GESTOR e DIRETORIA recebem 403; sem sessão 401', async () => {
  await withCollaboratorServer(async ({ get }) => {
    for (const key of ['admin', 'dp']) assert.equal((await get('/api/colaboradores/c1/historico', key)).status, 200, key);
    for (const key of ['rh', 'gestor', 'diretoria']) assert.equal((await get('/api/colaboradores/c1/historico', key)).status, 403, key);
    assert.equal((await get('/api/colaboradores/c1/historico')).status, 401);
    // Sem trilha (registro gravado sem auditoria, como um seed antigo): lista vazia, sem erro.
    assert.deepEqual(await (await get('/api/colaboradores/c1/historico', 'dp')).json(), { itens: [], total: 0, temMais: false, pagina: 1 });
  });
});

test('F37-TC-031 cadastro → alteração → desligamento: mais recente primeiro, login gravado, "aplicada direto", só o que mudou', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      const { id } = await (await send('POST', '/api/colaboradores', 'dp', NEW)).json();
      await send('PUT', `/api/colaboradores/${id}`, 'dp', { situacao: 'afastado', versao: 1 });
      await send('POST', `/api/colaboradores/${id}/desligar`, 'dp', { versao: 2 });

      const body = await (await get(`/api/colaboradores/${id}/historico`, 'admin')).json();
      assert.equal(body.total, 3);
      assert.deepEqual(
        body.itens.map((item) => item.operacao),
        ['Desligamento', 'Alteração', 'Cadastro'],
      );
      for (const item of body.itens) {
        assert.equal(item.quem, 'dp.ficticio'); // login de quem alterou, gravado no momento — nunca o id
        assert.equal(item.aplicadaDireto, true);
        assert.match(item.quando, DATE_TIME);
      }

      assert.deepEqual(body.itens[0].mudancas, [{ campo: 'Situação', antes: 'Afastado', depois: 'Desligado' }]);
      assert.deepEqual(body.itens[1].mudancas, [{ campo: 'Situação', antes: 'Ativo', depois: 'Afastado' }]);
      assert.equal(body.itens[2].mudancas.length, 12); // cadastro: valores iniciais
      assert.ok(!JSON.stringify(body).includes('u-dp'));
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
      const { id } = await (await send('POST', '/api/colaboradores', 'dp', NEW)).json();
      for (let version = 1; version <= 24; version += 1) {
        const response = await send('PUT', `/api/colaboradores/${id}`, 'dp', { funcao: `Função ${version}`, versao: version });
        assert.equal(response.status, 200);
      }

      const first = await (await get(`/api/colaboradores/${id}/historico`, 'dp')).json();
      assert.deepEqual([first.total, first.itens.length, first.temMais], [25, 20, true]);
      assert.deepEqual(first.itens[0].mudancas, [{ campo: 'Função', antes: 'Função 23', depois: 'Função 24' }]);
      const second = await (await get(`/api/colaboradores/${id}/historico?pagina=2`, 'dp')).json();
      assert.deepEqual([second.itens.length, second.temMais, second.itens.at(-1).operacao], [5, false, 'Cadastro']);

      assert.equal((await get(`/api/colaboradores/${id}/historico?pagina=0`, 'dp')).status, 400);
      assert.equal((await get(`/api/colaboradores/${id}/historico?pagina=x`, 'dp')).status, 400);
      assert.equal((await get(`/api/colaboradores/${id}/historico?ordem=asc`, 'dp')).status, 400);
      assert.equal((await get('/api/colaboradores/nao-existe/historico', 'dp')).status, 404);
      assert.equal((await get('/api/colaboradores/nao-existe/historico', 'rh')).status, 403); // sem permissão: 403 antes do 404
    },
    { writable: true },
  );
});

test('F37-TC-033 /api/usuarios/me informa "audit:view" só para quem vê o histórico (a tela decide mostrar a seção)', async () => {
  await withCollaboratorServer(async ({ get }) => {
    for (const [key, sees] of [
      ['admin', true],
      ['dp', true],
      ['rh', false],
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
      const { id } = await (await send('POST', '/api/colaboradores', 'dp', NEW)).json();
      const same = await send('PUT', `/api/colaboradores/${id}`, 'dp', { ...NEW, funcao: '  Conferente ', versao: 1 });
      assert.equal(same.status, 200);
      const body = await same.json();
      assert.deepEqual([body.semMudanca, body.versao], [true, 1]);
      assert.equal((await (await get(`/api/colaboradores/${id}/historico`, 'dp')).json()).total, 1); // só o cadastro
      const changed = await (await send('PUT', `/api/colaboradores/${id}`, 'dp', { funcao: 'Outra', versao: 1 })).json();
      assert.deepEqual([changed.semMudanca, changed.versao], [false, 2]);
    },
    { writable: true },
  );
});

test('P-111 pronto e desligado: o RH recebe 403 hoje; com "Auditoria × ver" dada ao grupo (pela matriz) lê o histórico, só leitura', async () => {
  await withCollaboratorServer(
    async ({ get, send, world }) => {
      const id = (await (await get('/api/colaboradores?tamanho=5', 'rh')).json()).itens[0].id;
      assert.equal((await get(`/api/colaboradores/${id}/historico`, 'rh')).status, 403); // desligado até a decisão (P-40/P-111)
      // A decisão, se vier, é só marcar "Auditoria × ver" no grupo RH (tela Grupos, com dupla checagem). Aqui direto no repositório.
      await world.store.addGrant({ profileId: world.profileIds.get('RH'), module: 'audit', action: 'view' });
      assert.equal((await get(`/api/colaboradores/${id}/historico`, 'rh')).status, 200);
      // Só leitura: continua sem poder alterar o cadastro.
      assert.equal((await send('PUT', `/api/colaboradores/${id}`, 'rh', { turno: 'outro', versao: 1 })).status, 403);
    },
    { writable: true },
  );
});
