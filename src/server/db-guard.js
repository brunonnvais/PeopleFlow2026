// Trava de banco por ambiente (lição do protótipo, B-TestDatabaseGuard).
// Teste automatizado NUNCA usa banco de Development/Produção; Development/Produção nunca usam banco de teste.
// Aborta antes de qualquer conexão, migration ou seed.

const TEST_DATABASE = /^(pf_(test|it|e2e)_[a-z0-9_]+|[a-z0-9_]+_test)$/;

/** Nome identificado explicitamente como banco de teste. */
export function isTestDatabaseName(name) {
  return typeof name === 'string' && TEST_DATABASE.test(name);
}

/**
 * Lança se o banco não corresponder ao ambiente.
 * @param {'development'|'test'|'homologacao'|'production'} environment
 * @param {string} databaseName
 */
export function assertDatabaseMatchesEnvironment(environment, databaseName) {
  if (!databaseName) {
    throw abort('banco não informado');
  }

  if (environment === 'test' && !isTestDatabaseName(databaseName)) {
    throw abort(`ambiente de teste exige banco de TESTE (pf_test_*, pf_it_*, pf_e2e_* ou *_test); recebido '${databaseName}'`);
  }

  if (environment !== 'test' && isTestDatabaseName(databaseName)) {
    throw abort(`ambiente '${environment}' não pode usar banco de teste '${databaseName}'`);
  }

  // b10: a homologação usa SÓ o banco próprio (pf_homolog), nunca o de desenvolvimento, de teste ou de produção.
  if (environment === 'homologacao' && !/^pf_homolog(_[a-z0-9]+)?$/.test(databaseName)) {
    throw abort(`homologação exige o banco pf_homolog; recebido '${databaseName}'`);
  }

  if (environment !== 'homologacao' && /^pf_homolog/.test(databaseName)) {
    throw abort(`ambiente '${environment}' não pode usar o banco da homologação '${databaseName}'`);
  }

  if (environment === 'production' && /_dev$/.test(databaseName)) {
    throw abort(`produção não pode usar banco de desenvolvimento '${databaseName}'`);
  }
}

function abort(reason) {
  return new Error(`ABORTADO: ${reason}. Nenhuma conexão, migration ou seed foi executada.`);
}
