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

test('B10-TC-001 homologação: exige PF_PUBLIC_ORIGIN https e o banco pf_homolog; versão só com caracteres de tag', () => {
  const base = { PF_ENV: 'homologacao', PF_DB_NAME: 'pf_homolog', PF_PUBLIC_ORIGIN: 'https://peopleflow-homolog.interno:8443' };
  const config = loadConfig({ ...base, PF_VERSION: 'checkpoint/m0-b10-homologacao-approved' });
  assert.deepEqual(
    [config.environment, config.auth.publicOrigin, config.version],
    ['homologacao', 'https://peopleflow-homolog.interno:8443', 'checkpoint/m0-b10-homologacao-approved'],
  );
  assert.throws(() => loadConfig({ ...base, PF_PUBLIC_ORIGIN: undefined }), /exige PF_PUBLIC_ORIGIN com https/);
  assert.throws(() => loadConfig({ ...base, PF_PUBLIC_ORIGIN: 'http://maquina:8080' }), /exige PF_PUBLIC_ORIGIN com https/);
  assert.equal(loadConfig({ ...base, PF_VERSION: '<script>' }).version, null);
  for (const name of ['peopleflow_dev', 'pf_test_x', 'peopleflow']) {
    assert.throws(() => loadConfig({ ...base, PF_DB_NAME: name }), /ABORTADO/, name);
  }

  assert.throws(() => loadConfig({ PF_ENV: 'development', PF_DB_NAME: 'pf_homolog' }), /não pode usar o banco da homologação/);
  assert.throws(() => loadConfig({ PF_ENV: 'production', PF_DB_NAME: 'pf_homolog' }), /não pode usar o banco da homologação/);
});

test('A5-TC-001 PF_SCRAMBLE_KEY: opcional; curta demais ou em produção é recusada, sem mostrar o valor', () => {
  const base = { PF_ENV: 'test', PF_DB_NAME: 'peopleflow_test' };
  assert.equal(loadConfig(base).scrambleKey, null);
  const key = 'k'.repeat(32);
  assert.equal(loadConfig({ ...base, PF_SCRAMBLE_KEY: key }).scrambleKey, key);
  const short = 'chave-curta-que-nao-aparece';
  assert.throws(
    () => loadConfig({ ...base, PF_SCRAMBLE_KEY: short }),
    (error) => /pelo menos 32/.test(error.message) && !error.message.includes(short),
  );
  assert.throws(
    () => loadConfig({ PF_ENV: 'production', PF_DB_NAME: 'peopleflow', PF_SCRAMBLE_KEY: key }),
    (error) => /não é permitida em produção/.test(error.message) && !error.message.includes(key),
  );
});

test('A11-TC-001 PF_BIND_HOST: padrão só a própria máquina; 0.0.0.0 no pacote Docker; nome ou lixo recusados', () => {
  const base = { PF_ENV: 'test', PF_DB_NAME: 'peopleflow_test' };
  assert.equal(loadConfig(base).bindHost, '127.0.0.1');
  assert.equal(loadConfig({ ...base, PF_BIND_HOST: '0.0.0.0' }).bindHost, '0.0.0.0');
  for (const value of ['localhost', '0.0.0.0; rm', '::']) {
    assert.throws(() => loadConfig({ ...base, PF_BIND_HOST: value }), /PF_BIND_HOST/);
  }
});

test('E-DR-TC-001..004 PF_EMBARALHAR_DADO_REAL (1.1-E, AA-2): padrão embaralha; "nao" fora de produção; produção e valor inválido recusados', () => {
  const homolog = { PF_ENV: 'homologacao', PF_DB_NAME: 'pf_homolog', PF_PUBLIC_ORIGIN: 'https://pf-homolog.exemplo:8443' };
  const test = { PF_ENV: 'test', PF_DB_NAME: 'peopleflow_test' };
  // E-DR-TC-001: ausente, vazio ou "sim" → embaralha (como antes)
  for (const value of [undefined, '', 'sim', ' SIM ']) {
    assert.equal(loadConfig({ ...homolog, PF_EMBARALHAR_DADO_REAL: value }).scrambleRealData, true);
  }
  // E-DR-TC-002: "nao" desliga na homologação (decisão do Tadeu) e em desenvolvimento/teste (QA com dado fictício)
  assert.equal(loadConfig({ ...homolog, PF_EMBARALHAR_DADO_REAL: 'nao' }).scrambleRealData, false);
  assert.equal(loadConfig({ ...test, PF_EMBARALHAR_DADO_REAL: 'NAO' }).scrambleRealData, false);
  assert.equal(loadConfig({ ...homolog, PF_EMBARALHAR_DADO_REAL: 'não' }).scrambleRealData, false);
  assert.equal(loadConfig({ ...homolog, PF_EMBARALHAR_DADO_REAL: 'NÃO' }).scrambleRealData, false);
  assert.equal(loadConfig({ PF_ENV: 'development', PF_DB_NAME: 'peopleflow_dev', PF_EMBARALHAR_DADO_REAL: 'nao' }).scrambleRealData, false);
  // E-DR-TC-003: produção não embaralha; "nao" lá é recusado (não se aplica)
  assert.throws(
    () => loadConfig({ PF_ENV: 'production', PF_DB_NAME: 'peopleflow', PF_EMBARALHAR_DADO_REAL: 'nao' }),
    /não se aplica a produção/,
  );
  // E-DR-TC-004: valor inválido derruba a subida, sem ecoar o valor
  for (const value of ['talvez', 'naoo', 'false', '0']) {
    assert.throws(
      () => loadConfig({ ...homolog, PF_EMBARALHAR_DADO_REAL: value }),
      (error) => /deve ser sim ou nao/.test(error.message) && !error.message.includes(value),
    );
  }
});

test('MS-TC-010 PF_MASCARAR_SALARIO (AA-17): só na homologação, com "nao" e a chave; produção, outros ambientes, sem "nao", sem a chave e valor inválido: não sobe', () => {
  const key = 'chave-de-teste-ficticia-com-32-caracteres!';
  const homolog = { PF_ENV: 'homologacao', PF_DB_NAME: 'pf_homolog', PF_PUBLIC_ORIGIN: 'https://pf-homolog.exemplo:8443' };
  const ready = { ...homolog, PF_EMBARALHAR_DADO_REAL: 'nao', PF_SCRAMBLE_KEY: key };
  for (const value of [undefined, '', 'nao', 'NÃO']) assert.equal(loadConfig({ ...ready, PF_MASCARAR_SALARIO: value }).maskSalary, false);
  for (const value of ['sim', ' SIM ']) assert.equal(loadConfig({ ...ready, PF_MASCARAR_SALARIO: value }).maskSalary, true);
  assert.throws(() => loadConfig({ ...ready, PF_MASCARAR_SALARIO: 'talvez' }), /deve ser sim ou nao/);
  assert.throws(() => loadConfig({ ...homolog, PF_SCRAMBLE_KEY: key, PF_MASCARAR_SALARIO: 'sim' }), /exige PF_EMBARALHAR_DADO_REAL=nao/);
  assert.throws(() => loadConfig({ ...homolog, PF_EMBARALHAR_DADO_REAL: 'nao', PF_MASCARAR_SALARIO: 'sim' }), /exige a chave/);
  assert.throws(() => loadConfig({ PF_ENV: 'production', PF_DB_NAME: 'peopleflow', PF_MASCARAR_SALARIO: 'sim' }), /só vale na homologação/);
  for (const [env, db] of [
    ['development', 'peopleflow_dev'],
    ['test', 'peopleflow_test'],
  ]) {
    assert.throws(
      () => loadConfig({ PF_ENV: env, PF_DB_NAME: db, PF_EMBARALHAR_DADO_REAL: 'nao', PF_SCRAMBLE_KEY: key, PF_MASCARAR_SALARIO: 'sim' }),
      /só vale na homologação/,
    );
  }
  // A mensagem de erro nunca traz a chave.
  try {
    loadConfig({ ...homolog, PF_SCRAMBLE_KEY: key, PF_MASCARAR_SALARIO: 'sim' });
  } catch (error) {
    assert.ok(!error.message.includes(key));
  }
});

test('AUTH-TC-013 1.2.2: limites por IP configuráveis (PF_LIMITE_IP_*); vazio = padrão (30, 20, 10); 0 desliga; valor inválido falha cedo', () => {
  const base = { PF_ENV: 'test', PF_DB_NAME: 'peopleflow_test' };
  assert.deepEqual({ ...loadConfig(base).ipLimits }, { login: 30, forgotPassword: 20, resetLink: 10 });
  assert.deepEqual(
    { ...loadConfig({ ...base, PF_LIMITE_IP_LOGIN: '0', PF_LIMITE_IP_ESQUECI_SENHA: '0', PF_LIMITE_IP_LINK: '' }).ipLimits },
    { login: 0, forgotPassword: 0, resetLink: 10 },
  );
  assert.equal(loadConfig({ ...base, PF_LIMITE_IP_LOGIN: '100' }).ipLimits.login, 100);
  for (const value of ['-1', 'trinta', '1.5', '123456']) {
    assert.throws(() => loadConfig({ ...base, PF_LIMITE_IP_LOGIN: value }), /PF_LIMITE_IP_LOGIN deve ser um número inteiro/);
  }
});

test('N8 (revisão do Thiago, 18/11) PF_COST_MAX_UPLOAD_MB: número de 1 a 1024 vale (em MB); vazio = 250 MB; fora disso, recusado', () => {
  const base = { PF_ENV: 'test', PF_DB_NAME: 'peopleflow_test' };
  const MB = 1024 * 1024;
  assert.equal(loadConfig(base).costMaxUploadBytes, 250 * MB);
  assert.equal(loadConfig({ ...base, PF_COST_MAX_UPLOAD_MB: '' }).costMaxUploadBytes, 250 * MB);
  assert.equal(loadConfig({ ...base, PF_COST_MAX_UPLOAD_MB: '1' }).costMaxUploadBytes, MB);
  assert.equal(loadConfig({ ...base, PF_COST_MAX_UPLOAD_MB: '100' }).costMaxUploadBytes, 100 * MB);
  assert.equal(loadConfig({ ...base, PF_COST_MAX_UPLOAD_MB: '1024' }).costMaxUploadBytes, 1024 * MB);
  for (const value of ['0', '1025', '9999', 'd', 'ddd', '12.5', '-5', ' 100', '100 ', '1e3', '10000']) {
    assert.throws(() => loadConfig({ ...base, PF_COST_MAX_UPLOAD_MB: value }), /PF_COST_MAX_UPLOAD_MB/, value);
  }
});
