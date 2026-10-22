/* global process, console, URL, setTimeout -- script Node avulso (.mjs) da imagem do pacote do TI */
// 1.1-A11 — HTTPS da homologação na porta 8443 (a única publicada). Certificado do TI em certificado/cert.pem e key.pem; sem
// eles, gera um AUTOASSINADO para o endereço do .env (o navegador avisa até o TI instalar um certificado da empresa).
// Encaminha ao app na rede interna do Docker, com o IP do cliente (X-Forwarded-For) e o esquema (X-Forwarded-Proto).
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:https';
import { request } from 'node:http';

const OWN = { cert: '/certificado/cert.pem', key: '/certificado/key.pem' };
const GENERATED = { cert: '/certificado-gerado/cert.pem', key: '/certificado-gerado/key.pem' };
const host = new URL(process.env.PF_PUBLIC_ORIGIN ?? 'https://localhost:8443').hostname;

let files = OWN;
if (!existsSync(OWN.cert) || !existsSync(OWN.key)) {
  files = GENERATED;
  if (!existsSync(GENERATED.cert)) {
    const names = [...new Set([host, 'localhost'])].map((name) => `DNS:${name}`).join(',');
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '825',
        '-subj',
        `/CN=${host}`,
        '-addext',
        `subjectAltName=${names},IP:127.0.0.1`,
        '-keyout',
        GENERATED.key,
        '-out',
        GENERATED.cert,
      ],
      { stdio: 'ignore' },
    );
    console.log(`Certificado autoassinado gerado para ${host} (sem certificado do TI na pasta "certificado").`);
  }
}

// Lê o certificado ainda como root (a chave da empresa costuma vir só para o dono: 0600) e só então passa ao usuário comum
// "node", antes de aceitar conexões. Arquivo ilegível: mensagem clara, sem reiniciar em laço.
let tls;
try {
  tls = { cert: readFileSync(files.cert), key: readFileSync(files.key), minVersion: 'TLSv1.2' };
} catch (error) {
  console.error(`Não foi possível ler o certificado em "certificado" (${error.code}). Confira cert.pem e key.pem e reinicie.`);
  setTimeout(() => process.exit(1), 60_000); // espera 1 min antes de sair (o Docker tenta de novo), sem laço apressado
  await new Promise(() => {});
}

if (process.getuid?.() === 0) {
  process.setgid('node');
  process.setuid('node');
}

const server = createServer(tls, (incoming, outgoing) => {
  const upstream = request(
    {
      host: 'app',
      port: 5090,
      method: incoming.method,
      path: incoming.url,
      headers: { ...incoming.headers, 'x-forwarded-for': incoming.socket.remoteAddress, 'x-forwarded-proto': 'https' },
    },
    (response) => {
      outgoing.writeHead(response.statusCode, response.headers);
      response.pipe(outgoing);
    },
  );
  upstream.on('error', () => {
    outgoing.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    outgoing.end('PeopleFlow: o sistema está subindo ou fora do ar. Tente de novo em instantes.');
  });
  incoming.pipe(upstream);
});

server.listen(8443, '0.0.0.0', () =>
  console.log(`HTTPS em https://${host}:8443 (${files === OWN ? 'certificado do TI' : 'autoassinado'})`),
);
