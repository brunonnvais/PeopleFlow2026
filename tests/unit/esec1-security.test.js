// E-SEC-1 (Bruno, 26/10) — os dois avisos do npm audit neutralizados no nosso código, sem trocar versão (até 05/11):
// body-parser (GHSA-27r3-jxmh-p828: bytes depois de um corpo compactado) → corpo compactado recusado com 415 e leitores de JSON
// com inflate: false; nodemailer (leitor de endereços) → destinatário sem espaço nem ( ) ; " < > , e até 254 caracteres.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createApp } from '../../src/server/http/app.js';
import { createLogger } from '../../src/server/logger.js';
import { MAILBOX_MAX_LENGTH, isMailbox, isSafeRecipient } from '../../src/server/core/email/mailbox.js';
import { createSmtpTransport } from '../../src/server/adapters/email/smtp-transport.js';

test('E-SEC1-TC-001 destinatário: sem espaço nem ( ) ; " < > , e até 254 caracteres; no cadastro, também o formato de e-mail', () => {
  assert.equal(isSafeRecipient('pessoa@empresa.example'), true);
  assert.equal(isSafeRecipient('dp.ficticio'), true); // login fictício de desenvolvimento: seguro, mas não é e-mail
  assert.equal(isMailbox('dp.ficticio'), false);
  for (const bad of [
    'a b@empresa.example',
    'a(b)@empresa.example',
    'a@empresa.example (comentário)',
    'a;b@empresa.example',
    '"a"@empresa.example',
    'a<b@empresa.example',
    'a>b@empresa.example',
    'a@empresa.example,b@outra.example',
    'a@empresa.example\tb',
    '',
    null,
  ]) {
    assert.equal(isSafeRecipient(bad), false, String(bad));
    assert.equal(isMailbox(bad), false, String(bad));
  }

  const domain = '@empresa.example';
  const atLimit = `${'a'.repeat(MAILBOX_MAX_LENGTH - domain.length)}${domain}`;
  assert.equal(atLimit.length, 254);
  assert.equal(isMailbox(atLimit), true);
  assert.equal(isMailbox(`a${atLimit}`), false); // 255
  assert.equal(isMailbox('a@@empresa.example'), false);
});

test('E-SEC1-TC-002 corpo compactado → 415 antes de qualquer rota (nada é descompactado); sem compactação, segue', async () => {
  const reached = [];
  const app = createApp({
    logger: createLogger({ sink: () => {} }),
    publicRoot: null,
    apiRoutes: [
      (request, response) => {
        reached.push(request.headers['content-encoding'] ?? 'sem');
        response.status(204).end();
      },
    ],
  });
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/qualquer`;
  const post = (headers, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body });
  try {
    for (const encoding of ['gzip', 'deflate', 'br', 'GZIP', 'zstd']) {
      const response = await post({ 'content-encoding': encoding }, gzipSync(Buffer.concat([Buffer.from('{"a":1}'), Buffer.alloc(64)])));
      assert.equal(response.status, 415, encoding);
      assert.equal((await response.json()).error, 'Envie os dados sem compactação (Content-Encoding não é aceito).');
    }

    assert.equal((await post({}, '{"a":1}')).status, 204);
    assert.equal((await post({ 'content-encoding': 'identity' }, '{"a":1}')).status, 204);
    assert.deepEqual(reached, ['sem', 'identity']);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('E-SEC1-TC-003 todo leitor de JSON do servidor tem inflate: false (segunda barreira)', () => {
  const root = new URL('../../src/server/', import.meta.url);
  const files = readdirSync(root, { recursive: true }).filter((name) => String(name).endsWith('.js'));
  const readers = [];
  for (const name of files) {
    const source = readFileSync(join(root.pathname.replace(/^\/([A-Za-z]:)/, '$1'), String(name)), 'utf8');
    for (const match of source.matchAll(/express\.json\(\{[^}]*\}\)/g)) readers.push([String(name), match[0]]);
  }

  assert.ok(readers.length >= 17);
  for (const [name, call] of readers) assert.match(call, /inflate: false/, name);
});

test('E-SEC1-TC-004 SMTP: destinatário fora da regra é recusado antes de chegar ao nodemailer (nenhuma conexão)', async () => {
  const transport = createSmtpTransport({ host: '127.0.0.1', port: 9, security: 'none', user: null, password: null });
  try {
    for (const to of ['a@empresa.example, b@outra.example', 'a(b@outra.example)@empresa.example', '"x;y"@empresa.example']) {
      await assert.rejects(transport.send({ from: 'peopleflow@empresa.example', to, subject: 'x', text: 'x' }), { code: 'EDESTINATARIO' });
    }
  } finally {
    transport.close();
  }
});

test('E-SEC1-TC-005 npm audit com exceção: passa só antes do vencimento (05/11); aviso novo high sem exceção derruba; moderado fora da lista só avisa', async () => {
  const { advisoriesOf, evaluateAudit } = await import('../../scripts/lib/audit-exceptions.js');
  // 1.1-SEC2 (06/11): a E-SEC-1 saiu do arquivo (bibliotecas atualizadas); a regra do vencimento segue testada com a mesma forma.
  const exceptions = {
    'E-SEC-1': {
      expires: '2026-11-05',
      reason: 'teste',
      advisories: [
        { package: 'body-parser', id: 'GHSA-27r3-jxmh-p828' },
        { package: 'nodemailer', id: 'GHSA-8c8m-p3m8-cjg8' },
      ],
    },
  };
  const registered = JSON.parse(readFileSync(new URL('../../security/audit-exceptions.json', import.meta.url), 'utf8'));
  assert.equal(registered['E-SEC-1'], undefined); // vencida em 05/11 e resolvida pela 1.1-SEC2: não volta
  assert.equal(registered['E-SEC-2'], undefined); // 1.2.2-esec (13/11): minimatch 11.0.1 por override; não volta
  const audit = {
    vulnerabilities: {
      'body-parser': { via: [{ url: 'https://github.com/advisories/GHSA-27r3-jxmh-p828', severity: 'high', title: 'DoS' }] },
      nodemailer: { via: [{ url: 'https://github.com/advisories/GHSA-8c8m-p3m8-cjg8', severity: 'moderate', title: 'addressparser' }] },
      express: { via: ['body-parser'] }, // indireto: conta pelo pacote de origem
    },
  };
  const found = advisoriesOf(audit);
  assert.deepEqual(
    found.map((item) => item.id),
    ['GHSA-27r3-jxmh-p828', 'GHSA-8c8m-p3m8-cjg8'],
  );
  assert.deepEqual(evaluateAudit(found, exceptions, '2026-11-04').failures, []);
  assert.equal(evaluateAudit(found, exceptions, '2026-11-05').failures.length, 2); // venceu: atualizar
  const other = [{ package: 'qualquer', id: 'GHSA-xxxx-yyyy-zzzz', severity: 'critical', title: 'novo' }];
  assert.equal(evaluateAudit(other, exceptions, '2026-10-26').failures.length, 1);
  const moderate = [{ package: 'qualquer', id: 'GHSA-aaaa-bbbb-cccc', severity: 'moderate', title: 'novo' }];
  assert.deepEqual(evaluateAudit(moderate, exceptions, '2026-10-26').failures, []);
});
