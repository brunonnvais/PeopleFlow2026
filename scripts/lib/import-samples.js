// F40 fase A — Arquivos de importação 100% FICTÍCIOS gerados pelo projeto (nenhum dado real; nenhuma pessoa real).
// Matrículas "FIC-…"; funções e unidades inventadas. Os arquivos válidos vêm SEM a coluna CPF: um CPF com dígito válido
// gerado ao acaso pode pertencer a uma pessoa real. O CPF só aparece no cenário de erro, com dígito INVÁLIDO.
// Os cenários "contra o banco" usam o seed fictício de desenvolvimento (F-0002, F-0003 e F-0004, de
// fictitious-collaborators.js); se alguém editou esses colaboradores no QA, a linha passa a "dados diferentes".
import { fictitiousCollaborators } from './fictitious-collaborators.js';

const HEADER = ['matrícula', 'admissão', 'função', 'vínculo', 'unidade', 'situação'];
const FUNCTIONS = ['Conferente', 'Auxiliar Administrativo', 'Operador de Empilhadeira', 'Porteiro', 'Assistente de DP'];
const EMPLOYMENT = ['CLT', 'CLT', 'PJ', 'Terceiro'];
const UNITS = ['Unidade Fictícia A', 'Unidade Fictícia B', 'Unidade Fictícia C', ''];
const STATUS_LABEL = { active: 'ativo', 'on-leave': 'afastado', terminated: 'desligado' };
const BOM = Buffer.from([0xef, 0xbb, 0xbf]);

const csvText = (rows) => rows.map((row) => row.join(';')).join('\r\n') + '\r\n';
/** CSV UTF-8 com BOM (como o "CSV UTF-8" do Excel), ";" e CRLF. */
const utf8 = (rows) => Buffer.concat([BOM, Buffer.from(csvText(rows), 'utf8')]);
const brDate = (iso) => iso.split('-').reverse().join('/');

/** Linha válida fictícia número n (determinística). */
function validRow(n, prefix = 'FIC') {
  const year = 2015 + (n % 11);
  const month = String(1 + (n % 12)).padStart(2, '0');
  const day = String(1 + ((n * 5) % 28)).padStart(2, '0');
  return [
    `${prefix}-${String(n).padStart(4, '0')}`,
    `${day}/${month}/${year}`,
    FUNCTIONS[n % FUNCTIONS.length],
    EMPLOYMENT[n % EMPLOYMENT.length],
    UNITS[n % UNITS.length],
    n % 9 === 0 ? 'afastado' : 'ativo',
  ];
}

/** Linha igual a um colaborador do seed fictício de desenvolvimento (F-000n). */
function seededRow(n) {
  const { input } = fictitiousCollaborators(n)[n - 1];
  return [
    input.registration,
    brDate(input.admissionDate),
    input.jobFunction,
    input.employmentType,
    input.unit ?? '',
    STATUS_LABEL[input.status],
  ];
}

/** @returns {{ name: string, description: string, bytes: Buffer }[]} */
export function importSamples() {
  const valid50 = Array.from({ length: 50 }, (_, index) => validRow(index + 1));
  const many = (count) => Array.from({ length: count }, (_, index) => validRow(index + 1, 'FIC-L'));
  return [
    {
      name: '01-valido-50-linhas.csv',
      description: '50 linhas certas: prévia com 50 novas e relatório vazio.',
      bytes: utf8([HEADER, ...valid50]),
    },
    {
      name: '02-erros-por-linha.csv',
      description: 'Obrigatório vazio, data inválida e inexistente, CPF com dígito errado, colunas a mais e situação inválida.',
      bytes: utf8([
        [...HEADER, 'cpf'],
        ['FIC-E001', '10/01/2024', 'Conferente', 'CLT', 'Unidade Fictícia A', 'ativo', ''],
        ['FIC-E002', '', 'Conferente', 'CLT', 'Unidade Fictícia A', 'ativo', ''],
        ['FIC-E003', '31/02/2024', 'Conferente', 'CLT', 'Unidade Fictícia A', 'ativo', ''],
        ['FIC-E004', 'ontem', 'Porteiro', 'CLT', 'Unidade Fictícia B', 'ativo', ''],
        ['FIC-E005', '10/01/2024', '', 'PJ', 'Unidade Fictícia B', 'ativo', ''],
        ['FIC-E006', '10/01/2024', 'Porteiro', 'CLT', 'Unidade Fictícia B', 'ativo', '123.456.789-00'],
        ['FIC-E007', '10/01/2024', 'Porteiro', 'CLT', 'Unidade Fictícia B', 'ativo', '', 'coluna a mais'],
        ['FIC-E008', '10/01/2024', 'Porteiro', 'CLT', 'Unidade Fictícia C', 'aposentado', ''],
      ]),
    },
    {
      name: '03-matriculas-repetidas.csv',
      description:
        'Repetição no arquivo (só maiúsculas, só espaços, linha idêntica) e contra o banco de desenvolvimento ' +
        '(F-0002 e F-0003 iguais → aviso; f-0004 só com outra grafia → erro).',
      bytes: utf8([
        HEADER,
        ['FIC-R001', '10/01/2024', 'Conferente', 'CLT', 'Unidade Fictícia A', 'ativo'],
        ['fic-r001', '10/01/2024', 'Conferente', 'CLT', 'Unidade Fictícia A', 'ativo'],
        ['FIC-R002', '11/01/2024', 'Porteiro', 'CLT', 'Unidade Fictícia A', 'ativo'],
        ['"  FIC-R002  "', '12/01/2024', 'Porteiro', 'CLT', 'Unidade Fictícia A', 'ativo'],
        ['FIC-R003', '13/01/2024', 'Porteiro', 'PJ', 'Unidade Fictícia B', 'ativo'],
        ['FIC-R003', '13/01/2024', 'Porteiro', 'PJ', 'Unidade Fictícia B', 'ativo'],
        ['FIC-R004', '14/01/2024', 'Conferente', 'CLT', 'Unidade Fictícia C', 'ativo'],
        seededRow(2),
        seededRow(3),
        [seededRow(4)[0].toLowerCase(), ...seededRow(4).slice(1)],
      ]),
    },
    {
      name: '04-coluna-obrigatoria-faltando.csv',
      description: 'Sem a coluna "vínculo": o arquivo inteiro é recusado, com a lista das colunas.',
      bytes: utf8([
        ['matrícula', 'admissão', 'função', 'unidade'],
        ['FIC-C001', '10/01/2024', 'Conferente', 'Unidade Fictícia A'],
      ]),
    },
    {
      name: '05-separador-virgula.csv',
      description: 'Separado por vírgula: recusado com a mensagem do separador esperado (;).',
      bytes: Buffer.from(['matrícula,admissão,função,vínculo', 'FIC-V001,10/01/2024,Conferente,CLT'].join('\r\n'), 'utf8'),
    },
    {
      name: '06-codificacao-windows-1252.csv',
      description: 'Salvo em Windows-1252 (não UTF-8): recusado com "Salve o arquivo como CSV UTF-8."',
      bytes: Buffer.from(
        csvText([HEADER, ['FIC-W001', '10/01/2024', 'Função de Teste', 'CLT', 'Unidade São Fictício', 'ativo']]),
        'latin1',
      ),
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
        'cadastro ("nome" e "=1+1") ignoradas e listadas como aviso.',
      bytes: utf8([
        [...HEADER, 'nome', '=1+1'],
        ['FIC-Q001', '10/01/2024', '"Conferente; turno A"', 'CLT', 'Unidade Fictícia A', 'ativo', 'Pessoa Fictícia 01', 'x'],
        ['FIC-Q002', '11/01/2024', '"Líder ""B"""', 'CLT', '"Unidade Fictícia\r\nBloco 2"', 'ativo', 'Pessoa Fictícia 02', 'x'],
        ['FIC-Q003', '31/13/2024', 'Porteiro', 'CLT', 'Unidade Fictícia B', 'ativo', 'Pessoa Fictícia 03', 'x'],
      ]),
    },
    {
      name: '09-acima-de-10000-linhas.csv',
      description: '10.001 linhas de dados: recusado com o total e o limite.',
      bytes: utf8([HEADER, ...many(10_001)]),
    },
    {
      name: '10-acima-de-1-mb.csv',
      description: 'Arquivo com mais de 1 MB: recusado ("passa de 1 MB").',
      bytes: utf8([[...HEADER, 'observação'], ...many(9_000).map((row) => [...row, 'texto fictício de preenchimento '.repeat(3)])]),
    },
  ];
}
