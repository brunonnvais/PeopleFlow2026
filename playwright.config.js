// [DECISÃO TÉCNICA] Playwright com o Microsoft Edge instalado (canal msedge): nenhum navegador é baixado.
// O servidor de teste sobe com PF_ENV=test e banco de teste (trava de banco), mesmo sem usar o banco ainda.
import { defineConfig } from '@playwright/test';

const port = Number(process.env.PF_E2E_PORT ?? 5180);

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  retries: 0, // um clique = um clique: falha intermitente aparece, nunca é mascarada
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    channel: process.env.PF_E2E_CHANNEL ?? 'msedge',
    locale: 'pt-BR',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node src/server/index.js',
    url: `http://127.0.0.1:${port}/health/live`,
    reuseExistingServer: false,
    env: {
      PF_ENV: 'test',
      PF_HTTP_PORT: String(port),
      PF_DB_NAME: process.env.PF_TEST_DB_NAME ?? 'peopleflow_test',
      PF_LOG_LEVEL: 'warn',
    },
  },
});
