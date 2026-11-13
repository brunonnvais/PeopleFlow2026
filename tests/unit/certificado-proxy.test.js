// 1.2.2 (revisão de 07/11, item 2.7; decisão de 13/11) — Política do certificado do proxy HTTPS do pacote do TI, com
// certificados FICTÍCIOS gerados na hora pelo openssl (pasta temporária; nenhuma chave real):
// - CERT-TC-001: autoassinado na homologação → sobe, com o aviso para a faixa da tela;
// - CERT-TC-002: autoassinado em produção → recusa, com a mensagem do que fazer;
// - CERT-TC-003: emitido por uma CA (como a CA interna do domínio) → sobe sem aviso, em qualquer ambiente.
// - CERT-TC-004: o proxy usa a política (produção nunca gera o autoassinado) e grava o cabeçalho para o app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CERTIFICATE_HEADER, certificatePolicy, isSelfSigned, PRODUCTION_REFUSAL } from '../../deploy/pacote-ti/imagem/certificado.mjs';

const dir = mkdtempSync(join(tmpdir(), 'pf-cert-'));
const file = (name) => join(dir, name);
const openssl = (args) => execFileSync('openssl', args, { stdio: 'ignore' });
const SUBJECT_SAN = 'subjectAltName=DNS:peopleflow.ficticio.example';

// autoassinado (como o que o proxy gera)
openssl(['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=peopleflow.ficticio.example', '-addext', SUBJECT_SAN,
  '-keyout', file('auto.key'), '-out', file('auto.pem')]); // prettier-ignore
// CA fictícia + certificado do servidor emitido por ela (como o da CA interna do domínio)
openssl(['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=CA Ficticia de Teste',
  '-keyout', file('ca.key'), '-out', file('ca.pem')]); // prettier-ignore
openssl(['req', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=peopleflow.ficticio.example',
  '-keyout', file('srv.key'), '-out', file('srv.csr')]); // prettier-ignore
writeFileSync(file('ext.cnf'), `${SUBJECT_SAN}\n`);
openssl(['x509', '-req', '-in', file('srv.csr'), '-CA', file('ca.pem'), '-CAkey', file('ca.key'), '-CAcreateserial', '-days', '2',
  '-extfile', file('ext.cnf'), '-out', file('srv.pem')]); // prettier-ignore
const selfSigned = readFileSync(file('auto.pem'));
const fromCa = readFileSync(file('srv.pem'));
const chain = Buffer.concat([fromCa, readFileSync(file('ca.pem'))]); // cert.pem com a cadeia
rmSync(dir, { recursive: true, force: true });

test('CERT-TC-000 o autoassinado é reconhecido; o emitido por uma CA (sozinho ou com a cadeia) não', () => {
  assert.equal(isSelfSigned(selfSigned), true);
  assert.equal(isSelfSigned(fromCa), false);
  assert.equal(isSelfSigned(chain), false); // o primeiro da cadeia é o do servidor
  assert.throws(() => isSelfSigned('não é um certificado'));
});

test('CERT-TC-001 homologação com autoassinado: sobe e avisa a tela (não bloqueia)', () => {
  const policy = certificatePolicy({ environment: 'homologacao', selfSigned: isSelfSigned(selfSigned) });
  assert.equal(policy.start, true);
  assert.equal(policy.warning, true);
  assert.match(policy.message, /Conexão com certificado de teste\. Use só na rede interna\./);
});

test('CERT-TC-002 produção com autoassinado: o proxy recusa subir e o log diz o que fazer', () => {
  const policy = certificatePolicy({ environment: 'production', selfSigned: isSelfSigned(selfSigned) });
  assert.deepEqual(policy, { start: false, warning: false, message: PRODUCTION_REFUSAL });
  assert.match(PRODUCTION_REFUSAL, /NÃO subiu/);
  assert.match(PRODUCTION_REFUSAL, /CA interna do domínio/);
  assert.match(PRODUCTION_REFUSAL, /cert\.pem.*key\.pem.*"certificado"/);
});

test('CERT-TC-003 certificado da CA: sobe sem aviso, na homologação e em produção', () => {
  for (const environment of ['homologacao', 'production']) {
    assert.deepEqual(certificatePolicy({ environment, selfSigned: isSelfSigned(chain) }), { start: true, warning: false, message: null });
  }
});

test('CERT-TC-004 o proxy aplica a política: produção não gera o autoassinado, recusa e grava sempre o cabeçalho do certificado', () => {
  const proxy = readFileSync(new URL('../../deploy/pacote-ti/imagem/proxy-https.mjs', import.meta.url), 'utf8');
  assert.match(proxy, /if \(environment === 'production'\) await refuse\(PRODUCTION_REFUSAL\)/);
  assert.match(proxy, /if \(!policy\.start\) await refuse\(policy\.message\)/);
  assert.match(proxy, /\[CERTIFICATE_HEADER\]: policy\.warning \? 'autoassinado' : 'autoridade'/);
  assert.equal(CERTIFICATE_HEADER, 'x-pf-certificado');
  const compose = readFileSync(new URL('../../deploy/pacote-ti/docker-compose.homolog.yml', import.meta.url), 'utf8');
  assert.match(compose, /https:[\s\S]*?PF_ENV: homologacao/);
});

test('CERT-TC-005 o proxy de verdade, em produção e sem certificado do TI: não sobe e diz no log o que fazer', async () => {
  const { spawn } = await import('node:child_process');
  const proxy = spawn(process.execPath, [fileURLToPath(new URL('../../deploy/pacote-ti/imagem/proxy-https.mjs', import.meta.url))], {
    env: { ...process.env, PF_ENV: 'production', PF_PUBLIC_ORIGIN: 'https://peopleflow.ficticio.example:8443' },
  });
  let stdout = '';
  let stderr = '';
  proxy.stdout.on('data', (chunk) => (stdout += chunk));
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`sem a recusa em 10 s: ${stderr}`)), 10_000);
      proxy.stderr.on('data', (chunk) => {
        stderr += chunk;
        if (stderr.includes(PRODUCTION_REFUSAL)) {
          clearTimeout(timer);
          resolve();
        }
      });
      proxy.on('exit', (code) => reject(new Error(`saiu antes da mensagem (${code}): ${stderr}`)));
    });
    assert.doesNotMatch(stdout, /HTTPS em/); // não abriu a porta
    assert.doesNotMatch(stdout, /autoassinado gerado/); // nem gerou o autoassinado
  } finally {
    proxy.kill();
  }
});
