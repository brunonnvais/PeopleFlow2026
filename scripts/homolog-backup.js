// b10 — Cópia de segurança CIFRADA do banco da homologação e teste de restauração (roteiro de subida, seção 6).
//   backup:   node --env-file=.env scripts/homolog-backup.js backup  --destino <pasta>
//   conferir:  node --env-file=.env scripts/homolog-backup.js conferir  --arquivo <copia.pfbak>
//   restaurar: node --env-file=.env scripts/homolog-backup.js restaurar --arquivo <copia.pfbak> --confirmar pf_homolog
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
// Nomes de banco fora de aspas duplas vão sem crase (o shell manteria a crase escapada no nome); a trava do banco
// (db-guard) já limita o nome a pf_homolog[_x].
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

/** Decifra a cópia; falha se a chave ou o arquivo estiverem errados (a etiqueta do GCM não confere). */
function decrypt(file) {
  const data = readFileSync(file);
  if (!data.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Arquivo não é uma cópia do PeopleFlow.');
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(6, 18));
  decipher.setAuthTag(data.subarray(18, 34));
  return restorable(Buffer.concat([decipher.update(data.subarray(34)), decipher.final()]));
}

/**
 * Os triggers da migração m0_core foram gravados com o ";" final no corpo; o mysqldump o põe dentro do comentário de versão
 * ("...permitido'; *\/;;"), e o servidor recusa ao restaurar. Tira só esse ";" antes de " *\/;;" (fim de CREATE TRIGGER),
 * byte a byte (latin1), sem tocar nos dados. A migração já aplicada não é alterada. [DECISÃO TÉCNICA]
 */
function restorable(dump) {
  return Buffer.from(dump.toString('latin1').replace(/;\s*\*\/;;$/gm, ' */;;'), 'latin1');
}

if (command === 'backup') {
  const destination = option('destino');
  if (!destination) throw new Error('Informe --destino <pasta>.');
  mkdirSync(destination, { recursive: true });
  const dump = inContainer(
    `mysqldump -uroot --single-transaction --hex-blob --routines --triggers --set-gtid-purged=OFF ${config.database.name}`,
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
} else if (command === 'restaurar') {
  // Volta de versão (roteiro, seção 9): SUBSTITUI o banco em uso pela cópia. Só com o PM2 parado e com a confirmação
  // explícita do nome do banco. O que entrou depois da cópia é perdido.
  const file = option('arquivo');
  if (!file) throw new Error('Informe --arquivo <copia.pfbak>.');
  if (option('confirmar') !== config.database.name) {
    console.error(`ABORTADO: restaurar apaga o banco em uso. Repita com --confirmar ${config.database.name} (PM2 parado).`);
    process.exit(1);
  }
  const dump = decrypt(file);
  const database = config.database.name;
  inContainer(`mysql -uroot -e "DROP DATABASE IF EXISTS \\\`${database}\\\`; CREATE DATABASE \\\`${database}\\\`"`);
  inContainer(`mysql -uroot ${database}`, dump);
  const restored = counts(database);
  console.log(`Banco ${database} restaurado da cópia ${file}: ${Object.keys(restored).length} tabelas.`);
  for (const table of Object.keys(restored).sort()) console.log(`    ${table}: ${restored[table]}`);
} else if (command === 'conferir') {
  const file = option('arquivo');
  if (!file) throw new Error('Informe --arquivo <copia.pfbak>.');
  const dump = decrypt(file);
  inContainer(`mysql -uroot -e "DROP DATABASE IF EXISTS \\\`${RESTORE_DB}\\\`; CREATE DATABASE \\\`${RESTORE_DB}\\\`"`);
  try {
    inContainer(`mysql -uroot ${RESTORE_DB}`, dump);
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
  console.error(
    'Uso: homolog-backup.js backup --destino <pasta> | conferir --arquivo <copia.pfbak> | restaurar --arquivo <copia.pfbak> --confirmar <banco>',
  );
  process.exit(1);
}
