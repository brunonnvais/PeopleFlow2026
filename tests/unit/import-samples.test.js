// F40 fase A — os arquivos FICTÍCIOS de npm run import:exemplos produzem, pela API, exatamente o resultado descrito no
// roteiro de teste. E a varredura de segredos lê a pasta gerada (que está no .gitignore).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { importSamples, importSamplesReadme } from '../../scripts/lib/import-samples.js';
import { COLLABORATOR_LAYOUT } from '../../src/server/core/import/collaborator-import.js';
import { fictitiousCollaborators } from '../../scripts/lib/fictitious-collaborators.js';
import { collaboratorKey } from '../../src/server/core/collaborators/collaborator.js';
import { createMemoryCollaboratorStore } from '../../src/server/adapters/memory/memory-collaborator-store.js';
import { filesInScannedDirs, IGNORED_DIRS_SCANNED } from '../../scripts/secret-scan.js';
import { isValidCpf } from '../../src/server/core/shared/values.js';
import { parseXlsx } from '../../src/server/adapters/xlsx/xlsx-table-reader.js';
import { withCollaboratorServer } from './../helpers/collaborator-http.js';

const PREVIEW = '/api/importacoes/colaboradores/previa';

/** CPFs de uma planilha de exemplo, como texto (CPF numérico volta a 11 dígitos, como faz o importador). */
function parseXlsxSafely(bytes) {
  try {
    return parseXlsx(bytes)
      .records.map((record) => {
        const [cpf] = record.values;
        return record.meta?.[0]?.number !== undefined ? cpf.padStart(11, '0') : cpf;
      })
      .join('\n');
  } catch {
    return ''; // o .xls antigo é recusado pelo leitor (tem uma linha com CPF fictício)
  }
}
const byName = Object.fromEntries(importSamples().map((sample) => [sample.name, sample]));

test('F40-TC-050 exemplos: CPF válido só na faixa fictícia 000.0xx (fictitiousCpf); fora dela, só com dígito inválido', () => {
  let invalid = 0;
  for (const sample of importSamples()) {
    // Planilhas: o CPF é lido da própria planilha (o arquivo é compactado); CSV: o texto.
    const text = /\.xlsx?$/.test(sample.name) ? parseXlsxSafely(sample.bytes) : sample.bytes.toString('latin1'); // só dígitos e pontuação interessam aqui
    const cpfs = text.match(/(?<![\d.])\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?![\d.])/g) ?? [];
    for (const cpf of cpfs) {
      if (isValidCpf(cpf)) {
        assert.ok(cpf.replace(/\D/g, '').startsWith('0000'), `${sample.name}: CPF válido fora da faixa fictícia`);
      } else {
        invalid += 1;
      }
    }
  }

  assert.equal(invalid, 1); // o CPF com dígito errado do cenário 02
});

test('F40-TC-051 cada exemplo, enviado pela API, dá o resultado do roteiro (nada é gravado)', async () => {
  // Repositório só com os colaboradores do seed fictício de desenvolvimento usados no cenário "contra o banco".
  const seeded = createMemoryCollaboratorStore();
  for (const { input } of fictitiousCollaborators(4).slice(1)) {
    await seeded.insert({ id: `seed-${input.registration}`, ...input, version: 1 }, collaboratorKey(input));
  }

  await withCollaboratorServer(
    async ({ upload, get, store }) => {
      const before = (await store.list()).length;
      // 1.1-A1 (Q-T1): o RH importa a carga.
      const send = (name) => upload(PREVIEW, 'rh', byName[name].bytes, { fileName: name });
      const report = async (id) => (await (await get(`/api/importacoes/${id}/relatorio?tamanho=25`, 'rh')).json()).itens;

      const valid = await (await send('01-valido-50-linhas.csv')).json();
      assert.deepEqual(valid.totais, { linhas: 50, novas: 50, jaCadastradas: 0, comErro: 0, linhasEmBranco: 0, colunasIgnoradas: 0 });
      assert.equal(valid.previa.length, 20);

      const errors = await (await send('02-erros-por-linha.csv')).json();
      assert.deepEqual(
        (await report(errors.id)).map((item) => [item.linha, item.coluna, item.tipo]),
        [
          [3, 'admissão', 'erro'],
          [4, 'admissão', 'erro'],
          [5, 'admissão', 'erro'],
          [6, 'função', 'erro'],
          [7, 'cpf', 'erro'],
          [8, null, 'erro'],
          [9, 'situação', 'erro'],
          [10, 'cpf', 'erro'],
          [11, 'empresa', 'erro'],
        ],
      );
      assert.equal(errors.totais.novas, 1);

      const repeated = await (await send('03-chaves-repetidas.csv')).json();
      assert.deepEqual(repeated.totais, { linhas: 11, novas: 2, jaCadastradas: 2, comErro: 7, linhasEmBranco: 0, colunasIgnoradas: 0 });
      const repeatedItems = await report(repeated.id);
      const reasonOf = (line) => repeatedItems.find((item) => item.linha === line).motivo;
      assert.deepEqual(
        repeatedItems.filter((item) => item.tipo === 'aviso').map((item) => item.linha),
        [10, 11],
      );
      assert.equal(reasonOf(2), 'Chave (CPF + empresa) repetida em outra linha do arquivo com outra grafia (linhas 2, 3).');
      assert.equal(reasonOf(4), 'Chave (CPF + empresa) repetida em outra linha do arquivo (linhas 4, 5).');
      assert.match(reasonOf(6), /linhas 6, 7/);
      assert.equal(reasonOf(12), 'Chave (CPF + empresa) já cadastrada com outra grafia (maiúsculas/minúsculas).');

      for (const [name, status, message] of [
        ['04-coluna-obrigatoria-faltando.csv', 400, /Colunas obrigatórias ausentes: turno/],
        ['05-separador-virgula.csv', 400, /ponto e vírgula \(;\)/],
        ['06-codificacao-windows-1252.csv', 400, /^Salve o arquivo como CSV UTF-8\.$/],
        ['07-so-cabecalho.csv', 400, /não tem linhas de dados/],
        ['09-acima-de-10000-linhas.csv', 400, /10\.001 linhas de dados; o limite é 10\.000/],
        ['10-acima-de-1-mb.csv', 413, /passa de 1 MB/],
        ['14-excel-antigo.xls', 400, /^Formato \.xls não aceito\. Abra no Excel e salve como \.xlsx\.$/],
      ]) {
        const response = await send(name);
        assert.equal(response.status, status, name);
        assert.match((await response.json()).error, message, name);
      }

      const quoted = await (await send('08-aspas-quebras-e-colunas-extras.csv')).json();
      assert.deepEqual(quoted.colunasIgnoradas, ['observação', '=1+1']);
      assert.equal(quoted.previa[0].funcao, 'Conferente; turno A');
      assert.equal(quoted.previa[1].funcao, 'Líder "B"');
      assert.equal(quoted.previa[1].unidade, 'Unidade Fictícia Bloco 2'); // quebra dentro de aspas normalizada pelo cadastro
      assert.deepEqual(
        (await report(quoted.id)).map((item) => [item.linha, item.tipo, item.coluna]),
        [
          [1, 'aviso', 'observação'],
          [1, 'aviso', '=1+1'],
          [4, 'erro', 'admissão'], // a 3ª linha de dados continua sendo a linha 4, apesar da quebra dentro de aspas
        ],
      );

      // b3: planilhas com as mesmas regras do CSV.
      const excel = await (await send('11-excel-valido-50-linhas.xlsx')).json();
      assert.deepEqual(excel.totais, { linhas: 50, novas: 50, jaCadastradas: 0, comErro: 0, linhasEmBranco: 0, colunasIgnoradas: 0 });
      assert.equal(excel.gravacao.disponivel, true);
      assert.equal(excel.previa[0].nome, 'Pessoa Fictícia 0001'); // fórmula pelo valor salvo
      const problems = await (await send('12-excel-mesclada-formula-e-erro.xlsx')).json();
      assert.deepEqual(
        (await report(problems.id)).map((item) => [item.linha, item.coluna, item.motivo.split(':')[0]]),
        [
          [3, 'empresa', 'Célula mesclada'],
          [4, 'empresa', 'Célula mesclada'],
          [5, 'função', 'Fórmula sem valor calculado — abra no Excel, salve e envie de novo.'],
          [6, 'centro de custo', 'Célula com erro do Excel (ex.'],
        ],
      );
      assert.equal(problems.gravacao.disponivel, false);
      const oneWrong = await (await send('13-excel-uma-linha-errada.xlsx')).json();
      assert.deepEqual([oneWrong.totais.comErro, oneWrong.gravacao.disponivel], [1, false]);
      assert.deepEqual(
        (await report(oneWrong.id)).map((item) => [item.linha, item.coluna]),
        [[20, 'admissão']],
      );

      assert.equal((await store.list()).length, before);
    },
    { writable: true, store: seeded },
  );
});

test('F40-TC-052 a varredura de segredos lê exemplos-importacao/ (pasta no .gitignore)', () => {
  assert.deepEqual(IGNORED_DIRS_SCANNED, ['exemplos-importacao', 'exemplos-esocial']);
  const root = mkdtempSync(join(tmpdir(), 'pf-scan-'));
  try {
    mkdirSync(join(root, 'sub'));
    writeFileSync(join(root, 'a.csv'), 'x');
    writeFileSync(join(root, 'sub', 'b.txt'), 'y');
    const files = filesInScannedDirs([root]).map((file) => file.slice(root.replaceAll('\\', '/').length));
    assert.deepEqual(files.sort(), ['/a.csv', '/sub/b.txt']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('F40-TC-053 LEIA-ME dos exemplos lista todas as colunas com os nomes aceitos (vindos do leiaute)', () => {
  const readme = importSamplesReadme().join('\n');
  for (const column of COLLABORATOR_LAYOUT.columns) {
    for (const name of [column.header, ...(column.aliases ?? [])]) assert.ok(readme.includes(`"${name}"`), name);
  }

  assert.ok(readme.includes('- empresa (código da empresa): "empresa", "código da empresa"'));
  assert.ok(readme.includes('- unidade (opcional)'));
  assert.ok(readme.includes('"codigo_empresa"'));
});
