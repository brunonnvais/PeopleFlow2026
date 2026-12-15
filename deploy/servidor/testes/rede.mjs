// Apoio do testar-firewall.sh. Dados fictícios; só no container de teste.
//   node rede.mjs servir                  escuta 22 (eco), 5090 e 5091 (HTTP 200 em /health/live)
//   node rede.mjs tentar <ip> <porta>     sai 0 se conectou em 2 s (e, nas 509x, se o HTTP respondeu 200)
//   node rede.mjs sessao <ip> <arquivo> [s] sessão longa na 22: a cada 1 s manda "ping" e grava "<epoch> pong" no arquivo;
//                                         com [s], fecha sozinha depois de s segundos
import net from 'node:net';
import http from 'node:http';
import { appendFileSync } from 'node:fs';
import process from 'node:process';
import { setInterval, setTimeout } from 'node:timers';

const [acao, ip, alvo, duracao] = process.argv.slice(2);
if (acao === 'servir') {
  net.createServer((s) => s.on('data', () => s.write('pong\n'))).listen(22, '0.0.0.0');
  for (const porta of [5090, 5091]) http.createServer((_, r) => r.end('ok')).listen(porta, '0.0.0.0');
} else if (acao === 'tentar') {
  const porta = Number(alvo);
  const fim = (codigo) => process.exit(codigo);
  setTimeout(() => fim(1), 2000);
  if (porta === 22) net.connect(22, ip, () => fim(0)).on('error', () => fim(1));
  else http.get({ host: ip, port: porta, path: '/health/live' }, (r) => fim(r.statusCode === 200 ? 0 : 1)).on('error', () => fim(1));
} else if (acao === 'sessao') {
  const s = net.connect(22, ip, () => setInterval(() => s.write('ping\n'), 1000));
  s.on('data', () => appendFileSync(alvo, `${Math.floor(Date.now() / 1000)} pong\n`));
  s.on('error', () => process.exit(1));
  if (duracao)
    setTimeout(
      () => {
        s.destroy();
        process.exit(0);
      },
      Number(duracao) * 1000,
    );
}
