// Banco do E2E: nome fixo de TESTE (pf_test_e2e) e credenciais do usuário de TESTE do MySQL (nunca as de Development).
export const E2E_DATABASE = 'pf_test_e2e';

export function e2eDatabase() {
  const required = (name) => {
    if (!process.env[name]) {
      throw new Error(`Variável ${name} ausente: copie .env.example para .env e preencha (ver db/README.md).`);
    }

    return process.env[name];
  };

  return {
    host: process.env.PF_DB_HOST ?? '127.0.0.1',
    port: Number(process.env.PF_DB_PORT ?? 3310),
    user: required('PF_TEST_DB_USER'),
    password: required('PF_TEST_DB_PASSWORD'),
    name: E2E_DATABASE,
  };
}
