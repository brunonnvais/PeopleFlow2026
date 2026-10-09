// F37 — apresentação do "Histórico de alterações" do colaborador (só leitura, lição B15). Dados SINTÉTICOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDateTime, presentHistoryEntry } from '../../../src/server/core/collaborators/collaborator-history.js';

const base = {
  id: 'a1',
  occurredAt: '2026-10-09T17:03:00.000Z',
  actorUserId: 'u-dp',
  entityType: 'collaborator',
  entityId: 'c1',
  sensitiveFields: [],
  correlationId: 'corr',
  context: { gate: 'provisional-direct', actorLogin: 'dp.ficticio' },
};
const snapshot = {
  registration: 'qa-f39-01',
  admissionDate: '2025-03-10',
  jobFunction: 'Conferente',
  employmentType: 'CLT',
  unit: null,
  status: 'active',
};

test('F37-TC-020 data e hora no fuso America/Sao_Paulo (dd/mm/aaaa hh:mm), inclusive na virada do dia/ano', () => {
  assert.equal(formatDateTime('2026-10-09T17:03:00.000Z'), '09/10/2026 14:03');
  assert.equal(formatDateTime('2026-01-01T02:30:00.000Z'), '31/12/2025 23:30');
  assert.equal(formatDateTime('2026-10-10T02:59:59.000Z'), '09/10/2026 23:59');
});

test('F37-TC-021 cadastro mostra os valores iniciais com os rótulos e formatos da tela (vazio "—", situação com rótulo)', () => {
  const item = presentHistoryEntry({ ...base, operation: 'create', before: null, after: snapshot }, 'dp.ficticio');
  assert.deepEqual(item, {
    quando: '09/10/2026 14:03',
    quandoIso: '2026-10-09T17:03:00.000Z',
    quem: 'dp.ficticio',
    operacao: 'Cadastro',
    aplicadaDireto: true,
    mudancas: [
      { campo: 'Matrícula', antes: null, depois: 'qa-f39-01' },
      { campo: 'Admissão', antes: null, depois: '10/03/2025' },
      { campo: 'Função', antes: null, depois: 'Conferente' },
      { campo: 'Vínculo', antes: null, depois: 'CLT' },
      { campo: 'Unidade', antes: null, depois: '—' },
      { campo: 'Situação', antes: null, depois: 'Ativo' },
    ],
  });
});

test('F37-TC-022 alteração e desligamento: só os campos que mudaram, de → para; nunca o valor técnico', () => {
  const update = presentHistoryEntry(
    { ...base, operation: 'update', before: snapshot, after: { ...snapshot, status: 'on-leave', unit: 'Unidade Norte' } },
    'dp.ficticio',
  );
  assert.equal(update.operacao, 'Alteração');
  assert.deepEqual(update.mudancas, [
    { campo: 'Unidade', antes: '—', depois: 'Unidade Norte' },
    { campo: 'Situação', antes: 'Ativo', depois: 'Afastado' },
  ]);
  const terminate = presentHistoryEntry(
    { ...base, operation: 'terminate', before: snapshot, after: { ...snapshot, status: 'terminated' } },
    'x',
  );
  assert.equal(terminate.operacao, 'Desligamento');
  assert.deepEqual(terminate.mudancas, [{ campo: 'Situação', antes: 'Ativo', depois: 'Desligado' }]);
});

test('F37-TC-023 nunca mostra a chave interna nem campos fora da tela (lista permitida); sigiloso mascarado', () => {
  const after = { ...snapshot, functionalKey: 'QA-F39-01#duplicada-abc', id: 'c1', version: 3, salary: '***' };
  const item = presentHistoryEntry({ ...base, operation: 'create', before: null, after }, 'dp.ficticio');
  const text = JSON.stringify(item);
  assert.ok(!text.includes('#duplicada'));
  assert.ok(!text.includes('functionalKey') && !text.includes('salary') && !text.includes('u-dp'));
  const masked = presentHistoryEntry({ ...base, operation: 'update', before: snapshot, after: { ...snapshot, jobFunction: '***' } }, 'x');
  assert.deepEqual(masked.mudancas, [{ campo: 'Função', antes: 'Conferente', depois: 'Valor sigiloso' }]);
});

test('F37-TC-024 com referência de aprovação (futuro), o item não se diz "aplicado direto"', () => {
  const item = presentHistoryEntry(
    { ...base, operation: 'update', before: snapshot, after: snapshot, context: { approvalRef: 'apr-1' } },
    'x',
  );
  assert.equal(item.aplicadaDireto, false);
  assert.deepEqual(item.mudancas, []);
});
