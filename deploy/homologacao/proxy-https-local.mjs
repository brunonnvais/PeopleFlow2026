/* global process, console -- script Node avulso (.mjs), fora da configuração do ESLint para src/ */
// b10 — SÓ PARA A CÓPIA LOCAL DE HOMOLOGAÇÃO (QA na máquina do Bruno): proxy HTTPS mínimo no lugar do Nginx, com o mesmo
// papel — escuta 127.0.0.1:8443 com o certificado do mkcert e encaminha para o Node em 127.0.0.1:5090, informando o IP do
// cliente (X-Forwarded-For) e o esquema (X-Forwarded-Proto). Não acrescenta nem remove cabeçalhos. No servidor do TI usa-se
// o Nginx (nginx-peopleflow-homolog.conf).
// Uso: node deploy/homologacao/proxy-https-local.mjs <cert.pem> <key.pem>
import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { request } from 'node:http';

const [certFile, keyFile] = process.argv.slice(2);
if (!certFile || !keyFile) {
  console.error('Uso: node deploy/homologacao/proxy-https-local.mjs <cert.pem> <key.pem>');
  process.exit(1);
}

const server = createServer({ cert: readFileSync(certFile), key: readFileSync(keyFile), minVersion: 'TLSv1.2' }, (incoming, outgoing) => {
  const upstream = request(
    {
      host: '127.0.0.1',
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
    outgoing.end('PeopleFlow (homologação local) fora do ar.');
  });
  incoming.on('close', () => {
    if (!incoming.complete) upstream.destroy(); // 1.1-G2: envio interrompido também chega ao app
  });
  incoming.pipe(upstream);
});
// 1.1-G2: envio de até 250 MB da checagem do eSocial — requisição de até 15 min, como no app
server.requestTimeout = 15 * 60 * 1000;

server.listen(8443, '127.0.0.1', () => console.log('Proxy HTTPS local: https://peopleflow-homolog.localhost:8443 → 127.0.0.1:5090'));
