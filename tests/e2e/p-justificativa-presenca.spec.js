// NSI-12 — Justificativa do gestor direto em presença × ponto (v2.4 §9.1 [DEF]: "Gestor direto justifica → RH valida"),
// no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE pf_test_e2e. Dados FICTÍCIOS, direto no banco de
// teste e desfeitos no fim: o e2e.gestor vira gestor direto do centro de custo de um colaborador fictício do seed (CLT),
// que tem uma marcação de ponto ontem e nenhuma passagem nas barreiras ("Marcação sem passagem"); um motivo no cadastro do
// RH; e a permissão "Presença × ponto da minha equipe × ver, criar" no grupo GESTOR só durante o teste (a semente não dá a
// ninguém). Prévia da tela nova a 1366 e 375 px. Sem retry.
import { test, expect } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import mysql from 'mysql2/promise';
import { assertDatabaseMatchesEnvironment } from '../../src/server/db-guard.js';
import { caseInsensitiveKey } from '../../src/server/core/shared/values.js';
import { E2E_DATABASE, e2eDatabase } from './e2e-database.js';
import { openSession } from './e2e-approvals.js';

const REASON = 'Serviço externo (fictício E2E)';
const FILE_ID = 'e2e-justificativa-presenca';
const MODULE = 'presence-check-team';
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

/** Ontem no horário de Brasília (o período padrão da tela vai até ontem). */
function yesterday() {
  const local = new Date(Date.now() - 3 * 3_600_000 - 86_400_000);
  return local.toISOString().slice(0, 10);
}

async function undo(connection) {
  await connection.query('DELETE FROM `time_justifications` WHERE `collaborator_id` = ? AND `kind` = ?', [
    state.collaboratorId ?? '',
    'presenca',
  ]);
  await connection.query('DELETE FROM `time_punches` WHERE `file_id` = ?', [FILE_ID]);
  await connection.query("DELETE FROM `hr_records` WHERE `register` = 'justification-reasons' AND `name` = ?", [REASON]);
  if (state.costCenterKey) {
    await connection.query('DELETE FROM `cost_center_managers` WHERE `cost_center_key` = ?', [state.costCenterKey]);
  }

  if (state.gestorProfileId) {
    await connection.query('DELETE FROM `profile_grants` WHERE `profile_id` = ? AND `module` = ? AND `action` IN (?, ?)', [
      state.gestorProfileId,
      MODULE,
      'view',
      'create',
    ]);
  }
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await withDatabase(async (connection) => {
    const [[gestor]] = await connection.query("SELECT `id` FROM `users` WHERE `login` = 'e2e.gestor'");
    const [[profile]] = await connection.query("SELECT `id` FROM `profiles` WHERE `code` = 'GESTOR'");
    state.gestorProfileId = profile.id;
    // um CLT ativo do seed, num centro de custo ainda sem gestor (nada de quem os outros testes usam)
    const [rows] = await connection.query(
      "SELECT `id`, `name`, `cpf`, `company_code` AS companyCode, `cost_center` AS costCenter FROM `collaborators` WHERE `status` = 'active' AND `regime_tag_id` IS NULL AND `cost_center` IS NOT NULL AND `cpf` IS NOT NULL AND `company_code` IS NOT NULL ORDER BY `registration`",
    );
    const [managed] = await connection.query('SELECT `cost_center_key` AS costCenterKey FROM `cost_center_managers`');
    const taken = new Set(managed.map((row) => row.costCenterKey));
    const person = rows.find((row) => !taken.has(caseInsensitiveKey(row.costCenter)));
    expect(person, 'colaborador fictício CLT num centro de custo sem gestor').toBeTruthy();
    Object.assign(state, {
      collaboratorId: person.id,
      name: person.name,
      costCenter: person.costCenter,
      costCenterKey: caseInsensitiveKey(person.costCenter),
      day: yesterday(),
    });
    await undo(connection); // execução anterior interrompida
    await connection.query(
      'INSERT INTO `cost_center_managers` (`cost_center_key`, `cost_center`, `user_id`, `version`) VALUES (?, ?, ?, 1)',
      [state.costCenterKey, person.costCenter, gestor.id],
    );
    for (const action of ['view', 'create']) {
      await connection.query('INSERT IGNORE INTO `profile_grants` (`profile_id`, `module`, `action`) VALUES (?, ?, ?)', [
        profile.id,
        MODULE,
        action,
      ]);
    }

    await connection.query(
      "INSERT INTO `hr_records` (`id`, `register`, `name`, `unique_key`, `active`, `data`, `version`) VALUES (?, 'justification-reasons', ?, ?, 1, '{}', 1)",
      [randomUUID(), REASON, REASON.toLowerCase()],
    );
    const key = createHash('sha256').update(`${FILE_ID}|${person.id}|${state.day}`).digest('hex');
    await connection.query(
      "INSERT INTO `time_punches` (`key`, `source_kind`, `rep_number`, `nsr`, `occurred_at`, `cpf`, `company_code`, `collaborator_id`, `link_status`, `file_id`, `imported_at`) VALUES (?, 'afd', 'E2E-REP', NULL, ?, ?, ?, ?, 'linked', ?, NOW(3))",
      [key, `${state.day} 11:00:00.000`, person.cpf, person.companyCode, person.id, FILE_ID], // 11:00 UTC = 08:00 em Brasília (DATETIME em UTC, como o Prisma grava)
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
// prévia: anexada ao relatório; com PF_E2E_PREVIA=<pasta>, também gravada lá para conferência
const shot = async (page, testInfo, name) => {
  const body = await page.screenshot({ fullPage: true });
  await testInfo.attach(name, { body, contentType: 'image/png' });
  if (process.env.PF_E2E_PREVIA) writeFileSync(join(process.env.PF_E2E_PREVIA, `${name}.png`), body);
};

test('o gestor direto justifica "Marcação sem passagem"; o RH valida na Central; o dia fica "Justificada"; tela a 1366 e 375 px', async ({
  page,
  browser,
}, testInfo) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await signIn(page, 'e2e.gestor');
  await page.goto('/presenca/ponto');
  const row = page.locator('tr', { hasText: state.name });
  await expect(row).toContainText('Marcação sem passagem');
  await expect(row).toContainText('Sem justificativa');
  await row.getByRole('link', { name: `Justificar o dia de ${state.name}` }).click();

  await expect(page).toHaveURL(/\/presenca\/ponto\/justificar\?/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Justificar presença × ponto');
  await expect(page.locator('.pf-detail, main')).toContainText(state.name);
  await expect(page.getByText('Marcação sem passagem. Barreiras: entrada —, saída —. Ponto: 08:00.')).toBeVisible();
  await shot(page, testInfo, 'justificar-1366');
  expect(await noHorizontalScroll(page)).toBe(true);

  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByLabel('Motivo')).toBeVisible();
  await shot(page, testInfo, 'justificar-375');
  expect(await noHorizontalScroll(page)).toBe(true);
  const submit = page.getByRole('button', { name: 'Enviar justificativa' });
  expect((await submit.boundingBox()).height).toBeGreaterThanOrEqual(44); // P2: alvo de toque

  await submit.click();
  await expect(page.getByText('Escolha o motivo.')).toBeVisible(); // sem motivo, nada é enviado
  await page.getByLabel('Motivo').selectOption({ label: REASON });
  await submit.click();
  await expect(page).toHaveURL(/\/presenca\/ponto$/);
  await expect(page.locator('.pf-flash')).toHaveText('Justificativa enviada para validação do RH na Central.');
  await page.setViewportSize({ width: 1366, height: 900 });
  await expect(page.locator('tr', { hasText: state.name })).toContainText('Justificativa na fila');

  const rh = await openSession(browser, 'e2e.rh', testInfo.project.use.baseURL);
  try {
    const [requestId] = await rh.pendingIds();
    expect(requestId).toBeTruthy();
    await rh.page.goto(`/aprovacoes/${requestId}`);
    await expect(rh.page.locator('main')).toContainText('Situação (presença × ponto)');
    await expect(rh.page.locator('main')).toContainText('Marcação sem passagem');
    await expect(rh.page.locator('main')).toContainText(REASON);
    await rh.page.getByRole('button', { name: 'Aprovar' }).click();
    await rh.page.locator('dialog[open]').getByRole('button', { name: 'Aprovar' }).click();
    await expect(rh.page.locator('.pf-flash')).toBeVisible();
  } finally {
    await rh.close();
  }

  await page.reload();
  const done = page.locator('tr', { hasText: state.name });
  await expect(done).toContainText('Justificada');
  await expect(done.getByRole('link', { name: /Justificar/ })).toHaveCount(0);
});

test('NSI-13: "Hoje (alerta antecipado)" mostra o dia em andamento, com o aviso; 1366 e 375 px', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await signIn(page, 'e2e.gestor');
  await page.goto('/presenca/ponto');
  await page.getByRole('link', { name: 'Hoje (alerta antecipado)' }).click();
  await expect(page).toHaveURL(/\/presenca\/ponto\?de=\d{4}-\d{2}-\d{2}&ate=\d{4}-\d{2}-\d{2}$/);
  const params = new URL(page.url()).searchParams;
  expect(params.get('de')).toBe(params.get('ate'));
  await expect(page.getByRole('note').filter({ hasText: 'Hoje é dia em andamento' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Hoje (alerta antecipado)' })).toHaveCount(0);
  await shot(page, testInfo, 'alerta-hoje-1366');
  expect(await noHorizontalScroll(page)).toBe(true);
  await page.setViewportSize({ width: 375, height: 812 });
  await shot(page, testInfo, 'alerta-hoje-375');
  expect(await noHorizontalScroll(page)).toBe(true);
});
