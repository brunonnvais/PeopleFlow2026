// 1.1-F1 (AA-15) — validação do item da lista "Aguardando" (cadastro em lista com a própria etapa de aprovação).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AWAITING_SCREENS, HR_REGISTERS } from '../../../src/server/core/hr-registers/hr-register-definitions.js';
import { STEP_LABELS, STEP_PERMISSIONS } from '../../../src/server/core/approvals/approval-service.js';

const definition = HR_REGISTERS['awaiting-items'];
const valid = { nome: 'CPF dos colaboradores', deQuem: 'Pessoa', deOnde: 'relatório', desde: '2026-10-28', telas: ['colaboradores'] };
const fieldsOf = (input) => {
  try {
    definition.parse(input);
    return [];
  } catch (error) {
    return error.details.errors.map((item) => item.field);
  }
};

test('F1-TC-001 item válido: situação padrão "aguardando"; telas na ordem do catálogo, sem repetir', () => {
  const parsed = definition.parse({ ...valid, telas: ['cargos', 'colaboradores', 'cargos'] });
  assert.deepEqual(parsed.data, {
    from: 'Pessoa',
    source: 'relatório',
    since: '2026-10-28',
    status: 'aguardando',
    screens: ['colaboradores', 'cargos'],
  });
  assert.equal(Object.keys(AWAITING_SCREENS).length, 9);
});

test('F1-TC-002 recusas: "o que falta" acima de 100 (coluna do banco), data inválida, situação e tela fora da lista', () => {
  assert.deepEqual(fieldsOf({ ...valid, nome: 'x'.repeat(101) }), ['nome']);
  assert.deepEqual(fieldsOf({ ...valid, nome: 'x'.repeat(100) }), []);
  assert.deepEqual(fieldsOf({ ...valid, desde: '2026-02-30' }), ['desde']);
  assert.deepEqual(fieldsOf({ ...valid, situacao: 'talvez' }), ['situacao']);
  assert.deepEqual(fieldsOf({ ...valid, telas: ['colaboradores', 'inexistente'] }), ['telas']);
  assert.deepEqual(fieldsOf({ ...valid, telas: [] }), ['telas']);
});

test('F1-TC-003 etapa própria: "Lista Aguardando × aprovar", com rótulo', () => {
  assert.equal(definition.approval, 'awaiting');
  assert.deepEqual({ ...STEP_PERMISSIONS.awaiting }, { module: 'awaiting-items', action: 'approve' });
  assert.equal(STEP_LABELS.awaiting, 'Aprovação da lista "Aguardando"');
});
