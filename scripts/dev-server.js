// Servidor de desenvolvimento com recarga automática (npm run dev).
// Por que não `node --watch`: no Windows ele trata LEITURA de arquivo como alteração (atualização de acesso) — ler um
// estático, carregar sob demanda um módulo de node_modules ou outro processo abrir um arquivo reiniciava o servidor no meio
// de requisições. Aqui só reinicia quando a data de MODIFICAÇÃO de um arquivo .js de src/server muda de fato.
// Arquivos de src/web são lidos a cada requisição: não precisam de reinício (basta recarregar o navegador).
import { spawn } from 'node:child_process';
import { readdirSync, statSync, watch } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const watched = join(root, 'src', 'server');
const mtimeOf = (file) => {
  try {
    return statSync(file).mtimeMs;
  } catch {
    return -1; // removido
  }
};

// Data de modificação de cada arquivo na partida: um evento só reinicia se a data mudar.
const modified = new Map(
  readdirSync(watched, { recursive: true })
    .filter((name) => name.endsWith('.js'))
    .map((name) => [join(watched, name), mtimeOf(join(watched, name))]),
);

let child = null;
let timer = null;

function start() {
  child = spawn(process.execPath, ['--env-file-if-exists=.env', 'src/server/index.js'], { cwd: root, stdio: 'inherit' });
  child.on('exit', (code, signal) => {
    if (signal === null && code !== 0) {
      console.log(`[dev] servidor saiu com código ${code}; aguardando alteração em src/server para reiniciar.`);
    }
  });
}

function restart(name) {
  console.log(`[dev] alteração em src/server/${name}: reiniciando.`);
  const running = child;
  child = null;
  if (running && running.exitCode === null) {
    running.once('exit', start);
    running.kill();
  } else {
    start();
  }
}

watch(watched, { recursive: true }, (_event, name) => {
  if (!name || !name.endsWith('.js')) return;
  const file = join(watched, name);
  const mtime = mtimeOf(file);
  if (modified.get(file) === mtime) return; // só leitura/acesso: ignora
  modified.set(file, mtime);
  clearTimeout(timer);
  timer = setTimeout(() => restart(name), 150);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    child?.kill();
    process.exit(0);
  });
}

start();
