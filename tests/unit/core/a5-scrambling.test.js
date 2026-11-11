// 1.1-A5 (P-112, T-01, Q-T3) — embaralhamento irreversível do CPF e do salário (variante A). Só dados FICTÍCIOS: a chave
// é de teste e os CPFs são inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MIN_SCRAMBLE_KEY_LENGTH,
  SCRAMBLED_SALARY_RANGE,
  SCRAMBLE_KEY_MISSING,
  createScrambler,
  scramblingFor,
} from '../../../src/server/core/lgpd/scrambler.js';
import { createEsocialPreviewService } from '../../../src/server/core/esocial/esocial-preview-service.js';
import { esocialXmlEventReader } from '../../../src/server/adapters/esocial-xml/esocial-xml-reader.js';
import { createMemoryImportExecutionStore } from '../../../src/server/adapters/memory/memory-import-execution-store.js';
import { isValidCpf } from '../../../src/server/core/shared/values.js';
import { PendingDecisionError } from '../../../src/server/core/shared/errors.js';
import { fictitiousCpf } from '../../helpers/collaborator-fixtures.js';

const KEY = 'chave-de-teste-ficticia-com-32-caracteres!';
const OTHER_KEY = 'outra-chave-de-teste-ficticia-32-caracteres';
const S2200 = readFileSync(new URL('../../fixtures/esocial/s2200-admissao-sintetica.xml', import.meta.url), 'utf8');

test('A5-TC-002 CPF embaralhado: válido, só dígitos, diferente do original, nunca repetido; a mesma pessoa vira sempre o mesmo', () => {
  const scrambler = createScrambler(KEY);
  const seen = new Set();
  for (let index = 1; index <= 300; index += 1) {
    const original = fictitiousCpf(index);
    const scrambled = scrambler.cpf(original);
    assert.match(scrambled, /^\d{11}$/);
    assert.ok(isValidCpf(scrambled), 'dígitos verificadores corretos');
    assert.notEqual(scrambled, original.replace(/\D/g, ''));
    assert.ok(!/^(\d)\1{10}$/.test(scrambled));
    assert.equal(scrambler.cpf(original), scrambled, 'determinístico');
    seen.add(scrambled);
  }

  assert.equal(seen.size, 300, 'pessoas diferentes, CPFs diferentes');
  // Com ou sem pontuação, é a mesma pessoa; com outra chave, outro CPF (sem a chave não se refaz o cálculo).
  const formatted = fictitiousCpf(7);
  const digits = formatted.replace(/\D/g, '');
  assert.equal(
    scrambler.cpf(digits),
    scrambler.cpf(`${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`),
  );
  assert.notEqual(createScrambler(OTHER_KEY).cpf(digits), scrambler.cpf(digits));
});

test('A5-TC-003 salário embaralhado: na faixa, 2 casas, determinístico pela pessoa e sem relação com o valor real', () => {
  const scrambler = createScrambler(KEY);
  const { min, max } = SCRAMBLED_SALARY_RANGE;
  for (let index = 1; index <= 200; index += 1) {
    const value = scrambler.salary(fictitiousCpf(index));
    assert.ok(value >= min && value <= max, `na faixa: ${value}`);
    assert.ok(Math.abs(Math.round(value * 100) - value * 100) < 1e-6, '2 casas');
    assert.equal(scrambler.salary(fictitiousCpf(index)), value);
  }
});

test('A5-TC-004 chave curta é recusada; política: fora de produção exige embaralhar, em produção não', () => {
  assert.throws(() => createScrambler('x'.repeat(MIN_SCRAMBLE_KEY_LENGTH - 1)), /pelo menos 32/);
  assert.throws(() => createScrambler(undefined), /pelo menos 32/);
  assert.deepEqual(
    { ...scramblingFor({ environment: 'homologacao', scrambleKey: null }) },
    { required: true, salaryOnly: false, scrambler: null },
  );
  assert.equal(scramblingFor({ environment: 'production', scrambleKey: null }).required, false);
  assert.equal(typeof scramblingFor({ environment: 'test', scrambleKey: KEY }).scrambler.cpf, 'function');
});

/** Checagem do eSocial sobre um cadastro em memória (o CPF do cadastro já é o embaralhado pela carga). */
function esocialService(registry, scrambling) {
  return createEsocialPreviewService({
    collaborators: { list: async () => registry },
    executions: createMemoryImportExecutionStore(),
    authorizer: { ensure: async () => {}, can: async () => true },
    eventReader: esocialXmlEventReader,
    matchKey: { ofCollaborator: (c) => c.cpf, ofReference: (ref) => ref.cpf },
    scope: (all) => all,
    realDataGate: async () => ({ ready: true, missing: [] }),
    scrambling,
  });
}

const collaboratorWith = (cpf) => ({
  id: 'c1',
  cpf,
  companyCode: 'FIC-01',
  name: 'Pessoa Fictícia',
  registration: 'T-0001',
  admissionDate: '2026-01-10',
  jobFunction: 'Operador de Empilhadeira',
  status: 'active',
});
const identity = { userId: 'u-dp', login: 'dp' };
const xml = [{ fileName: 's2200.xml', content: S2200 }];

test('A5-TC-005 eSocial: XML real sem a chave é recusado (P-112); com a chave, o CPF é embaralhado e casa com o cadastro carregado', async () => {
  const scrambler = createScrambler(KEY);
  const registry = [collaboratorWith(scrambler.cpf('11111111111'))]; // o CPF do XML fictício, embaralhado como na carga

  await assert.rejects(
    esocialService(registry, { required: true, scrambler: null }).check(identity, xml, { origin: 'esocial-portal' }),
    (error) => {
      assert.ok(error instanceof PendingDecisionError);
      assert.equal(error.message, SCRAMBLE_KEY_MISSING);
      assert.equal(error.details.question, 'P-112');
      return true;
    },
  );

  const service = esocialService(registry, { required: true, scrambler });
  const result = await service.check(identity, xml, { origin: 'esocial-portal' });
  assert.equal(result.totals.scrambled, true);
  const { items } = await service.report(identity, result.id);
  assert.ok(!items.some((item) => /não encontrado no cadastro/.test(item.message)), 'o S-2200 casou com o colaborador');
  assert.ok(!JSON.stringify(items).includes('11111111111'), 'o relatório não guarda CPF');

  // Outra chave (ou nenhuma) não casa: a mesma chave da carga é obrigatória.
  const other = esocialService(registry, { required: true, scrambler: createScrambler(OTHER_KEY) });
  const mismatch = await other.check(identity, xml, { origin: 'esocial-portal' });
  assert.ok((await other.report(identity, mismatch.id)).items.some((item) => /não encontrado no cadastro/.test(item.message)));
});

test('A5-TC-006 eSocial (revisão): com a chave, todo XML é embaralhado, mesmo marcado como fictício; sem a chave, o fictício segue como veio', async () => {
  const scrambler = createScrambler(KEY);
  const scrambled = esocialService([collaboratorWith(scrambler.cpf('11111111111'))], { required: true, scrambler });
  const result = await scrambled.check(identity, xml, { origin: 'synthetic' });
  assert.equal(result.totals.scrambled, true);
  assert.ok(!(await scrambled.report(identity, result.id)).items.some((item) => /não encontrado no cadastro/.test(item.message)));
  const plain = esocialService([collaboratorWith('11111111111')], { required: true, scrambler: null });
  const raw = await plain.check(identity, xml, { origin: 'synthetic' });
  assert.equal(raw.totals.scrambled, undefined);
  assert.ok(!(await plain.report(identity, raw.id)).items.some((item) => /não encontrado no cadastro/.test(item.message)));
});

test('E-DR-TC-005 política (1.1-E, AA-2): com scrambleRealData false não exige embaralhar, mesmo com a chave; padrão continua exigindo', () => {
  assert.equal(scramblingFor({ environment: 'homologacao', scrambleKey: KEY, scrambleRealData: false }).required, false);
  assert.equal(scramblingFor({ environment: 'test', scrambleKey: null, scrambleRealData: false }).required, false);
  assert.equal(scramblingFor({ environment: 'homologacao', scrambleKey: KEY }).required, true);
  assert.equal(scramblingFor({ environment: 'homologacao', scrambleKey: KEY, scrambleRealData: true }).required, true);
  assert.equal(scramblingFor({ environment: 'production', scrambleKey: null, scrambleRealData: true }).required, false);
});

test('MS-TC-011 política (AA-17): "só o salário" só na homologação, com "nao" e a máscara ligada; nunca junto do embaralhamento total', () => {
  const base = { scrambleKey: KEY, scrambleRealData: false, maskSalary: true };
  assert.deepEqual(
    ['homologacao', 'test', 'development', 'production'].map((environment) => scramblingFor({ ...base, environment }).salaryOnly),
    [true, false, false, false],
  );
  assert.equal(scramblingFor({ ...base, environment: 'homologacao', maskSalary: false }).salaryOnly, false);
  const both = scramblingFor({ ...base, environment: 'homologacao', scrambleRealData: true });
  assert.deepEqual([both.required, both.salaryOnly], [true, false], 'com "sim", CPF e salário já são embaralhados');
  assert.ok(scramblingFor({ ...base, environment: 'homologacao' }).scrambler);
});
