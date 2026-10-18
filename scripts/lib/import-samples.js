// F40 — Arquivos de importação 100% FICTÍCIOS gerados pelo projeto (nenhum dado real; nenhuma pessoa real): CSV e, desde o
// b3, planilhas .xlsx (fórmulas, células mescladas, datas como número do Excel) e um .xls antigo (recusado).
// Leiaute da v2.4 (b2): CPF, código da empresa, matrícula, nome, admissão, função, vínculo, centro de custo, departamento,
// turno, unidade e situação; chave = CPF + código da empresa (D55). Matrículas "FIC-…", empresas FIC-01/FIC-02, nomes
// "Pessoa Fictícia …" e funções/unidades inventadas. CPFs: só a faixa FICTÍCIA 000.0xx.xxx-xx de fictitiousCpf (não existe
// faixa oficial de CPF de teste; a faixa baixa reduz a chance de coincidir com o CPF de uma pessoa), ou, no cenário de
// erro, um CPF com dígito INVÁLIDO.
// Os cenários "contra o banco" usam o seed fictício de desenvolvimento (F-0002, F-0003 e F-0004, de
// fictitious-collaborators.js); se alguém editou esses colaboradores no QA, a linha passa a "dados diferentes".
import { FICTITIOUS_COMPANIES, FICTITIOUS_COST_CENTERS, fictitiousCollaborators, fictitiousCpf } from './fictitious-collaborators.js';
import { acceptedHeaders } from '../../src/server/core/import/import-engine.js';
import { COLLABORATOR_LAYOUT } from '../../src/server/core/import/collaborator-import.js';
import * as XLSX from 'xlsx';

const HEADER = Object.freeze([
  'cpf',
  'empresa',
  'matrícula',
  'nome',
  'admissão',
  'função',
  'vínculo',
  'centro de custo',
  'departamento',
  'turno',
  'unidade',
  'situação',
]);
const FUNCTIONS = ['Conferente', 'Auxiliar Administrativo', 'Operador de Empilhadeira', 'Porteiro', 'Assistente de DP'];
const EMPLOYMENT = ['CLT', 'CLT', 'PJ', 'Terceiro'];
const UNITS = ['Unidade Fictícia A', 'Unidade Fictícia B', 'Unidade Fictícia C', ''];
const DEPARTMENTS = ['Armazenagem', 'Administrativo', 'Portaria', 'Expedição'];
const SHIFTS = ['1º turno', '2º turno', '3º turno', 'Comercial'];
const STATUS_LABEL = { active: 'ativo', 'on-leave': 'afastado', terminated: 'desligado' };
const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
/** Faixas de CPF fictício por cenário (o seed de desenvolvimento usa 1…N; estas não se cruzam com ele). */
const CPF_BASE = Object.freeze({ valid: 5000, many: 20_000, errors: 6000, repeated: 7000, quoted: 8000, excel: 9000, excelErrors: 9500 });

/** Número de série do Excel (sistema 1900) de uma data "dd/mm/aaaa". */
const excelSerial = (br) => {
  const [day, month, year] = br.split('/').map(Number);
  return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(1899, 11, 30)) / 86_400_000);
};

/** Planilha .xlsx com a 1ª aba "Colaboradores" (e, opcionalmente, uma aba de instruções que o importador ignora). */
function workbook(rows, { merges = [], bookType = 'xlsx', instructions = false } = {}) {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  if (merges.length > 0) sheet['!merges'] = merges.map((range) => XLSX.utils.decode_range(range));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Colaboradores');
  if (instructions) {
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Aba ignorada pelo importador (só a 1ª aba é lida).']]), 'Instruções');
  }

  return XLSX.write(book, { type: 'buffer', bookType });
}

/** Linha de planilha com os recursos do Excel: nome por fórmula (valor salvo), data como data ou número, CPF numérico. */
function excelRow(n, cpfBase = CPF_BASE.excel) {
  const fields = validFields(n, { prefix: 'FIC-X', cpfBase });
  const row = toRow(fields);
  const digits = fictitiousCpf(cpfBase + n);
  row[0] = n % 3 === 0 ? Number(digits) : row[0]; // CPF digitado como número (perde os zeros à esquerda; o sistema devolve)
  row[3] = { t: 's', f: `CONCATENATE("Pessoa Fictícia ","${String(n).padStart(4, '0')}")`, v: fields.name }; // fórmula com o valor salvo
  const serial = excelSerial(fields.admissionDate);
  row[4] = n % 2 === 0 ? { t: 'n', v: serial, z: 'dd/mm/yyyy' } : serial; // data formatada ou o número do Excel
  return row;
}

const csvText = (rows) => rows.map((row) => row.join(';')).join('\r\n') + '\r\n';
/** CSV UTF-8 com BOM (como o "CSV UTF-8" do Excel), ";" e CRLF. */
const utf8 = (rows) => Buffer.concat([BOM, Buffer.from(csvText(rows), 'utf8')]);
const brDate = (iso) => iso.split('-').reverse().join('/');
const formatted = (digits) => `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;

/** Linha na ordem de HEADER a partir dos campos (nomes do núcleo). */
const toRow = (fields) =>
  [
    fields.cpf,
    fields.companyCode,
    fields.registration,
    fields.name,
    fields.admissionDate,
    fields.jobFunction,
    fields.employmentType,
    fields.costCenter,
    fields.department,
    fields.shift,
    fields.unit,
    fields.status,
  ].map((value) => value ?? '');

/** Campos válidos fictícios do colaborador número n (determinísticos). */
function validFields(n, { prefix = 'FIC', cpfBase = CPF_BASE.valid } = {}) {
  const year = 2015 + (n % 11);
  const month = String(1 + (n % 12)).padStart(2, '0');
  const day = String(1 + ((n * 5) % 28)).padStart(2, '0');
  const cpf = fictitiousCpf(cpfBase + n);
  return {
    cpf: n % 2 === 0 ? formatted(cpf) : cpf, // com e sem pontuação: os dois são aceitos
    companyCode: FICTITIOUS_COMPANIES[n % 3 === 0 ? 1 : 0],
    registration: `${prefix}-${String(n).padStart(4, '0')}`,
    name: `Pessoa Fictícia ${String(n).padStart(4, '0')}`,
    admissionDate: `${day}/${month}/${year}`,
    jobFunction: FUNCTIONS[n % FUNCTIONS.length],
    employmentType: EMPLOYMENT[n % EMPLOYMENT.length],
    costCenter: FICTITIOUS_COST_CENTERS[n % FICTITIOUS_COST_CENTERS.length], // QA da C: códigos da cópia (simulador)
    department: DEPARTMENTS[n % DEPARTMENTS.length],
    shift: SHIFTS[n % SHIFTS.length],
    unit: UNITS[n % UNITS.length],
    status: n % 9 === 0 ? 'afastado' : 'ativo',
  };
}

const validRow = (n, options) => toRow(validFields(n, options));

/** Linha igual a um colaborador do seed fictício de desenvolvimento (F-000n). */
function seededFields(n) {
  const { input } = fictitiousCollaborators(n)[n - 1];
  return { ...input, admissionDate: brDate(input.admissionDate), status: STATUS_LABEL[input.status] };
}

/** @returns {{ name: string, description: string, bytes: Buffer }[]} */
export function importSamples() {
  const valid50 = Array.from({ length: 50 }, (_, index) => validRow(index + 1));
  const many = (count) => Array.from({ length: count }, (_, index) => validRow(index + 1, { prefix: 'FIC-L', cpfBase: CPF_BASE.many }));
  const error = (n, overrides) => toRow({ ...validFields(n, { prefix: 'FIC-E', cpfBase: CPF_BASE.errors }), ...overrides });
  const repeatedFields = (n) => validFields(n, { prefix: 'FIC-R', cpfBase: CPF_BASE.repeated });
  const repeated = (n, overrides) => toRow({ ...repeatedFields(n), companyCode: 'FIC-01', ...overrides });
  const sameKey = fictitiousCpf(CPF_BASE.repeated + 90);
  const otherCompany = fictitiousCpf(CPF_BASE.repeated + 91);
  const quoted = (n, overrides) => toRow({ ...validFields(n, { prefix: 'FIC-Q', cpfBase: CPF_BASE.quoted }), ...overrides });
  const seeded4 = seededFields(4);
  return [
    {
      name: '01-valido-50-linhas.csv',
      description: '50 linhas certas (CPF com e sem pontuação, duas empresas): prévia com 50 novas e relatório vazio.',
      bytes: utf8([HEADER, ...valid50]),
    },
    {
      name: '02-erros-por-linha.csv',
      description:
        'Obrigatório vazio (admissão, função, CPF e empresa), data inválida e inexistente, CPF com dígito errado, colunas a ' +
        'mais e situação inválida.',
      bytes: utf8([
        HEADER,
        error(1),
        error(2, { admissionDate: '' }),
        error(3, { admissionDate: '31/02/2024' }),
        error(4, { admissionDate: 'ontem' }),
        error(5, { jobFunction: '' }),
        error(6, { cpf: '123.456.789-00' }),
        [...error(7), 'coluna a mais'],
        error(8, { status: 'aposentado' }),
        error(9, { cpf: '' }),
        error(10, { companyCode: '' }),
      ]),
    },
    {
      name: '03-chaves-repetidas.csv',
      description:
        'Repetição da chave CPF + empresa no arquivo (só maiúsculas na empresa, só pontuação no CPF, linha idêntica); o mesmo ' +
        'CPF em outra empresa é outro vínculo; contra o banco de desenvolvimento, F-0002 e F-0003 iguais → aviso e F-0004 ' +
        'com a empresa em minúsculas → erro "outra grafia".',
      bytes: utf8([
        HEADER,
        repeated(1),
        repeated(2, { cpf: repeatedFields(1).cpf, companyCode: 'fic-01' }),
        repeated(3, { cpf: formatted(sameKey) }),
        repeated(4, { cpf: sameKey }),
        repeated(5),
        repeated(5),
        repeated(7, { cpf: otherCompany }),
        repeated(8, { cpf: otherCompany, companyCode: 'FIC-02' }),
        toRow(seededFields(2)),
        toRow(seededFields(3)),
        toRow({ ...seeded4, companyCode: seeded4.companyCode.toLowerCase() }),
      ]),
    },
    {
      name: '04-coluna-obrigatoria-faltando.csv',
      // 1.1-B (P-126): a coluna do regime (vínculo) virou opcional; o exemplo usa outra obrigatória, o turno.
      description: 'Sem a coluna "turno": o arquivo inteiro é recusado, com a lista das colunas.',
      bytes: utf8([HEADER.filter((column) => column !== 'turno'), validRow(1).filter((_, index) => HEADER[index] !== 'turno')]),
    },
    {
      name: '05-separador-virgula.csv',
      description: 'Separado por vírgula: recusado com a mensagem do separador esperado (;).',
      bytes: Buffer.from([HEADER.join(','), validRow(1).join(',')].join('\r\n'), 'utf8'),
    },
    {
      name: '06-codificacao-windows-1252.csv',
      description: 'Salvo em Windows-1252 (não UTF-8): recusado com "Salve o arquivo como CSV UTF-8."',
      bytes: Buffer.from(csvText([HEADER, toRow({ ...validFields(1), unit: 'Unidade São Fictício' })]), 'latin1'),
    },
    {
      name: '07-so-cabecalho.csv',
      description: 'Só o cabeçalho: recusado ("não tem linhas de dados").',
      bytes: utf8([HEADER]),
    },
    {
      name: '08-aspas-quebras-e-colunas-extras.csv',
      description:
        'Campos entre aspas com ";", aspas duplicadas e quebra de linha (a numeração continua a do Excel); colunas fora do ' +
        'cadastro ("observação" e "=1+1") ignoradas e listadas como aviso.',
      bytes: utf8([
        [...HEADER, 'observação', '=1+1'],
        [...quoted(1, { jobFunction: '"Conferente; turno A"' }), 'Nota fictícia 1', 'x'],
        [...quoted(2, { jobFunction: '"Líder ""B"""', unit: '"Unidade Fictícia\r\nBloco 2"' }), 'Nota fictícia 2', 'x'],
        [...quoted(3, { admissionDate: '31/13/2024' }), 'Nota fictícia 3', 'x'],
      ]),
    },
    {
      name: '09-acima-de-10000-linhas.csv',
      description: '10.001 linhas de dados (curtas, para ficar abaixo de 1 MB): recusado com o total e o limite.',
      // Com o leiaute completo, 10.001 linhas passariam de 1 MB e o arquivo seria recusado pelo tamanho, não pelas linhas.
      bytes: utf8([
        HEADER,
        ...Array.from({ length: 10_001 }, (_, index) => {
          const n = index + 1;
          return [fictitiousCpf(CPF_BASE.many + n), 'FIC-01', `L-${n}`, 'P', '01/01/2020', 'F', 'CLT', 'C', 'D', 'T', '', ''];
        }),
      ]),
    },
    {
      name: '11-excel-valido-50-linhas.xlsx',
      description:
        'Planilha com 50 linhas certas em duas empresas: nome por fórmula (vale o valor salvo), admissão como data e como ' +
        'número do Excel, CPF digitado como número; uma 2ª aba é ignorada. Prévia com 50 novas e relatório vazio: a carga pode ' +
        'ser enviada para conferência (amostra de 20% por empresa).',
      bytes: workbook([HEADER, ...Array.from({ length: 50 }, (_, index) => excelRow(index + 1))], { instructions: true }),
    },
    {
      name: '12-excel-mesclada-formula-e-erro.xlsx',
      description:
        'Planilha com a empresa mesclada em duas linhas (erro nas duas: o valor não é copiado), fórmula sem valor salvo e uma ' +
        'célula #N/D: tudo ou nada, a carga não pode seguir.',
      bytes: workbook(
        [
          HEADER,
          excelRow(1, CPF_BASE.excelErrors),
          excelRow(2, CPF_BASE.excelErrors),
          excelRow(3, CPF_BASE.excelErrors).map((value, index) => (index === 1 ? '' : value)),
          excelRow(4, CPF_BASE.excelErrors).map((value, index) => (index === 5 ? { t: 'n', f: 'B2&"x"' } : value)),
          excelRow(5, CPF_BASE.excelErrors).map((value, index) => (index === 7 ? { t: 'e', v: 0x2a } : value)),
          excelRow(6, CPF_BASE.excelErrors),
        ],
        { merges: ['B3:B4'] },
      ),
    },
    {
      name: '13-excel-uma-linha-errada.xlsx',
      description: 'As 50 linhas do arquivo 11 com uma data inexistente na linha 20: tudo ou nada, nada pode ser enviado nem gravado.',
      bytes: workbook([
        HEADER,
        ...Array.from({ length: 50 }, (_, index) => {
          const row = excelRow(index + 1);
          if (index + 2 === 20) row[4] = '31/02/2024';
          return row;
        }),
      ]),
    },
    {
      name: '14-excel-antigo.xls',
      description: 'Planilha no formato antigo do Excel (.xls): recusada com a orientação de salvar como .xlsx.',
      bytes: workbook([HEADER, validRow(1)], { bookType: 'biff8' }),
    },
    {
      name: '10-acima-de-1-mb.csv',
      description: 'Arquivo com mais de 1 MB: recusado ("passa de 1 MB").',
      bytes: utf8([[...HEADER, 'observação'], ...many(6_000).map((row) => [...row, 'texto fictício de preenchimento '.repeat(3)])]),
    },
  ];
}

/** LEIA-ME dos exemplos: o que cada arquivo testa e os nomes de coluna aceitos (vindos do próprio leiaute). */
export function importSamplesReadme(samples = importSamples()) {
  return [
    'Arquivos FICTÍCIOS para testar a importação e a carga (F40; b3 e b4). Gerados por npm run import:exemplos.',
    'Planilhas (.xlsx): só a 1ª aba; vale o valor que o Excel salvou nas fórmulas; célula mesclada na área de dados é erro.',
    '',
    ...samples.map((sample) => `${sample.name}: ${sample.description}`),
    '',
    'COLUNAS ACEITAS NO CABEÇALHO (linha 1)',
    'Maiúsculas, acentos, "_", espaço, ponto e hífen não fazem diferença, e "de/da/do" podem faltar:',
    '"codigo_empresa", "Código da Empresa" e "empresa" valem para a mesma coluna. Outras colunas são ignoradas (aviso).',
    '',
    ...acceptedHeaders(COLLABORATOR_LAYOUT).map(
      ({ column, required, names }) => `- ${column}${required ? '' : ' (opcional)'}: ${names.map((name) => `"${name}"`).join(', ')}`,
    ),
  ];
}
