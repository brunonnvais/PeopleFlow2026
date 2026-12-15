// 1.2.10 (Bruno, 07/12) — aba "Gestores" do organograma no navegador real (Edge), servidor real (PF_ENV=test) e banco de
// TESTE pf_test_e2e: o ADMIN carrega a planilha "gestor por centro de custo" (CSV FICTÍCIO) com prévia e UM pedido; outra
// pessoa do RH aprova; o quadro mostra a forma de cada gestor e a faixa do provisório (uma só na aba); trocar o nome pela
// ficha (Empresa + Matrícula do seed fictício) também vai à fila. Celular: cartões numa coluna, sem rolagem horizontal.
// Os dados saem no fim (a fila e as pessoas gestoras). Sem retry.
import { test, expect } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openSession } from './e2e-approvals.js';
import { deleteE2ECollaborators } from './e2e-cleanup.js';

const errors = new WeakMap();
const CENTER_A = '01.01.01.02';
const CENTER_B = '01.01.01.03';
const SEED = { company: 'FIC-01', registration: 'F-0001', name: 'Pessoa Fictícia 001' };

test.describe.configure({ mode: 'serial' });
test.beforeAll(deleteE2ECollaborators);
test.afterAll(deleteE2ECollaborators);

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

const card = (page, code) => page.locator(`.pf-mgr-card[data-centro="${code}"]`);

test('1. o ADMIN carrega a planilha (prévia, um pedido); o RH aprova; o quadro mostra ficha e provisório, com a faixa', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await signIn(page, 'e2e.admin');
  await page.goto('/organograma');
  await expect(page.getByRole('tab', { name: 'Gestores' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.pf-mgr-banner')).toHaveCount(0);
  await expect(card(page, CENTER_A)).toContainText('Sem gestor');

  const dir = mkdtempSync(join(tmpdir(), 'pf-gestores-'));
  const file = join(dir, 'gestor-por-centro-de-custo.csv');
  writeFileSync(
    file,
    [
      'Centro de custo;Gestor;Empresa;Matrícula',
      `${CENTER_A};Diretora Provisória Fictícia;;`,
      `${CENTER_B};${SEED.name};${SEED.company};${SEED.registration}`,
    ].join('\n'),
  );
  const panel = page.locator('.pf-mgr-load');
  await panel.getByLabel('Planilha "gestor por centro de custo" (.xlsx ou CSV)').setInputFiles(file);
  await panel.getByRole('button', { name: 'Conferir planilha' }).click();
  await expect(panel.locator('[data-totais]')).toContainText('2 linhas: 1 por ficha, 1 provisório, 0 com erro.');
  await page.screenshot({ path: 'test-results/organograma-gestores/previa-planilha-1366.png', fullPage: true });
  await panel.getByRole('button', { name: 'Enviar para aprovação (2 centros de custo)' }).click();
  await expect(page.getByText('Planilha enviada para aprovação')).toBeVisible();
  await expect(card(page, CENTER_A)).toContainText('Sem gestor'); // nada muda antes da aprovação

  const rh = await openSession(page.context().browser(), 'e2e.rh', testInfo.project.use.baseURL);
  try {
    const [id] = await rh.pendingIds();
    const detail = await rh.page.evaluate(async (requestId) => (await fetch(`/api/aprovacoes/${requestId}`)).json(), id);
    expect(detail.mudancas.map((change) => change.campo)).toContain('Gestores provisórios (falta cadastro)');
    await rh.approveAll();
  } finally {
    await rh.close();
  }

  await page.reload();
  await expect(page.locator('.pf-mgr-banner')).toHaveCount(1);
  await expect(page.locator('.pf-mgr-banner')).toContainText('Provisório — até a Meire mandar os dados');
  await expect(card(page, CENTER_A)).toContainText('Diretora Provisória Fictícia');
  await expect(card(page, CENTER_A)).toContainText('provisório: falta cadastro');
  await expect(card(page, CENTER_B).getByRole('link', { name: SEED.name })).toBeVisible();
  await expect(card(page, CENTER_B)).toContainText('ficha');
  await expect(page.locator('.pf-prov-banner')).toHaveCount(0); // a faixa do provisório das áreas é da outra aba
  await page.screenshot({ path: 'test-results/organograma-gestores/quadro-1366.png', fullPage: true });
});

test('2. trocar o nome provisório pela ficha vai à fila; aprovado, a faixa sai', async ({ page }, testInfo) => {
  await signIn(page, 'e2e.admin');
  await page.goto('/organograma');
  await card(page, CENTER_A).getByRole('button', { name: 'Alterar gestor' }).click();
  const dialog = page.getByRole('dialog', { name: `Gestor do centro de custo ${CENTER_A}` });
  await dialog.getByLabel('Ficha do colaborador').check();
  await dialog.getByLabel('Empresa').fill('FIC-02');
  await dialog.getByLabel('Matrícula').fill('F-0003');
  await dialog.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.getByText('Enviado para aprovação: outra pessoa do RH aprova.')).toBeVisible();
  await expect(card(page, CENTER_A)).toContainText('provisório: falta cadastro');

  const rh = await openSession(page.context().browser(), 'e2e.rh', testInfo.project.use.baseURL);
  try {
    await rh.approveAll();
  } finally {
    await rh.close();
  }
  await page.reload();
  await expect(page.locator('.pf-mgr-banner')).toHaveCount(0);
  await expect(card(page, CENTER_A).getByRole('link', { name: 'Pessoa Fictícia 003' })).toBeVisible();
});

test('3. celular (375 px): cartões numa coluna, sem rolagem horizontal; o RH só vê (sem "Alterar" para o Gestor)', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, 'e2e.gestor');
  await page.goto('/organograma');
  await expect(card(page, CENTER_B)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Alterar gestor' })).toHaveCount(0);
  await expect(page.locator('.pf-mgr-load')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  const a = await card(page, CENTER_A).boundingBox();
  const b = await card(page, CENTER_B).boundingBox();
  expect(Math.abs(a.x - b.x)).toBeLessThan(2); // uma coluna
  await page.getByLabel('Buscar centro de custo ou gestor').fill('ficticia 001');
  await expect(card(page, CENTER_B)).toBeVisible();
  await expect(card(page, CENTER_A)).toBeHidden();
  await page.screenshot({ path: 'test-results/organograma-gestores/quadro-375.png', fullPage: true });
});
