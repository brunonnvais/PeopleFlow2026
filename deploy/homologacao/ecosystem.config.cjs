/* global __dirname -- arquivo CommonJS lido pelo PM2 */
// b10 — PM2 (padrão da casa) para a homologação. Roda da pasta da cópia da homologação, parada numa tag aprovada; a versão
// mostrada na faixa vem da tag (git describe --exact-match). Se a pasta não estiver numa tag, o processo NÃO sobe.
const { execSync } = require('node:child_process');

function approvedTag() {
  const tag = execSync('git describe --tags --exact-match', { cwd: __dirname + '/../..', encoding: 'utf8' }).trim();
  if (!/^checkpoint\/.+-approved$/.test(tag))
    throw new Error(`A homologação só roda numa tag aprovada (checkpoint/...-approved); está em ${tag}.`);
  return tag;
}

module.exports = {
  apps: [
    {
      name: 'peopleflow-homolog',
      cwd: __dirname + '/../..',
      script: 'src/server/index.js',
      node_args: '--env-file=.env',
      env: { PF_VERSION: approvedTag() },
      instances: 1,
      autorestart: true,
      max_restarts: 10,
      out_file: 'logs/homolog-out.log',
      error_file: 'logs/homolog-error.log',
      time: true,
    },
  ],
};
