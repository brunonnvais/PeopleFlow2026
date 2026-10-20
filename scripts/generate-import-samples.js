// F40 fase A — Gera os arquivos FICTÍCIOS de importação em exemplos-importacao/ (pasta no .gitignore; a varredura de
// segredos do ci também a lê). Uso: npm run import:exemplos. Nenhum dado real.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { importSamples, importSamplesReadme } from './lib/import-samples.js';
import { deParaSamples } from './lib/de-para-samples.js';
import { functionSamples } from './lib/function-samples.js';

export const SAMPLES_DIR = resolve('exemplos-importacao');

rmSync(SAMPLES_DIR, { recursive: true, force: true });
mkdirSync(SAMPLES_DIR, { recursive: true });
const samples = importSamples();
const dePara = deParaSamples(); // 1.1-A10: planilha do DE → PARA e carga pelo Departamento
const functions = functionSamples(); // 1.1-A13: tabela de funções do Alterdata (fictícia)
for (const sample of [...samples, ...dePara, ...functions]) {
  writeFileSync(join(SAMPLES_DIR, sample.name), sample.bytes);
  console.log(`${sample.name} (${sample.bytes.length.toLocaleString('pt-BR')} bytes)`);
}

const readme = [
  ...importSamplesReadme(samples),
  '',
  'DE → PARA DE CENTROS DE CUSTO (1.1-A10)',
  ...dePara.map((sample) => `${sample.name}: ${sample.description}`),
  '',
  'TABELA DE FUNÇÕES DO ALTERDATA (1.1-A13)',
  ...functions.map((sample) => `${sample.name}: ${sample.description}`),
];
writeFileSync(join(SAMPLES_DIR, 'LEIA-ME.txt'), `${readme.join('\r\n')}\r\n`, 'utf8');
console.log(`Pasta: ${SAMPLES_DIR}`);
