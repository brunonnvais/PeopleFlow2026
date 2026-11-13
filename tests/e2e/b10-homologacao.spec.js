// b10 — Faixa da homologação no navegador real (Edge). O servidor do E2E roda em "test" (banco pf_test_e2e); a resposta de
// /api/ambiente da homologação é simulada no navegador para conferir a TELA: a faixa aparece no login e em todas as telas,
// com a versão, não fecha e não cobre o cabeçalho nem o menu. Fora da homologação, não aparece. Sem retry.
import { test, expect } from '@playwright/test';
import { openFromMenu } from './e2e-menu.js';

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

// QA b10 (item 2): criar usuário sem e-mail responde 503. Erro do servidor NUNCA é tratado como sessão expirada: a tela
// mostra a mensagem e a sessão continua. Só 401 (ou 403 "troca-de-senha") leva ao login.
const NO_MAIL = { error: 'Envio de e-mail ainda não configurado neste ambiente (D53).', pergunta: null };

async function fillNewUser(page) {
  await openFromMenu(page, 'Usuários', { exact: true });
  await page.getByRole('link', { name: 'Novo usuário' }).click();
  await page.getByLabel('E-mail corporativo').fill('e2e.b10.sem-email@empresa.example');
  await page.getByLabel('Departamento Pessoal (DP)').check();
}

test('3. criar usuário com 503 (sem e-mail): mostra a mensagem, fica na tela e a sessão continua', async ({ page }) => {
  await page.route('**/api/usuarios', (route) =>
    route.request().method() === 'POST' ? route.fulfill({ status: 503, json: NO_MAIL }) : route.continue(),
  );
  await page.goto('/login');
  await signIn(page, 'e2e.admin');
  await fillNewUser(page);
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.getByText(NO_MAIL.error)).toBeVisible();
  await expect(page).toHaveURL(/\/usuarios\/novo$/);
  await openFromMenu(page, 'Usuários', { exact: true });
  await expect(page).toHaveURL(/\/usuarios$/);
  await expect(page.locator('.pf-login-card')).toHaveCount(0);
});

test('4. "Sair" em outra aba encerra a sessão das duas: o envio seguinte recebe 401 e leva ao login (comportamento esperado)', async ({
  page,
}) => {
  await page.goto('/login');
  await signIn(page, 'e2e.admin');
  await fillNewUser(page);
  const other = await page.context().newPage(); // mesma sessão (mesmo cookie), como uma segunda aba
  await other.goto('/');
  await other.getByRole('button', { name: 'Sair' }).click();
  await expect(other).toHaveURL(/\/login$/);
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.locator('.pf-login-card')).toBeVisible();
});

// 1.2.2 (item 2.7) — Certificado de teste (HTTPS autoassinado) na homologação: segunda faixa, logo abaixo da da homologação,
// em todas as telas; não fecha e não bloqueia. Com o certificado da CA interna (certificado: null), ela não aparece.
test('5. certificado autoassinado: faixa "Conexão com certificado de teste" abaixo da faixa; o cabeçalho fica abaixo das duas', async ({
  page,
}) => {
  const text = 'Conexão com certificado de teste. Use só na rede interna.';
  await page.route('**/api/ambiente', (route) => route.fulfill({ json: { ...HOMOLOG, certificado: text } }));
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto('/login');
  const warning = page.locator('.pf-cert-banner');
  await expect(warning).toHaveText(text);
  await expect(warning.getByRole('button')).toHaveCount(0);
  const env = await page.locator('.pf-env-banner').boundingBox();
  const cert = await warning.boundingBox();
  expect(cert.y).toBeGreaterThanOrEqual(env.y + env.height - 1);
  await signIn(page, 'e2e.dp');
  await expect(warning).toBeVisible();
  const header = await page.locator('.pf-header').boundingBox();
  expect(header.y).toBeGreaterThanOrEqual(cert.y + cert.height - 1);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
});

test('6. certificado da CA interna (certificado: null): só a faixa da homologação', async ({ page }) => {
  await page.route('**/api/ambiente', (route) => route.fulfill({ json: { ...HOMOLOG, certificado: null } }));
  await page.goto('/login');
  await expect(page.locator('.pf-env-banner')).toBeVisible();
  await expect(page.locator('.pf-cert-banner')).toHaveCount(0);
});
