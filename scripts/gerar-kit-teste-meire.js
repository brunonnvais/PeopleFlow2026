// Onda 1 (Bruno, 27/10: só dados FICTÍCIOS na máquina da homologação provisória) — Gera o kit de arquivos do teste da Meire
// (04/11): empresas do grupo, DE → PARA, planilha de colaboradores pelo Departamento, tabela de funções e os XML do eSocial
// (S-2200, S-2299, S-1200) que conversam com a planilha, com 3 divergências de propósito. Tudo inventado; nada é carregado
// (a carga é o teste). Uso: node scripts/gerar-kit-teste-meire.js [--pasta <destino>]
// Roteiro: docs/homologacao/roteiro-teste-meire-ficticio.md (o teste de 04/11 passou a ser com dados reais no 8443:
// roteiro-teste-meire-04-11.md; este kit continua para QA no dev).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as XLSX from 'xlsx';
import { FICTITIOUS_COMPANY_REGISTRY, fictitiousCpf } from './lib/fictitious-collaborators.js';
import { FICTITIOUS_COST_CENTERS } from './lib/fictitious-cost-centers.js';
import { FICTITIOUS_DEPARTMENTS, UNMAPPED_DEPARTMENT } from './lib/de-para-samples.js';
import { FICTITIOUS_FUNCTIONS, functionSamples } from './lib/function-samples.js';
import { s1200, s2200, s2299 } from './lib/esocial-samples.js';

const argFolder = process.argv.indexOf('--pasta');
const out = argFolder > 0 ? process.argv[argFolder + 1] : 'C:\\Users\\bsnovais\\INFORMAÇÕES GERAIS PEOPLEFLOW\\teste-meire';
const CPF_BASE = 60_000; // faixa própria (as outras amostras vão até 40.000 + 10)
const PEOPLE = 30;
const COMPANIES = FICTITIOUS_COMPANY_REGISTRY.filter((company) => ['FIC-01', 'FIC-02', 'FIC-03', 'FIC-04'].includes(company.code));
const byCode = Object.fromEntries(COMPANIES.map((company) => [company.code, company]));
const MAPPED = FICTITIOUS_DEPARTMENTS.slice(0, 8); // 8 Departamentos com correspondência no DE → PARA
const SHIFTS = ['1º turno', '2º turno', '3º turno', 'Comercial'];
const UNITS = ['Unidade Fictícia A', 'Unidade Fictícia B', 'Unidade Fictícia C'];
const JOBS = FICTITIOUS_FUNCTIONS.slice(0, 10).map(([, name]) => name);
/** Divergências de propósito na checagem do eSocial (o gabarito vai para o Bruno, não para a planilha). */
const DIVERGENT = Object.freeze({ job: 4, admission: 6, withoutAdmission: 8, terminationWhileActive: 12 });

const workbook = (rows, name) => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
};
const pad = (n) => String(n).padStart(3, '0');
const isoDate = (n) => `2024-${String(((n - 1) % 12) + 1).padStart(2, '0')}-${String(((n * 7) % 27) + 1).padStart(2, '0')}`;
const brDate = (iso) => iso.split('-').reverse().join('/');
const formatCnpj = (digits) =>
  `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;

// colaboradores: FIC-01 (1 a 20) e FIC-02 (21 a 30); 2 sem correspondência no DE → PARA (viram pendência); 2 afastados
const people = Array.from({ length: PEOPLE }, (_, index) => {
  const n = index + 1;
  const company = n <= 20 ? 'FIC-01' : 'FIC-02';
  return {
    n,
    cpf: fictitiousCpf(CPF_BASE + n),
    company,
    registration: `KIT-${pad(n)}`,
    name: `Pessoa Fictícia K${pad(n)}`,
    admission: isoDate(n),
    job: JOBS[index % JOBS.length],
    department: n === 15 || n === 25 ? UNMAPPED_DEPARTMENT : MAPPED[index % MAPPED.length],
    shift: SHIFTS[index % SHIFTS.length],
    unit: UNITS[index % UNITS.length],
    status: n === 10 || n === 20 ? 'afastado' : 'ativo',
  };
});

mkdirSync(join(out, '05-esocial-xml'), { recursive: true });
const files = [];
const save = (name, bytes) => {
  writeFileSync(join(out, name), bytes);
  files.push(name);
};

// 1) empresas do grupo (para cadastrar pela tela, na seção 5 do roteiro fictício)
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

// 2) DE → PARA: os 8 Departamentos da planilha → centros de custo ATIVOS do simulador (a cópia fictícia da homologação)
save(
  '02-de-para-departamentos.xlsx',
  workbook(
    [['Departamento', 'Centro de custo'], ...MAPPED.map((department, index) => [department, FICTITIOUS_COST_CENTERS[index]])],
    'DE PARA',
  ),
);

// 3) colaboradores pelo Departamento (como o relatório do Alterdata: sem a coluna "centro de custo"), sem salário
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
        p.status,
      ]),
    ],
    'Colaboradores',
  ),
);

// 4) tabela de funções do Alterdata (fictícia, a mesma das amostras da A13)
save('04-funcoes-alterdata-ficticia.xlsx', functionSamples()[0].bytes);

// 5) XML do eSocial: S-2200 de todos (menos 1), com 2 diferentes; S-2299 de 1 ativo; S-1200 de 6 (um deles é o sem S-2200:
// com a P-44 em aberto, a checagem só compara quem aparece em algum arquivo do envio)
const keyOf = (p) => ({ cpf: p.cpf, employer: byCode[p.company].cnpjRoot, establishment: byCode[p.company].establishment });
let sequence = 0;
const eventId = () => `ID1${'9'.repeat(13)}${String((sequence += 1)).padStart(20, '0')}`;
for (const p of people) {
  if (p.n === DIVERGENT.withoutAdmission) continue;
  const admission = p.n === DIVERGENT.admission ? '2024-01-31' : p.admission;
  const job = p.n === DIVERGENT.job ? 'ASSISTENTE DE LOGISTICA' : p.job;
  save(
    `05-esocial-xml/S-2200-${p.registration}.xml`,
    Buffer.from(s2200({ id: eventId(), registration: p.registration, admissionDate: admission, jobTitle: job, ...keyOf(p) }), 'utf8'),
  );
}

const ended = people.find((p) => p.n === DIVERGENT.terminationWhileActive);
// o S-2299 não traz o estabelecimento (só o empregador)
save(
  `05-esocial-xml/S-2299-${ended.registration}.xml`,
  Buffer.from(
    s2299({
      id: eventId(),
      registration: ended.registration,
      terminationDate: '2026-09-30',
      cpf: ended.cpf,
      employer: byCode[ended.company].cnpjRoot,
    }),
    'utf8',
  ),
);
for (const p of people.filter((item) => [1, 2, 3, DIVERGENT.withoutAdmission, 21, 22].includes(item.n))) {
  save(
    `05-esocial-xml/S-1200-${p.registration}-2026-09.xml`,
    Buffer.from(s1200({ id: eventId(), registration: p.registration, ...keyOf(p) }), 'utf8'),
  );
}

const company = (code) => `${code} (${byCode[code].name})`;
const readme = [
  'KIT DO TESTE DA MEIRE (04/11/2026) — DADOS 100% FICTÍCIOS (nenhuma pessoa, CPF, CNPJ ou salário real).',
  'Gerado por: node scripts/gerar-kit-teste-meire.js. Nada foi carregado no sistema: a carga é o próprio teste.',
  '',
  'ORDEM DE USO (o roteiro fictício diz quem faz cada passo):',
  `1. 01-empresas-do-grupo-ficticias.xlsx — cadastrar pela tela "Empresas do grupo" (DP pede, RH aprova): ${COMPANIES.map((item) => item.code).join(', ')}. FIC-03 e FIC-04 são matriz e filial com a mesma raiz.`,
  `2. 02-de-para-departamentos.xlsx — Cadastros do RH › DE → PARA › Carregar planilha (DP envia, RH aprova). ${MAPPED.length} Departamentos → centros de custo do simulador.`,
  `3. 03-colaboradores-ficticios.xlsx — Importar colaboradores (RH envia, DP confere e aprova). ${PEOPLE} pessoas em ${company('FIC-01')} e ${company('FIC-02')}, todas CLT. Duas têm o Departamento "${UNMAPPED_DEPARTMENT}" (sem DE → PARA): entram sem centro de custo e aparecem em Pendências. Origem do arquivo: FICTÍCIO.`,
  '4. 04-funcoes-alterdata-ficticia.xlsx — Cargos e salários › Carregar funções do Alterdata (RH envia, outra pessoa do RH aprova).',
  '5. 05-esocial-xml — Checagem eSocial: escolher TODOS os arquivos da pasta juntos (depois da carga do passo 3 e das empresas do passo 1). Origem: FICTÍCIO.',
  '',
  'O gabarito da checagem está em 99-gabarito-esocial.txt (para o Bruno; a Meire confere sem ele).',
];
writeFileSync(join(out, '00-LEIA-ME.txt'), `${readme.join('\r\n')}\r\n`, 'utf8');
const answer = [
  'GABARITO DA CHECAGEM DO eSOCIAL (kit fictício). Esperado: 36 arquivos lidos, 3 divergências e 7 avisos (1 pendente de classificação + 6 do S-1200).',
  `- Função diferente: KIT-${pad(DIVERGENT.job)} — cadastro "${people[DIVERGENT.job - 1].job}", eSocial "ASSISTENTE DE LOGISTICA".`,
  `- Data de admissão diferente: KIT-${pad(DIVERGENT.admission)} — cadastro ${brDate(people[DIVERGENT.admission - 1].admission)}, eSocial 31/01/2024.`,
  `- Admitido sem S-2200: KIT-${pad(DIVERGENT.withoutAdmission)} — está na planilha e tem S-1200, mas não há S-2200 dele no kit.`,
  `- Pendente de classificação (P-46), não é divergência: S-2299 de KIT-${pad(DIVERGENT.terminationWhileActive)}, que está ativo no cadastro.`,
  '- Os 6 S-1200 (KIT-001, 002, 003, 008, 021, 022) dão o aviso "comparação de salário pendente (P-28)": não é divergência.',
  '- Regra de teste (P-44 em aberto): a checagem só compara quem aparece em algum arquivo do envio. Quem não tem nenhum XML não entra.',
  '- Se a Meire desligar alguém no passo 3.10 do roteiro fictício e a checagem rodar depois, essa pessoa aparece como "Desligado sem S-2299" (esperado).',
];
writeFileSync(join(out, '99-gabarito-esocial.txt'), `${answer.join('\r\n')}\r\n`, 'utf8');
console.log(`Kit em ${out}: ${files.length} arquivos + 00-LEIA-ME.txt e 99-gabarito-esocial.txt`);
