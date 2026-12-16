// NSI-238 — Dispensa de registro de ponto no cadastro, de ponta a ponta no navegador real (Edge), servidor real (PF_ENV=test) e
// banco de TESTE pf_test_e2e: o RH pede a dispensa na ficha de um colaborador FICTÍCIO do seed, a ficha avisa que só muda
// depois da aprovação, o DP aprova na Central (D10; quem pediu não aprova) e a ficha passa a "Sim"; a trilha do colaborador
// registra a mudança. A dispensa do colaborador escolhido volta a "não" no fim (desfaz só o que este teste fez). A lista real de
// quem é dispensado está com a Maria Clara (AL-10). Prévia da ficha e do diálogo a 1366 e 375 px. Sem retry.
import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import mysql from 'mysql2/promise';
import { assertDatabaseMatchesEnvironment } from '../../src/server/db-guard.js';
import { E2E_DATABASE, e2eDatabase } from './e2e-database.js';
import { openSession } from './e2e-approvals.js';

const errors = new WeakMap();
const state = {};

/** Desfaz só o que este teste faz: a dispensa do colaborador escolhido e um pedido dele que tenha ficado na fila. */
async function undo(connection) {
  await connection.query("DELETE FROM `approval_requests` WHERE `entity_id` = ? AND `status` = 'pending'", [state.collaboratorId]);
  await connection.query('UPDATE `collaborators` SET `time_clock_exempt` = 0 WHERE `id` = ?', [state.collaboratorId]);
}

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
    // o último colaborador ativo do seed (pela matrícula), que os outros testes não usam
    const [[person]] = await connection.query(
      "SELECT `id`, `name` FROM `collaborators` WHERE `status` = 'active' AND `name` IS NOT NULL ORDER BY `registration` DESC LIMIT 1",
    );
    expect(person, 'colaborador fictício ativo').toBeTruthy();
    Object.assign(state, { collaboratorId: person.id, name: person.name });
    await undo(connection); // execução anterior interrompida
  });
});

test.afterAll(async () => {
  if (state.collaboratorId) {
    await withDatabase(undo);
  }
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

test('o RH pede a dispensa de registro de ponto; o DP aprova na Central; a ficha passa a "Sim"; 1366 e 375 px', async ({
  page,
  browser,
}, testInfo) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await signIn(page, 'e2e.rh');
  await page.goto(`/colaboradores/${state.collaboratorId}`);
  const main = page.locator('main');
  await expect(main).toContainText('Dispensado de registro de ponto');
  await expect(main.locator('dt', { hasText: 'Dispensado de registro de ponto' }).first().locator('+ dd')).toHaveText('Não');
  await page.getByRole('button', { name: 'Dispensar de registro de ponto' }).click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog).toContainText('Dispensado não gera falta nem "sem marcação"');
  await expect(dialog).toContainText('Dispensa de registro de ponto: o DP aprova (quem pediu não aprova).');
  await shot(page, testInfo, 'dispensa-dialogo-1366');
  await page.setViewportSize({ width: 375, height: 812 });
  await shot(page, testInfo, 'dispensa-dialogo-375');
  expect(await noHorizontalScroll(page)).toBe(true);
  await dialog.getByRole('button', { name: 'Enviar' }).click();
  await expect(page.getByText('Pedido enviado para aprovação. O cadastro só muda depois de aprovado.')).toBeVisible();
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.reload();
  // com o pedido na fila, a ficha não muda e não deixa pedir de novo
  await expect(main.locator('dt', { hasText: 'Dispensado de registro de ponto' }).first().locator('+ dd')).toHaveText('Não');
  await expect(page.getByRole('button', { name: 'Dispensar de registro de ponto' })).toHaveCount(0);

  // quem pediu (RH) não decide; o DP aprova
  const dp = await openSession(browser, 'e2e.dp', testInfo.project.use.baseURL);
  try {
    const mine = await dp.page.evaluate(async (collaboratorId) => {
      const ids = (await (await fetch('/api/aprovacoes/decidir?tamanho=25')).json()).itens.map((item) => item.id);
      const found = [];
      for (const id of ids) {
        const text = await (await fetch(`/api/aprovacoes/${id}`)).text();
        if (text.includes(collaboratorId)) found.push(id);
      }

      return found;
    }, state.collaboratorId);
    expect(mine).toHaveLength(1);
    await dp.page.goto(`/aprovacoes/${mine[0]}`);
    await expect(dp.page.locator('main')).toContainText('Dispensado de registro de ponto');
    await expect(dp.page.locator('main')).toContainText('Não → para Sim');
    await dp.decide(mine[0]);
  } finally {
    await dp.close();
  }

  await page.reload();
  await expect(main.locator('dt', { hasText: 'Dispensado de registro de ponto' }).first().locator('+ dd')).toHaveText('Sim');
  await expect(page.getByRole('button', { name: 'Tirar a dispensa de registro de ponto' })).toBeVisible();
  // a trilha do colaborador: quem pediu, quem aprovou e o de → para
  await expect(main).toContainText(/por e2e\.rh · aprovada por e2e\.dp/);
  await shot(page, testInfo, 'dispensa-ficha-1366');
  await page.setViewportSize({ width: 375, height: 812 });
  await shot(page, testInfo, 'dispensa-ficha-375');
  expect(await noHorizontalScroll(page)).toBe(true);
});
