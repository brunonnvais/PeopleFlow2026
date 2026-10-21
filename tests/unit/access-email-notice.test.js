// QA da A7 (V-8; item 8 do QA da C1 + C2) — textos do aviso do e-mail de acesso na tela: "enviado" só com a entrega
// confirmada; senão "na fila de envio". Módulo sem DOM, usado pelo detalhe do usuário (reenvio) e pela aprovação (criação).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACCESS_EMAIL_QUEUED, approvalAccessSuffix, resendNotice } from '../../src/web/js/access-email-notice.js';

test('V-8-TC-001 reenvio: "enviado" só com a entrega confirmada; na fila, o texto pedido pelo Bruno; situação desconhecida nunca vira "enviado"', () => {
  assert.equal(ACCESS_EMAIL_QUEUED, 'E-mail de acesso na fila de envio. Acompanhe em Usuários › E-mails de acesso.');
  assert.equal(resendNotice('fila', 'p@empresa.example'), ACCESS_EMAIL_QUEUED);
  assert.equal(resendNotice(undefined, 'p@empresa.example'), ACCESS_EMAIL_QUEUED);
  assert.equal(
    resendNotice('enviado', 'p@empresa.example'),
    'E-mail de acesso enviado para p@empresa.example. A senha provisória nova vale 24 horas.',
  );
  assert.match(resendNotice('caixa-de-saida', 'p@empresa.example'), /caixa de saída de teste/);
});

test('V-8-TC-002 aprovação da criação de usuário: complemento "na fila de envio" ou "enviado"; outros pedidos sem complemento', () => {
  assert.equal(approvalAccessSuffix('fila'), ` ${ACCESS_EMAIL_QUEUED}`);
  assert.equal(approvalAccessSuffix('enviado'), ' E-mail de acesso enviado.');
  assert.equal(approvalAccessSuffix(undefined), '');
});
