// NSI-12 — Aba "Leitura do RHiD" do ponto, no navegador real (Edge), servidor real (PF_ENV=test, sem origem do RHiD: a leitura
// está desligada no E2E, para não gravar marcações nos dados dos outros testes) e banco de TESTE pf_test_e2e. Dados FICTÍCIOS,
// direto no banco de teste e desfeitos no fim: uma leitura registrada (rhid_read_runs) e a permissão "Leitura do RHiD × ver"
// no grupo RH só durante o teste (a semente não dá a ninguém). Prévia a 1366 e 375 px. Sem retry.
import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import mysql from 'mysql2/promise';
import { assertDatabaseMatchesEnvironment } from '../../src/server/db-guard.js';
import { E2E_DATABASE, e2eDatabase } from './e2e-database.js';

const RUN_ID = 'e2e-leitura-rhid-0000000000000000001';
const MODULE = 'rhid-reading';
const errors = new WeakMap();
const state = {};

async function withDatabase(work) {
  assertDatabaseMatchesEnvironment('test', E2E_DATABASE);
  const database = e2eDatabase();
  const connection = await mysql.createConnection({
    host: database.host,
    port: database.port,
    user: database.user,
    password: database.password,
    database: database.name,
  });
  try {
    return await work(connection);
  } finally {
    await connection.end();
  }
}

async function undo(connection) {
  await connection.query('DELETE FROM `rhid_read_runs` WHERE `id` = ?', [RUN_ID]);
  if (state.rhProfileId) {
    await connection.query('DELETE FROM `profile_grants` WHERE `profile_id` = ? AND `module` = ?', [state.rhProfileId, MODULE]);
  }
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await withDatabase(async (connection) => {
    const [[profile]] = await connection.query("SELECT `id` FROM `profiles` WHERE `code` = 'RH'");
    state.rhProfileId = profile.id;
    await undo(connection); // execução anterior interrompida
    await connection.query("INSERT IGNORE INTO `profile_grants` (`profile_id`, `module`, `action`) VALUES (?, ?, 'view')", [
      profile.id,
      MODULE,
    ]);
    const counts = {
      devices: 1,
      punchesRead: 12,
      punchesInserted: 12,
      notLinked: 1,
      justificationsRead: 2,
      justificationsSaved: 2,
      invalid: 0,
      waits: 0,
    };
    await connection.query(
      "INSERT INTO `rhid_read_runs` (`id`, `source`, `window_from`, `window_to`, `started_at`, `finished_at`, `status`, `counts`, `events`) VALUES (?, 'simulador', '2026-12-09', '2026-12-15', '2026-12-15 13:00:00.000', '2026-12-15 13:00:02.000', 'ok', ?, '[]')",
      [RUN_ID, JSON.stringify(counts)],
    );
  });
});

test.afterAll(async () => {
  await withDatabase(undo);
});

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  page.on('console', (message) => {
    const where = `${message.text()} ${message.location().url}`;
    if (message.type() !== 'error' || where.includes('/api/usuarios/me')) return;
    // O 403 da leitura é a negativa esperada do servidor no teste "sem a permissão" (só esse endereço, só esse código).
    if (where.includes('status of 403') && where.includes('/api/ponto/leitura-rhid')) return;
    errors.get(page).push(where);
  });
  page.on('pageerror', (error) => errors.get(page).push(error.message));
});

test.afterEach(async ({ page }) => {
  expect(errors.get(page), 'erros de console/página').toEqual([]);
});

async function signIn(page, login) {
  await page.goto('/login');
  await page.getByLabel('E-mail', { exact: true }).fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

const noHorizontalScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const shot = async (page, testInfo, name) => {
  const body = await page.screenshot({ fullPage: true });
  await testInfo.attach(name, { body, contentType: 'image/png' });
  if (process.env.PF_E2E_PREVIA) writeFileSync(join(process.env.PF_E2E_PREVIA, `${name}.png`), body);
};

test('o RH vê a aba "Leitura do RHiD": desligada neste ambiente, sem "Ler agora", com a leitura registrada; 1366 e 375 px', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await signIn(page, 'e2e.rh');
  await page.goto('/ponto');
  await page.getByRole('navigation', { name: 'Ponto' }).getByRole('link', { name: 'Leitura do RHiD' }).click();
  await expect(page).toHaveURL(/\/ponto\/leitura-rhid$/);
  const main = page.locator('main');
  await expect(main).toContainText('A leitura está desligada neste ambiente: nenhuma origem do RHiD foi configurada.');
  await expect(main).toContainText('Nunca foto, digital ou outro dado biométrico');
  await expect(main).toContainText('09/12/2026 a 15/12/2026 · concluída. 12 marcações lidas, 12 novas, 1 sem colaborador no cadastro');
  await expect(page.getByRole('button', { name: 'Ler agora' })).toHaveCount(0);
  await shot(page, testInfo, 'leitura-rhid-1366');
  expect(await noHorizontalScroll(page)).toBe(true);

  await page.setViewportSize({ width: 375, height: 812 });
  await expect(main.getByRole('heading', { name: 'Últimas leituras' })).toBeVisible();
  await shot(page, testInfo, 'leitura-rhid-375');
  expect(await noHorizontalScroll(page)).toBe(true);
});

test('sem a permissão, a aba não aparece e o endereço direto é negado', async ({ page }) => {
  await signIn(page, 'e2e.gestor');
  await page.goto('/ponto');
  await expect(page.getByRole('navigation', { name: 'Ponto' }).getByRole('link', { name: 'Leitura do RHiD' })).toHaveCount(0);
  const denied = page.waitForResponse(
    (response) => response.url().endsWith('/api/ponto/leitura-rhid') && response.request().method() === 'GET',
  );
  await page.goto('/ponto/leitura-rhid');
  expect((await denied).status()).toBe(403);
  await expect(page.locator('main').getByRole('alert')).toBeVisible();
  await expect(page.locator('main')).not.toContainText('Últimas leituras');
});
