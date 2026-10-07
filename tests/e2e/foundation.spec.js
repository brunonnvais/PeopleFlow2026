// E2E com navegador real (Playwright + Microsoft Edge instalado). UM clique = UM clique; sem retry.
// Cenários portados do protótipo como CRITÉRIOS (não código): título por tela, URL como estado,
// voltar/avançar/refresh, "não encontrado" útil, celular sem rolagem horizontal, alvos de toque, sem erro de console.
import { test, expect } from '@playwright/test';
import { resolveRoute } from '../../src/web/js/routes.js';

const consoleErrors = new WeakMap();

// O 404 do próprio documento numa rota de página inexistente é esperado (o navegador o registra no console).
// Qualquer outro recurso com erro (CSS, JS, imagem, rota existente) continua sendo falha.
function isExpectedNotFoundDocument(page, message) {
  const resourceUrl = message.location().url;
  if (!message.text().includes('status of 404') || !resourceUrl || resourceUrl !== page.url()) {
    return false;
  }

  return resolveRoute(new URL(resourceUrl).pathname).page === 'notFound';
}

test.beforeEach(async ({ page }) => {
  const errors = [];
  consoleErrors.set(page, errors);
  page.on('console', (message) => message.type() === 'error' && !isExpectedNotFoundDocument(page, message) && errors.push(message.text()));
  page.on('pageerror', (error) => errors.push(error.message));
});

test.afterEach(async ({ page }) => {
  expect(consoleErrors.get(page), 'erros de console/página').toEqual([]);
});

test('início: título, conteúdo e cabeçalhos de segurança', async ({ page }) => {
  const response = await page.goto('/');
  await expect(page).toHaveTitle('Início · PeopleFlow');
  await expect(page.locator('h1')).toHaveText('PeopleFlow');
  expect(response.headers()['content-security-policy']).toContain("default-src 'self'");
});

test('navegação por um clique, URL como estado, voltar/avançar e refresh', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Situação do projeto' }).click();
  await expect(page).toHaveURL(/\/sobre$/);
  await expect(page).toHaveTitle('Situação do projeto · PeopleFlow');
  await expect(page.locator('.pf-nav a[aria-current="page"]')).toHaveText('Situação do projeto');

  await page.reload();
  await expect(page.locator('h1')).toHaveText('Situação do projeto');

  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('h1')).toHaveText('PeopleFlow');
  await page.goForward();
  await expect(page.locator('h1')).toHaveText('Situação do projeto');
});

test('rota inexistente: "não encontrado" com caminho de volta, sem repetir o endereço no título', async ({ page }) => {
  const response = await page.goto('/colaboradores/999');
  expect(response.status()).toBe(404);
  await expect(page).toHaveTitle('Página não encontrada · PeopleFlow');
  await expect(page.getByText('O endereço acessado não existe.')).toBeVisible();
  await page.getByRole('link', { name: 'Voltar ao início' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('link de pular para o conteúdo funciona pelo teclado', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.locator('.pf-skip-link')).toBeFocused();
});

test.describe('celular 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('sem rolagem horizontal e alvos de toque de pelo menos 44px', async ({ page }) => {
    for (const path of ['/', '/sobre', '/nao-existe']) {
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      expect(overflow, `rolagem horizontal em ${path}`).toBe(false);
    }

    await page.goto('/');
    const small = await page.$$eval('.pf-nav a, .pf-brand', (links) => links.filter((l) => l.getBoundingClientRect().height < 44).length);
    expect(small).toBe(0);
    await page.getByRole('link', { name: 'Situação do projeto' }).tap();
    await expect(page).toHaveURL(/\/sobre$/);
  });
});
