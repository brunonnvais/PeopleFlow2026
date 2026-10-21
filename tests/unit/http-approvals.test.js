// b1 — Fila de aprovação sobre HTTP (sessão real, seed de F35, repositórios em memória, portão da FILA como na composição).
// Dados FICTÍCIOS. Cobre o roteiro de QA: pendente sem mudar o cadastro, quem gerou não aprova (nem pela API), rota
// gestor/RH, aprovar aplica e registra os dois, reprovar exige motivo, segunda pendência bloqueada, acesso sensível.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withCollaboratorServer } from '../helpers/collaborator-http.js';

const decide = async (send, get, key, id, decisao, motivo) => {
  const { versao } = await (await get(`/api/aprovacoes/${id}`, key)).json();
  return send('POST', `/api/aprovacoes/${id}/decisao`, key, { decisao, ...(motivo === undefined ? {} : { motivo }), versao });
};

test('B1-TC-040 RH altera → 202 e o cadastro não muda; segunda alteração → 409; quem gerou → 403; DP aprova e o histórico mostra os dois', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      // 1.1-A1 (T-11): o RH gera a alteração; o DP aprova.
      const sent = await send('PUT', '/api/colaboradores/c1', 'rh', { turno: '3º turno', versao: 1 });
      assert.equal(sent.status, 202);
      const pending = await sent.json();
      assert.deepEqual(
        [pending.pendente, pending.mensagem],
        [true, 'Alteração enviada para aprovação. O cadastro só muda depois de aprovada.'],
      );
      const detail = await (await get('/api/colaboradores/c1', 'dp')).json();
      assert.deepEqual([detail.turno, detail.versao, detail.aprovacaoPendente], ['1º turno', 1, pending.aprovacao]);

      const second = await send('POST', '/api/colaboradores/c1/desligar', 'dp', { versao: 1 });
      assert.equal(second.status, 409);
      assert.deepEqual((({ codigo, aprovacao }) => ({ codigo, aprovacao }))(await second.json()), {
        codigo: 'pendente',
        aprovacao: pending.aprovacao,
      });

      const own = await (await get(`/api/aprovacoes/${pending.aprovacao}`, 'rh')).json();
      assert.deepEqual([own.podeDecidir, own.souSolicitante, own.situacao], [false, true, 'pendente']);
      assert.equal(
        (await send('POST', `/api/aprovacoes/${pending.aprovacao}/decisao`, 'rh', { decisao: 'aprovar', versao: 1 })).status,
        403,
      );

      const forDp = await (await get('/api/aprovacoes/decidir', 'dp')).json();
      assert.equal(forDp.total, 1);
      assert.equal(forDp.itens[0].oque, 'Colaborador Pessoa Fictícia 001 (matrícula T-001)');
      const dpView = await (await get(`/api/aprovacoes/${pending.aprovacao}`, 'dp')).json();
      assert.deepEqual(dpView.mudancas, [{ campo: 'Turno', antes: '1º turno', depois: '3º turno' }]);
      assert.deepEqual(
        dpView.etapas.map((etapa) => [etapa.aprovador, etapa.decisao]),
        [['DP', 'Vista']], // 1.1-C4.1: o DP (quem decide a etapa atual) abriu o pedido
      );

      const approved = await decide(send, get, 'dp', pending.aprovacao, 'aprovar');
      assert.equal(approved.status, 200);
      assert.equal((await approved.json()).situacao, 'aprovada');
      assert.equal((await (await get('/api/colaboradores/c1', 'dp')).json()).turno, '3º turno');
      const history = await (await get('/api/colaboradores/c1/historico', 'dp')).json();
      assert.deepEqual(
        [history.itens[0].quem, history.itens[0].aprovadoPor, history.itens[0].aplicadaDireto],
        ['rh.ficticio', 'dp.ficticio', false],
      );
      const mine = await (await get('/api/aprovacoes/minhas', 'rh')).json();
      assert.deepEqual([mine.total, mine.itens[0].situacao], [1, 'aprovada']);
    },
    { writable: true, queue: true },
  );
});

test('B1-TC-041 reprovar exige motivo (400) e não muda nada; quem não tem relação com o pedido recebe 404', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      const { aprovacao } = await (await send('PUT', '/api/colaboradores/c1', 'rh', { funcao: 'Operador', versao: 1 })).json();
      assert.equal((await get(`/api/aprovacoes/${aprovacao}`, 'diretoria')).status, 404);
      // Sem gestor no centro de custo, a função (gestão) do pedido do RH vai para o DP (1.1-A1, P-134).
      const view = await (await get(`/api/aprovacoes/${aprovacao}`, 'dp')).json();
      assert.equal(view.etapas[0].aprovador, 'DP (centro de custo sem gestor: 01.002.002.004)');
      const noReason = await decide(send, get, 'dp', aprovacao, 'reprovar');
      assert.equal(noReason.status, 400);
      assert.equal((await noReason.json()).campo, 'motivo');
      const rejected = await (await decide(send, get, 'dp', aprovacao, 'reprovar', 'Função não confere com o cargo')).json();
      assert.deepEqual([rejected.situacao, rejected.motivo], ['reprovada', 'Função não confere com o cargo']);
      assert.equal((await (await get('/api/colaboradores/c1', 'dp')).json()).funcao, 'Função');
    },
    { writable: true, queue: true },
  );
});

test('B1-TC-042 desligamento (o DP gera) vai ao gestor do centro de custo (registro P-89) e depois ao RH; os dois aprovam (Q-T1; C4.1 em sequência)', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      const candidates = await (await get('/api/gestores-centro-custo/candidatos', 'admin')).json();
      const gestor = candidates.itens.find((item) => item.login === 'gestor.ficticio').usuario;
      assert.equal(
        (await send('PUT', '/api/gestores-centro-custo', 'dp', { centroCusto: '01.002.002.004', usuario: gestor, versao: 0 })).status,
        403,
      );
      const set = await send('PUT', '/api/gestores-centro-custo', 'admin', { centroCusto: '01.002.002.004', usuario: gestor, versao: 0 });
      assert.equal(set.status, 202);
      const pending = await (await get('/api/gestores-centro-custo?filtro.centrocusto=01.002.002.004', 'admin')).json();
      assert.deepEqual(
        pending.itens.map((item) => [item.centrocusto, item.gestor]),
        [['01.002.002.004', 'sem gestor']],
      ); // só muda depois de aprovar
      assert.equal((await get('/api/gestores-centro-custo', 'dp')).status, 200); // 1.1-C (P-127): o DP vê, não muda
      await decide(send, get, 'rh', (await set.json()).aprovacao, 'aprovar');
      assert.deepEqual(
        (await (await get('/api/gestores-centro-custo?filtro.situacao=com-gestor', 'rh')).json()).itens.map((item) => [
          item.centrocusto,
          item.gestor,
        ]),
        [['01.002.002.004', 'gestor.ficticio']],
      );

      // 1.1-A1 (Q-T1): o DP gera o desligamento; o gestor do centro de custo E o RH aprovam.
      const terminated = await send('POST', '/api/colaboradores/c1/desligar', 'dp', { versao: 1 });
      assert.equal(terminated.status, 202);
      const { aprovacao } = await terminated.json();
      // 1.1-C4.1 (etapas em sequência): o RH só decide depois do gestor do centro de custo.
      assert.equal((await (await get('/api/aprovacoes/decidir', 'rh')).json()).total, 0);
      assert.equal((await (await get('/api/aprovacoes/decidir', 'gestor')).json()).total, 1);
      const half = await decide(send, get, 'gestor', aprovacao, 'aprovar');
      assert.deepEqual([half.status, (await half.json()).situacao], [200, 'pendente']);
      assert.equal((await (await get('/api/aprovacoes/decidir', 'rh')).json()).total, 1);
      assert.equal((await (await get('/api/colaboradores/c1', 'dp')).json()).situacao, 'ativo'); // só muda na última
      assert.equal((await decide(send, get, 'rh', aprovacao, 'aprovar')).status, 200);
      assert.equal((await (await get('/api/colaboradores/c1', 'dp')).json()).situacao, 'desligado');
    },
    { writable: true, queue: true },
  );
});

test('C-TC-010 HTTP: tela do centro de custo e histórico; só centro de custo ativo da cópia; DP vê, DIRETORIA não', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      const gestor = (await (await get('/api/gestores-centro-custo/candidatos', 'rh')).json()).itens.find(
        (item) => item.login === 'gestor.ficticio',
      ).usuario;
      const outside = await send('PUT', '/api/gestores-centro-custo', 'rh', { centroCusto: 'Texto livre', usuario: gestor, versao: 0 });
      assert.deepEqual([outside.status, (await outside.json()).campo], [400, 'centroCusto']);
      const sent = await send('PUT', '/api/gestores-centro-custo', 'rh', { centroCusto: 'FIC.03.001', usuario: gestor, versao: 0 });
      assert.equal(sent.status, 202);
      const { aprovacao } = await sent.json();
      // QA da C: com pedido pendente, a tela recebe quem pediu e o número do pedido.
      const waiting = await (await get('/api/gestores-centro-custo/FIC.03.001', 'rh')).json();
      assert.deepEqual([waiting.pendente.aprovacao, waiting.pendente.pedidoPor], [aprovacao, 'rh.ficticio']);
      assert.equal((await decide(send, get, 'rh2', aprovacao, 'aprovar')).status, 200); // outra pessoa do RH
      assert.equal((await (await get('/api/gestores-centro-custo/FIC.03.001', 'rh')).json()).pendente, null);
      // QA da C: só RH e DP exportam o CSV (o ADMIN e o Gestor de área só veem).
      assert.equal((await get('/api/gestores-centro-custo/exportar.csv', 'admin')).status, 403);
      assert.equal((await (await get('/api/gestores-centro-custo', 'admin')).json()).podeExportar, false);
      assert.equal((await get('/api/gestores-centro-custo/exportar.csv', 'dp')).status, 200);

      const detail = await (await get('/api/gestores-centro-custo/fic.03.001', 'dp')).json();
      assert.deepEqual(
        [detail.centroCusto, detail.descricao, detail.gestor, detail.foraDaCopia, detail.podeEditar, detail.podeVerHistorico],
        ['FIC.03.001', 'Filial Fictícia · Sede Fictícia · Tecnologia (fictícia)', 'gestor.ficticio', false, false, true],
      );
      const history = await (await get('/api/gestores-centro-custo/FIC.03.001/historico', 'rh')).json();
      assert.deepEqual([history.total, history.itens[0].operacao, history.itens[0].aprovadoPor], [1, 'Gestor definido', 'rh2.ficticio']);
      assert.equal((await get('/api/gestores-centro-custo/FIC.77.000', 'rh')).status, 404);
      assert.equal((await get('/api/gestores-centro-custo/%E0%A4%A', 'rh')).status, 404); // trecho mal codificado
      assert.equal((await get('/api/gestores-centro-custo/FIC.03.001', 'diretoria')).status, 403);
    },
    { writable: true, queue: true },
  );
});

test('B1-TC-043 pessoas do grupo: incluir no Gestor de área vai para "acesso sensível" (DIRETORIA, P-93); RH aprova grupo comum', async () => {
  await withCollaboratorServer(
    async ({ get, send, world }) => {
      // 1.1-S1 (Q-T4): todos os grupos do seed têm salário ou são o Gestor de área; um grupo comum (fictício) para o RH.
      await world.store.insertProfile({
        id: 'perfil-comum',
        systemKey: null,
        code: 'COMUM',
        name: 'Comum (teste)',
        active: true,
        version: 1,
      });
      const groups = (await (await get('/api/grupos', 'admin')).json()).itens;
      const idOf = (code) => groups.find((item) => item.codigo === code).id;
      const people = await (await get(`/api/grupos/${idOf('GESTOR_AREA')}/pessoas`, 'admin')).json();
      const gestor = people.candidatos.find((item) => item.login === 'gestor.ficticio').usuario;
      const sent = await send('PUT', `/api/grupos/${idOf('GESTOR_AREA')}/pessoas`, 'admin', { usuario: gestor, incluir: true });
      assert.equal(sent.status, 202);
      const { aprovacao } = await sent.json();
      assert.equal((await get(`/api/aprovacoes/${aprovacao}`, 'rh')).status, 404); // RH não decide acesso sensível
      const view = await (await get(`/api/aprovacoes/${aprovacao}`, 'diretoria')).json();
      assert.deepEqual(
        [view.etapas[0].aprovador, view.mudancas],
        ['Aprovação de acesso sensível', [{ campo: 'Pessoa', antes: '—', depois: 'gestor.ficticio' }]],
      );
      await decide(send, get, 'diretoria', aprovacao, 'aprovar');
      const after = await (await get(`/api/grupos/${idOf('GESTOR_AREA')}/pessoas`, 'admin')).json();
      assert.ok(after.pessoas.some((item) => item.login === 'gestor.ficticio'));
      const history = await (await get(`/api/grupos/${idOf('GESTOR_AREA')}/historico`, 'admin')).json();
      assert.deepEqual([history.itens[0].operacao, history.itens[0].aprovadoPor], ['Pessoa incluída', 'diretoria.ficticio']);

      // Grupo com salário (o RH, Q-T4): acesso sensível também; o RH não decide.
      const withSalary = await (await send('PUT', `/api/grupos/${idOf('RH')}/pessoas`, 'admin', { usuario: gestor, incluir: true })).json();
      assert.equal((await get(`/api/aprovacoes/${withSalary.aprovacao}`, 'rh')).status, 404);
      assert.equal(
        (await (await get(`/api/aprovacoes/${withSalary.aprovacao}`, 'diretoria')).json()).etapas[0].aprovador,
        'Aprovação de acesso sensível',
      );

      const common = await (await send('PUT', `/api/grupos/${idOf('COMUM')}/pessoas`, 'admin', { usuario: gestor, incluir: true })).json();
      assert.equal((await (await get(`/api/aprovacoes/${common.aprovacao}`, 'rh')).json()).etapas[0].aprovador, 'RH');
    },
    { writable: true, queue: true },
  );
});
