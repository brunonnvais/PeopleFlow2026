// 1.1-olho-senha — botão de mostrar/ocultar a senha (sugestão da Priscila, 09/11). No navegador real: cada campo de senha
// alterna sozinho entre password e text, pelo clique e pelo teclado, com aria-label "Mostrar senha"/"Ocultar senha" e
// aria-pressed. Nada é enviado: o teste não troca senha nenhuma. Usuário FICTÍCIO (e2e.rh). Sem retry.
import { test, expect } from '@playwright/test';

const errors = new WeakMap();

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

const toggleOf = (page, id) => page.locator(`button.pf-password-toggle[aria-controls="${id}"]`);

/** Confere o estado de um campo: tipo, rótulo e aria-pressed do botão. */
async function expectState(page, id, visible) {
  await expect(page.locator(`#${id}`)).toHaveAttribute('type', visible ? 'text' : 'password');
  await expect(toggleOf(page, id)).toHaveAttribute('aria-label', visible ? 'Ocultar senha' : 'Mostrar senha');
  await expect(toggleOf(page, id)).toHaveAttribute('aria-pressed', visible ? 'true' : 'false');
}

/** O botão fica dentro da caixa do campo, no canto direito, com 44 px de toque, e não envia o formulário. */
async function expectInsideField(page, id) {
  const field = await page.locator(`#${id}`).boundingBox();
  const button = await toggleOf(page, id).boundingBox();
  expect(button.width).toBeGreaterThanOrEqual(44);
  expect(button.height).toBeGreaterThanOrEqual(44);
  expect(button.x).toBeGreaterThanOrEqual(field.x);
  expect(button.x + button.width).toBeLessThanOrEqual(field.x + field.width + 1);
  expect(field.x + field.width - (button.x + button.width)).toBeLessThanOrEqual(4);
  await expect(toggleOf(page, id)).toHaveAttribute('type', 'button');
}

test('1. login: o olhinho mostra e oculta a senha (clique e teclado) sem enviar o formulário', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Senha', { exact: true }).fill('Senha-Ficticia-1!');
  await expectState(page, 'pf-password', false);
  await expectInsideField(page, 'pf-password');

  await toggleOf(page, 'pf-password').click();
  await expectState(page, 'pf-password', true);
  await expect(page.locator('#pf-password')).toHaveValue('Senha-Ficticia-1!');
  await expect(page).toHaveURL(/\/login$/); // não enviou

  await page.locator('#pf-password').focus();
  await page.keyboard.press('Tab'); // o próximo foco é o olhinho
  await expect(toggleOf(page, 'pf-password')).toBeFocused();
  await page.keyboard.press('Enter');
  await expectState(page, 'pf-password', false);
  await page.keyboard.press('Space');
  await expectState(page, 'pf-password', true);
  await expect(page.locator('.pf-login-alert')).toBeHidden(); // nada foi enviado
});

test('2. trocar a senha: "Nova senha" e "Repita a nova senha" têm o olhinho e cada campo alterna sozinho', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Usuário (e-mail corporativo)').fill('e2e.rh');
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Acessar' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/trocar-senha');
  await expect(page.getByRole('heading', { name: 'Trocar a senha' })).toBeVisible();

  const fields = ['pf-senha-atual', 'pf-senha-nova', 'pf-senha-confirmacao'];
  await page.getByLabel('Senha atual').fill('Atual-Ficticia-1!');
  await page.getByLabel('Nova senha', { exact: true }).fill('Nova-Ficticia-1!');
  await page.getByLabel('Repita a nova senha').fill('Nova-Ficticia-1!');
  for (const id of fields) {
    await expectState(page, id, false);
    await expectInsideField(page, id);
  }

  // Nova senha: clique mostra só ela
  await toggleOf(page, 'pf-senha-nova').click();
  await expectState(page, 'pf-senha-nova', true);
  await expectState(page, 'pf-senha-confirmacao', false);
  await expectState(page, 'pf-senha-atual', false);

  // Repita a nova senha: pelo teclado, sem mexer na outra
  await page.locator('#pf-senha-confirmacao').focus();
  await page.keyboard.press('Tab');
  await expect(toggleOf(page, 'pf-senha-confirmacao')).toBeFocused();
  await page.keyboard.press('Enter');
  await expectState(page, 'pf-senha-confirmacao', true);
  await expectState(page, 'pf-senha-nova', true);

  // ocultar de novo, cada um sozinho
  await toggleOf(page, 'pf-senha-nova').click();
  await expectState(page, 'pf-senha-nova', false);
  await expectState(page, 'pf-senha-confirmacao', true);
  await toggleOf(page, 'pf-senha-confirmacao').click();
  await expectState(page, 'pf-senha-confirmacao', false);

  // os valores continuam os digitados (o olhinho só muda o tipo do campo) e nada foi enviado
  await expect(page.locator('#pf-senha-nova')).toHaveValue('Nova-Ficticia-1!');
  await expect(page.locator('#pf-senha-confirmacao')).toHaveValue('Nova-Ficticia-1!');
  await expect(page).toHaveURL(/\/trocar-senha$/);

  // celular (360 px): o botão continua dentro do campo, sem rolagem lateral
  await page.setViewportSize({ width: 360, height: 740 });
  for (const id of fields) await expectInsideField(page, id);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
