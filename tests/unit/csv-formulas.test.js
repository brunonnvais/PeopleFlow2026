// F-07 × OWASP (cuidado 3 do plano do F40): célula de TEXTO que começa com =, +, -, @, tab ou CR sai com ' na frente,
// em TODO CSV exportado — colaboradores (F38), perfis (F35) e relatório da importação (F40, http-imports.test.js).
// Matrícula, função, unidade e nome de perfil são digitados por pessoas. Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvRow } from '../../src/server/core/grid/csv.js';
import { withCollaboratorServer } from './../helpers/collaborator-http.js';
import { payrollApiFields } from '../helpers/collaborator-fixtures.js';

const text = (key) => ({ key, label: key, type: 'text' });

test('CSV-TC-001 célula de texto com fórmula recebe apóstrofo; número e data saem como estão', () => {
  const columns = [text('a'), text('b'), text('c'), text('d'), text('e'), text('f'), { key: 'n', label: 'n', type: 'number' }];
  assert.equal(
    csvRow({ a: '=1+1', b: '@SOMA', c: '+5', d: '-3', e: '\tTAB', f: 'normal', n: -5 }, columns),
    "'=1+1;'@SOMA;'+5;'-3;'\tTAB;normal;-5\r\n",
  );
  assert.equal(csvRow({ a: '\rCR' }, [text('a')]), `"'\rCR"\r\n`);
});

test('CSV-TC-002 colaboradores (F38): função "=1+1" e unidade "@SOMA" saem neutralizadas no CSV do DP', async () => {
  await withCollaboratorServer(
    async ({ send, get }) => {
      const created = await send('POST', '/api/colaboradores', 'rh', {
        // 1.1-A1 (T-11): o RH cadastra
        ...payrollApiFields(200),
        matricula: 'FIC-FORMULA',
        admissao: '2025-02-03',
        funcao: '=1+1',
        vinculo: 'CLT',
        unidade: '@SOMA',
        situacao: 'ativo',
      });
      assert.equal(created.status, 201);
      const response = await get('/api/colaboradores/exportar.csv?busca=FIC-FORMULA', 'dp');
      const content = Buffer.from(await response.arrayBuffer())
        .subarray(3)
        .toString('utf8');
      assert.match(content, /;'=1\+1;/);
      assert.match(content, /;'@SOMA;/);
      assert.ok(!/;=1\+1;/.test(content) && !/;@SOMA;/.test(content));
    },
    { writable: true },
  );
});

test('CSV-TC-003 perfis (F35): nome "=1+1" e "@SOMA" saem neutralizados no CSV do ADMIN', async () => {
  await withCollaboratorServer(async ({ send, get }) => {
    assert.equal((await send('POST', '/api/grupos', 'admin', { codigo: 'FORMULA_A', nome: '=1+1' })).status, 201);
    assert.equal((await send('POST', '/api/grupos', 'admin', { codigo: 'FORMULA_B', nome: '@SOMA' })).status, 201);
    const response = await get('/api/grupos/exportar.csv?busca=FORMULA', 'admin');
    const lines = Buffer.from(await response.arrayBuffer())
      .subarray(3)
      .toString('utf8')
      .split('\r\n');
    assert.deepEqual(lines, [
      'Código;Nome;Situação;Tipo',
      "FORMULA_A;'=1+1;Ativo;Criado na aplicação",
      "FORMULA_B;'@SOMA;Ativo;Criado na aplicação",
      '',
    ]);
  });
});

test('CSV-TC-004 revisão do Thiago (18/11, item 3.11): coluna em lista (ex.: "Regime", etiquetas do RH) também neutraliza o rótulo da opção', () => {
  const regime = {
    key: 'regime',
    label: 'Regime',
    type: 'list',
    options: [
      { value: 'CLT', label: 'CLT' },
      { value: 'X', label: '=HYPERLINK("http://exemplo.invalido")' },
      { value: 'Y', label: '@SOMA' },
    ],
  };
  assert.equal(csvRow({ regime: 'CLT' }, [regime]), 'CLT\r\n');
  assert.equal(csvRow({ regime: 'X' }, [regime]), `"'=HYPERLINK(""http://exemplo.invalido"")"\r\n`);
  assert.equal(csvRow({ regime: 'Y' }, [regime]), "'@SOMA\r\n");
  assert.equal(csvRow({ regime: 'sem opção' }, [regime]), '\r\n');
});
