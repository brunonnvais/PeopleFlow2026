// F40 fase A — Gera os arquivos FICTÍCIOS de importação em exemplos-importacao/ (pasta no .gitignore; a varredura de
// segredos do ci também a lê). Uso: npm run import:exemplos. Nenhum dado real.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { importSamples, importSamplesReadme } from './lib/import-samples.js';

export const SAMPLES_DIR = resolve('exemplos-importacao');

rmSync(SAMPLES_DIR, { recursive: true, force: true });
mkdirSync(SAMPLES_DIR, { recursive: true });
const samples = importSamples();
for (const sample of samples) {
  writeFileSync(join(SAMPLES_DIR, sample.name), sample.bytes);
  console.log(`${sample.name} (${sample.bytes.length.toLocaleString('pt-BR')} bytes)`);
}

writeFileSync(join(SAMPLES_DIR, 'LEIA-ME.txt'), `${importSamplesReadme(samples).join('\r\n')}\r\n`, 'utf8');
console.log(`Pasta: ${SAMPLES_DIR}`);
