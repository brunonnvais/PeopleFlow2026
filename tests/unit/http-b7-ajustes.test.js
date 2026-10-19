// b8 (ajustes do QA do b7) sobre HTTP: pedido pendente no registro LGPD (e segundo envio bloqueado); registro legível na
// trilha de acesso (id só no CSV); origem do arquivo na prévia, na conferência, no pedido e no histórico. Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importSamples } from '../../scripts/lib/import-samples.js';
import { withCollaboratorServer } from '../helpers/collaborator-http.js';

const PREVIEW = '/api/importacoes/colaboradores/previa';
const VALID = importSamples().find((sample) => sample.name === '11-excel-valido-50-linhas.xlsx');

test('B8-TC-001 (ajuste 4) tratamento com pedido pendente: "aguardando", com quem pediu e quando; segundo envio igual → 409', async () => {
  await withCollaboratorServer(
    async ({ get, send }) => {
      const first = await send('PUT', '/api/lgpd/tratamentos/audit', 'admin', { basesLegais: ['art7-II'], versao: 0 });
      assert.equal(first.status, 202);
      const { aprovacao } = await first.json();
      const registry = await (await get('/api/lgpd', 'admin')).json();
      const pending = registry.tratamentos.find((item) => item.chave === 'audit').pendente;
      assert.deepEqual([pending.aprovacao, pending.pedidoPor], [aprovacao, 'admin.ficticio']);
      assert.match(pending.pedidoEm, /^\d{4}-\d{2}-\d{2}T/);
      const second = await send('PUT', '/api/lgpd/tratamentos/audit', 'admin', { basesLegais: ['art7-II'], versao: 0 });
      assert.equal(second.status, 409);
      assert.equal((await second.json()).aprovacao, aprovacao);
      assert.equal(registry.tratamentos.find((item) => item.chave === 'access').pendente, null);
    },
    { writable: true, queue: true },
  );
});

test('B8-TC-002 (ajuste 2) trilha de acesso: "Registro" legível (matrícula — nome); o id só na planilha', async () => {
  await withCollaboratorServer(
    async ({ get, store }) => {
      const [collaborator] = await store.list();
      await get(`/api/colaboradores/${collaborator.id}`, 'dp');
      const accesses = await (await get('/api/lgpd/acessos', 'diretoria')).json();
      const detail = accesses.itens.find((item) => item.tela === 'Detalhe do colaborador');
      assert.equal(detail.registro, `${collaborator.registration} — ${collaborator.name}`);
      assert.ok(!JSON.stringify(accesses.itens).includes(collaborator.id));
      const csv = await (await get('/api/lgpd/acessos.csv', 'diretoria')).text();
      assert.match(csv.split('\r\n')[0], /;Id do registro$/);
      assert.ok(csv.includes(collaborator.id));
    },
    { writable: true, queue: true },
  );
});

test('B8-TC-003 (ajuste 3) origem do arquivo na prévia, na conferência, no pedido e no histórico da carga', async () => {
  await withCollaboratorServer(
    async ({ upload, get, send, store }) => {
      // 1.1-A1 (Q-T1): o RH envia a carga; o DP confere e aprova.
      const preview = await (await upload(PREVIEW, 'rh', VALID.bytes, { fileName: VALID.name })).json();
      assert.equal(preview.origem, 'Dados fictícios');
      const { aprovacao } = await (await send('POST', `/api/importacoes/${preview.id}/enviar`, 'rh')).json();
      const review = await (await get(`/api/importacoes/${preview.id}/conferencia`, 'dp')).json();
      assert.equal(review.origem, 'Dados fictícios');
      const request = await (await get(`/api/aprovacoes/${aprovacao}`, 'dp')).json();
      assert.deepEqual(request.mudancas.find((change) => change.campo === 'Origem do arquivo').depois, 'Dados fictícios');
      for (const { linha } of review.linhas)
        await send('PUT', `/api/importacoes/${preview.id}/conferencia/${linha}`, 'dp', { correta: true });
      const { versao } = await (await get(`/api/aprovacoes/${aprovacao}`, 'dp')).json();
      assert.equal((await send('POST', `/api/aprovacoes/${aprovacao}/decisao`, 'dp', { decisao: 'aprovar', versao })).status, 200);
      const loaded = (await store.list()).find((item) => item.registration.startsWith('FIC-X-'));
      const history = await (await get(`/api/colaboradores/${loaded.id}/historico`, 'rh')).json();
      assert.deepEqual(history.itens[0].cargaInicial, { arquivo: VALID.name, origem: 'Dados fictícios' });
    },
    { writable: true, queue: true },
  );
});
