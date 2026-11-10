// F40 fase A — prévia e relatório da importação sobre HTTP (sessão real, seed de F35, repositórios em memória).
// Só "Importador × criar" (seed: RH, 1.1-A1 Q-T1) envia; a gravação NÃO existe. Arquivos 100% FICTÍCIOS montados aqui; nenhum dado real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withCollaboratorServer } from './../helpers/collaborator-http.js';
import { fictitiousCpf, payrollFields } from '../helpers/collaborator-fixtures.js';

const PAYROLL_HEADER = 'cpf;código da empresa;nome;centro de custo;departamento;turno';
const HEADER = `${PAYROLL_HEADER};matrícula;admissão;função;vínculo;unidade;situação`;
// Colunas da folha (b2) de cada linha, pela matrícula: T-001…T-003 = os colaboradores c1…c3 do servidor de teste (mesmo
// CPF, empresa e nome); as demais ganham um CPF fictício próprio (mesma matrícula, sem diferenciar maiúsculas e espaços →
// mesmo CPF). Uma linha [texto, empresa] troca o código da empresa.
const cpfByRegistration = new Map();
function payrollOf(registration, companyCode = 'FIC-01') {
  const folded = registration.replaceAll('"', '').trim().toLowerCase();
  const seeded = /^t-00([1-3])$/.exec(folded);
  if (!cpfByRegistration.has(folded)) cpfByRegistration.set(folded, seeded ? Number(seeded[1]) : 100 + cpfByRegistration.size);
  const n = cpfByRegistration.get(folded);
  const fields = payrollFields(n, { name: seeded ? `Pessoa Fictícia 00${n}` : 'Pessoa Fictícia' });
  return [fields.cpf, companyCode, fields.name, fields.costCenter, fields.department, fields.shift].join(';');
}
const withPayroll = (line, companyCode) => `${payrollOf(line.split(';')[0], companyCode)};${line}`;
const file = (...lines) =>
  Buffer.from([HEADER, ...lines.map((line) => (Array.isArray(line) ? withPayroll(...line) : withPayroll(line)))].join('\r\n'), 'utf8');
const PREVIEW = '/api/importacoes/colaboradores/previa';
const csvLines = async (response) => {
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]); // BOM (o text() do fetch o removeria)
  return bytes.subarray(3).toString('utf8').split('\r\n');
};

test('F40-TC-040 permissões com os 5 perfis: só o RH envia (1.1-A1, Q-T1); os demais 403 ANTES de ler o corpo; sem sessão 401', async () => {
  await withCollaboratorServer(
    async ({ get, upload }) => {
      // 1.1-A1 (Q-T1): o RH importa a carga; o DP só aprova o lote (não envia).
      for (const key of ['admin', 'dp', 'gestor', 'diretoria']) {
        assert.equal((await upload(PREVIEW, key, Buffer.from('x'), { type: 'text/plain', fileName: null })).status, 403, key);
        assert.equal((await get('/api/importacoes/qualquer/relatorio', key)).status, 403, key);
        assert.equal((await get('/api/importacoes/qualquer/relatorio.csv', key)).status, 403, key);
        const me = await (await get('/api/usuarios/me', key)).json();
        assert.equal(me.permissions.includes('imports:create'), false, key); // sem o item de menu
      }

      const rh = await (await get('/api/usuarios/me', 'rh')).json();
      assert.ok(rh.permissions.includes('imports:create') && !rh.permissions.includes('imports:approve'));
      const dp = await (await get('/api/usuarios/me', 'dp')).json();
      assert.ok(dp.permissions.includes('imports:approve') && !dp.permissions.includes('imports:create'));
      assert.equal((await upload(PREVIEW, null, file('FIC-1;10/01/2026;Conferente;CLT;U;ativo'))).status, 401);
    },
    { writable: true },
  );
});

test('F40-TC-041 só "Importador × ver": vê o item de menu, mas prévia e relatório dão 403', async () => {
  await withCollaboratorServer(
    async ({ get, upload, world }) => {
      await world.store.addGrant({ profileId: world.profileIds.get('GESTOR'), module: 'imports', action: 'view' });
      const me = await (await get('/api/usuarios/me', 'gestor')).json();
      assert.ok(me.permissions.includes('imports:view') && !me.permissions.includes('imports:create'));
      assert.equal((await upload(PREVIEW, 'gestor', file('FIC-1;10/01/2026;Conferente;CLT;U;ativo'))).status, 403);
      assert.equal((await get('/api/importacoes/qualquer/relatorio', 'gestor')).status, 403);
    },
    { writable: true },
  );
});

test('F40-TC-042 prévia do RH (1.1-A1, Q-T1): totais, prévia, aviso de já cadastrado (P-65), outra grafia é erro; NADA gravado', async () => {
  await withCollaboratorServer(
    async ({ upload, store, get, lines }) => {
      const before = (await store.list()).length;
      const response = await upload(
        PREVIEW,
        'rh',
        file(
          'FIC-1;10/01/2026;Conferente;CLT;Unidade Fictícia;ativo',
          'T-001;01/03/2024;Função;CLT;Unidade A;ativo', // igual ao cadastrado (T-001 do servidor de teste)
          ['T-002;01/03/2024;Função;CLT;Unidade A;afastado', 'fic-01'], // chave de c2 com a empresa em minúsculas
          'FIC-2;31/02/2026;Conferente;CLT;U;ativo',
        ),
        { fileName: 'C:\\pasta\\carga-ficticia.csv' },
      );
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.arquivo, 'carga-ficticia.csv'); // sem caminho
      assert.deepEqual(body.totais, { linhas: 4, novas: 1, jaCadastradas: 1, comErro: 2, linhasEmBranco: 0, colunasIgnoradas: 0 });
      const cpf = payrollOf('FIC-1').split(';')[0];
      assert.deepEqual(body.previa[0], {
        linha: 2,
        situacaoNaImportacao: 'nova',
        cpf: `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**`, // sempre mascarado na amostra
        empresa: 'FIC-01',
        nome: 'Pessoa Fictícia',
        matricula: 'FIC-1',
        admissao: '2026-01-10',
        funcao: 'Conferente',
        nivel: null, // 1.1-C2: sem sufixo de nível na função
        vinculo: 'CLT',
        centroCusto: '01.02.02.04',
        departamento: 'Armazenagem',
        centroCustoPeloDePara: false, // 1.1-A10: veio da coluna, não do DE → PARA
        turno: '1º turno',
        unidade: 'Unidade Fictícia',
        prestadora: null, // 1.1-F2
        situacao: 'ativo',
        salario: null, // 1.1-A6: sem a coluna salário
      });
      assert.ok(!JSON.stringify(body).includes(cpf), 'CPF completo fora da resposta');
      assert.equal(body.gravacao.disponivel, false);
      // b4 (6.8 C3): com erro no arquivo, a carga não segue (tudo ou nada).
      assert.equal(
        body.gravacao.motivo,
        'O arquivo tem linhas com erro: corrija e envie de novo. Com erro, nada é gravado (tudo ou nada).',
      );
      assert.equal(body.situacao, 'previa');

      const report = await (await get(`/api/importacoes/${body.id}/relatorio`, 'rh')).json();
      assert.deepEqual(
        report.itens.map((item) => [item.linha, item.tipo, item.coluna, item.motivo]),
        [
          [3, 'aviso', null, 'Já cadastrado, igual: não será importado de novo.'],
          [4, 'erro', 'cpf', 'Chave (CPF + empresa) já cadastrada com outra grafia (maiúsculas/minúsculas).'],
          [5, 'erro', 'admissão', 'Data inválida (use dd/mm/aaaa).'],
        ],
      );
      assert.equal(report.colunas[0].tipo, 'numero');
      const errorsOnly = await (await get(`/api/importacoes/${body.id}/relatorio?filtro.tipo=erro&ordem=linha&direcao=desc`, 'rh')).json();
      assert.deepEqual(
        errorsOnly.itens.map((item) => item.linha),
        [5, 4],
      );

      assert.equal((await store.list()).length, before); // nada gravado
      const log = lines.map((line) => JSON.parse(line)).find((entry) => entry.message === 'Importação de colaboradores: prévia.');
      assert.equal(log.arquivo, 'carga-ficticia.csv');
      assert.ok(!JSON.stringify(lines).includes('FIC-1') && !JSON.stringify(lines).includes('Unidade Fictícia'), 'conteúdo fora do log');
      assert.ok(!JSON.stringify(lines).includes(cpf) && !JSON.stringify(lines).includes(fictitiousCpf(2)), 'CPF fora do log');
      // A gravação não existe nesta fase.
      assert.ok((await upload(`/api/importacoes/${body.id}/confirmar`, 'rh', Buffer.from('{}'))).status >= 400);
    },
    { writable: true },
  );
});

test('F40-TC-043 recusas do arquivo: tipo, tamanho, codificação, separador, vazio, só cabeçalho e nome ausente', async () => {
  await withCollaboratorServer(
    async ({ upload }) => {
      const expectRefusal = async (bytes, options, status, error) => {
        const response = await upload(PREVIEW, 'rh', bytes, options);
        assert.equal(response.status, status, error);
        const body = await response.json();
        if (error) assert.match(body.error, error);
      };
      const valid = file('FIC-1;10/01/2026;Conferente;CLT;U;ativo');
      await expectRefusal(valid, { type: 'application/json' }, 415, /Envie a planilha \(\.xlsx\) ou o arquivo CSV/);
      await expectRefusal(Buffer.alloc(1024 * 1024 + 1, 0x41), {}, 413, /passa de 1 MB/);
      await expectRefusal(
        Buffer.from(`${HEADER}\r\nFIC-1;10/01/2026;Função;CLT;U;ativo`, 'latin1'),
        {},
        400,
        /^Salve o arquivo como CSV UTF-8\.$/,
      );
      await expectRefusal(Buffer.from('matrícula,admissão,função,vínculo\nFIC-1,10/01/2026,X,CLT'), {}, 400, /ponto e vírgula \(;\)/);
      await expectRefusal(Buffer.alloc(0), {}, 400, /vazio/);
      await expectRefusal(file(), {}, 400, /não tem linhas de dados/);
      await expectRefusal(valid, { fileName: null }, 400, /nome do arquivo/);
      await expectRefusal(
        Buffer.from('matrícula;função\nFIC-1;X'),
        {},
        400,
        /Colunas obrigatórias ausentes: cpf, empresa \(código da empresa\), nome, admissão, departamento, turno\./, // 1.1-A10: centro de custo opcional
      );
      // Variações do nome da coluna (QA do b2): sem acento, com "_" ou espaço, sem "de/da/do", sem diferenciar maiúsculas.
      const variants = Buffer.from(
        [
          'CPF;codigo_empresa;Nome;CENTRO_CUSTO;Departamento;turno;Matricula;data_admissao;Funcao;VINCULO',
          '000.000.100-73;FIC-01;Pessoa Fictícia;FIC.01.001;Armazenagem;1º turno;FIC-V1;10/01/2026;Conferente;CLT',
        ].join('\n'),
      );
      const accepted = await upload(PREVIEW, 'rh', variants);
      assert.equal(accepted.status, 200);
      assert.deepEqual((await accepted.json()).totais.novas, 1);
      // Com BOM e "application/octet-stream" (o que alguns navegadores mandam para .csv): aceito.
      const withBom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), valid]);
      assert.equal((await upload(PREVIEW, 'rh', withBom, { type: 'application/octet-stream' })).status, 200);
    },
    { writable: true },
  );
});

test('F40-TC-044 fora de development/test (sem as políticas de teste): 503 para o RH (1.1-A1, Q-T1); 403 para quem não importa', async () => {
  await withCollaboratorServer(async ({ upload, get }) => {
    const response = await upload(PREVIEW, 'rh', file('FIC-1;10/01/2026;Conferente;CLT;U;ativo'));
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /registro LGPD da carga ainda não existe \(P-25\/P-26\)/);
    assert.equal((await get('/api/importacoes/x/relatorio', 'rh')).status, 503);
    assert.equal((await upload(PREVIEW, 'gestor', file('FIC-1;10/01/2026;Conferente;CLT;U;ativo'))).status, 403);
  });
});

test('F40-TC-045 CSV do relatório: BOM, ";", CRLF, filtro respeitado; nome de coluna do arquivo com fórmula neutralizado', async () => {
  await withCollaboratorServer(
    async ({ upload, get }) => {
      const content = Buffer.from(
        [
          `${PAYROLL_HEADER};matrícula;admissão;função;vínculo;=1+1;@SOMA`,
          withPayroll('FIC-1;10/01/2026;Conferente;CLT;a;b'),
          withPayroll('FIC-2;;Conferente;CLT;a;b'),
        ].join('\r\n'),
      );
      const { id } = await (await upload(PREVIEW, 'rh', content)).json();
      const response = await get(`/api/importacoes/${id}/relatorio.csv`, 'rh');
      assert.equal(response.status, 200);
      assert.match(
        response.headers.get('content-disposition'),
        /^attachment; filename="peopleflow-importacao-relatorio-\d{4}-\d{2}-\d{2}\.csv"$/,
      );
      assert.deepEqual(await csvLines(response), [
        'Linha;Tipo;Coluna;Motivo',
        "1;Aviso;'=1+1;Coluna fora do cadastro: foi ignorada.",
        "1;Aviso;'@SOMA;Coluna fora do cadastro: foi ignorada.",
        '3;Erro;admissão;Campo obrigatório vazio.',
        '',
      ]);
      const onlyErrors = await get(`/api/importacoes/${id}/relatorio.csv?filtro.tipo=erro`, 'rh');
      assert.deepEqual((await csvLines(onlyErrors)).slice(1), ['3;Erro;admissão;Campo obrigatório vazio.', '']);
      assert.equal((await get(`/api/importacoes/${id}/relatorio.csv?pagina=1`, 'rh')).status, 400);
    },
    { writable: true },
  );
});

test('F40-TC-046 resumo da prévia por endereço (GET /api/importacoes/:id): o mesmo da prévia; outra pessoa → 404', async () => {
  await withCollaboratorServer(
    async ({ upload, get, world }) => {
      const sent = await (await upload(PREVIEW, 'rh', file('FIC-1;10/01/2026;Conferente;CLT;U;ativo'))).json();
      const again = await (await get(`/api/importacoes/${sent.id}`, 'rh')).json();
      assert.deepEqual(again, sent);
      await world.store.addGrant({ profileId: world.profileIds.get('DP'), module: 'imports', action: 'create' });
      assert.equal((await get(`/api/importacoes/${sent.id}`, 'dp')).status, 404); // tem a permissão, mas não gerou a prévia
      assert.equal((await get(`/api/importacoes/${sent.id}/relatorio`, 'dp')).status, 404);
    },
    { writable: true },
  );
});

test('F40-TC-047 mensagens de repetição no arquivo (QA de 13/10/2026; b2): chave CPF + empresa, "com outra grafia", coluna "cpf"', async () => {
  await withCollaboratorServer(
    async ({ upload, get }) => {
      const sent = await (
        await upload(
          PREVIEW,
          'rh',
          file(
            'FIC-R001;10/01/2024;Conferente;CLT;U;ativo',
            ['FIC-R001;10/01/2024;Conferente;CLT;U;ativo', 'fic-01'], // mesma chave, empresa em minúsculas
            'FIC-R002;11/01/2024;Porteiro;CLT;U;ativo',
            '"  FIC-R002  ";11/01/2024;Porteiro;CLT;U;ativo',
            'FIC-R003;12/01/2024;Porteiro;CLT;U;ativo',
            'FIC-R003;13/01/2024;Porteiro;CLT;U;ativo',
            'FIC-R004;14/01/2024;Porteiro;CLT;U;ativo',
            'FIC-R004;14/01/2024;Porteiro;CLT;U;ativo',
          ),
        )
      ).json();
      const report = await (await get(`/api/importacoes/${sent.id}/relatorio?tamanho=25`, 'rh')).json();
      assert.deepEqual(
        report.itens.map((item) => [item.linha, item.coluna, item.motivo]),
        [
          [2, 'cpf', 'Chave (CPF + empresa) repetida em outra linha do arquivo com outra grafia (linhas 2, 3).'],
          [3, 'cpf', 'Chave (CPF + empresa) repetida em outra linha do arquivo com outra grafia (linhas 2, 3).'],
          [4, 'cpf', 'Chave (CPF + empresa) repetida em outra linha do arquivo (linhas 4, 5).'], // mesma chave, matrícula com espaços
          [5, 'cpf', 'Chave (CPF + empresa) repetida em outra linha do arquivo (linhas 4, 5).'],
          [6, 'cpf', 'Chave (CPF + empresa) repetida em outra linha do arquivo (linhas 6, 7).'], // mesma chave, outra admissão
          [7, 'cpf', 'Chave (CPF + empresa) repetida em outra linha do arquivo (linhas 6, 7).'],
          [8, null, 'Linha repetida: idêntica a outra linha do arquivo. (linhas 8, 9)'],
          [9, null, 'Linha repetida: idêntica a outra linha do arquivo. (linhas 8, 9)'],
        ],
      );

      // Coluna obrigatória faltando: a lista aparece UMA vez na mensagem.
      const missing = await (await upload(PREVIEW, 'rh', Buffer.from('matrícula;admissão;unidade\nFIC-1;10/01/2024;U'))).json();
      assert.equal(
        missing.error,
        'Colunas obrigatórias ausentes: cpf, empresa (código da empresa), nome, função, departamento, turno.', // 1.1-A10
      );
    },
    { writable: true },
  );
});

test('F40-TC-048 já cadastrado com dados diferentes: o erro aponta a coluna "cpf", como a chave repetida (QA do b2)', async () => {
  await withCollaboratorServer(
    async ({ upload, get }) => {
      // T-003 = c3 do servidor de teste (mesma chave CPF + empresa), com outra função (e, desde a 1.1-ajustes-rh, outro turno).
      const sent = await (await upload(PREVIEW, 'rh', file('T-003;01/03/2024;Outra função;CLT;Unidade A;ativo'))).json();
      const report = await (await get(`/api/importacoes/${sent.id}/relatorio`, 'rh')).json();
      assert.deepEqual(
        report.itens.map((item) => [item.linha, item.tipo, item.coluna, item.motivo]),
        [[2, 'erro', 'cpf', 'Já existe cadastro com a mesma chave e dados diferentes em: Função, Turno.']], // 1.1-S1 (N-3): diz quais campos, nunca os valores
      );
    },
    { writable: true },
  );
});

test('C-TC-020 QA da C (P-128): centro de custo fora da cópia é AVISO na linha da carga, não erro; a linha continua nova', async () => {
  await withCollaboratorServer(
    async ({ upload, get }) => {
      const outside = withPayroll('FIC-9;10/01/2026;Conferente;CLT;U;ativo').split(';');
      outside[3] = 'CC.FORA.DA.COPIA';
      const response = await upload(PREVIEW, 'rh', Buffer.from([HEADER, outside.join(';')].join('\r\n'), 'utf8'));
      const body = await response.json();
      assert.deepEqual([body.totais.novas, body.totais.comErro], [1, 0]);
      const report = await (await get(`/api/importacoes/${body.id}/relatorio`, 'rh')).json();
      assert.deepEqual(
        report.itens.map((item) => [item.linha, item.tipo, item.coluna, item.motivo]),
        [[2, 'aviso', 'centro de custo', 'Centro de custo fora da cópia dos centros de custo: confira (não impede a carga; P-128).']],
      );
    },
    { writable: true },
  );
});

test('F2-TC-003 1.1-F2 (AA-15): coluna "prestadora" na carga — Terceiro aceito (aparece na prévia); CLT com prestadora é erro na linha', async () => {
  await withCollaboratorServer(
    async ({ upload, get }) => {
      const header = `${HEADER};prestadora`;
      const line = (registration, regime, provider) =>
        `${withPayroll(`${registration};2025-01-02;Conferente;${regime};Unidade Norte;ativo`)};${provider}`;
      const bytes = Buffer.from(
        [
          header,
          line('F2-001', 'Terceiro', 'Prestadora Fictícia'),
          line('F2-002', 'CLT', 'Prestadora Fictícia'),
          line('F2-003', 'PJ', ''),
        ].join('\r\n'),
        'utf8',
      );
      const response = await upload(PREVIEW, 'rh', bytes, { fileName: 'prestadora.csv' });
      const body = await response.json();
      assert.equal(response.status, 200, JSON.stringify(body));
      assert.deepEqual([body.totais.novas, body.totais.comErro], [2, 1]);
      assert.deepEqual(
        body.previa.map((row) => [row.matricula, row.prestadora]),
        [
          ['F2-001', 'Prestadora Fictícia'],
          ['F2-003', null],
        ],
      );
      const report = await (await get(`/api/importacoes/${body.id}/relatorio?filtro.tipo=erro`, 'rh')).json();
      assert.deepEqual(
        report.itens.map((item) => [item.coluna, item.motivo]),
        [['prestadora', 'Prestadora só para PJ e Terceiro.']],
      );
    },
    { writable: true },
  );
});
