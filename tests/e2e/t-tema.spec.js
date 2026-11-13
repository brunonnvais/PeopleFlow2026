// 1.1-T — Botão de tema: abre no escuro (F-10); o botão troca para o claro, que continua depois de recarregar e depois
// de entrar; volta ao escuro. No celular o botão fica no topo do menu. Armazenamento bloqueado não quebra a tela.
// ui-login-v2: a tela de login tem visual próprio (não segue o tema e não tem o botão); o botão fica nas telas públicas
// em cartão ("Esqueci a senha", "Redefinir senha") e, depois de entrar, no cabeçalho ou no menu.
import { test, expect } from '@playwright/test';

const errors = new WeakMap();
const DARK_PAGE = 'rgb(18, 32, 43)'; // Tinta
const LIGHT_PAGE = 'rgb(245, 247, 248)'; // Névoa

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

const pageColor = (page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

async function signIn(page) {
  await page.getByLabel('E-mail', { exact: true }).fill('e2e.rh');
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

test('1. abre no escuro; o botão leva ao claro, que continua ao recarregar e depois de entrar; volta ao escuro', async ({ page }) => {
  await page.goto('/esqueci-senha');
  await expect(page.locator('html')).not.toHaveAttribute('data-tema');
  expect(await pageColor(page)).toBe(DARK_PAGE);

  await page.getByRole('button', { name: 'Usar tema claro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro');
  expect(await pageColor(page)).toBe(LIGHT_PAGE);
  await expect(page.getByRole('button', { name: 'Usar tema escuro' })).toBeFocused(); // o foco fica no botão
  await expect(page.getByRole('status').filter({ hasText: 'Tema claro ativado.' })).toBeAttached(); // revisão: leitor de tela

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro');
  await page.getByRole('link', { name: 'Voltar ao login' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro'); // a escolha continua; o login só não a usa
  await signIn(page);
  expect(await pageColor(page)).toBe(LIGHT_PAGE);
  await expect(page.locator('.pf-brand-logo.pf-logo-claro')).toBeVisible();
  const toggle = page.locator('.pf-header').getByRole('button', { name: 'Usar tema escuro' });
  await expect(toggle).toBeVisible();
  const box = await toggle.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);

  await toggle.click();
  await expect(page.locator('html')).not.toHaveAttribute('data-tema');
  expect(await pageColor(page)).toBe(DARK_PAGE);
  await expect(page.locator('.pf-brand-logo.pf-logo-escuro')).toBeVisible();
  await page.reload();
  await expect(page.locator('.pf-header').getByRole('button', { name: 'Usar tema claro' })).toBeVisible();
  expect(await pageColor(page)).toBe(DARK_PAGE);
});

test.describe('celular 360×800', () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true });

  test('2. o botão fica no topo do menu (não no cabeçalho); troca o tema sem rolagem horizontal', async ({ page }) => {
    await page.goto('/login');
    await signIn(page);
    await expect(page.locator('.pf-user .pf-theme-toggle')).toBeHidden();
    await expect(page.locator('.pf-user-name')).toBeVisible(); // o nome continua no cabeçalho
    await page.getByRole('button', { name: 'Abrir menu' }).tap();
    const toggle = page.locator('.pf-sidebar').getByRole('button', { name: 'Usar tema claro' });
    await expect(toggle).toBeVisible();
    const box = await toggle.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    await toggle.tap();
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro');
    await expect(page.locator('.pf-sidebar').getByRole('button', { name: 'Usar tema escuro' })).toBeVisible();
    // revisão: a cópia escondida do cabeçalho também foi redesenhada (vale ao girar a tela / alargar a janela)
    await expect(page.locator('.pf-user .pf-theme-toggle')).toHaveAttribute('aria-label', 'Usar tema escuro');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.locator('.pf-sidebar').getByRole('button', { name: 'Usar tema escuro' }).tap(); // deixa o escuro
    await expect(page.locator('html')).not.toHaveAttribute('data-tema');
  });
});

test('3. armazenamento bloqueado: abre no escuro e o botão troca na página aberta, sem erro', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('bloqueado', 'SecurityError');
      },
    });
  });
  await page.goto('/esqueci-senha');
  expect(await pageColor(page)).toBe(DARK_PAGE);
  await page.getByRole('button', { name: 'Usar tema claro' }).click();
  expect(await pageColor(page)).toBe(LIGHT_PAGE);
  await page.reload(); // sem armazenamento, a escolha não sobrevive: volta ao escuro
  await expect(page.getByRole('button', { name: 'Usar tema claro' })).toBeVisible();
  expect(await pageColor(page)).toBe(DARK_PAGE);
});

test.describe('sistema operacional no tema claro', () => {
  test.use({ colorScheme: 'light' });

  test('4. abre no escuro mesmo assim (F-10: não segue a preferência do sistema)', async ({ page }) => {
    await page.goto('/esqueci-senha');
    await expect(page.getByRole('button', { name: 'Usar tema claro' })).toBeVisible();
    expect(await pageColor(page)).toBe(DARK_PAGE);
  });
});

test('5. "Esqueci a senha" tem o botão no cartão e troca o tema', async ({ page }) => {
  await page.goto('/esqueci-senha');
  await expect(page.getByRole('heading', { name: 'Esqueci a senha', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Usar tema claro' }).click();
  expect(await pageColor(page)).toBe(LIGHT_PAGE);
  await page.getByRole('button', { name: 'Usar tema escuro' }).click();
  expect(await pageColor(page)).toBe(DARK_PAGE);
});

test('6. outra aba aberta acompanha a troca', async ({ page, context }) => {
  await page.goto('/esqueci-senha');
  const other = await context.newPage();
  await other.goto('/esqueci-senha');
  await page.getByRole('button', { name: 'Usar tema claro' }).click();
  await expect(other.locator('html')).toHaveAttribute('data-tema', 'claro');
  await expect(other.getByRole('button', { name: 'Usar tema escuro' })).toBeVisible();
  await page.getByRole('button', { name: 'Usar tema escuro' }).click();
  await expect(other.locator('html')).not.toHaveAttribute('data-tema');
  await other.close();
});

test('7. ui-login-v2: o login tem visual próprio — sem botão de tema e igual nos dois temas', async ({ page }) => {
  const LOGIN_PAGE = 'rgb(9, 17, 25)'; // ui-login-escuro
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Entrar no PeopleFlow', level: 1 })).toBeVisible();
  await expect(page.locator('.pf-theme-toggle:visible')).toHaveCount(0);
  expect(await pageColor(page)).toBe(LOGIN_PAGE);
  await page.evaluate(() => (document.documentElement.dataset.tema = 'claro'));
  expect(await pageColor(page)).toBe(LOGIN_PAGE);
});
