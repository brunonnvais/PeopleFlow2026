// Servidor da Lustoza (CT101) — monta o pacote da aplicação em dist/servidor/ (fora do Git), a partir de um COMMIT gravado
// (git archive): nada que não esteja no Git entra no pacote. A montagem roda num container Linux (Dockerfile.pacote).
// Uso: node deploy/servidor/montar-pacote.mjs [--versao <tag ou commit>]   (sem --versao: o HEAD)
// Saída: dist/servidor/peopleflow-<AAAAMMDD-HHMMSS>-<commit>.tar.gz e o .sha256 ao lado.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const out = join(root, 'dist', 'servidor');
const run = (command, args, options = {}) => execFileSync(command, args, { cwd: root, stdio: 'inherit', ...options });
const output = (command, args) => execFileSync(command, args, { cwd: root, encoding: 'utf8' }).trim();

const flag = process.argv.indexOf('--versao');
const ref = flag > 0 ? process.argv[flag + 1] : 'HEAD';
if (!/^[A-Za-z0-9._/-]{1,80}$/.test(ref ?? '')) throw new Error('Versão inválida.');
const commit = output('git', ['rev-parse', '--short', `${ref}^{commit}`]);
// sem --versao: a branch e o commit (o "git describe" pegaria a última tag alcançável, que pode ser de outra linha)
const version = flag > 0 ? ref : `${output('git', ['rev-parse', '--abbrev-ref', 'HEAD'])}-${commit}`;
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const name = `peopleflow-${stamp}-${commit}.tar.gz`;

const work = mkdtempSync(join(tmpdir(), 'pf-servidor-'));
try {
  const archive = join(work, 'codigo.tar');
  run('git', ['archive', '--format=tar', '-o', archive, commit]);
  const code = join(work, 'codigo');
  mkdirSync(code);
  run('tar', ['-xf', '../codigo.tar'], { cwd: code }); // caminho relativo: o tar do Git Bash lê "C:" como outra máquina
  console.log(`Pacote do servidor — versão ${version}, commit ${commit}`);
  const dest = join(work, 'saida');
  run(
    'docker',
    [
      'build',
      '--pull=false',
      '-f',
      // o Dockerfile vem DESTA branch (deploy), não do commit empacotado: versões anteriores a ela (ex.: 1.2.9) não o têm
      join(root, 'deploy', 'servidor', 'Dockerfile.pacote'),
      '--target',
      'pacote',
      '--build-arg',
      `COMMIT=${commit}`,
      '--build-arg',
      `VERSAO=${version}`,
      '--output',
      `type=local,dest=${dest}`,
      '.',
    ],
    { cwd: code },
  );
  mkdirSync(out, { recursive: true });
  const target = join(out, name);
  renameSync(join(dest, 'peopleflow.tar.gz'), target);
  const sha = createHash('sha256').update(readFileSync(target)).digest('hex');
  writeFileSync(`${target}.sha256`, `${sha}  ${name}\n`);
  console.log(`Pronto: dist/servidor/${name}\nsha256 ${sha}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
