// F40 fase A — os arquivos FICTÍCIOS de npm run import:exemplos produzem, pela API, exatamente o resultado descrito no
// roteiro de teste. E a varredura de segredos lê a pasta gerada (que está no .gitignore).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { importSamples } from '../../scripts/lib/import-samples.js';
import { fictitiousCollaborators } from '../../scripts/lib/fictitious-collaborators.js';
import { filesInScannedDirs, IGNORED_DIRS_SCANNED } from '../../scripts/secret-scan.js';
import { isValidCpf } from '../../src/server/core/shared/values.js';
import { withCollaboratorServer } from './../helpers/collaborator-http.js';

const PREVIEW = '/api/importacoes/colaboradores/previa';
const byName = Object.fromEntries(importSamples().map((sample) => [sample.name, sample]));

test('F40-TC-050 exemplos: só matrículas fictícias; CPF só no cenário de erro e com dígito inválido', () => {
  for (const sample of importSamples()) {
    const text = sample.bytes.toString('utf8');
    const header = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).split(/\r\n/)[0];
    if (sample.name === '02-erros-por-linha.csv') {
      const cpfs = text.match(/\d{3}\.\d{3}\.\d{3}-\d{2}/g);
      assert.ok(cpfs.length > 0 && cpfs.every((cpf) => !isValidCpf(cpf)), 'CPF de exemplo sempre com dígito inválido');
    } else {
      assert.ok(!/(^|;)cpf(;|$)/.test(header), `${sample.name} sem coluna CPF`);
    }
  }
});

test('F40-TC-051 cada exemplo, enviado pela API, dá o resultado do roteiro (nada é gravado)', async () => {
  await withCollaboratorServer(
    async ({ upload, get, store }) => {
      // Os colaboradores do seed fictício de desenvolvimento usados no cenário "contra o banco".
      for (const { input } of fictitiousCollaborators(4).slice(1)) {
        await store.insert({ id: `seed-${input.registration}`, ...input, version: 1 }, input.registration);
      }

      const before = (await store.list()).length;
      const send = (name) => upload(PREVIEW, 'dp', byName[name].bytes, { fileName: name });
      const report = async (id) => (await (await get(`/api/importacoes/${id}/relatorio?tamanho=25`, 'dp')).json()).itens;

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
        ],
      );
      assert.equal(errors.totais.novas, 1);

      const repeated = await (await send('03-matriculas-repetidas.csv')).json();
      assert.deepEqual(repeated.totais, { linhas: 10, novas: 1, jaCadastradas: 2, comErro: 7, linhasEmBranco: 0, colunasIgnoradas: 0 });
      const repeatedItems = await report(repeated.id);
      assert.deepEqual(
        repeatedItems.filter((item) => item.tipo === 'aviso').map((item) => item.linha),
        [9, 10],
      );
      assert.equal(
        repeatedItems.find((item) => item.linha === 11).motivo,
        'Matrícula já cadastrada com outra grafia (maiúsculas/minúsculas).',
      );

      for (const [name, status, message] of [
        ['04-coluna-obrigatoria-faltando.csv', 400, /Colunas obrigatórias ausentes: vínculo/],
        ['05-separador-virgula.csv', 400, /ponto e vírgula \(;\)/],
        ['06-codificacao-windows-1252.csv', 400, /^Salve o arquivo como CSV UTF-8\.$/],
        ['07-so-cabecalho.csv', 400, /não tem linhas de dados/],
        ['09-acima-de-10000-linhas.csv', 400, /10\.001 linhas de dados; o limite é 10\.000/],
        ['10-acima-de-1-mb.csv', 413, /passa de 1 MB/],
      ]) {
        const response = await send(name);
        assert.equal(response.status, status, name);
        assert.match((await response.json()).error, message, name);
      }

      const quoted = await (await send('08-aspas-quebras-e-colunas-extras.csv')).json();
      assert.deepEqual(quoted.colunasIgnoradas, ['nome', '=1+1']);
      assert.equal(quoted.previa[0].funcao, 'Conferente; turno A');
      assert.equal(quoted.previa[1].funcao, 'Líder "B"');
      assert.equal(quoted.previa[1].unidade, 'Unidade Fictícia Bloco 2'); // quebra dentro de aspas normalizada pelo cadastro
      assert.deepEqual(
        (await report(quoted.id)).map((item) => [item.linha, item.tipo, item.coluna]),
        [
          [1, 'aviso', 'nome'],
          [1, 'aviso', '=1+1'],
          [4, 'erro', 'admissão'], // a 3ª linha de dados continua sendo a linha 4, apesar da quebra dentro de aspas
        ],
      );

      assert.equal((await store.list()).length, before);
    },
    { writable: true },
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
