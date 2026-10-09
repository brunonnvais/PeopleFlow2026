// F40 fase A — Gera os arquivos FICTÍCIOS de importação em exemplos-importacao/ (pasta no .gitignore; a varredura de
// segredos do ci também a lê). Uso: npm run import:exemplos. Nenhum dado real.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { importSamples } from './lib/import-samples.js';

export const SAMPLES_DIR = resolve('exemplos-importacao');

rmSync(SAMPLES_DIR, { recursive: true, force: true });
mkdirSync(SAMPLES_DIR, { recursive: true });
const readme = ['Arquivos FICTÍCIOS para testar a prévia da importação (F40 fase A). Gerados por npm run import:exemplos.', ''];
for (const sample of importSamples()) {
  writeFileSync(join(SAMPLES_DIR, sample.name), sample.bytes);
  readme.push(`${sample.name}: ${sample.description}`);
  console.log(`${sample.name} (${sample.bytes.length.toLocaleString('pt-BR')} bytes)`);
}

writeFileSync(join(SAMPLES_DIR, 'LEIA-ME.txt'), `${readme.join('\r\n')}\r\n`, 'utf8');
console.log(`Pasta: ${SAMPLES_DIR}`);
