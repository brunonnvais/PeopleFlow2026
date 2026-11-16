// [DECISÃO TÉCNICA] Playwright com o Microsoft Edge instalado (canal msedge): nenhum navegador é baixado.
// O servidor de teste sobe com PF_ENV=test, banco de TESTE pf_test_e2e (trava de banco), usuário de TESTE do MySQL e
// segredo de sessão aleatório por execução. O setup global cria o usuário fictício do login.
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';
import { E2E_DATABASE } from './tests/e2e/e2e-database.js';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

const port = Number(process.env.PF_E2E_PORT ?? 5180);

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.js',
  fullyParallel: false,
  workers: 1,
  retries: 0, // um clique = um clique: falha intermitente aparece, nunca é mascarada
  reporter: [['list']],
  // 1.2.1-tela-custo: o custo de pessoal roda num SEGUNDO servidor de teste (mesmo banco), com PF_EMBARALHAR_DADO_REAL=nao
  // como na homologação: o pacote do portal é dado real e, sem isso, o P-112 o recusaria no ambiente de teste sem a chave.
  // Os demais testes continuam exatamente como antes (projeto 'padrao', servidor de sempre).
  projects: [
    { name: 'padrao', testIgnore: /custo-pessoal\.spec\.js$/, use: { baseURL: `http://127.0.0.1:${port}` } },
    { name: 'custo', testMatch: /custo-pessoal\.spec\.js$/, use: { baseURL: `http://127.0.0.1:${port + 1}` } },
  ],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    channel: process.env.PF_E2E_CHANNEL ?? 'msedge',
    locale: 'pt-BR',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node src/server/index.js',
      url: `http://127.0.0.1:${port}/health/live`,
      reuseExistingServer: false,
      env: {
        PF_ENV: 'test',
        PF_HTTP_PORT: String(port),
        PF_DB_NAME: E2E_DATABASE,
        // Credenciais do usuário de TESTE do MySQL (nunca as de Development, que também estão no .env).
        PF_DB_USER: process.env.PF_TEST_DB_USER ?? '',
        PF_DB_PASSWORD: process.env.PF_TEST_DB_PASSWORD ?? '',
        PF_JWT_SECRET: process.env.PF_E2E_JWT_SECRET ?? (process.env.PF_E2E_JWT_SECRET = randomBytes(48).toString('base64url')),
        PF_LOG_LEVEL: 'warn',
        // 1.1-A5 (P-112): o E2E nunca embaralha, mesmo que o .env de desenvolvimento tenha a chave.
        PF_SCRAMBLE_KEY: '',
        PF_SMTP_HOST: '', // 1.1-A7: o E2E usa a caixa de saída, nunca o SMTP do .env de desenvolvimento (Mailpit)
      },
    },
    {
      command: 'node src/server/index.js',
      url: `http://127.0.0.1:${port + 1}/health/live`,
      reuseExistingServer: false,
      env: {
        PF_ENV: 'test',
        PF_HTTP_PORT: String(port + 1),
        PF_DB_NAME: E2E_DATABASE,
        // Credenciais do usuário de TESTE do MySQL (nunca as de Development, que também estão no .env).
        PF_DB_USER: process.env.PF_TEST_DB_USER ?? '',
        PF_DB_PASSWORD: process.env.PF_TEST_DB_PASSWORD ?? '',
        PF_JWT_SECRET: process.env.PF_E2E_JWT_SECRET ?? (process.env.PF_E2E_JWT_SECRET = randomBytes(48).toString('base64url')),
        PF_LOG_LEVEL: 'warn',
        // 1.1-A5 (P-112): o E2E nunca embaralha, mesmo que o .env de desenvolvimento tenha a chave.
        PF_SCRAMBLE_KEY: '',
        PF_SMTP_HOST: '', // 1.1-A7: o E2E usa a caixa de saída, nunca o SMTP do .env de desenvolvimento (Mailpit)
        PF_EMBARALHAR_DADO_REAL: 'nao', // 1.2.1: o pacote do eSocial (dado real) entra como na homologação
      },
    },
  ],
});
