import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertDatabaseMatchesEnvironment, isTestDatabaseName } from '../../src/server/db-guard.js';

test('nomes de banco de teste explícitos são reconhecidos', () => {
  for (const name of ['peopleflow_test', 'pf_test_abc123', 'pf_it_x', 'pf_e2e_y', 'pf_test']) {
    assert.equal(isTestDatabaseName(name), true, name);
  }

  for (const name of ['peopleflow_dev', 'peopleflow', 'testes', 'test', 'pf_test_', '', undefined]) {
    assert.equal(isTestDatabaseName(name), false, String(name));
  }
});

test('ambiente de teste aborta se o banco não for de teste (nunca toca Development)', () => {
  assert.throws(() => assertDatabaseMatchesEnvironment('test', 'peopleflow_dev'), /ABORTADO/);
  assert.throws(() => assertDatabaseMatchesEnvironment('test', 'peopleflow'), /ABORTADO/);
  assert.doesNotThrow(() => assertDatabaseMatchesEnvironment('test', 'peopleflow_test'));
});

test('Development e Produção não usam banco de teste; Produção não usa banco de desenvolvimento', () => {
  assert.throws(() => assertDatabaseMatchesEnvironment('development', 'peopleflow_test'), /ABORTADO/);
  assert.throws(() => assertDatabaseMatchesEnvironment('production', 'pf_test_x'), /ABORTADO/);
  assert.throws(() => assertDatabaseMatchesEnvironment('production', 'peopleflow_dev'), /ABORTADO/);
  assert.doesNotThrow(() => assertDatabaseMatchesEnvironment('development', 'peopleflow_dev'));
});

test('banco não informado aborta', () => {
  assert.throws(() => assertDatabaseMatchesEnvironment('development', ''), /banco não informado/);
});
