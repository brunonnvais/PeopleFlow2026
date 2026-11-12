// 1.2-esocial-custo — Validação LOCAL de um pacote do eSocial, em modo SOMENTE LEITURA: lê os .zip de uma pasta, monta a
// competência como o importador e imprime SÓ agregados (contagens, tempo e diferenças em R$ por empresa, citada pela posição).
// Nada é gravado; nenhum nome, CPF, matrícula ou valor individual é impresso. O cadastro para o "fora do cadastro" vem, se
// pedido, pela entrada padrão (consulta só leitura, separada por TAB: "C código raiz estabelecimento" para as empresas e
// "P cpf matrícula empresa admissão" para as pessoas ativas), e fica só na memória. Ligação: CPF + empresa (D55; a empresa
// pelo estabelecimento), matrícula só no desempate (core/personnel-cost/cost-registry.js).
// Uso: node scripts/custo-validar-pacote.js <pasta-com-os-zip> [--cadastro-stdin]
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readCostPackage } from '../src/server/adapters/esocial-xml/esocial-cost-package.js';
import { assembleCompetence, competenceOf } from '../src/server/core/personnel-cost/cost-package.js';
import { companyResolver, registryMatcher } from '../src/server/core/personnel-cost/cost-registry.js';

const [folder, flag] = process.argv.slice(2);
if (!folder) {
  console.error('Uso: node scripts/custo-validar-pacote.js <pasta-com-os-zip> [--cadastro-stdin]');
  process.exit(1);
}

const started = Date.now();
const registry = flag === '--cadastro-stdin';
const companies = [];
const people = [];
if (registry) {
  for (const line of readFileSync(0, 'utf8').split(/\r?\n/)) {
    const [kind, ...fields] = line.split('\t');
    if (kind === 'C') companies.push({ code: fields[0], cnpjRoot: fields[1], establishment: fields[2] });
    if (kind === 'P' && /^\d{11}$/.test(fields[0] ?? '')) {
      people.push({ id: String(people.length), cpf: fields[0], registration: fields[1], companyCode: fields[2], admissionDate: fields[3] });
    }
  }
}

const uploads = readdirSync(folder)
  .filter((name) => /\.(zip|xml)$/i.test(name))
  .map((name) => ({ name, bytes: readFileSync(join(folder, name)) }));
const read = await readCostPackage(uploads, { maxUploadBytes: 1024 * 1024 * 1024 });
const readMs = Date.now() - started;
const { predominant, periods } = competenceOf(read.events.filter((event) => event.type === 'S-1200'));
const matcher = registryMatcher(people, { competence: predominant, admissions: read.admissions });
const assembled = assembleCompetence(read.events, {
  competence: predominant,
  registry: registry ? matcher.match : () => null,
  companyOf: companyResolver(companies),
});
const terminated = new Set(read.terminations.map((item) => item.cpf));
const admitted = new Set(read.admissions.map((item) => item.cpf));
const knownCpf = new Set(people.map((person) => person.cpf));
const outside = assembled.rows.filter((row) => !row.inRegistry);
const companyCount = {};
for (const row of assembled.rows)
  companyCount[row.companyCode ?? 'sem empresa'] = (companyCount[row.companyCode ?? 'sem empresa'] ?? 0) + 1;
const reais = (cents) => (cents === null ? 'sem retorno' : (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const diff = (a, b) => (a === null || b === null ? 'sem retorno' : reais(a - b));
const reasons = {};
for (const item of read.rejected) {
  const key = item.reason.replace(/"[^"]*"/g, '"…"').slice(0, 140);
  reasons[key] = (reasons[key] ?? 0) + 1;
}

const report = {
  pacotes: read.packages.length,
  arquivos: read.files,
  usadosPorEvento: read.counts,
  ignoradosPorTipo: read.ignored,
  rejeitados: read.rejected.length,
  motivosDeRejeicao: reasons,
  semEsquemaXsd: read.withoutSchema,
  competencia: predominant,
  competenciasNosS1200: periods.map(({ period, count }) => `${period}: ${count}`),
  s1200: assembled.stats,
  trabalhadores: assembled.rows.length,
  rubricasUsadas: assembled.rubrics.length,
  rubricasSemClassificacao: assembled.unclassified.length,
  rubricasPorOrigem: assembled.rubrics.reduce((bag, item) => {
    const source = item.rubric?.source ?? 'desconhecida';
    bag[source] = (bag[source] ?? 0) + 1;
    return bag;
  }, {}),
  linhasPorEmpresa: companyCount,
  casamCpfEmpresa: registry ? assembled.rows.length - assembled.outsideRegistry : 'cadastro não informado',
  foraDoCadastro: registry ? assembled.outsideRegistry : 'cadastro não informado',
  foraDetalhe: registry
    ? {
        comS2299NoPacote: outside.filter((row) => terminated.has(row.cpf)).length,
        cpfForaDaBaseDeAtivos: outside.filter((row) => !knownCpf.has(row.cpf)).length,
        cpfNaBaseMasEmOutraEmpresa: outside.filter((row) => knownCpf.has(row.cpf)).length,
        semS2299MasComS2200NoPacote: outside.filter((row) => !terminated.has(row.cpf) && admitted.has(row.cpf)).length,
      }
    : null,
  vinculos: registry ? matcher.stats : null,
  tempoLeituraMs: readMs,
  tempoTotalMs: Date.now() - started,
  conferenciaPorEmpresa: assembled.companies.map((company, index) => ({
    empresa: index + 1,
    trabalhadores: company.workers,
    baseInss: {
      rubricasMenosS5001: diff(company.inssBase.rubrics, company.inssBase.s5001),
      s5001MenosS5011: diff(company.inssBase.s5001, company.inssBase.s5011),
    },
    inssSegurado: {
      rubricasMenosS5001: diff(company.inss.rubrics, company.inss.s5001),
      s5001MenosS5011: diff(company.inss.s5001, company.inss.s5011),
    },
    inssCalculado: { s5001MenosS5011: diff(company.inssCalculated.s5001, company.inssCalculated.s5011) },
    baseFgts: { rubricasMenosS5003: diff(company.fgtsBase.rubrics, company.fgtsBase.s5003) },
    fgts: { calculadoMenosS5003: diff(company.fgts.calculated, company.fgts.s5003) },
  })),
};
console.log(JSON.stringify(report, null, 2));
