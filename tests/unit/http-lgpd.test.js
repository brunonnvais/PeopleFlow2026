// b7 — Mínimo de LGPD sobre HTTP (sessão real, fila de aprovação, repositórios em memória). Dados FICTÍCIOS.
// Registro (encarregado, IA da carga, base legal escolhida pelo encarregado e confirmada pela fila, retenção provisória),
// dados reais só com o registro completo, trilha de acesso ao CPF sem máscara e limpeza por retenção.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importSamples } from '../../scripts/lib/import-samples.js';
import { withCollaboratorServer } from '../helpers/collaborator-http.js';

const PREVIEW = '/api/importacoes/colaboradores/previa';
const VALID = importSamples().find((sample) => sample.name === '11-excel-valido-50-linhas.xlsx');

const decide = async ({ get, send }, key, id, decisao = 'aprovar') => {
  const { versao } = await (await get(`/api/aprovacoes/${id}`, key)).json();
  return send('POST', `/api/aprovacoes/${id}/decisao`, key, { decisao, versao });
};

/** O ADMIN registra a base legal de um tratamento e a DIRETORIA (encarregado) confirma. */
async function confirmTreatment(ctx, chave, basesLegais = ['art7-II', 'art7-V']) {
  const registry = await (await ctx.get('/api/lgpd', 'admin')).json();
  const { versao } = registry.tratamentos.find((item) => item.chave === chave);
  const sent = await ctx.send('PUT', `/api/lgpd/tratamentos/${chave}`, 'admin', { basesLegais, versao });
  assert.equal(sent.status, 202, chave);
  const { aprovacao } = await sent.json();
  assert.equal((await decide(ctx, 'diretoria', aprovacao)).status, 200, chave);
}

test('B7-TC-001 registro: encarregado Antonio Tadeu (D56), IA da carga (C9), base legal vazia, retenção provisória de 180 dias (1.1-A8); só ADMIN e DIRETORIA veem', async () => {
  await withCollaboratorServer(
    async ({ get }) => {
      const registry = await (await get('/api/lgpd', 'admin')).json();
      assert.equal(registry.encarregado, 'Antonio Tadeu');
      assert.deepEqual(registry.ia, { ferramenta: 'Claude (IA da Anthropic)', responsavel: 'Antonio Tadeu' });
      assert.deepEqual([registry.retencao.dias, registry.retencao.provisoria], [180, true]);
      assert.equal(registry.basesLegais.length, 10); // incisos do art. 7º
      assert.deepEqual(
        registry.tratamentos.map((item) => [item.chave, item.basesLegais, item.confirmadoPor]),
        [
          ['collaborators', [], null],
          ['access', [], null],
          ['audit', [], null],
          ['salary', [], null],
          ['initial-load', [], null],
          ['access-events', [], null], // Onda 3 / O3-3 (AK-6): só para a leitura real do P2P
          ['time-punches', [], null], // NSI-12 (P-151): só para a leitura real do RHiD
        ],
      );
      assert.equal(registry.prontoParaDadosReais, false);
      // 1.1-F2 (AA-15): "Carga inicial por IA" não entra no registro geral; só na carga por IA (os 5)
      assert.equal(registry.falta.length, 4);
      assert.deepEqual([registry.cargaIaLiberada, registry.faltaCargaIa.length], [false, 5]);
      assert.equal((await get('/api/lgpd', 'diretoria')).status, 200);
      for (const key of ['rh', 'dp', 'gestor']) assert.equal((await get('/api/lgpd', key)).status, 403, key);
    },
    { writable: true, queue: true },
  );
});

test('B7-TC-002 base legal: o ADMIN registra (vira pedido), não aprova o próprio; a DIRETORIA confirma; base fora do art. 7º recusada', async () => {
  await withCollaboratorServer(
    async (ctx) => {
      const { get, send } = ctx;
      assert.equal((await send('PUT', '/api/lgpd/tratamentos/collaborators', 'admin', { basesLegais: ['art99'], versao: 0 })).status, 400);
      assert.equal((await send('PUT', '/api/lgpd/tratamentos/collaborators', 'admin', { basesLegais: [], versao: 0 })).status, 400);
      assert.equal((await send('PUT', '/api/lgpd/tratamentos/collaborators', 'rh', { basesLegais: ['art7-II'], versao: 0 })).status, 403);
      const sent = await send('PUT', '/api/lgpd/tratamentos/collaborators', 'admin', { basesLegais: ['art7-V', 'art7-II'], versao: 0 });
      assert.equal(sent.status, 202);
      const { aprovacao } = await sent.json();
      assert.equal((await decide(ctx, 'admin', aprovacao)).status, 403); // D51
      const pending = await (await get('/api/lgpd', 'admin')).json();
      assert.deepEqual(pending.tratamentos[0].basesLegais, []); // nada muda antes da aprovação
      assert.equal((await decide(ctx, 'diretoria', aprovacao)).status, 200);
      const confirmed = (await (await get('/api/lgpd', 'admin')).json()).tratamentos[0];
      assert.deepEqual([confirmed.basesLegais, confirmed.confirmadoPor], [['art7-II', 'art7-V'], 'diretoria.ficticio']);
    },
    { writable: true, queue: true },
  );
});

test('B7-TC-003 dados reais só com o registro completo: a origem "Alterdata convertido por IA" é recusada com o que falta; completo, é aceita', async () => {
  await withCollaboratorServer(
    async (ctx) => {
      // 1.1-A1 (Q-T1): quem envia a carga é o RH.
      const send = () => ctx.upload(PREVIEW, 'rh', VALID.bytes, { fileName: VALID.name, headers: { 'x-origem': 'alterdata-ia' } });
      const refused = await send();
      assert.equal(refused.status, 422);
      assert.match(
        (await refused.json()).error,
        /^Dados reais só com o registro LGPD completo\. Falta: base legal confirmada de "Cadastro do colaborador"/,
      );
      assert.equal((await ctx.upload(PREVIEW, 'rh', VALID.bytes, { fileName: VALID.name })).status, 200); // fictício segue
      for (const chave of ['collaborators', 'access', 'audit', 'salary', 'initial-load']) await confirmTreatment(ctx, chave);
      assert.equal((await (await ctx.get('/api/lgpd', 'admin')).json()).prontoParaDadosReais, true);
      assert.equal((await send()).status, 200);
      const badOrigin = await ctx.upload(PREVIEW, 'rh', VALID.bytes, {
        fileName: VALID.name,
        headers: { 'x-origem': 'planilha-qualquer' },
      });
      assert.equal(badOrigin.status, 400);
    },
    { writable: true, queue: true },
  );
});

test('B7-TC-004 trilha de acesso: ver o CPF sem máscara (lista, detalhe, exportação) fica registrado; quem vê mascarado não; só LGPD × ver consulta', async () => {
  await withCollaboratorServer(
    async ({ get }) => {
      const list = await (await get('/api/colaboradores?tamanho=5', 'dp')).json();
      await get(`/api/colaboradores/${list.itens[0].id}`, 'dp');
      await get('/api/colaboradores/exportar.csv', 'dp');
      await get('/api/colaboradores?tamanho=5', 'diretoria'); // DIRETORIA vê o CPF mascarado: não é acesso a dado restrito
      const accesses = await (await get('/api/lgpd/acessos?tamanho=25', 'diretoria')).json();
      assert.deepEqual(accesses.itens.map((item) => [item.quem, item.dado, item.tela]).sort(), [
        ['dp.ficticio', 'cpf', 'Detalhe do colaborador'],
        ['dp.ficticio', 'cpf', 'Exportação da lista de colaboradores'],
        ['dp.ficticio', 'cpf', 'Lista de colaboradores'],
      ]);
      const listed = accesses.itens.find((item) => item.tela === 'Lista de colaboradores');
      assert.equal(listed.quantidade, list.itens.length);
      assert.ok(!JSON.stringify(accesses).match(/\d{3}\.\d{3}\.\d{3}-\d{2}/)); // nunca o CPF visto
      const filtered = await (await get('/api/lgpd/acessos?filtro.tela=Detalhe', 'diretoria')).json();
      assert.equal(filtered.total, 1);
      assert.equal((await get('/api/lgpd/acessos.csv', 'diretoria')).status, 200);
      assert.equal((await get('/api/lgpd/acessos', 'rh')).status, 403);
    },
    { writable: true, queue: true },
  );
});

test('B7-TC-005 retenção: cargas de colaboradores guardadas para sempre (T-10); relatórios do eSocial apagados depois do prazo (P-133), fica o resumo; a nova retenção é confirmada pela fila', async () => {
  await withCollaboratorServer(
    async (ctx) => {
      const { executions, retentionJob, world, get, send } = ctx;
      const old = (id, status, layout = 'esocial-checagem') => ({
        id,
        layout,
        fileName: `${id}.xlsx`,
        origin: 'synthetic',
        fingerprint: 'f'.repeat(64),
        createdBy: 'u-dp',
        createdAt: new Date(Date.now() - 200 * 86_400_000).toISOString(), // além dos 180 dias
        status,
        rows: [{ line: 2, status: 'new', data: { name: 'Pessoa Fictícia' }, key: 'k', errors: [] }],
        totals: { lines: 1, toCreate: 1, unchanged: 0, invalid: 0, blankLines: 0 },
      });
      await executions.insert(old('antiga', 'previewed'));
      // T-10 (Tadeu, 19/10): cargas de colaboradores — prévia aprovada e rejeitada — nunca são apagadas.
      await executions.insert(old('carga-aprovada', 'committed', 'colaboradores-cadastro-minimo'));
      await executions.insert(old('carga-rejeitada', 'rejected', 'colaboradores-cadastro-minimo'));
      await executions.insert({
        ...old('em-conferencia', 'in-review', 'colaboradores-cadastro-minimo'),
        review: { sampleLines: [2], newLines: [2], checks: {}, full: false },
      });
      const result = await retentionJob.run();
      assert.deepEqual([result.days, result.purged], [180, 1]);
      const purged = await executions.get('antiga');
      assert.deepEqual([purged.rows, typeof purged.totals.purgedAt, purged.totals.lines], [[], 'string', 1]);
      assert.equal((await executions.get('em-conferencia')).rows.length, 1);
      for (const id of ['carga-aprovada', 'carga-rejeitada']) assert.equal((await executions.get(id)).rows.length, 1, id);
      const [entry] = await world.audit.list({ entityType: 'lgpd-retention' });
      assert.deepEqual([entry.operation, entry.after.purged, entry.after.days], ['purge', 1, 180]);
      assert.equal((await retentionJob.run()).purged, 0); // nada novo para apagar

      // Nova retenção: pedido do ADMIN, confirmado pela DIRETORIA; deixa de ser provisória.
      const sent = await send('PUT', '/api/lgpd/retencao', 'admin', { dias: 180, versao: 0 });
      assert.equal(sent.status, 202);
      assert.equal((await decide(ctx, 'diretoria', (await sent.json()).aprovacao)).status, 200);
      const registry = await (await get('/api/lgpd', 'admin')).json();
      assert.deepEqual(
        [registry.retencao.dias, registry.retencao.provisoria, registry.retencao.confirmadaPor],
        [180, false, 'diretoria.ficticio'],
      );
      assert.equal((await send('PUT', '/api/lgpd/retencao', 'admin', { dias: 0, versao: 1 })).status, 400);
    },
    { writable: true, queue: true },
  );
});

test('E-DR-TC-006 origens (1.1-E, AA-Q1/AA-Q2): a tela sabe se dado real é aceito; "Planilha do RH" é dado real — recusada sem o registro, aceita com ele; a Planilha do DP continua fora', async () => {
  await withCollaboratorServer(
    async (ctx) => {
      const viaRh = () => ctx.upload(PREVIEW, 'rh', VALID.bytes, { fileName: VALID.name, headers: { 'x-origem': 'planilha-rh' } });
      const before = await (await ctx.get('/api/importacoes/origens', 'rh')).json();
      assert.equal(before.dadoRealAceito, false);
      assert.ok(before.falta.length > 0);
      assert.deepEqual(
        before.origens.map((item) => [item.valor, item.rotulo, item.dadoReal]),
        [
          ['ficticio', 'Dados sintéticos de teste', false],
          ['planilha-rh', 'Planilha do RH', true],
          ['alterdata-ia', 'Relatório do Alterdata convertido por IA', true],
        ],
      );
      const esocialBefore = await (await ctx.get('/api/esocial/origens', 'dp')).json();
      assert.equal(esocialBefore.dadoRealAceito, false);
      assert.equal((await viaRh()).status, 422);
      assert.equal((await ctx.get('/api/importacoes/origens', 'gestor')).status, 403); // só quem importa
      assert.equal((await ctx.get('/api/esocial/origens', 'gestor')).status, 403); // só quem checa o eSocial
      const dpSheet = await ctx.upload(PREVIEW, 'rh', VALID.bytes, { fileName: VALID.name, headers: { 'x-origem': 'planilha-dp' } });
      assert.equal(dpSheet.status, 400);

      for (const chave of ['collaborators', 'access', 'audit', 'salary', 'initial-load']) await confirmTreatment(ctx, chave);
      const after = await (await ctx.get('/api/importacoes/origens', 'rh')).json();
      assert.equal(after.dadoRealAceito, true);
      assert.equal('falta' in after, false);
      const esocialAfter = await (await ctx.get('/api/esocial/origens', 'dp')).json();
      assert.deepEqual(
        [esocialAfter.dadoRealAceito, esocialAfter.origens.filter((item) => item.dadoReal).map((item) => item.valor)],
        [true, ['portal']],
      );
      const accepted = await viaRh();
      assert.equal(accepted.status, 200);
      assert.equal((await accepted.json()).origem, 'Planilha do RH'); // rótulo curto, como nas telas e na trilha
    },
    { writable: true, queue: true },
  );
});

test('F2-TC-001 1.1-F2 (AA-15): com os 4 tratamentos gerais, Planilha do RH e eSocial aceitos; a carga por IA só com "Carga inicial por IA"', async () => {
  await withCollaboratorServer(
    async (ctx) => {
      const via = (origem) => ctx.upload(PREVIEW, 'rh', VALID.bytes, { fileName: VALID.name, headers: { 'x-origem': origem } });
      for (const chave of ['collaborators', 'access', 'audit', 'salary']) await confirmTreatment(ctx, chave);
      const registry = await (await ctx.get('/api/lgpd', 'admin')).json();
      assert.deepEqual(
        [registry.prontoParaDadosReais, registry.cargaIaLiberada, registry.faltaCargaIa],
        [true, false, ['base legal confirmada de "Carga inicial por IA"']],
      );
      const origins = await (await ctx.get('/api/importacoes/origens', 'rh')).json();
      assert.deepEqual(
        origins.origens.filter((item) => item.dadoReal).map((item) => [item.valor, item.aceita]),
        [
          ['planilha-rh', true],
          ['alterdata-ia', false],
        ],
      );
      assert.equal((await via('planilha-rh')).status, 200);
      const ai = await via('alterdata-ia');
      assert.equal(ai.status, 422);
      assert.equal(
        (await ai.json()).error,
        'A origem "Relatório do Alterdata convertido por IA" exige também: base legal confirmada de "Carga inicial por IA".',
      );
      assert.equal((await (await ctx.get('/api/esocial/origens', 'dp')).json()).dadoRealAceito, true);

      await confirmTreatment(ctx, 'initial-load');
      assert.equal((await (await ctx.get('/api/lgpd', 'admin')).json()).cargaIaLiberada, true);
      assert.equal((await via('alterdata-ia')).status, 200);
    },
    { writable: true, queue: true },
  );
});
