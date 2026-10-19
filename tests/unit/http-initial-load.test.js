// b4 — Carga inicial sobre HTTP (sessão real, fila de aprovação, repositórios em memória): planilha FICTÍCIA do
// npm run import:exemplos; tudo ou nada; amostra de 20% por empresa; quem gerou não confere nem aprova; "Carga inicial" no
// histórico; reenviar o mesmo arquivo não duplica.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importSamples } from '../../scripts/lib/import-samples.js';
import { withCollaboratorServer } from '../helpers/collaborator-http.js';

const PREVIEW = '/api/importacoes/colaboradores/previa';
const byName = Object.fromEntries(importSamples().map((sample) => [sample.name, sample]));
const VALID = '11-excel-valido-50-linhas.xlsx';

const decide = async ({ get, send }, key, id, decisao = 'aprovar', motivo) => {
  const { versao } = await (await get(`/api/aprovacoes/${id}`, key)).json();
  return send('POST', `/api/aprovacoes/${id}/decisao`, key, { decisao, versao, ...(motivo ? { motivo } : {}) });
};

test('B4-TC-040 RH envia a planilha → 202; DP confere a amostra (CPF por inteiro) e aprova (1.1-A1, Q-T1) → 50 gravados como "Carga inicial"', async () => {
  await withCollaboratorServer(
    async (ctx) => {
      const { upload, get, send, store } = ctx;
      const before = (await store.list()).length; // os colaboradores fictícios do ajudante
      const preview = await (await upload(PREVIEW, 'rh', byName[VALID].bytes, { fileName: VALID })).json();
      assert.deepEqual([preview.situacao, preview.gravacao.disponivel], ['previa', true]);
      const sent = await send('POST', `/api/importacoes/${preview.id}/enviar`, 'rh');
      assert.equal(sent.status, 202);
      const { aprovacao } = await sent.json();

      // Conferência: amostra 20% por empresa; o DP (1.1-A1, Q-T1) vê o CPF por inteiro para comparar com o PDF.
      const review = await (await get(`/api/importacoes/${preview.id}/conferencia`, 'dp')).json();
      const total = review.empresas.reduce((sum, item) => sum + item.linhasNovas, 0);
      assert.equal(total, 50);
      for (const company of review.empresas) assert.equal(company.amostra, Math.ceil(company.linhasNovas * 0.2));
      assert.equal(review.linhas.length, review.totais.exigidas);
      assert.match(review.linhas[0].cpf, /^\d{3}\.\d{3}\.\d{3}-\d{2}$/);
      assert.deepEqual([review.podeConferir, review.souQuemGerou, review.geradaPor], [true, false, 'rh.ficticio']);

      // Quem gerou só acompanha: não confere (403) nem aprova (403). O gestor não vê (404).
      const own = await (await get(`/api/importacoes/${preview.id}/conferencia`, 'rh')).json();
      assert.deepEqual([own.podeConferir, own.souQuemGerou], [false, true]);
      assert.equal(
        (await send('PUT', `/api/importacoes/${preview.id}/conferencia/${review.linhas[0].linha}`, 'rh', { correta: true })).status,
        403,
      );
      assert.equal((await decide(ctx, 'rh', aprovacao)).status, 403);
      assert.equal((await get(`/api/importacoes/${preview.id}/conferencia`, 'gestor')).status, 404);

      // Aprovar antes de conferir tudo: 400 e nada gravado.
      const early = await decide(ctx, 'dp', aprovacao);
      assert.equal(early.status, 400);
      assert.match((await early.json()).error, /Falta conferir \d+ linhas da amostra/);
      assert.equal((await store.list()).length, before);

      for (const { linha } of review.linhas) {
        const marked = await send('PUT', `/api/importacoes/${preview.id}/conferencia/${linha}`, 'dp', { correta: true });
        assert.equal(marked.status, 200);
        assert.equal((await marked.json()).por, 'dp.ficticio');
      }

      assert.equal((await decide(ctx, 'dp', aprovacao)).status, 200);
      assert.equal((await store.list()).length, before + 50);
      const done = await (await get(`/api/importacoes/${preview.id}/conferencia`, 'rh')).json();
      assert.deepEqual([done.situacao, done.resultado], ['gravada', { gravados: 50, aprovadaPor: 'dp.ficticio' }]);

      // Histórico de um colaborador: "Carga inicial · arquivo · por rh.ficticio · aprovada por dp.ficticio".
      const first = (await store.list()).find((item) => item.registration.startsWith('FIC-X-'));
      const history = await (await get(`/api/colaboradores/${first.id}/historico`, 'rh')).json();
      assert.deepEqual(
        [history.itens[0].cargaInicial, history.itens[0].quem, history.itens[0].aprovadoPor],
        [{ arquivo: VALID, origem: 'Dados fictícios' }, 'rh.ficticio', 'dp.ficticio'],
      );

      // Reenviar o mesmo arquivo depois de gravado: tudo "já cadastrado, igual"; nada a enviar (nem pela API).
      const again = await (await upload(PREVIEW, 'rh', byName[VALID].bytes, { fileName: VALID })).json();
      assert.deepEqual([again.totais.jaCadastradas, again.totais.novas, again.gravacao.disponivel], [50, 0, false]);
      const resend = await send('POST', `/api/importacoes/${again.id}/enviar`, 'rh');
      assert.equal(resend.status, 400);
      assert.equal((await resend.json()).codigo, 'nothing-to-create');
      assert.equal((await store.list()).length, before + 50);
    },
    { writable: true, queue: true },
  );
});

test('B4-TC-041 tudo ou nada: planilha com uma linha errada não pode ser enviada; linha errada na amostra → conferir todas; reprovar', async () => {
  await withCollaboratorServer(
    async (ctx) => {
      const { upload, get, send, store } = ctx;
      const before = (await store.list()).length; // os colaboradores fictícios do ajudante
      const wrong = await (await upload(PREVIEW, 'rh', byName['13-excel-uma-linha-errada.xlsx'].bytes, { fileName: 'errada.xlsx' })).json();
      assert.equal(wrong.gravacao.disponivel, false);
      assert.equal((await send('POST', `/api/importacoes/${wrong.id}/enviar`, 'rh')).status, 400);

      // O RH gera e o DP confere (1.1-A1, Q-T1).
      const preview = await (await upload(PREVIEW, 'rh', byName[VALID].bytes, { fileName: VALID })).json();
      const { aprovacao } = await (await send('POST', `/api/importacoes/${preview.id}/enviar`, 'rh')).json();
      const review = await (await get(`/api/importacoes/${preview.id}/conferencia`, 'dp')).json();
      const [firstLine] = review.linhas;
      assert.equal(
        (await send('PUT', `/api/importacoes/${preview.id}/conferencia/${firstLine.linha}`, 'dp', { correta: false })).status,
        200,
      );
      const full = await (await get(`/api/importacoes/${preview.id}/conferencia`, 'dp')).json();
      assert.deepEqual([full.conferirTodas, full.totais.exigidas, full.totais.erradas], [true, 50, 1]);
      const back = await send('PUT', `/api/importacoes/${preview.id}/conferencia/${firstLine.linha}`, 'dp', { correta: true });
      assert.equal((await back.json()).codigo, 'wrong-is-final');
      const refused = await decide(ctx, 'dp', aprovacao);
      assert.equal(refused.status, 400);
      assert.equal((await decide(ctx, 'dp', aprovacao, 'reprovar', 'Linha diferente do PDF.')).status, 200);
      assert.equal((await (await get(`/api/importacoes/${preview.id}/conferencia`, 'rh')).json()).situacao, 'reprovada');
      assert.equal((await store.list()).length, before);
    },
    { writable: true, queue: true },
  );
});
