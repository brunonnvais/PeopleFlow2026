// Bruno, 10/12 — Quem ainda bate ponto fora do RHiD. Roda NA MÁQUINA de quem tem os arquivos e imprime SÓ totais por
// empresa: CPFs do cadastro sem marcação no AEJ e CPFs do AEJ sem cadastro. Nunca imprime CPF, nome, horário, CNPJ, matrícula
// nem trecho de arquivo. Não grava nada, não chama a rede e não toca no banco. [DECISÃO TÉCNICA DE SEGURANÇA]
//
// Uso (PowerShell, na pasta do projeto):
//   node scripts/comparar-aej-cadastro.js --cadastro "C:\caminho\cadastro.xlsx" [--empresas "C:\caminho\empresas.xlsx"] "C:\caminho\pasta-dos-aej"
//
// - Cadastro: planilha .xlsx (só a 1ª aba) ou CSV com ";", cabeçalho na linha 1, com as colunas "cpf" e "empresa" (a carga de
//   colaboradores ou a exportação da lista). Se houver uma coluna "situação", quem estiver "desligado" fica de fora.
//   Com a coluna "departamento", os sem marcação fora do AEJ saem por departamento (só o nome do departamento).
//   Com a coluna "dispensado de registro de ponto" (sim/não; Bruno, 11/12), os dispensados saem à parte e não contam como
//   "fora do AEJ" (não são ponto fora do RHiD).
// - Empresas (opcional): a planilha "Empresas do grupo" (colunas "código da empresa", "inscrição (estabelecimento)", "dígito
//   verificador" e "nome da empresa"): dá o nome da empresa e liga cada AEJ à empresa pelo estabelecimento do cabeçalho.
//   Do CNPJ só sai a filial e o dígito (ex.: 0001-40).
// - AEJ: arquivos .txt da Portaria 671 (o .p7s da assinatura é ignorado) ou pastas com eles. O .zip precisa ser extraído antes.
// - Arquivo com erro de leitura entra assim mesmo (o que foi lido) e aparece no resumo com o total de erros por código.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { readAej } from '../src/server/core/time-clock/aej-reader.js';
import { parseXlsx } from '../src/server/adapters/xlsx/xlsx-table-reader.js';
import { parseCsv } from '../src/server/adapters/csv/csv-table-reader.js';
import { normalizeText } from '../src/server/core/shared/values.js';
import { compareAejWithRegistry, cpfOf } from './lib/aej-cadastro.js';

const MAX_FILE_BYTES = 50 * 1024 * 1024;

function usage(message) {
  console.error(message);
  console.error(
    'Uso: node scripts/comparar-aej-cadastro.js --cadastro <planilha.xlsx|.csv> [--empresas <planilha.xlsx>] <AEJ.txt ou pasta> [...]',
  );
  process.exit(2);
}

function readTable(path) {
  const bytes = readFileSync(path);
  const table = extname(path).toLowerCase() === '.xlsx' ? parseXlsx(new Uint8Array(bytes)) : parseCsv(bytes.toString('utf8'));
  const header = table.header.map((name) => normalizeText(name).toLowerCase());
  return { table, column: (...names) => header.findIndex((name) => names.includes(name)) };
}

function readCompanies(path) {
  const { table, column } = readTable(path);
  const code = column('codigo da empresa', 'código da empresa');
  const name = column('nome da empresa');
  const inscription = column('inscricao (estabelecimento)', 'inscrição (estabelecimento)');
  const digit = column('digito verificador', 'dígito verificador');
  if (code < 0 || name < 0) usage('A planilha de empresas precisa das colunas "código da empresa" e "nome da empresa".');
  return table.records.map((record) => {
    const raw = `${inscription < 0 ? '' : (record.values[inscription] ?? '')}${digit < 0 ? '' : (record.values[digit] ?? '')}`.replace(
      /\D/g,
      '',
    );
    return {
      code: String(record.values[code] ?? '').trim(),
      name: String(record.values[name] ?? '').trim(),
      establishment: raw.length >= 13 && raw.length <= 14 ? raw.padStart(14, '0') : null,
    };
  });
}

function readRegistry(path) {
  const { table, column } = readTable(path);
  const cpf = column('cpf');
  const company = column('empresa', 'codigo da empresa', 'código da empresa');
  const status = column('situacao', 'situação');
  const department = column('departamento');
  const exempt = column('dispensado de registro de ponto', 'dispensado', 'dispensa de registro de ponto');
  if (cpf < 0 || company < 0) usage('O cadastro precisa das colunas "cpf" e "empresa".');
  return table.records.map((record) => ({
    cpf: cpfOf(record.values[cpf]),
    company: String(record.values[company] ?? '').trim() || '(sem empresa)',
    active: status < 0 || !/deslig/i.test(String(record.values[status] ?? '')),
    department: department < 0 ? null : String(record.values[department] ?? '').trim() || null,
    exempt: exempt >= 0 && /^(sim|s|x|true|1)$/i.test(String(record.values[exempt] ?? '').trim()),
  }));
}

function aejPaths(paths) {
  const found = [];
  for (const path of paths) {
    if (statSync(path).isDirectory()) {
      for (const name of readdirSync(path).sort()) if (extname(name).toLowerCase() === '.txt') found.push(join(path, name));
    } else if (extname(path).toLowerCase() !== '.p7s') found.push(path);
  }

  return found;
}

const args = process.argv.slice(2);
const at = args.indexOf('--cadastro');
if (at < 0 || !args[at + 1]) usage('Falta o cadastro (--cadastro).');
const registryPath = args[at + 1];
const companiesAt = args.indexOf('--empresas');
if (companiesAt >= 0 && !args[companiesAt + 1]) usage('Falta a planilha de empresas depois de --empresas.');
const skip = new Set([at, at + 1, ...(companiesAt >= 0 ? [companiesAt, companiesAt + 1] : [])]);
const inputs = args.filter((_value, index) => !skip.has(index));
if (inputs.length === 0) usage('Falta pelo menos um arquivo AEJ (ou uma pasta).');

const files = [];
const summary = [];
for (const [index, path] of aejPaths(inputs).entries()) {
  if (statSync(path).size > MAX_FILE_BYTES) {
    summary.push(`Arquivo ${index + 1}: grande demais (mais de 50 MB), ignorado.`);
    continue;
  }

  const text = readFileSync(path).toString('latin1');
  if (!text.startsWith('01|')) {
    summary.push(`Arquivo ${index + 1}: não é um AEJ (não começa pelo registro 01), ignorado.`);
    continue;
  }

  const parsed = readAej(text);
  files.push({ parsed });
  const errors = new Map();
  for (const error of parsed.errors) errors.set(error.code, (errors.get(error.code) ?? 0) + 1);
  summary.push(
    `Arquivo ${index + 1}: marcações ${parsed.punches.length}; ausências ${parsed.absences.length}; erros ${parsed.errors.length}` +
      (errors.size ? ` (${[...errors.entries()].map(([code, count]) => `${code}×${count}`).join(', ')})` : '') +
      (parsed.header?.period ? `; período ${parsed.header.period.from} a ${parsed.header.period.to}` : ''),
  );
}

if (files.length === 0) usage('Nenhum AEJ lido.');
const result = compareAejWithRegistry({
  files,
  people: readRegistry(registryPath),
  companies: companiesAt >= 0 ? readCompanies(args[companiesAt + 1]) : [],
});

const list = (items, key) => items.map((item) => `${item[key]}: ${item.count}`).join('; ') || 'nenhum';
const out = ['=== AEJ × cadastro (só totais) ===', ...summary, ''];
out.push('Cadastro (ativos), por empresa: com marcação no AEJ | SEM marcação no AEJ');
for (const item of result.registry) {
  out.push(
    `  ${item.company}${item.name ? ` — ${item.name}` : ''}: ${item.active} ativos — com marcação ${item.withPunch} | sem marcação ${item.withoutPunch}`,
  );
  if (item.withoutPunch === 0) continue;
  const codes = Object.entries(item.absenceCodes)
    .sort()
    .map(([code, count]) => `código ${code}: ${count}`)
    .join(', ');
  out.push(
    `    no AEJ (03) sem marcação no período: ${item.inAejNoPunch}; destes, com registro 07: ${item.inAejNoPunchWithAbsence}${codes ? ` (${codes})` : ''}`,
    `    fora do AEJ: ${item.notInAej} — por departamento: ${list(item.notInAejByDepartment, 'department')}`,
    // Bruno, 11/12: dispensados de registro de ponto à parte (não são "fora do RHiD")
    `    dispensados de registro de ponto sem marcação: ${item.exemptNoPunch} — por departamento: ${list(item.exemptNoPunchByDepartment, 'department')}`,
  );
}

out.push('', `Dispensados de registro de ponto no cadastro (ativos): ${result.registry.reduce((sum, item) => sum + item.exempt, 0)}`);

out.push('', 'AEJ, por empresa do arquivo: CPFs no AEJ | SEM cadastro | no cadastro de outra empresa');
for (const item of result.aej) {
  out.push(
    `  ${item.company} (${item.files} arquivo(s)): ${item.cpfs} CPFs com marcação ou ausência — sem cadastro ${item.noRegistry} | de outra empresa ${item.otherCompany}; vínculos (03) ${item.bonds}, sem marcação no período ${item.bondsWithoutPunches} (não é falta)`,
  );
}

out.push('', `No AEJ de um estabelecimento e no cadastro de outra empresa: ${list(result.crossCompany, 'pair')}`);
out.push('', `Empresas do cadastro com zero marcações no AEJ: ${result.companiesWithoutPunches.length}`);
for (const code of result.companiesWithoutPunches) {
  const item = result.registry.find((entry) => entry.company === code);
  out.push(
    `  ${code}${item.name ? ` — ${item.name}` : ''}: ${item.active} ativos — por departamento: ${list(item.byDepartment, 'department')}`,
  );
}

out.push('', `Fora da conta: ${result.ignored.inactive} desligados no cadastro; ${result.ignored.invalidCpf} linhas sem CPF válido.`);
console.log(out.join('\n'));
