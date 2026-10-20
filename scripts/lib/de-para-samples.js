// 1.1-A10 (M-06) — Arquivos 100% FICTÍCIOS para o QA do DE → PARA de centros de custo, gerados com os exemplos da importação
// (npm run import:exemplos). A Meire mandou os 20 nomes de Departamento do Alterdata (pasta de entrada, só leitura); aqui são
// 20 Departamentos INVENTADOS, apontando para os centros de custo ativos do simulador (fictício). A tabela real é montada
// quando a lista do Vértice chegar e carregada pela tela, sem código novo.
import * as XLSX from 'xlsx';
import { FICTITIOUS_COMPANIES, FICTITIOUS_COST_CENTERS, fictitiousCpf } from './fictitious-collaborators.js';
import { foldedName } from '../../src/server/core/shared/values.js';

/** 20 Departamentos inventados (os 4 primeiros são os dos colaboradores fictícios das amostras). */
export const FICTITIOUS_DEPARTMENTS = Object.freeze([
  'Armazenagem',
  'Administrativo',
  'Portaria',
  'Expedição',
  'Recebimento',
  'Inventário',
  'Manutenção Predial',
  'Frota Fictícia',
  'Limpeza',
  'Recursos Humanos',
  'Departamento Pessoal',
  'Financeiro',
  'Faturamento',
  'Compras',
  'Tecnologia',
  'Qualidade',
  'Segurança do Trabalho',
  'Comercial',
  'Atendimento',
  'Jurídico Fictício',
]);
/** Departamento que NÃO está no DE → PARA de exemplo (a linha entra sem centro de custo e vira pendência). */
export const UNMAPPED_DEPARTMENT = 'Setor Sem Correspondência';
const CPF_BASE = 40_000; // faixa própria (as das amostras da carga vão até 26.000)

const sheet = (rows, name) => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
};
const csv = (rows) => Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(rows.map((row) => row.join(';')).join('\r\n'), 'utf8')]);

/** Correspondência fictícia de cada Departamento (os centros de custo ativos do simulador, em ordem). */
export const fictitiousMapping = (index) => FICTITIOUS_COST_CENTERS[index % FICTITIOUS_COST_CENTERS.length];

export function deParaSamples() {
  const mappingRows = FICTITIOUS_DEPARTMENTS.map((department, index) => [department, fictitiousMapping(index)]);
  // Carga de colaboradores como vem do Alterdata: sem a coluna "centro de custo"; o Departamento em outra grafia
  // (maiúsculas, sem acento) e duas linhas com um Departamento fora do DE → PARA.
  const people = Array.from({ length: 10 }, (_, index) => {
    const n = index + 1;
    const department = n > 8 ? UNMAPPED_DEPARTMENT : foldedName(FICTITIOUS_DEPARTMENTS[index]);
    return [
      fictitiousCpf(CPF_BASE + n),
      FICTITIOUS_COMPANIES[0],
      `FIC-X-D${String(n).padStart(2, '0')}`,
      `Pessoa Fictícia D${n}`,
      '01/04/2024',
      'Conferente',
      department,
      '1º turno',
    ];
  });
  return [
    {
      name: 'de-para-20-departamentos.xlsx',
      description:
        'DE → PARA (Cadastros do RH › DE → PARA de centros de custo › Carregar planilha): 20 Departamentos inventados → centros de custo ativos do simulador. Prévia: 20 novas; um pedido para o lote, o RH aprova.',
      bytes: sheet([['Departamento', 'Centro de custo'], ...mappingRows], 'DE PARA'),
    },
    {
      name: 'de-para-com-erro.csv',
      description:
        'DE → PARA com erro: centro de custo que não existe na cópia e Departamento repetido em outra grafia. Prévia com as linhas em erro; nada é enviado.',
      bytes: csv([
        ['Departamento', 'Centro de custo'],
        ['Armazenagem', FICTITIOUS_COST_CENTERS[0]],
        ['Portaria', '99.999.999.999'],
        [' ARMAZÉNAGEM ', FICTITIOUS_COST_CENTERS[1]],
      ]),
    },
    {
      name: 'carga-pelo-departamento.xlsx',
      description: `Carga de colaboradores SEM a coluna "centro de custo" (como o Alterdata): depois do DE → PARA aprovado, 8 linhas convertidas ("Departamento X (Alterdata) → código") e 2 com "${UNMAPPED_DEPARTMENT}" — aviso, gravadas sem centro de custo e listadas em Pendências.`,
      bytes: sheet([['cpf', 'empresa', 'matrícula', 'nome', 'admissão', 'função', 'departamento', 'turno'], ...people], 'Colaboradores'),
    },
  ];
}
