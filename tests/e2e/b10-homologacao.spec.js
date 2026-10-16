// b10 — Faixa da homologação no navegador real (Edge). O servidor do E2E roda em "test" (banco pf_test_e2e); a resposta de
// /api/ambiente da homologação é simulada no navegador para conferir a TELA: a faixa aparece no login e em todas as telas,
// com a versão, não fecha e não cobre o cabeçalho nem o menu. Fora da homologação, não aparece. Sem retry.
import { test, expect } from '@playwright/test';

const HOMOLOG = { ambiente: 'homologacao', faixa: 'HOMOLOGAÇÃO', versao: 'checkpoint/m0-b10-homologacao-approved' };

async function asHomologation(page) {
  await page.route('**/api/ambiente', (route) => route.fulfill({ json: HOMOLOG }));
}

async function signIn(page, login) {
  await page.getByLabel('Usuário (e-mail corporativo)').fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Acessar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

test('1. faixa no login e nas telas, com a versão; não cobre o cabeçalho; sem botão de fechar', async ({ page }) => {
  await asHomologation(page);
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto('/login');
  const banner = page.locator('.pf-env-banner');
  await expect(banner).toHaveText('HOMOLOGAÇÃO — ambiente de teste · versão checkpoint/m0-b10-homologacao-approved');
  await expect(banner.getByRole('button')).toHaveCount(0);
  const card = await page.locator('.pf-login-card').boundingBox();
  expect(card.y).toBeGreaterThanOrEqual((await banner.boundingBox()).height);

  await signIn(page, 'e2e.dp');
  await expect(banner).toBeVisible();
  const header = await page.locator('.pf-header').boundingBox();
  expect(header.y).toBeGreaterThanOrEqual((await banner.boundingBox()).height - 1);
  await page.goto('/colaboradores');
  await expect(banner).toBeVisible();

  // Celular: a faixa continua e o menu abre abaixo dela.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  const menu = await page.locator('#pf-sidebar').boundingBox();
  expect(menu.y).toBeGreaterThanOrEqual(32 + 64 - 1);
});

test('2. fora da homologação (este ambiente de teste) a faixa não aparece', async ({ page }) => {
  await page.goto('/login');
  await expect(page.locator('.pf-login-card')).toBeVisible();
  await expect(page.locator('.pf-env-banner')).toHaveCount(0);
});
