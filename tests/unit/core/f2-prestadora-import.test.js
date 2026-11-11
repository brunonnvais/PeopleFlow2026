// 1.1-F2 (revisão) — comparação da carga com o cadastro: a prestadora, como o salário, só conta quando a linha a traz. Reenviar
// a planilha sem a coluna não vira "dados diferentes" de quem já tem prestadora; a linha "salário a preencher" (P-139) de um
// Terceiro com prestadora continua preenchendo. Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCollaboratorImportTarget } from '../../../src/server/core/import/collaborator-import.js';

const target = createCollaboratorImportTarget({ findByKey: async () => null }, { keyLabel: 'CPF + empresa', keyField: 'cpf' });
const existing = {
  cpf: '00000000191',
  companyCode: 'FIC-01',
  name: 'Pessoa Fictícia 001',
  registration: 'F2-001',
  admissionDate: '2025-01-02',
  jobFunction: 'Conferente',
  level: null,
  employmentType: 'Terceiro',
  costCenter: 'FIC.01.001',
  department: 'Armazenagem',
  shift: '1º turno',
  unit: 'Unidade Norte',
  provider: 'Prestadora Fictícia',
  status: 'active',
  salary: null,
};
const line = { ...existing, provider: null }; // a linha do arquivo sem a coluna prestadora

test('F2-TC-005 linha sem prestadora × cadastro com prestadora: igual (não trava a carga); com outra prestadora: diferente', () => {
  assert.equal(target.isSame(existing, line), true);
  assert.deepEqual(target.differences(existing, line), []);
  assert.equal(target.isSame(existing, { ...line, provider: 'Outra Fictícia' }), false);
  assert.deepEqual(target.differences(existing, { ...line, provider: 'Outra Fictícia' }), ['Prestadora']);
});

test('F2-TC-006 "salário a preencher" (P-139) de um Terceiro com prestadora, numa linha sem a coluna: continua preenchendo', () => {
  assert.deepEqual(target.fillsOnly(existing, { ...line, salary: 3000 }), ['salary']); // 1.1-carga-cc: devolve os campos a preencher
});
