/* global process, console, URL, setTimeout -- script Node avulso (.mjs) da imagem do pacote do TI */
// 1.1-A11 — HTTPS da homologação na porta 8443 (a única publicada). Certificado do TI em certificado/cert.pem e key.pem; sem
// eles, gera um AUTOASSINADO para o endereço do .env (o navegador avisa até o TI instalar um certificado da empresa) e o gera
// de novo se o endereço mudar. Encaminha ao app na rede interna do Docker, com o IP do cliente (X-Forwarded-For) e o esquema.
// 1.2.2 (item 2.7, decisão de 13/11): em PRODUÇÃO, certificado autoassinado = o proxy não sobe (mensagem no log do que fazer);
// na homologação, sobe e avisa o app pelo cabeçalho x-pf-certificado, e a tela mostra a faixa do certificado de teste.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { isIP } from 'node:net';
import { createServer } from 'node:https';
import { request } from 'node:http';
import { CERTIFICATE_HEADER, certificatePolicy, isSelfSigned, proxyEnvironment, PRODUCTION_REFUSAL } from './certificado.mjs';

const OWN = { cert: '/certificado/cert.pem', key: '/certificado/key.pem' };
const GENERATED = { cert: '/certificado-gerado/cert.pem', key: '/certificado-gerado/key.pem', host: '/certificado-gerado/endereco.txt' };
const host = new URL(process.env.PF_PUBLIC_ORIGIN ?? 'https://localhost:8443').hostname.replace(/^\[|\]$/g, '');

const environment = proxyEnvironment();

/** Recusa a subida: mensagem clara e espera 1 min antes de sair (o Docker tenta de novo), sem laço apressado. */
async function refuse(message) {
  console.error(message);
  setTimeout(() => process.exit(1), 60_000);
  await new Promise(() => {});
}

let files = OWN;
if (!existsSync(OWN.cert) || !existsSync(OWN.key)) {
  if (environment === 'production') await refuse(PRODUCTION_REFUSAL); // produção nunca gera o autoassinado
  files = GENERATED;
  const previous = existsSync(GENERATED.host) ? readFileSync(GENERATED.host, 'utf8').trim() : null;
  if (!existsSync(GENERATED.cert) || previous !== host) {
    // endereço por nome (DNS) ou por IP; "localhost" e 127.0.0.1 também, para conferir na própria máquina
    const names = [...new Set([host, 'localhost', '127.0.0.1'])].map((name) => (isIP(name) ? `IP:${name}` : `DNS:${name}`)).join(',');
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
        `subjectAltName=${names}`,
      ].concat(['-keyout', GENERATED.key, '-out', GENERATED.cert]),
      { stdio: 'ignore' },
    );
    writeFileSync(GENERATED.host, host);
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

// Autoassinado (o gerado ou um que o TI pôs na pasta): produção recusa; homologação sobe com o aviso para a tela.
let selfSigned;
try {
  selfSigned = isSelfSigned(tls.cert);
} catch {
  await refuse('O arquivo cert.pem da pasta "certificado" não é um certificado válido (PEM). Confira o arquivo e reinicie.');
}
const policy = certificatePolicy({ environment, selfSigned });
if (!policy.start) await refuse(policy.message);
if (policy.warning) console.log(policy.message);

if (process.getuid?.() === 0) {
  process.initgroups('node', 'node');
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
      // o cabeçalho do certificado é sempre o do proxy: o que vier do navegador é descartado
      headers: {
        ...incoming.headers,
        [CERTIFICATE_HEADER]: policy.warning ? 'autoassinado' : 'autoridade',
        'x-forwarded-for': incoming.socket.remoteAddress,
        'x-forwarded-proto': 'https',
      },
    },
    (response) => {
      outgoing.writeHead(response.statusCode, response.headers);
      response.pipe(outgoing);
      response.on('error', () => outgoing.destroy());
    },
  );
  upstream.on('error', () => {
    // o app caiu no meio da resposta (ex.: reinício): fecha só esta conexão; antes de responder, avisa
    if (outgoing.headersSent) {
      outgoing.destroy();
      return;
    }

    outgoing.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    outgoing.end('PeopleFlow: o sistema está subindo ou fora do ar. Tente de novo em instantes.');
  });
  incoming.on('error', () => upstream.destroy());
  // 1.1-G2: o navegador desistiu no meio do envio (fechou a aba, caiu a rede) → o app também fica sabendo, sem esperar o tempo-limite
  incoming.on('close', () => {
    if (!incoming.complete) upstream.destroy();
  });
  outgoing.on('error', () => upstream.destroy());
  incoming.pipe(upstream);
});
server.on('clientError', (_error, socket) => socket.destroy());
// 1.1-G2: envio de até 250 MB da checagem do eSocial — requisição de até 15 min, como no app (o padrão do Node é 5 min)
server.requestTimeout = 15 * 60 * 1000;

server.listen(8443, '0.0.0.0', () =>
  console.log(`HTTPS em https://${host}:8443 (${files === OWN ? 'certificado do TI' : 'gerado'}${selfSigned ? ', autoassinado' : ''})`),
);
