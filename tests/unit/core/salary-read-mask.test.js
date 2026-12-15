// 1.2.8 (AA-17 na leitura, Bruno 24/11): todo salário do cadastro sai mascarado com PF_MASCARAR_SALARIO=sim, inclusive o
// gravado antes da máscara; falha fechada sem a chave ou sem o CPF. Chave e CPFs fictícios, só deste teste.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createScrambler, scramblingFor } from '../../../src/server/core/lgpd/scrambler.js';
import { NO_SALARY_MASK, createSalaryReadMask } from '../../../src/server/core/lgpd/salary-read-mask.js';
import { MASK } from '../../../src/server/core/audit/audit-trail.js';

const KEY = randomBytes(24).toString('base64url');
const CPF = '529.982.247-25'; // CPF fictício de exemplo (dígitos válidos)
const homolog = (maskSalary) => scramblingFor({ environment: 'homologacao', scrambleKey: KEY, scrambleRealData: false, maskSalary });

test('SRM-TC-001 ligada: o salário do colaborador vira o mesmo valor da carga (HMAC do CPF), qualquer que seja o gravado', () => {
  const mask = createSalaryReadMask(homolog(true));
  const expected = createScrambler(KEY).salary(CPF);
  assert.equal(mask.active, true);
  assert.equal(mask.collaborator(5432.1, CPF), expected, 'gravado real antes da máscara');
  assert.equal(mask.collaborator(expected, CPF), expected, 'gravado já mascarado: o mesmo valor');
  assert.ok(expected >= 1500 && expected <= 15000);
});

test('SRM-TC-002 ligada: o "Salário praticado" do cargo vira um valor fixo por cargo; vazio e valor restrito ficam como estão', () => {
  const mask = createSalaryReadMask(homolog(true));
  const scrambler = createScrambler(KEY);
  assert.equal(mask.jobTitle(4321, 'cargo-1'), scrambler.jobTitleSalary('cargo-1'));
  assert.notEqual(scrambler.jobTitleSalary('cargo-1'), scrambler.jobTitleSalary('cargo-2'));
  for (const value of [null, undefined, MASK]) {
    assert.equal(mask.collaborator(value, CPF), value);
    assert.equal(mask.jobTitle(value, 'cargo-1'), value);
  }
});

test('SRM-TC-003 falha fechada: ligada sem a chave ou sem CPF válido, o valor não sai (null)', () => {
  const withoutKey = createSalaryReadMask({ salaryOnly: true, scrambler: null });
  assert.equal(withoutKey.collaborator(5432.1, CPF), null);
  assert.equal(withoutKey.jobTitle(4321, 'cargo-1'), null);
  const mask = createSalaryReadMask(homolog(true));
  assert.equal(mask.collaborator(5432.1, null), null);
  assert.equal(mask.collaborator(5432.1, '123'), null);
  assert.equal(mask.jobTitle(4321, null), null);
});

test('SRM-TC-004 desligada (e em produção, desenvolvimento e teste): o valor sai como está', () => {
  for (const mask of [
    createSalaryReadMask(homolog(false)),
    NO_SALARY_MASK,
    createSalaryReadMask(scramblingFor({ environment: 'production', scrambleKey: null, maskSalary: true })),
  ]) {
    assert.equal(mask.active, false);
    assert.equal(mask.collaborator(5432.1, CPF), 5432.1);
    assert.equal(mask.jobTitle(4321, 'cargo-1'), 4321);
  }
});
