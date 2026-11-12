// 1.2-esocial-custo — Validação LOCAL de um pacote do eSocial, em modo SOMENTE LEITURA: lê os .zip de uma pasta, monta a
// competência como o importador e imprime SÓ agregados (contagens, tempo e diferenças em R$ por empresa, citada pela posição).
// Nada é gravado; nenhum nome, CPF, matrícula ou valor individual é impresso. O cadastro para o "fora do cadastro" vem, se
// pedido, pela entrada padrão (linhas "cpf;matrícula", de uma consulta só leitura), e fica só na memória.
// Uso: node scripts/custo-validar-pacote.js <pasta-com-os-zip> [--cadastro-stdin]
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readCostPackage } from '../src/server/adapters/esocial-xml/esocial-cost-package.js';
import { assembleCompetence, competenceOf } from '../src/server/core/personnel-cost/cost-package.js';
import { registrationKey } from '../src/server/core/personnel-cost/cost-rules.js';

const [folder, flag] = process.argv.slice(2);
if (!folder) {
  console.error('Uso: node scripts/custo-validar-pacote.js <pasta-com-os-zip> [--cadastro-stdin]');
  process.exit(1);
}

const started = Date.now();
let registry = null;
if (flag === '--cadastro-stdin') {
  registry = new Set();
  for (const line of readFileSync(0, 'utf8').split(/\r?\n/)) {
    const [cpf, registration] = line.split(';');
    if (/^\d{11}$/.test(cpf ?? '')) registry.add(`${cpf}|${registrationKey(registration)}`);
  }
}

const uploads = readdirSync(folder)
  .filter((name) => /\.(zip|xml)$/i.test(name))
  .map((name) => ({ name, bytes: readFileSync(join(folder, name)) }));
const read = await readCostPackage(uploads, { maxUploadBytes: 1024 * 1024 * 1024 });
const readMs = Date.now() - started;
const { predominant, periods } = competenceOf(read.events.filter((event) => event.type === 'S-1200'));
const assembled = assembleCompetence(read.events, {
  competence: predominant,
  registry: registry ? (cpf, registration) => (registry.has(`${cpf}|${registrationKey(registration)}`) ? {} : null) : () => null,
});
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
  foraDoCadastro: registry ? assembled.outsideRegistry : 'cadastro não informado',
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
