// F41 fase A — Gera os XML FICTÍCIOS da checagem eSocial em exemplos-esocial/ (pasta no .gitignore; a varredura de segredos
// do ci também a lê). Uma subpasta por cenário: envie todos os arquivos da subpasta juntos. Uso: npm run esocial:exemplos.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { esocialSamples } from './lib/esocial-samples.js';

const SAMPLES_DIR = resolve('exemplos-esocial');

rmSync(SAMPLES_DIR, { recursive: true, force: true });
const readme = [
  'XML FICTÍCIOS para testar a checagem eSocial (F41 fase A). Gerados por npm run esocial:exemplos.',
  'Envie TODOS os arquivos de uma subpasta juntos. CPF com dígito inválido; matrículas do seed fictício.',
  '',
];
for (const sample of esocialSamples()) {
  const folder = join(SAMPLES_DIR, sample.folder);
  mkdirSync(folder, { recursive: true });
  for (const item of sample.files) writeFileSync(join(folder, item.name), item.bytes);
  readme.push(`${sample.folder}: ${sample.description}`, `  Esperado: ${sample.expected}`);
  console.log(`${sample.folder} (${sample.files.length} arquivo(s))`);
}

writeFileSync(join(SAMPLES_DIR, 'LEIA-ME.txt'), `${readme.join('\r\n')}\r\n`, 'utf8');
console.log(`Pasta: ${SAMPLES_DIR}`);
