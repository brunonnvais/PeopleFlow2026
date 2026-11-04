// 1.1-A9 (P-118, T-08) — aba "Pendências" da Central provisória no navegador real (Edge), servidor real (PF_ENV=test) e banco
// de TESTE pf_test_e2e. Um colaborador FICTÍCIO do seed fica sem centro de custo só durante o teste (direto no banco de teste,
// como a carga com Departamento sem correspondência vai gravar) e volta ao que era no fim. Sem retry.
import { test, expect } from '@playwright/test';
import mysql from 'mysql2/promise';
import { assertDatabaseMatchesEnvironment } from '../../src/server/db-guard.js';
import { E2E_DATABASE, e2eDatabase } from './e2e-database.js';
import { openFromMenu } from './e2e-menu.js';

const REGISTRATION = 'F-0005';
let original = null;
const errors = new WeakMap();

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

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await withDatabase(async (connection) => {
    const [[row]] = await connection.query('SELECT `cost_center` AS costCenter FROM `collaborators` WHERE `registration` = ?', [
      REGISTRATION,
    ]);
    original = row.costCenter;
    await connection.query('UPDATE `collaborators` SET `cost_center` = NULL WHERE `registration` = ?', [REGISTRATION]);
  });
});

test.afterAll(async () => {
  await withDatabase((connection) =>
    connection.query('UPDATE `collaborators` SET `cost_center` = ? WHERE `registration` = ?', [original, REGISTRATION]),
  );
});

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  page.on('console', (message) => {
    const where = `${message.text()} ${message.location().url}`;
    if (message.type() === 'error' && !where.includes('/api/usuarios/me')) errors.get(page).push(where);
  });
  page.on('pageerror', (error) => errors.get(page).push(error.message));
});

test.afterEach(async ({ page }) => {
  expect(errors.get(page), 'erros de console/página').toEqual([]);
});

async function signIn(page, login) {
  await page.goto('/login');
  await page.getByLabel('Usuário (e-mail corporativo)').fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Acessar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

test('1. o RH vê a aba "Pendências" com o número; a pendência "Sem centro de custo" abre o colaborador', async ({ page }) => {
  await signIn(page, 'e2e.rh');
  await openFromMenu(page, 'Aprovações');
  const tab = page.getByRole('link', { name: /^Pendências \(\d+\)$/ });
  await expect(tab).toBeVisible();
  await tab.click();
  await expect(page).toHaveURL(/\/aprovacoes\/pendencias$/);
  const row = page.locator('.pf-grid-table tbody tr', { hasText: REGISTRATION });
  await expect(row).toContainText('Sem centro de custo');
  await expect(row).toContainText('Colaborador sem centro de custo: informe o centro de custo.');
  await row.getByRole('link', { name: /Abrir o colaborador/ }).click();
  await expect(page).toHaveURL(/\/colaboradores\/[A-Za-z0-9-]+$/);
  await expect(page.locator('.pf-details')).toContainText(REGISTRATION);
});

test('2. o DP não vê a aba; o endereço direto diz "sem permissão"', async ({ page }) => {
  await signIn(page, 'e2e.dp');
  await page.goto('/aprovacoes');
  await expect(page.getByRole('link', { name: 'Para eu decidir' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Pendências/ })).toHaveCount(0);
  await page.goto('/aprovacoes/pendencias');
  await expect(page.getByText('Você não tem permissão para ver as pendências.')).toBeVisible();
});

test('3. celular 390×844: a lista de pendências vira cartões, sem rolagem horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'e2e.rh');
  await page.goto('/aprovacoes/pendencias');
  await expect(page.locator('.pf-grid-table tbody tr', { hasText: REGISTRATION })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('4. QA da A9 (layout): em ~1.060 px a lista que não cabe vira cartões (todas as colunas visíveis); em 1.440 px, tabela', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1060, height: 800 });
  await signIn(page, 'e2e.rh');
  await page.goto('/aprovacoes/pendencias');
  const row = page.locator('.pf-grid-table tbody tr', { hasText: REGISTRATION });
  await expect(row).toBeVisible();
  await expect(page.locator('.pf-grid')).toHaveClass(/pf-grid--cards/);
  for (const label of ['Desde', 'O que fazer']) {
    await expect(row.locator(`td[data-label="${label}"]`)).toBeVisible();
  }
  await expect(page.getByLabel('Ordenar por')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 1440, height: 800 });
  await expect(page.locator('.pf-grid')).not.toHaveClass(/pf-grid--cards/);
  await expect(page.getByRole('columnheader', { name: /O que fazer/ })).toBeVisible();
});
