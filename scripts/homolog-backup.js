// b10 — Cópia de segurança CIFRADA do banco da homologação e teste de restauração (roteiro de subida, seção 6).
//   backup:   node --env-file=.env scripts/homolog-backup.js backup  --destino <pasta>
//   conferir: node --env-file=.env scripts/homolog-backup.js conferir --arquivo <copia.pfbak>
// "backup" gera o dump dentro do container do MySQL da homologação e o grava cifrado (AES-256-GCM, chave de
// PF_BACKUP_KEY, 32 bytes em base64url, só no .env da homologação). "conferir" decifra, restaura num banco TEMPORÁRIO
// (pf_homolog_restauracao), compara a quantidade de linhas de cada tabela com o banco em uso e apaga o temporário.
// Nada de dado aparece na tela: só nomes de tabelas e contagens.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from '../src/server/config.js';

const CONTAINER = process.env.PF_HOMOLOG_MYSQL_CONTAINER ?? 'peopleflow-homolog-mysql';
const RESTORE_DB = 'pf_homolog_restauracao';
const MAGIC = Buffer.from('PFBAK1');

const [command, ...rest] = process.argv.slice(2);
const option = (name) => rest[rest.indexOf(`--${name}`) + 1];
const config = loadConfig();
if (config.environment !== 'homologacao') {
  console.error('ABORTADO: a cópia de segurança cifrada é da homologação (PF_ENV=homologacao).');
  process.exit(1);
}

const key = Buffer.from(process.env.PF_BACKUP_KEY ?? '', 'base64url');
if (key.length !== 32) {
  console.error('PF_BACKUP_KEY ausente ou inválida (32 bytes em base64url, só no .env da homologação).');
  process.exit(1);
}

const rootPassword = process.env.MYSQL_ROOT_PASSWORD ?? '';
/** Comando dentro do container, com a senha só no ambiente do processo (nunca na linha de comando visível). */
const inContainer = (shell, input) =>
  execFileSync('docker', ['exec', '-i', '-e', 'MYSQL_PWD', CONTAINER, 'sh', '-c', shell], {
    env: { ...process.env, MYSQL_PWD: rootPassword },
    input,
    maxBuffer: 1024 * 1024 * 1024,
  });

function counts(database) {
  const tables = inContainer(`mysql -uroot -N -e "SHOW TABLES FROM \\\`${database}\\\`"`)
    .toString('utf8')
    .trim()
    .split('\n')
    .filter(Boolean);
  return Object.fromEntries(
    tables.map((table) => [
      table,
      Number(inContainer(`mysql -uroot -N -e "SELECT COUNT(*) FROM \\\`${database}\\\`.\\\`${table}\\\`"`).toString().trim()),
    ]),
  );
}

if (command === 'backup') {
  const destination = option('destino');
  if (!destination) throw new Error('Informe --destino <pasta>.');
  mkdirSync(destination, { recursive: true });
  const dump = inContainer(
    `mysqldump -uroot --single-transaction --routines --triggers --set-gtid-purged=OFF \\\`${config.database.name}\\\``,
  );
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(dump), cipher.final()]);
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
  const file = join(destination, `pf_homolog_${stamp}.pfbak`);
  writeFileSync(file, Buffer.concat([MAGIC, iv, cipher.getAuthTag(), encrypted]), { flag: 'wx' });
  console.log(
    `Cópia cifrada gerada: ${file} (${(encrypted.length / 1024).toFixed(0)} KB). Tabelas: ${Object.keys(counts(config.database.name)).length}.`,
  );
} else if (command === 'conferir') {
  const file = option('arquivo');
  if (!file) throw new Error('Informe --arquivo <copia.pfbak>.');
  const data = readFileSync(file);
  if (!data.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Arquivo não é uma cópia do PeopleFlow.');
  const iv = data.subarray(6, 18);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(data.subarray(18, 34));
  const dump = Buffer.concat([decipher.update(data.subarray(34)), decipher.final()]); // falha se a chave ou o arquivo estiverem errados
  inContainer(`mysql -uroot -e "DROP DATABASE IF EXISTS \\\`${RESTORE_DB}\\\`; CREATE DATABASE \\\`${RESTORE_DB}\\\`"`);
  try {
    inContainer(`mysql -uroot \\\`${RESTORE_DB}\\\``, dump);
    const live = counts(config.database.name);
    const restored = counts(RESTORE_DB);
    let ok = true;
    for (const table of Object.keys(live).sort()) {
      const same = live[table] === restored[table];
      ok &&= same;
      console.log(`${same ? 'OK ' : 'DIF'} ${table}: em uso ${live[table]} · restaurado ${restored[table] ?? 'ausente'}`);
    }

    console.log(
      ok ? 'Restauração conferida: todas as tabelas com a mesma quantidade.' : 'ATENÇÃO: há diferença (o banco mudou depois da cópia?).',
    );
    if (!ok) process.exitCode = 2;
  } finally {
    inContainer(`mysql -uroot -e "DROP DATABASE IF EXISTS \\\`${RESTORE_DB}\\\`"`);
  }
} else {
  console.error('Uso: homolog-backup.js backup --destino <pasta> | conferir --arquivo <copia.pfbak>');
  process.exit(1);
}
