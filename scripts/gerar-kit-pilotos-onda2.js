// NSI-237 — Kit de arquivos FICTÍCIOS dos pilotos da Onda 2 (Meire 15/01, Ivonilda 18/01, gestores 20/01, reteste 26/01),
// para a instância dos pilotos (CT101, porta 5091, banco pf_homolog_pilotos). Tudo inventado: pessoas, CPFs (faixa fictícia
// própria), matrículas, empresas, centros de custo, saldos e o arquivo de ponto. NADA é carregado por este script e nada vai
// direto ao banco: a carga é feita pelas telas, na ordem do 00-LEIA-ME.txt, com as aprovações de sempre (D10; quem envia não
// aprova). Uso: node scripts/gerar-kit-pilotos-onda2.js --pasta <destino fora do Git> [--mes AAAA-MM]
// Roteiros: docs/homologacao/roteiro-teste-*-onda2-*.md. Lista de conferência: docs/homologacao/pilotos-onda2-preparacao.md.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';
import * as XLSX from 'xlsx';
import { FICTITIOUS_COMPANY_REGISTRY, fictitiousCpf } from './lib/fictitious-collaborators.js';
import { FICTITIOUS_COST_CENTERS } from './lib/fictitious-cost-centers.js';
import { FICTITIOUS_DEPARTMENTS } from './lib/de-para-samples.js';
import { FICTITIOUS_FUNCTIONS } from './lib/function-samples.js';
import { buildAej } from '../tests/helpers/punch-files.js';

/** Faixa própria dos pilotos (o kit da Onda 1 usa 60.000; as amostras, até 40.010). */
export const PILOT_CPF_BASE = 70_000;
export const PILOT_PEOPLE = 40;
const COMPANIES = FICTITIOUS_COMPANY_REGISTRY.filter((company) => ['FIC-01', 'FIC-02'].includes(company.code));
const byCode = Object.fromEntries(COMPANIES.map((company) => [company.code, company]));
const MAPPED = FICTITIOUS_DEPARTMENTS.slice(0, 6);
const SHIFTS = ['1º turno', '2º turno', 'Comercial'];
const UNITS = ['Unidade Fictícia A', 'Unidade Fictícia B'];
const JOBS = FICTITIOUS_FUNCTIONS.slice(0, 8).map(([, name]) => name);
const pad = (n, size = 3) => String(n).padStart(size, '0');
const brDate = (iso) => iso.split('-').reverse().join('/');
const formatCnpj = (digits) =>
  `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;

/** As 40 pessoas fictícias: FIC-01 (1 a 28) e FIC-02 (29 a 40), todas CLT e ativas. */
export function pilotPeople() {
  return Array.from({ length: PILOT_PEOPLE }, (_, index) => {
    const n = index + 1;
    return {
      n,
      cpf: fictitiousCpf(PILOT_CPF_BASE + n),
      company: n <= 28 ? 'FIC-01' : 'FIC-02',
      registration: `F-${pad(n, 4)}`,
      name: `Pessoa Fictícia ${pad(n)}`,
      admission: `20${20 + (n % 6)}-${pad(((n - 1) % 12) + 1, 2)}-${pad(((n * 7) % 27) + 1, 2)}`,
      job: JOBS[index % JOBS.length],
      department: MAPPED[index % MAPPED.length],
      shift: SHIFTS[index % SHIFTS.length],
      unit: UNITS[index % UNITS.length],
    };
  });
}

const daysOf = (month) => {
  const [year, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return Array.from({ length: last }, (_, index) => `${month}-${pad(index + 1, 2)}`);
};
const weekday = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();

/**
 * AEJ fictício do mês (só a FIC-01: um AEJ por empregador; quem é da FIC-02 fica "sem arquivo de ponto", de propósito).
 * Situações de propósito, para o roteiro: F-0003 falta em dois dias úteis; F-0005 chega 20 min atrasado em três dias; F-0007
 * tem uma marcação ímpar (esqueceu a saída) num dia; os demais, jornada completa de segunda a sexta (08h–12h, 13h–17h).
 */
const workdaysOf = (month) => daysOf(month).filter((day) => ![0, 6].includes(weekday(day)));
/** Dias úteis (índices) das férias da F-0001 no mês do ponto: a 6ª a 10ª útil (roteiro da Meire, passos 3 e 5.3). */
const VACATION_INDEXES = [5, 6, 7, 8, 9];

/**
 * Pedidos fictícios do roteiro da Meire (carga-pilotos-onda2.js, etapa "pedidos-meire"): férias da F-0001 (5 dias úteis, sem
 * marcação no AEJ nesses dias, para a linha do tempo mostrar "Ausência: Férias" sem falta) e folga abonada da F-0002.
 */
export function pilotRequests(month) {
  const workdays = workdaysOf(month);
  return {
    vacation: {
      registration: 'F-0001',
      name: 'Pessoa Fictícia 001',
      from: workdays[VACATION_INDEXES[0]],
      to: workdays[VACATION_INDEXES.at(-1)],
    },
    dayOff: { registration: 'F-0002', name: 'Pessoa Fictícia 002', from: workdays[12], to: workdays[12] },
  };
}

export function pilotAej(month, { broken = false } = {}) {
  const people = pilotPeople().filter((person) => person.company === 'FIC-01');
  const workdays = workdaysOf(month);
  const punches = [];
  for (const person of people) {
    const bond = String(person.n);
    workdays.forEach((day, index) => {
      if (person.n === 3 && (index === 4 || index === 11)) return; // faltas
      if (person.n === 1 && VACATION_INDEXES.includes(index)) return; // férias da F-0001 (pilotRequests)
      const late = person.n === 5 && [2, 8, 14].includes(index);
      const at = (time) => `${day}T${time}:00-0300`;
      punches.push({ bond, at: at(late ? '08:20' : '07:58'), kind: 'E', seq: 1, schedule: 'H1' });
      punches.push({ bond, at: at('12:00'), kind: 'S', seq: 1, schedule: '' });
      punches.push({ bond, at: at('13:00'), kind: 'E', seq: 2, schedule: '' });
      if (person.n === 7 && index === 6) return; // marcação ímpar
      punches.push({ bond, at: at('17:02'), kind: 'S', seq: 2, schedule: '' });
    });
  }

  const days = daysOf(month);
  return buildAej({
    employer: byCode['FIC-01'].establishment,
    from: days[0],
    to: days[days.length - 1],
    bonds: people.map((person) => ({ id: String(person.n), cpf: person.cpf })),
    punches,
    ...(broken ? { trailer: '99|1|1|1|1|1|0|0|1' } : {}), // totais que não batem: o arquivo é recusado inteiro
  });
}

/** PDF mínimo e válido, só com um texto fictício (sem dado pessoal); com "padding", passa do tamanho pedido. */
export function fictitiousPdf(text, padding = 0) {
  const stream = `BT /F1 18 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((object, index) => {
    offsets.push(body.length);
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  if (padding > 0) body += `%${'0'.repeat(padding)}\n`; // comentário: não muda o conteúdo da página
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

const workbook = (rows, name) => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
};

/** Gera o kit na pasta; devolve os nomes dos arquivos. */
export function writePilotKit(out, month) {
  const people = pilotPeople();
  mkdirSync(out, { recursive: true });
  const files = [];
  const save = (name, bytes) => {
    writeFileSync(join(out, name), bytes);
    files.push(name);
  };

  save(
    '01-empresas-do-grupo-ficticias.xlsx',
    workbook(
      [
        ['Código da empresa', 'Nome', 'Empregador (raiz do CNPJ)', 'Estabelecimento (CNPJ completo)'],
        ...COMPANIES.map((company) => [company.code, company.name, company.cnpjRoot, formatCnpj(company.establishment)]),
      ],
      'Empresas',
    ),
  );
  save(
    '02-de-para-departamentos.xlsx',
    workbook(
      [['Departamento', 'Centro de custo'], ...MAPPED.map((department, index) => [department, FICTITIOUS_COST_CENTERS[index]])],
      'DE PARA',
    ),
  );
  save(
    '03-colaboradores-ficticios.xlsx',
    workbook(
      [
        ['cpf', 'empresa', 'matrícula', 'nome', 'admissão', 'função', 'vínculo', 'departamento', 'turno', 'unidade', 'situação'],
        ...people.map((p) => [
          p.cpf,
          p.company,
          p.registration,
          p.name,
          brDate(p.admission),
          p.job,
          'CLT',
          p.department,
          p.shift,
          p.unit,
          'ativo',
        ]),
      ],
      'Colaboradores',
    ),
  );
  // saldos: todos, menos F-0010 (fica "sem saldo", para o passo do roteiro); F-0001 com 30 dias, F-0002 com 12 (abaixo de 30)
  const reference = `${month}-01`;
  const balances = people
    .filter((p) => p.n !== 10)
    .map((p) => [p.cpf, p.company, String(p.n === 2 ? 12 : p.n % 4 === 0 ? 60 : 30), brDate(reference)]);
  save(
    '04-saldos-ferias-ficticios.csv',
    Buffer.from(`CPF;Empresa;Saldo (dias);Data de referência\r\n${balances.map((row) => row.join(';')).join('\r\n')}\r\n`, 'utf8'),
  );
  save('05-aej-ficticio.txt', Buffer.from(pilotAej(month), 'latin1'));
  save('06-aej-com-erro.txt', Buffer.from(pilotAej(month, { broken: true }), 'latin1'));
  // roteiro da Ivonilda (18/01): anexo do afastamento — um PDF de exemplo, um de mais de 10 MB e um .docx (formato recusado)
  save('07-anexo-exemplo-ficticio.pdf', fictitiousPdf('DOCUMENTO FICTICIO DE TESTE - SEM DADO PESSOAL'));
  save('08-anexo-grande-ficticio.pdf', fictitiousPdf('DOCUMENTO FICTICIO GRANDE', 11 * 1024 * 1024));
  save('09-documento-ficticio.docx', Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), Buffer.alloc(512)])); // não é PDF, JPG nem PNG

  const { vacation } = pilotRequests(month);
  const readme = [
    `KIT DOS PILOTOS DA ONDA 2 (férias e ponto) — DADOS 100% FICTÍCIOS. Mês do ponto: ${month}.`,
    'Gerado por: node scripts/gerar-kit-pilotos-onda2.js. NADA foi carregado: a carga é feita pelas telas da instância dos pilotos,',
    'nesta ordem, com aprovação (quem envia não aprova). Checklist completo: docs/homologacao/pilotos-onda2-preparacao.md.',
    '',
    '1. 01-empresas-do-grupo-ficticias.xlsx — Empresas do grupo (FIC-01 e FIC-02), pela tela.',
    `2. 02-de-para-departamentos.xlsx — Cadastros do RH › DE → PARA › Carregar planilha. ${MAPPED.length} Departamentos → centros de custo do simulador.`,
    `3. 03-colaboradores-ficticios.xlsx — Importar colaboradores, origem "Dados fictícios". ${PILOT_PEOPLE} pessoas (F-0001 a F-0028 na FIC-01; F-0029 a F-0040 na FIC-02), todas CLT.`,
    '4. 04-saldos-ferias-ficticios.csv — Férias e ausências › Saldos de férias › carregar (é o passo 2 do roteiro da Meire: NÃO carregar antes).',
    '5. 05-aej-ficticio.txt — Ponto e ocorrências › Importar arquivo, origem "fictício" (é o passo 4 do roteiro da Meire: NÃO carregar antes).',
    '   De propósito: F-0003 falta em 2 dias úteis; F-0005 chega 20 min atrasado em 3 dias; F-0007 tem uma marcação ímpar; FIC-02 sem arquivo.',
    `   F-0001 sem marcação de ${vacation.from} a ${vacation.to}: são as férias pedidas pela carga (etapa pedidos-meire), depois dos saldos.`,
    '6. 06-aej-com-erro.txt — o mesmo arquivo com o rodapé errado: tem de ser recusado inteiro (passo do roteiro).',
    '7 a 9. Anexos do roteiro da Ivonilda (18/01): 07 é aceito; 08 passa de 10 MB e 09 é .docx (os dois têm de ser recusados).',
    'Saldos: F-0010 sem saldo; F-0002 com 12 dias; múltiplos de 4 com 60 dias (acima do limite proposto de 30, AM-5); os demais 30.',
  ];
  writeFileSync(join(out, '00-LEIA-ME.txt'), `${readme.join('\r\n')}\r\n`, 'utf8');
  return files;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain) {
  const arg = (name) => {
    const index = process.argv.indexOf(name);
    return index > 0 ? process.argv[index + 1] : null;
  };
  const out = arg('--pasta');
  const month = arg('--mes') ?? '2026-12';
  if (!out) {
    console.error('Informe a pasta de destino (fora do repositório): --pasta <caminho>');
    process.exit(1);
  }

  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    console.error('--mes deve ser AAAA-MM (ex.: 2026-12).');
    process.exit(1);
  }

  const files = writePilotKit(out, month);
  console.log(`Kit em ${out}: ${files.length} arquivos + 00-LEIA-ME.txt (só dados fictícios).`);
}
