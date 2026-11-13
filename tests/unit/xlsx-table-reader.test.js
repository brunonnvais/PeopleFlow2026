// b3 — Leitor de planilha .xlsx (P-99): só a 1ª aba, fórmula pelo valor salvo, mesclagem e erro de fórmula viram
// problema da célula, datas como número do Excel (1900/1904), proteções do zip. Planilhas FICTÍCIAS geradas no teste.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectXlsxZip, parseXlsx, XLSX_LIMITS } from '../../src/server/adapters/xlsx/xlsx-table-reader.js';
import { buildXlsx, dateCell, formula, withSheetXml } from '../helpers/xlsx-fixtures.js';

test('B3-TC-001 cabeçalho na linha 1; valores como texto; fórmula pelo valor salvo; linhas em branco contam; só a 1ª aba', () => {
  const bytes = buildXlsx(
    [
      ['matrícula', 'nome', 'admissão'],
      ['T-1', formula('CONCATENATE("Pessoa ","Um")', 'Pessoa Um'), '01/04/2024'],
      [],
      [123, 'Pessoa Dois', dateCell(45383)],
    ],
    { extraSheets: { Outra: [['ignorada'], ['x']] } },
  );
  const table = parseXlsx(bytes);
  assert.deepEqual(table.header, ['matrícula', 'nome', 'admissão']);
  assert.deepEqual(table.blankLines, [3]);
  assert.deepEqual(
    table.records.map((record) => [record.line, record.values]),
    [
      [2, ['T-1', 'Pessoa Um', '01/04/2024']],
      [4, ['123', 'Pessoa Dois', '01/04/2024']],
    ],
  );
  assert.deepEqual(table.records[1].meta[0], { number: 123, dateText: '02/05/1900' }); // número: o núcleo decide pela coluna
});

test('ZEROS-TC-004 1.2.2 (P-62): número com formato próprio traz o texto que a célula mostra (00001); no formato Geral, não', () => {
  const table = parseXlsx(
    buildXlsx([
      ['empresa', 'matrícula'],
      [
        { t: 'n', v: 1, z: '00000' },
        { t: 'n', v: 123 },
      ],
    ]),
  );
  assert.deepEqual(table.records[0].values, ['1', '123']);
  assert.equal(table.records[0].meta[0].formattedText, '00001');
  assert.equal(table.records[0].meta[1].formattedText, undefined);
});

test('B3-TC-002 número do Excel vira a data equivalente (1900, inclusive depois do 29/02/1900 inexistente; e 1904)', () => {
  const plain = parseXlsx(buildXlsx([['admissão'], [45383], [61]]));
  assert.deepEqual(
    plain.records.map((record) => record.meta[0].dateText),
    ['01/04/2024', '01/03/1900'],
  );
  const mac = parseXlsx(buildXlsx([['admissão'], [43921]], { date1904: true }));
  assert.equal(mac.records[0].meta[0].dateText, '01/04/2024');
});

test('B3-TC-003 fórmula sem valor salvo ou com erro e célula de erro viram problema; nada é calculado', () => {
  const table = parseXlsx(
    buildXlsx([
      ['a', 'b', 'c'],
      [formula('A1+1'), { t: 'e', v: 0x2a, f: 'VLOOKUP(1,X,2)' }, { t: 'e', v: 0x07 }],
    ]),
  );
  assert.deepEqual(table.records[0].values, ['', '', '']);
  assert.deepEqual(
    table.records[0].meta.map((item) => item.problem),
    ['formula-no-value', 'formula-error', 'cell-error'],
  );
});

test('B3-TC-007 fórmula sem valor salvo como outros programas gravam (texto vazio ou sem <v>) → "formula-no-value", nunca "vazio"', () => {
  const bytes = withSheetXml(
    buildXlsx([
      ['a', 'b', 'c'],
      ['x', 'y', 'z'],
    ]),
    (xml) =>
      xml.replace(
        /<row r="2"[\s\S]*?<\/row>/,
        '<row r="2"><c r="A2" t="str"><f>B9&amp;"x"</f><v></v></c><c r="B2"><f>A9</f></c><c r="C2" t="str"><f>A9</f></c></row>',
      ),
  );
  const [record] = parseXlsx(bytes).records;
  assert.deepEqual(
    record.meta.map((item) => item?.problem),
    ['formula-no-value', 'formula-no-value', 'formula-no-value'],
  );
});

test('B3-TC-008 .xls antigo: "Formato .xls não aceito. Abra no Excel e salve como .xlsx."', () => {
  const legacy = Buffer.alloc(64);
  legacy.writeUInt32BE(0xd0cf11e0, 0);
  assert.throws(() => parseXlsx(legacy), { code: 'xls-legacy', message: 'Formato .xls não aceito. Abra no Excel e salve como .xlsx.' });
});

test('B3-TC-004 célula mesclada na área de dados = problema em cada célula (o valor nunca é copiado); no cabeçalho = recusa', () => {
  const table = parseXlsx(
    buildXlsx(
      [
        ['matrícula', 'empresa'],
        ['T-1', 'FIC-01'],
        ['T-2', ''],
      ],
      { merges: ['B2:B3'] },
    ),
  );
  assert.deepEqual(
    table.records.map((record) => [record.values[1], record.meta?.[1]?.problem]),
    [
      ['FIC-01', 'merged-cell'],
      ['', 'merged-cell'],
    ],
  );
  assert.throws(
    () =>
      parseXlsx(
        buildXlsx(
          [
            ['a', 'b'],
            ['1', '2'],
          ],
          { merges: ['A1:B1'] },
        ),
      ),
    { code: 'merged-header' },
  );
});

test('B3-TC-005 .xls antigo, arquivo que não é planilha, ZIP sem partes do Excel e índice declarando tamanho demais são recusados', () => {
  const legacy = Buffer.alloc(64);
  legacy.writeUInt32BE(0xd0cf11e0, 0);
  assert.throws(() => parseXlsx(legacy), { code: 'xls-legacy' });
  assert.throws(() => parseXlsx(Buffer.from('matrícula;nome\nT-1;A')), { code: 'not-xlsx' });
  const bytes = buildXlsx([['a'], ['1']]);
  assert.throws(() => inspectXlsxZip(bytes, { ...XLSX_LIMITS, maxTotalBytes: 100 }), { code: 'xlsx-too-large' });
  assert.throws(() => inspectXlsxZip(bytes, { ...XLSX_LIMITS, maxEntries: 2 }), { code: 'xlsx-too-complex' });
  assert.doesNotThrow(() => inspectXlsxZip(bytes));
});

test('B3-TC-006 colunas vazias à direita não contam; célula preenchida além do cabeçalho fica na linha (o núcleo acusa)', () => {
  const table = parseXlsx(
    buildXlsx([
      ['a', 'b'],
      ['1', '', '', ''],
      ['2', '', 'extra'],
    ]),
  );
  assert.deepEqual(
    table.records.map((record) => record.values),
    [
      ['1', ''],
      ['2', '', 'extra'],
    ],
  );
});
