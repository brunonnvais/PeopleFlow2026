// 1.1-C4.1 — Ações da Central provisória sobre HTTP (sessão real, seed de F35, repositórios em memória, portão da FILA).
// Dados FICTÍCIOS. Cobre: perguntar e responder, revisar, reprovar voltando à etapa anterior, situação/prazo na lista e a
// tela de parâmetros (o prazo da Central, pela fila).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withCollaboratorServer } from '../helpers/collaborator-http.js';
import { fictitiousCpf } from '../helpers/collaborator-fixtures.js';

const versionOf = async (get, key, id) => (await (await get(`/api/aprovacoes/${id}`, key)).json()).versao;

async function terminationWithManager({ get, send }) {
  const candidates = await (await get('/api/gestores-centro-custo/candidatos', 'admin')).json();
  const gestor = candidates.itens.find((item) => item.login === 'gestor.ficticio').usuario;
  const set = await send('PUT', '/api/gestores-centro-custo', 'admin', { centroCusto: '01.02.02.04', usuario: gestor, versao: 0 });
  const setId = (await set.json()).aprovacao;
  await send('POST', `/api/aprovacoes/${setId}/decisao`, 'rh', { decisao: 'aprovar', versao: await versionOf(get, 'rh', setId) });
  const terminated = await send('POST', '/api/colaboradores/c1/desligar', 'dp', { versao: 1 });
  assert.equal(terminated.status, 202);
  return (await terminated.json()).aprovacao;
}

test('C4.1-TC-050 HTTP: perguntar (gestor → RH da etapa seguinte, P-169), o RH vê e responde; a Diretoria não está na lista; etapas em sequência e "visto" no detalhe', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      const id = await terminationWithManager({ get, send });
      assert.equal((await get(`/api/aprovacoes/${id}`, 'diretoria')).status, 404);

      const detail = await (await get(`/api/aprovacoes/${id}`, 'gestor')).json();
      assert.deepEqual(
        detail.etapas.map((etapa) => etapa.situacao),
        ['vista', 'aguardando'],
      );
      assert.equal(detail.etapas[0].vistaPor, 'gestor.ficticio');
      assert.equal(detail.etapaAtual, 0);
      assert.equal(detail.podePerguntar, true);
      assert.deepEqual(detail.prazo.dias, 2);
      const diretoria = detail.paraQuemPerguntar.find((user) => user.login === 'rh.ficticio'); // P-169: decide a 2ª etapa
      assert.ok(!detail.paraQuemPerguntar.some((user) => user.login === 'diretoria.ficticio')); // não participa nem decide
      assert.ok(diretoria && !detail.paraQuemPerguntar.some((user) => user.login === 'gestor.ficticio'));

      // o RH (etapa seguinte) não pergunta; campos desconhecidos recusados
      const rhVersion = await versionOf(get, 'gestor', id);
      assert.equal(
        (await send('POST', `/api/aprovacoes/${id}/perguntas`, 'rh', { para: diretoria.usuario, texto: 'x', versao: rhVersion })).status,
        403,
      ); // o RH vê o pedido (etapa seguinte), mas não decide a etapa atual: não pergunta
      assert.equal(
        (
          await send('POST', `/api/aprovacoes/${id}/perguntas`, 'gestor', {
            para: diretoria.usuario,
            texto: 'x',
            versao: rhVersion,
            anexo: 1,
          })
        ).status,
        400,
      );
      const asked = await send('POST', `/api/aprovacoes/${id}/perguntas`, 'gestor', {
        para: diretoria.usuario,
        texto: 'Confirma o último dia?',
        versao: rhVersion,
      });
      assert.equal(asked.status, 200);
      const [question] = (await asked.json()).perguntas;
      assert.deepEqual([question.de, question.para, question.resposta], ['gestor.ficticio', 'rh.ficticio', null]);

      const forDiretoria = await (await get(`/api/aprovacoes/${id}`, 'rh')).json();
      assert.deepEqual([forDiretoria.podeDecidir, forDiretoria.perguntas[0].possoResponder], [false, true]);
      const answered = await send('POST', `/api/aprovacoes/${id}/perguntas/${question.id}/resposta`, 'rh', {
        texto: 'Sim.',
        versao: forDiretoria.versao,
      });
      assert.equal(answered.status, 200);
      assert.equal((await answered.json()).perguntas[0].resposta, 'Sim.');
      assert.equal(
        (
          await send('POST', `/api/aprovacoes/${id}/perguntas/${question.id}/resposta`, 'gestor', {
            texto: 'Eu',
            versao: await versionOf(get, 'gestor', id),
          })
        ).status,
        403,
      );
    },
    { writable: true, queue: true },
  );
});

test('C4.1-TC-051 HTTP: reprovar voltando ao gestor e revisar (devolvida); a lista mostra Visto, Devolvida e o prazo', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      const id = await terminationWithManager({ get, send });
      let list = await (await get('/api/aprovacoes/minhas', 'dp')).json();
      const row = () => list.itens.find((item) => item.id === id);
      assert.deepEqual([row().situacao, row().prazo], ['pendente', 'no-prazo']);
      const statusColumn = list.colunas.find((column) => column.chave === 'situacao');
      assert.deepEqual(
        statusColumn.opcoes.map((option) => [option.valor, option.rotulo, option.tom]),
        [
          ['pendente', 'Pendente', 'pendente'],
          ['visto', 'Visto', 'visto'],
          ['aprovada', 'Aprovada', 'aprovada'],
          ['devolvida', 'Devolvida', 'devolvida'],
          ['reprovada', 'Reprovada', 'reprovada'],
        ],
      );

      await get(`/api/aprovacoes/${id}`, 'gestor'); // o gestor abriu: "Visto"
      list = await (await get('/api/aprovacoes/minhas', 'dp')).json();
      assert.equal(row().situacao, 'visto');
      assert.equal((await (await get('/api/aprovacoes/minhas?filtro.situacao=visto', 'dp')).json()).total, 1);

      await send('POST', `/api/aprovacoes/${id}/decisao`, 'gestor', { decisao: 'aprovar', versao: await versionOf(get, 'gestor', id) });
      // voltarPara só ao reprovar; índice inválido recusado
      const v = await versionOf(get, 'rh', id);
      assert.equal(
        (await send('POST', `/api/aprovacoes/${id}/decisao`, 'rh', { decisao: 'revisar', motivo: 'x', voltarPara: 0, versao: v })).status,
        400,
      );
      assert.equal(
        (await send('POST', `/api/aprovacoes/${id}/decisao`, 'rh', { decisao: 'reprovar', motivo: 'x', voltarPara: 1, versao: v })).status,
        400,
      );
      const back = await send('POST', `/api/aprovacoes/${id}/decisao`, 'rh', {
        decisao: 'reprovar',
        motivo: 'Rever a data.',
        voltarPara: 0,
        versao: v,
      });
      assert.equal(back.status, 200);
      const backBody = await back.json();
      assert.deepEqual([backBody.situacao, backBody.motivo, backBody.eventos.at(-1).motivo], ['pendente', null, 'Rever a data.']);
      assert.deepEqual(
        backBody.eventos.map((event) => event.oQue.split(':')[0].split(' (')[0]),
        ['Aprovou', 'Reprovou e voltou para'],
      );

      const returned = await send('POST', `/api/aprovacoes/${id}/decisao`, 'gestor', {
        decisao: 'revisar',
        motivo: 'Falta o aviso.',
        versao: await versionOf(get, 'gestor', id),
      });
      assert.equal(returned.status, 200);
      const returnedBody = await returned.json();
      assert.deepEqual(
        [returnedBody.situacao, returnedBody.situacaoRotulo, returnedBody.prazo],
        ['devolvida', 'Devolvida para revisão', null],
      );
      list = await (await get('/api/aprovacoes/minhas', 'dp')).json();
      assert.deepEqual([row().situacao, row().prazo], ['devolvida', 'encerrado']);
      // o registro ficou livre: o DP envia de novo
      assert.equal((await send('POST', '/api/colaboradores/c1/desligar', 'dp', { versao: 1 })).status, 202);
    },
    { writable: true, queue: true },
  );
});

test('C4.1-TC-052 HTTP: parâmetros — o RH vê o prazo da Central (2) e pede outro valor (202, outro RH aprova); o DP não vê; validação', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      assert.equal((await get('/api/parametros', 'dp')).status, 403);
      const list = await (await get('/api/parametros', 'rh')).json();
      const deadline = list.itens.find((item) => item.chave === 'central.prazo-dias-uteis');
      assert.deepEqual([list.podeEditar, deadline.valor, deadline.minimo, deadline.maximo, deadline.pendente], [true, 2, 1, 30, null]);

      assert.equal((await send('PUT', '/api/parametros/central.prazo-dias-uteis', 'dp', { valor: 3, versao: 0 })).status, 403);
      assert.equal((await send('PUT', '/api/parametros/nao.existe', 'rh', { valor: 3, versao: 0 })).status, 404);
      const invalid = await send('PUT', '/api/parametros/central.prazo-dias-uteis', 'rh', { valor: 31, versao: 0 });
      assert.equal(invalid.status, 400);
      const sent = await send('PUT', '/api/parametros/central.prazo-dias-uteis', 'rh', { valor: '3', versao: 0 });
      assert.equal(sent.status, 202);
      const { aprovacao } = await sent.json();
      const pending = (await (await get('/api/parametros', 'rh')).json()).itens.find((item) => item.chave === 'central.prazo-dias-uteis');
      assert.deepEqual([pending.valor, pending.pendente.aprovacao], [2, aprovacao]);

      const approved = await send('POST', `/api/aprovacoes/${aprovacao}/decisao`, 'rh2', {
        decisao: 'aprovar',
        versao: await versionOf(get, 'rh2', aprovacao),
      });
      assert.equal(approved.status, 200);
      const after = (await (await get('/api/parametros', 'rh')).json()).itens.find((item) => item.chave === 'central.prazo-dias-uteis');
      assert.deepEqual([after.valor, after.versao], [3, 1]);

      // o prazo novo vale para os pedidos: um pedido aberto agora mostra 3 dias úteis
      const another = await send('PUT', '/api/parametros/central.prazo-dias-uteis', 'rh', { valor: 4, versao: 1 });
      const detail = await (await get(`/api/aprovacoes/${(await another.json()).aprovacao}`, 'rh2')).json();
      assert.equal(detail.prazo.dias, 3);
    },
    { writable: true, queue: true },
  );
});

test('C4.1-TC-053 HTTP (revisão): "Perguntas para mim"; quem gerou não pergunta nem devolve (D51); HEAD não marca "visto"; quem foi perguntado vê o CPF mascarado sem a permissão (X-9); P-169: pergunta só a quem participa', async () => {
  await withCollaboratorServer(
    async ({ get, send, world }) => {
      // o RH troca o CPF (fictício) do c1: a etapa é do DP (T-11)
      const sent = await send('PUT', '/api/colaboradores/c1', 'rh', { cpf: fictitiousCpf(77), versao: 1 });
      assert.equal(sent.status, 202);
      const id = (await sent.json()).aprovacao;

      // HEAD não marca; GET marca
      await get(`/api/aprovacoes/${id}`, 'dp', { method: 'HEAD' });
      assert.equal((await (await get('/api/aprovacoes/minhas', 'rh')).json()).itens[0].situacao, 'pendente');
      const forDp = await (await get(`/api/aprovacoes/${id}`, 'dp')).json();
      assert.equal(forDp.etapas[0].situacao, 'vista');
      assert.match(String(forDp.mudancas.find((change) => change.campo === 'CPF').depois), /^\d{3}\.\d{3}\.\d{3}-\d{2}$/);

      // quem gerou (RH) não pergunta nem devolve, nem pela API
      for (const body of [
        { path: 'perguntas', payload: { para: 'u-diretoria', texto: 'Posso?', versao: forDp.versao } },
        { path: 'decisao', payload: { decisao: 'revisar', motivo: 'x', versao: forDp.versao } },
      ]) {
        const response = await send('POST', `/api/aprovacoes/${id}/${body.path}`, 'rh', body.payload);
        assert.equal(response.status, 403);
        assert.match((await response.json()).error, /D51/);
      }

      // P-169: quem gerou (RH) participa e pode ser perguntado; a Diretoria, não
      assert.ok(!forDp.paraQuemPerguntar.some((user) => user.login === 'diretoria.ficticio'));
      const diretoria = forDp.paraQuemPerguntar.find((user) => user.login === 'rh.ficticio').usuario;
      // X-9: sem "CPF do colaborador × ver" (tirado do RH só neste teste), quem foi perguntado vê o CPF mascarado
      await world.store.removeGrant({ profileId: world.profileIds.get('RH'), module: 'collaborator-cpf', action: 'view' });
      assert.equal(
        (await send('POST', `/api/aprovacoes/${id}/perguntas`, 'dp', { para: diretoria, texto: 'Confere?', versao: forDp.versao })).status,
        200,
      );
      const questions = await (await get('/api/aprovacoes/perguntas', 'rh')).json();
      assert.deepEqual(
        questions.itens.map((item) => item.id),
        [id],
      );
      assert.equal((await (await get('/api/aprovacoes/perguntas', 'dp')).json()).total, 0);
      const forDiretoria = await (await get(`/api/aprovacoes/${id}`, 'rh')).json();
      const cpf = String(forDiretoria.mudancas.find((change) => change.campo === 'CPF').depois);
      assert.doesNotMatch(cpf, /^\d{3}\.\d{3}\.\d{3}-\d{2}$/); // sem "CPF do colaborador × ver": mascarado
      await send('POST', `/api/aprovacoes/${id}/perguntas/${forDiretoria.perguntas[0].id}/resposta`, 'rh', {
        texto: 'Sim.',
        versao: forDiretoria.versao,
      });
      assert.equal((await (await get('/api/aprovacoes/perguntas', 'rh')).json()).total, 0); // respondida: sai da lista
    },
    { writable: true, queue: true },
  );
});
