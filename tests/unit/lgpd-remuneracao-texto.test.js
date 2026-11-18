// 1.1-ajustes-visualizacao (teste de visualização de 11/11) — o item "Remuneração" do registro LGPD diz como o salário entra
// NESTE ambiente, lido da configuração em execução (AA-2: PF_EMBARALHAR_DADO_REAL; AA-17: PF_MASCARAR_SALARIO), e não um
// texto fixo. Sem banco: repositório vazio em memória.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LGPD_TREATMENTS, salaryDataText } from '../../src/server/core/lgpd/lgpd-catalog.js';
import { createLgpdService } from '../../src/server/core/lgpd/lgpd-service.js';

const homolog = { environment: 'homologacao', scrambleRealData: false };

test('VZ-TC-001 homologação com a máscara ligada (AA-17): salário sintético (HMAC, R$ 1.500–15.000), irreversível e nunca gravado; CPF e nome reais (AA-2)', () => {
  const text = salaryDataText({ ...homolog, maskSalary: true });
  assert.match(text, /PF_MASCARAR_SALARIO=sim/);
  assert.match(text, /sintético/);
  assert.match(text, /HMAC/);
  assert.match(text, /R\$ 1\.500,00 e R\$ 15\.000,00/);
  assert.match(text, /irreversível/);
  assert.match(text, /salário real nunca é gravado/);
  assert.match(text, /CPF e nome seguem reais \(decisão AA-2/);
  assert.doesNotMatch(text, /o salário entra real/);
});

test('VZ-TC-002 homologação com a máscara desligada: o texto diz que o salário entra real (AA-2) e que a máscara (AA-17) está desligada', () => {
  for (const maskSalary of [false, undefined]) {
    const text = salaryDataText({ ...homolog, maskSalary });
    assert.match(text, /o salário entra real/);
    assert.match(text, /PF_MASCARAR_SALARIO, decisão AA-17\) está desligada/);
    assert.doesNotMatch(text, /sintético/);
  }
});

test('VZ-TC-003 demais ambientes de teste: embaralhado (P-112); produção e sem configuração: só o texto neutro, sem falar em máscara', () => {
  for (const environment of ['development', 'test']) {
    assert.match(
      salaryDataText({ environment, scrambleRealData: true, maskSalary: false }),
      /embaralhados de forma irreversível na leitura \(P-112\)/,
    );
  }

  const neutral = LGPD_TREATMENTS.find((item) => item.key === 'salary').data;
  assert.equal(salaryDataText({ environment: 'production', scrambleRealData: true, maskSalary: false }), neutral);
  assert.equal(salaryDataText(), neutral);
  assert.doesNotMatch(neutral, /homologação|AA-2|AA-17|PF_/);
});

test('VZ-TC-004 a tela do registro recebe o texto da configuração em execução; os outros itens não mudam', async () => {
  const viewWith = async (dataPolicy) => {
    const service = createLgpdService({
      store: { get: async () => null, save: async () => {} },
      authorizer: { ensure: async () => {}, can: async () => false },
      gate: {},
      audit: {},
      dataPolicy,
    });
    return (await service.view({ userId: 'u-ficticio', login: 'admin.ficticio' })).treatments;
  };

  const masked = await viewWith({ ...homolog, maskSalary: true });
  const plain = await viewWith({ ...homolog, maskSalary: false });
  assert.match(masked.find((item) => item.key === 'salary').data, /sintético/);
  assert.match(plain.find((item) => item.key === 'salary').data, /o salário entra real/);
  for (const { key, data } of LGPD_TREATMENTS.filter((item) => item.key !== 'salary')) {
    assert.equal(masked.find((item) => item.key === key).data, data, key);
  }
});

test('VZ-TC-005 AA-18a (Bruno, 17/11): a finalidade de "Remuneração" inclui a Controladoria (revisão do budget), com exportação; o ADMIN continua sem visão individual', () => {
  const purpose = LGPD_TREATMENTS.find((item) => item.key === 'salary').purpose;
  assert.match(purpose, /só para o DP e a DIRETORIA \(AA-18, Diretoria, 12\/11\/2026\) e para a CONTROLADORIA/);
  assert.match(purpose, /finalidade de revisão do budget da Controladoria \(AA-18a\)/);
  assert.match(purpose, /exportar, só o DP e a CONTROLADORIA/);
  assert.match(purpose, /o ADMIN vê só a conferência agregada/);
  assert.doesNotMatch(purpose, /exportar, só o DP;/);
});
