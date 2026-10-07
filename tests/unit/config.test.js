import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../../src/server/config.js';

test('lê a configuração do ambiente e aplica a trava de banco', () => {
  const config = loadConfig({ PF_ENV: 'test', PF_HTTP_PORT: '6000', PF_DB_NAME: 'peopleflow_test', PF_DB_USER: 'u', PF_DB_PASSWORD: 'x' });

  assert.equal(config.environment, 'test');
  assert.equal(config.port, 6000);
  assert.equal(config.database.name, 'peopleflow_test');
  assert.ok(Object.isFrozen(config) && Object.isFrozen(config.database));
});

test('ambiente inválido ou porta inválida falham cedo', () => {
  assert.throws(() => loadConfig({ PF_ENV: 'staging', PF_DB_NAME: 'peopleflow_dev' }), /PF_ENV ausente ou inválido/);
  assert.throws(() => loadConfig({ PF_ENV: 'development', PF_HTTP_PORT: '99999', PF_DB_NAME: 'peopleflow_dev' }), /PF_HTTP_PORT inválida/);
});

test('teste apontando para o banco de Development é abortado', () => {
  assert.throws(() => loadConfig({ PF_ENV: 'test', PF_DB_NAME: 'peopleflow_dev' }), /ABORTADO/);
});

test('a mensagem de erro nunca contém a senha', () => {
  const fakeValue = 'valor-ficticio-que-nao-pode-vazar';
  try {
    loadConfig({ PF_ENV: 'test', PF_DB_NAME: 'peopleflow_dev', PF_DB_PASSWORD: fakeValue });
    assert.fail('deveria abortar');
  } catch (error) {
    assert.ok(!String(error.message).includes(fakeValue));
  }
});

test('PF_ENV é obrigatório: sem ele a configuração não carrega (nunca cai em development)', () => {
  assert.throws(() => loadConfig({ PF_DB_NAME: 'peopleflow_dev' }), /PF_ENV ausente ou inválido/);
  assert.throws(() => loadConfig({ PF_ENV: '', PF_DB_NAME: 'peopleflow_dev' }), /PF_ENV ausente ou inválido/);
  assert.throws(() => loadConfig({ PF_ENV: 'Development', PF_DB_NAME: 'peopleflow_dev' }), /PF_ENV ausente ou inválido/);
});
