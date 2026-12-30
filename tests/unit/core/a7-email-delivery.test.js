// 1.1-A7 (D53; U-4) — entrega do e-mail depois do commit: caixa de saída como fila, novas tentativas com espera crescente,
// "falhou" depois de 5, texto apagado depois da entrega, uma entrega por e-mail; configuração do SMTP pelas variáveis de
// ambiente. E-mails FICTÍCIOS; transporte falso (o SMTP de verdade é testado na integração).
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { createMemoryOutbox } from '../../../src/server/adapters/memory/memory-account-stores.js';
import { createEmailDelivery, failureReason, MAX_DELIVERY_ATTEMPTS, retryDelayMs } from '../../../src/server/core/email/email-delivery.js';
import { loadConfig } from '../../../src/server/config.js';
import { createMemoryTransaction } from '../../../src/server/adapters/memory/memory-transaction.js';

function setup({ failures = 0 } = {}) {
  let now = new Date('2026-10-29T10:00:00.000Z');
  const clock = () => now;
  const outbox = createMemoryOutbox({ clock, deliver: true });
  const sent = [];
  let toFail = failures;
  const transport = {
    async send(message) {
      if (toFail > 0) {
        toFail -= 1;
        throw Object.assign(new Error('Conexão recusada por smtp.ficticio para pessoa@empresa.example'), { code: 'ECONNREFUSED' });
      }

      sent.push(message);
    },
  };
  const delivery = createEmailDelivery({ outbox, transport, from: 'PeopleFlow <peopleflow@empresa.example>', clock, schedule: () => {} });
  return { outbox, delivery, sent, advance: (ms) => (now = new Date(now.getTime() + ms)) };
}

const message = (to = 'pessoa@empresa.example') => ({
  to,
  kind: 'acesso',
  subject: 'Seu acesso ao PeopleFlow',
  text: 'Senha provisória: Teste-123-Abc',
});

test('A7-TC-010 entrega o pendente pelo transporte, com o remetente; entregue, o texto (com a senha) é apagado', async () => {
  const { outbox, delivery, sent } = setup();
  await outbox.send(message());
  assert.deepEqual(await delivery.deliverDue(), { claimed: 1, sent: 1 });
  assert.deepEqual(sent, [
    {
      from: 'PeopleFlow <peopleflow@empresa.example>',
      to: 'pessoa@empresa.example',
      subject: 'Seu acesso ao PeopleFlow',
      text: 'Senha provisória: Teste-123-Abc',
    },
  ]);
  const [stored] = await outbox.list();
  assert.deepEqual([stored.status, stored.text, stored.attempts], ['sent', '', 1]);
  assert.deepEqual(await delivery.deliverDue(), { claimed: 0, sent: 0 }); // nada duas vezes
  const [row] = await outbox.recent();
  assert.ok(!('text' in row));
});

test('A7-TC-011 SMTP fora do ar: nova tentativa com espera de 1, 2, 4 e 8 min; na 5ª falha, "falhou" e o texto é apagado; o motivo não traz o endereço', async () => {
  const { outbox, delivery, sent, advance } = setup({ failures: MAX_DELIVERY_ATTEMPTS });
  await outbox.send(message());
  for (let attempt = 1; attempt < MAX_DELIVERY_ATTEMPTS; attempt += 1) {
    await delivery.deliverDue();
    const [row] = await outbox.list();
    assert.deepEqual([row.status, row.attempts, row.lastError], ['pending', attempt, 'ECONNREFUSED']);
    advance(retryDelayMs(attempt) - 1000);
    assert.equal((await delivery.deliverDue()).claimed, 0, 'antes do prazo, não tenta');
    advance(1000);
  }

  await delivery.deliverDue();
  const [row] = await outbox.list();
  assert.deepEqual([row.status, row.attempts, row.text], ['failed', MAX_DELIVERY_ATTEMPTS, '']);
  assert.equal(sent.length, 0);
  assert.equal(failureReason(new Error('qualquer texto com e-mail@x.y')), 'falha no envio');
  assert.deepEqual([retryDelayMs(1), retryDelayMs(4)], [60_000, 480_000]);
});

test('A7-TC-016 E-SEC-1: destinatário fora da regra (vírgula, parêntese, aspas…) nunca chega ao transporte; o motivo não traz o endereço', async () => {
  const { outbox, delivery, sent } = setup();
  await outbox.send(message('pessoa@empresa.example, terceiro@outra.example'));
  await delivery.deliverDue();
  const [row] = await outbox.list();
  assert.deepEqual([row.status, row.attempts, row.lastError], ['pending', 1, 'EDESTINATARIO']);
  assert.equal(sent.length, 0);
});

test('A7-TC-012 U-4: e-mail gravado numa transação desfeita não sai; duas rodadas ao mesmo tempo mandam cada e-mail uma vez só; "enviando" preso volta a pendente', async () => {
  const { outbox, delivery, sent, advance } = setup();
  await assert.rejects(
    createMemoryTransaction([outbox])(async () => {
      await outbox.send(message('desfeita@empresa.example'));
      throw new Error('a alteração falhou');
    }),
    /falhou/,
  );
  await outbox.send(message('a@empresa.example'));
  await outbox.send(message('b@empresa.example'));
  await Promise.all([delivery.deliverDue(), delivery.deliverDue()]);
  assert.deepEqual(sent.map((item) => item.to).sort(), ['a@empresa.example', 'b@empresa.example']);

  await outbox.send(message('preso@empresa.example'));
  await outbox.claimDue(new Date('2026-10-29T10:00:00.000Z'), 10); // tomado e o servidor "caiu" antes de enviar
  assert.equal((await delivery.deliverDue()).claimed, 0);
  advance(6 * 60_000);
  assert.equal((await delivery.deliverDue()).sent, 1);
  assert.ok(sent.some((item) => item.to === 'preso@empresa.example'));
});

/** Valor FICTÍCIO gerado na hora (nada que pareça senha no código). */
const smtpSecret = randomBytes(12).toString('base64url');

test('A7-TC-013 configuração do SMTP: sem PF_SMTP_HOST, sem envio; completa; incompleta ou "none" na homologação recusadas sem mostrar a senha', () => {
  const base = { PF_ENV: 'development', PF_DB_NAME: 'peopleflow_dev', PF_DB_USER: 'u', PF_DB_PASSWORD: 'x' };
  assert.equal(loadConfig(base).smtp, null);
  const smtp = {
    PF_SMTP_HOST: 'smtp.empresa.example',
    PF_SMTP_PORT: '587',
    PF_SMTP_SECURITY: 'starttls',
    PF_SMTP_USER: 'peopleflow',
    PF_SMTP_PASSWORD: smtpSecret,
    PF_SMTP_FROM: 'PeopleFlow <peopleflow@empresa.example>',
  };
  assert.deepEqual(loadConfig({ ...base, ...smtp }).smtp, {
    host: 'smtp.empresa.example',
    port: 587,
    security: 'starttls',
    user: 'peopleflow',
    password: smtpSecret,
    from: 'PeopleFlow <peopleflow@empresa.example>',
    certSha256: null, // D-307 do Cadence: sem as variáveis, nada muda
    tlsLegacy: false,
    replyTo: null,
  });
  const refusal = (extra) => {
    try {
      loadConfig({ ...base, ...smtp, ...extra });
    } catch (error) {
      assert.ok(!error.message.includes(smtpSecret));
      return error.message;
    }

    return null;
  };
  assert.match(refusal({ PF_SMTP_SECURITY: 'ssl' }), /PF_SMTP_SECURITY/);
  assert.match(refusal({ PF_SMTP_PORT: '' }), /PF_SMTP_PORT/);
  assert.match(refusal({ PF_SMTP_PASSWORD: '' }), /vão juntos/);
  assert.match(refusal({ PF_SMTP_FROM: 'sem-arroba' }), /PF_SMTP_FROM/);
  for (const from of ['a@b.c>', 'Nome <a@b.c', 'Nome, Outro <a@b.c>', '<a@b.c>'])
    assert.match(refusal({ PF_SMTP_FROM: from }), /PF_SMTP_FROM/, from);
  assert.equal(refusal({ PF_SMTP_FROM: 'peopleflow@empresa.example' }), null);
  assert.equal(refusal({ PF_SMTP_SECURITY: 'none', PF_SMTP_PORT: '1025', PF_SMTP_USER: '', PF_SMTP_PASSWORD: '' }), null); // dev: ok
  const homolog = {
    ...base,
    PF_ENV: 'homologacao',
    PF_DB_NAME: 'pf_homolog',
    PF_JWT_SECRET: 'j'.repeat(40),
    PF_PUBLIC_ORIGIN: 'https://peopleflow-homolog.empresa.example:8443',
  };
  assert.throws(() => loadConfig({ ...homolog, ...smtp, PF_SMTP_SECURITY: 'none', PF_SMTP_PORT: '25' }), /não é permitido na homologação/);
});

test('C1C2-TC-020 (revisão) situação do e-mail de acesso: só os tipos pedidos (um "esqueci a senha" depois não conta)', async () => {
  const { outbox, delivery } = setup();
  await outbox.send({ to: 'p@empresa.example', kind: 'acesso', subject: 'S', text: 'T' });
  await delivery.deliverDue();
  await outbox.send({ to: 'p@empresa.example', kind: 'redefinir-senha', subject: 'S', text: 'T' });
  assert.equal(await outbox.latestStatus('p@empresa.example'), 'pending');
  assert.equal(await outbox.latestStatus('p@empresa.example', ['acesso', 'reenvio-acesso']), 'sent');
});
