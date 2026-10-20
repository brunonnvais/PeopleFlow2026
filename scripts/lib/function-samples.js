// 1.1-A13 (M-02) — Tabela de funções FICTÍCIA com a mesma estrutura da do Alterdata (Código Função, Função, CBO), gerada com
// os exemplos da importação (npm run import:exemplos). A real (Função.xls, 146 linhas) fica só na pasta de entrada (só
// leitura). Códigos "9xxxxx" inventados; nomes genéricos em maiúsculas, cortados em 30 caracteres como no Alterdata; CBOs
// da classificação pública (não são dado pessoal). Cobre os casos da M-02: JUNIOR/JR/JR./JUN, PLENO, SENIOR/SÊNIOR/SR/SENIO,
// MASTER/MASTE, A/B e sem sufixo; linhas repetidas idênticas e o mesmo nome em dois códigos (P-135).
import * as XLSX from 'xlsx';

/** [código, função, CBO, nível esperado ou null = "revisar nível"] */
export const FICTITIOUS_FUNCTIONS = Object.freeze([
  ['900101', 'AUXILIAR ADMINISTRATIVO JUNIOR', '4110-10', 'Júnior'],
  ['900102', 'AUXILIAR ADMINISTRATIVO PLENO', '4110-10', 'Pleno'],
  ['900103', 'AUXILIAR ADMINISTRATIVO SENIOR', '4110-10', 'Sênior'],
  ['900104', 'ANALISTA DE SISTEMAS JR', '2124-05', 'Júnior'],
  ['900105', 'ANALISTA DE SISTEMAS PLENO', '2124-05', 'Pleno'],
  ['900106', 'ANALISTA DE SISTEMAS SR', '2124-05', 'Sênior'],
  ['900107', 'ASSISTENTE DE DP JR.', '4110-10', 'Júnior'],
  ['900108', 'CONFERENTE DE CARGA JUN', '4141-05', 'Júnior'],
  ['900109', 'CONFERENTE DE CARGA SÊNIOR', '4141-05', 'Sênior'],
  ['900110', 'OPERADOR DE EMPILHADEIRA SENIO', '7822-20', 'Sênior'], // cortado em 30 caracteres
  ['900111', 'TECNICO DE MANUTENCAO MASTER', '3131-05', null],
  ['900112', 'ANALISTA FINANCEIRO SENIOR MASTE', '2522-10', null], // "MASTE" (corte em 30)
  ['900113', 'MOTORISTA A', '7823-05', null],
  ['900114', 'MOTORISTA B', '7823-05', null],
  ['900115', 'COORDENADOR DE OPERACOES', '1414-10', null], // sem sufixo
  ['900116', 'APRENDIZ', '4110-10', null],
  ['900117', 'AUX. DE SERVICOS GERAIS PLENO', '5143-20', 'Pleno'],
  ['900118', 'AUX. DE SERVICOS GERAIS PLENO', '5143-20', 'Pleno'], // P-135: o mesmo nome em outro código
  ['900119', 'PORTEIRO', '5174-10', null],
  ['900120', 'GERENTE ADMINISTRATIVO', '1421-05', null],
]);
/** Linhas repetidas idênticas (como na tabela real: a mesma função 2 ou 3 vezes). */
const REPEATED = Object.freeze([0, 4, 4]);

const sheet = (rows) => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Funções');
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
};
const csv = (rows) => Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(rows.map((row) => row.join(';')).join('\r\n'), 'utf8')]);
const HEADER = ['Código Função', 'Função', 'CBO'];

export function functionSamples() {
  const rows = FICTITIOUS_FUNCTIONS.map(([code, name, cbo]) => [code, name, cbo]);
  const repeated = REPEATED.map((index) => rows[index]);
  const review = FICTITIOUS_FUNCTIONS.filter(([, , , level]) => level === null).length;
  return [
    {
      name: 'funcoes-alterdata-ficticia.xlsx',
      description: `Tabela de funções FICTÍCIA (Cargos e salários › Carregar funções do Alterdata): ${rows.length + repeated.length} linhas, ${repeated.length} repetidas idênticas → ${rows.length} cargos; ${review} sem nível pelo sufixo, marcadas para o RH revisar; o mesmo nome em dois códigos (900117 e 900118, P-135).`,
      bytes: sheet([HEADER, ...rows, ...repeated]),
    },
    {
      name: 'funcoes-alterdata-com-erro.csv',
      description:
        'Tabela de funções com erro: o mesmo código com nomes diferentes, CBO com 5 dígitos e linha sem função. Prévia com as linhas em erro; nada é enviado.',
      bytes: csv([
        HEADER,
        ['900201', 'ALMOXARIFE JUNIOR', '4141-05'],
        ['900201', 'ALMOXARIFE PLENO', '4141-05'],
        ['900202', 'VIGIA', '5174'],
        ['900203', '', '5174-20'],
      ]),
    },
  ];
}
