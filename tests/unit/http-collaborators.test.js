// F38 × F39 — API da lista de colaboradores sobre HTTP, com sessão real (login próprio) e o seed de F35 em memória.
// P-51 (provisória): ADMIN, RH e DP veem; GESTOR e DIRETORIA → 403. P-56 (provisória): só o DP exporta. Dados FICTÍCIOS.
// P-83 (assunção): DP e RH veem o CPF; ADMIN o vê mascarado e sem ordenar/filtrar por ele.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withCollaboratorServer as withServer } from '../helpers/collaborator-http.js';

const SEARCHED_TEXT = 'texto-de-busca-que-nao-pode-ir-ao-log';

test('F38-TC-040 sem sessão → 401 na lista e na exportação', async () => {
  await withServer(async ({ get }) => {
    assert.equal((await get('/api/colaboradores')).status, 401);
    assert.equal((await get('/api/colaboradores/exportar.csv')).status, 401);
  });
});

test('F38-TC-041 GESTOR só vê a equipe (sem centro de custo: lista vazia) e não exporta; DIRETORIA vê a lista sem exportar (P-85)', async () => {
  await withServer(async ({ get }) => {
    // 1.1-A1 (Q-T2): o GESTOR tem "Colaboradores da minha equipe × ver"; sem centro de custo no registro, nenhum dado.
    const response = await get('/api/colaboradores', 'gestor');
    assert.equal(response.status, 200);
    const team = await response.json();
    assert.deepEqual([team.total, team.itens, team.podeExportar], [0, [], false]);
    assert.equal((await get('/api/colaboradores/c1', 'gestor')).status, 404); // fora da equipe: "não encontrado"
    assert.equal((await get('/api/colaboradores/exportar.csv', 'gestor')).status, 403);
    const diretoria = await (await get('/api/colaboradores', 'diretoria')).json();
    assert.deepEqual([diretoria.total, diretoria.podeExportar], [3, false]);
    assert.equal((await get('/api/colaboradores/exportar.csv', 'diretoria')).status, 403);
  });
});

test('F38-TC-042 ADMIN, RH e DP → 200 no contrato pt-BR; podeExportar só para o DP', async () => {
  await withServer(async ({ get }) => {
    for (const key of ['admin', 'rh', 'dp']) {
      const response = await get('/api/colaboradores?tamanho=5&ordem=matricula&direcao=desc&filtro.situacao=ativo', key);
      assert.equal(response.status, 200, key);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const body = await response.json();
      assert.deepEqual(
        { pagina: body.pagina, tamanho: body.tamanho, total: body.total, ordem: body.ordem, podeExportar: body.podeExportar },
        { pagina: 1, tamanho: 5, total: 2, ordem: { coluna: 'matricula', direcao: 'desc' }, podeExportar: key !== 'admin' }, // T-13 (Tadeu, 19/10): RH e DP exportam
      );
      assert.deepEqual(
        body.itens.map((item) => item.id),
        ['c3', 'c1'],
      );
      assert.deepEqual(body.itens[0], {
        id: 'c3',
        nome: 'Pessoa Fictícia 003',
        matricula: 'T-003',
        empresa: 'FIC-01',
        cpf: key === 'admin' ? '***.000.003-**' : '000.000.003-53',
        admissao: '2024-03-01',
        funcao: 'Função',
        nivel: 'Sem nível', // W-6
        centrocusto: '01.002.002.004',
        departamento: 'Armazenagem',
        turno: '1º turno',
        regime: 'CLT',
        unidade: 'Unidade A',
        situacao: 'ativo',
      });
      assert.deepEqual(body.colunas[0], {
        chave: 'nome',
        rotulo: 'Nome',
        tipo: 'texto',
        classificavel: true,
        filtro: true,
        pesquisavel: true,
        principal: true,
      });
      const cpf = body.colunas.find((column) => column.chave === 'cpf');
      assert.deepEqual([cpf.classificavel, cpf.filtro, cpf.pesquisavel], [key !== 'admin', key !== 'admin', false], key);
      assert.deepEqual(body.colunas[12].opcoes, [
        // W-6: a coluna Nível entrou antes
        { valor: 'ativo', rotulo: 'Ativo' },
        { valor: 'afastado', rotulo: 'Afastado' },
        { valor: 'desligado', rotulo: 'Desligado' },
      ]);
    }
  });
});

test('F38-TC-043 parâmetro inválido → 400 com o campo; coluna inexistente e oculta respondem igual', async () => {
  await withServer(async ({ get }) => {
    const bad = await get('/api/colaboradores?tamanho=50', 'dp');
    assert.equal(bad.status, 400);
    assert.deepEqual(await bad.json(), {
      error: 'Tamanho de página inválido (use 5, 10 ou 25).',
      campo: 'tamanho',
      erros: [{ campo: 'tamanho', mensagem: 'Tamanho de página inválido (use 5, 10 ou 25).' }],
    });
    const unknown = await get('/api/colaboradores?ordem=salario', 'dp');
    assert.equal(unknown.status, 400);
    assert.deepEqual(await unknown.json(), {
      error: 'Coluna desconhecida.',
      campo: 'ordem',
      erros: [{ campo: 'ordem', mensagem: 'Coluna desconhecida.' }],
    });
    assert.equal((await get('/api/colaboradores?qualquer=1', 'dp')).status, 400);
  });
});

test('F38-TC-044 CSV: RH e DP (T-13); anexo UTF-8 com BOM, sem cache; log sem os valores digitados', async () => {
  await withServer(async ({ get, lines }) => {
    assert.equal((await get('/api/colaboradores/exportar.csv', 'rh')).status, 200);
    for (const key of ['admin', 'gestor', 'diretoria']) {
      assert.equal((await get('/api/colaboradores/exportar.csv', key)).status, 403, key);
    }

    const response = await get(`/api/colaboradores/exportar.csv?busca=${SEARCHED_TEXT}`, 'dp');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'text/csv; charset=utf-8');
    assert.match(response.headers.get('content-disposition'), /^attachment; filename="peopleflow-colaboradores-\d{4}-\d{2}-\d{2}\.csv"$/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]); // BOM
    const full = await get('/api/colaboradores/exportar.csv?filtro.situacao=ativo', 'dp');
    // text() do fetch remove o BOM ao decodificar (os bytes do BOM já foram conferidos acima).
    assert.equal(
      await full.text(),
      [
        'Nome;Matrícula;Empresa;CPF;Admissão;Função;Nível;Centro de custo;Departamento;Turno;Regime;Unidade;Situação', // W-6
        'Pessoa Fictícia 001;T-001;FIC-01;000.000.001-91;01/03/2024;Função;Sem nível;01.002.002.004;Armazenagem;1º turno;CLT;Unidade A;Ativo',
        'Pessoa Fictícia 003;T-003;FIC-01;000.000.003-53;01/03/2024;Função;Sem nível;01.002.002.004;Armazenagem;1º turno;CLT;Unidade A;Ativo',
        '',
      ].join('\r\n'),
    );

    const log = lines.join('\n');
    assert.ok(log.includes('Exportação CSV.'));
    assert.ok(!log.includes(SEARCHED_TEXT), 'a busca digitada não vai para o log');
    assert.equal((await get('/api/colaboradores/exportar.csv?pagina=1', 'dp')).status, 400);
  });
});

test('F38-TC-045 exportação acima de 10.000 linhas → 413 com mensagem clara, antes de gerar', async () => {
  const store = { countMatching: async () => 12_345, queryPage: async () => ({ total: 12_345, rows: [] }) };
  await withServer(
    async ({ get }) => {
      const response = await get('/api/colaboradores/exportar.csv', 'dp');
      assert.equal(response.status, 413);
      assert.deepEqual(await response.json(), {
        error: 'A exportação teria 12.345 linhas; o limite é 10.000. Use a busca ou os filtros para reduzir a lista.',
        total: 12_345,
        limite: 10_000,
      });
    },
    { store },
  );
});

test('F38-TC-046 método diferente de GET e caminho parecido não são a rota da lista', async () => {
  await withServer(async ({ get }) => {
    assert.equal((await get('/api/colaboradores/', 'dp')).status, 404);
    assert.equal((await get('/api/Colaboradores', 'dp')).status, 404);
  });
});
