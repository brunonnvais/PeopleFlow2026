// Envio pelo servidor de e-mail do Grupo, como no Cadence (D-307): certificado vencido/autoassinado fixado pela impressão
// digital (conferida antes de mandar a senha) e cifra antiga opcional. O servidor falso é o smtp-server com o certificado de
// exemplo do próprio pacote (vencido e para "localhost"): nenhuma chave no repositório e nada sai da máquina (127.0.0.1).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { X509Certificate, randomBytes } from 'node:crypto';
import { SMTPServer } from 'smtp-server';
import defaultTlsOptions from 'smtp-server/lib/tls-options.js';
import { createSmtpTransport } from '../../../src/server/adapters/email/smtp-transport.js';
import { loadConfig, normalizeFingerprint } from '../../../src/server/config.js';

const FINGERPRINT = new X509Certificate(defaultTlsOptions().cert).fingerprint256; // "AB:CD:..."
const PINNED = normalizeFingerprint(FINGERPRINT);
const PASSWORD = randomBytes(12).toString('base64url'); // valor FICTÍCIO gerado na hora
const USER = 'envio@empresa.example';

let server = null;
afterEach(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  server = null;
});

async function start(extra = {}) {
  const log = { logins: [], messages: [] };
  server = new SMTPServer({
    secure: false,
    logger: false,
    authMethods: ['PLAIN', 'LOGIN'],
    onAuth(auth, _session, callback) {
      log.logins.push(auth.username);
      if (auth.username === USER && auth.password === PASSWORD) return callback(null, { user: auth.username });
      return callback(new Error('credenciais inválidas'));
    },
    onData(stream, _session, callback) {
      let data = '';
      stream.on('data', (chunk) => (data += chunk.toString()));
      stream.on('end', () => {
        log.messages.push(data);
        callback();
      });
    },
    ...extra,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { port: server.server.address().port, log };
}

const smtp = (port, extra = {}) => ({
  host: '127.0.0.1',
  port,
  security: 'starttls',
  user: USER,
  password: PASSWORD,
  certSha256: PINNED,
  tlsLegacy: false,
  replyTo: null,
  ...extra,
});
const message = { from: `PeopleFlow <${USER}>`, to: 'pessoa@empresa.example', subject: 'Seu acesso ao PeopleFlow', text: 'Texto fictício' };

test('SMTP-FIX-001: certificado vencido fixado pela impressão digital → cifra, faz login e entrega (com Reply-To)', async () => {
  const { port, log } = await start();
  const transport = createSmtpTransport(smtp(port, { replyTo: 'ti@empresa.example' }));
  await transport.send(message);
  assert.deepEqual(log.logins, [USER]);
  assert.equal(log.messages.length, 1);
  assert.match(log.messages[0], /^Reply-To: ti@empresa\.example/m);
  assert.match(log.messages[0], /^Auto-Submitted: auto-generated/m);
});

test('SMTP-FIX-002: impressão digital diferente → falha com ECERTFIXO e a senha NÃO é enviada', async () => {
  const { port, log } = await start();
  const transport = createSmtpTransport(smtp(port, { certSha256: 'AA'.repeat(32) }));
  await assert.rejects(transport.send(message), (error) => error.code === 'ECERTFIXO');
  assert.deepEqual(log.logins, [], 'nenhuma tentativa de login');
  assert.equal(log.messages.length, 0);
});

test('SMTP-FIX-003: servidor sem STARTTLS → recusado antes do login', async () => {
  const { port, log } = await start({ disabledCommands: ['STARTTLS'] });
  const transport = createSmtpTransport(smtp(port));
  await assert.rejects(transport.send(message), (error) => ['ESTARTTLS', 'ETLS', 'ECONNECTION'].includes(error.code));
  assert.deepEqual(log.logins, []);
});

test('SMTP-FIX-004: senha errada → EAUTH com o código do servidor, sem a senha na mensagem', async () => {
  const { port } = await start();
  const wrong = randomBytes(12).toString('base64url'); // outro valor FICTÍCIO gerado na hora
  const transport = createSmtpTransport(smtp(port, { password: wrong }));
  await assert.rejects(transport.send(message), (error) => error.code === 'EAUTH' && !error.message.includes(wrong));
});

test('SMTP-FIX-005: destinatário perigoso → recusado antes de conectar (E-SEC-1)', async () => {
  const { port, log } = await start();
  const transport = createSmtpTransport(smtp(port));
  await assert.rejects(transport.send({ ...message, to: 'a@b.example, c@d.example' }), (error) => error.code === 'EDESTINATARIO');
  assert.deepEqual(log.logins, []);
});

// Configuração: mesma base do teste do Graph (nsi364-graph.test.js).
const base = () => ({
  PF_ENV: 'development',
  PF_DB_NAME: 'peopleflow_dev',
  PF_DB_USER: 'u',
  PF_DB_PASSWORD: 'x',
  PF_SMTP_HOST: 'mx.empresa.example',
  PF_SMTP_PORT: '587',
  PF_SMTP_SECURITY: 'starttls',
  PF_SMTP_USER: USER,
  PF_SMTP_PASSWORD: PASSWORD,
  PF_SMTP_FROM: `PeopleFlow <${USER}>`,
});

test('SMTP-FIX-020: configuração — impressão digital com ":" é normalizada; cifra antiga e Reply-To lidos', () => {
  const config = loadConfig({
    ...base(),
    PF_SMTP_CERT_SHA256: FINGERPRINT.toLowerCase(),
    PF_SMTP_TLS_LEGADO: 'sim',
    PF_SMTP_REPLY_TO: 'TI@Empresa.example',
  });
  assert.equal(config.smtp.certSha256, PINNED);
  assert.equal(config.smtp.tlsLegacy, true);
  assert.equal(config.smtp.replyTo, 'ti@empresa.example');
});

test('SMTP-FIX-021: configuração — combinações inseguras ou inválidas: o servidor não sobe', () => {
  assert.throws(() => loadConfig({ ...base(), PF_SMTP_CERT_SHA256: 'abc' }), /PF_SMTP_CERT_SHA256/);
  assert.throws(() => loadConfig({ ...base(), PF_SMTP_TLS_LEGADO: 'sim' }), /só vale junto com o certificado fixado/);
  assert.throws(() => loadConfig({ ...base(), PF_SMTP_CERT_SHA256: PINNED, PF_SMTP_SECURITY: 'tls', PF_SMTP_PORT: '465' }), /starttls/);
  assert.throws(() => loadConfig({ ...base(), PF_SMTP_REPLY_TO: 'nao-e-email' }), /PF_SMTP_REPLY_TO/);
  assert.throws(() => loadConfig({ ...base(), PF_SMTP_TLS_LEGADO: 'talvez' }), /sim ou nao/);
  const plain = loadConfig(base());
  assert.equal(plain.smtp.certSha256, null, 'sem a variável, nada muda');
  assert.equal(plain.smtp.tlsLegacy, false);
});
