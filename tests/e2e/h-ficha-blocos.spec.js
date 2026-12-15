// 1.2.10 (prévia de 26/11, AL-3) — ficha do colaborador em blocos no navegador real (Edge), servidor real (PF_ENV=test) e
// banco de TESTE pf_test_e2e, só com o seed FICTÍCIO. Os 4 ajustes: Editar no topo; Remuneração só para quem vê salário;
// faixa do menu lateral até o fim da página; Remuneração e Situação lado a lado. Editar e novo nos mesmos blocos.
// Prévias em 1366 e 375 px. Só leitura: nada é gravado. Sem retry.
import { test, expect } from '@playwright/test';

const errors = new WeakMap();
const SEED_NAME = 'Pessoa Fictícia 001';
const SHOTS = 'test-results/ficha-blocos';

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  page.on('console', (message) => {
    const where = `${message.text()} ${message.location().url}`;
    // O 400 do teste do nome vazio (esperado) aparece no console do navegador.
    const expected = where.includes('/api/usuarios/me') || (where.includes('status of 400') && where.includes('/api/colaboradores/'));
    if (message.type() === 'error' && !expected) errors.get(page).push(where);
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

async function seedId(page) {
  return page.evaluate(async (wanted) => {
    const { itens } = await (await fetch(`/api/colaboradores?busca=${encodeURIComponent(wanted)}`)).json();
    return itens.find((item) => item.nome === wanted).id;
  }, SEED_NAME);
}

const box = (locator) => locator.boundingBox();

test('1. RH: Editar no topo, Remuneração e Situação lado a lado, faixa do menu até o fim (1366 e 375)', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await signIn(page, 'e2e.rh');
  const id = await seedId(page);
  await page.goto(`/colaboradores/${id}`);

  const actions = page.locator('.pf-ficha-acoes');
  await expect(actions.getByRole('link', { name: 'Editar' })).toBeVisible();
  // As ações vêm antes dos blocos (visíveis sem rolar).
  expect((await box(actions)).y).toBeLessThan((await box(page.locator('#pf-bloco-identificacao'))).y);
  await expect(actions).toBeInViewport();

  const pay = page.locator('section[aria-labelledby="pf-bloco-remuneracao"]');
  const status = page.locator('section[aria-labelledby="pf-bloco-situacao"]');
  await expect(pay).toBeVisible();
  const [a, b] = [await box(pay), await box(status)];
  expect(Math.abs(a.y - b.y)).toBeLessThan(2); // mesma linha
  expect(b.x).toBeGreaterThan(a.x + a.width - 1);

  // Faixa do menu: o fundo à esquerda, no fim da página, é o do menu (não o da página).
  const strip = await page.evaluate(() => {
    const style = getComputedStyle(document.body, '::before');
    return { content: style.content, height: style.height, page: document.documentElement.scrollHeight };
  });
  expect(strip.content).not.toBe('none');
  expect(Math.round(parseFloat(strip.height))).toBeGreaterThanOrEqual(strip.page - 1);
  await page.screenshot({ path: `${SHOTS}/visualizar-rh-1366.png`, fullPage: true });

  await page.setViewportSize({ width: 375, height: 812 });
  await expect(actions.getByRole('link', { name: 'Editar' })).toBeVisible();
  const [c, d] = [await box(pay), await box(status)];
  expect(d.y).toBeGreaterThan(c.y + c.height - 1); // no celular, um embaixo do outro
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: `${SHOTS}/visualizar-rh-375.png`, fullPage: true });
});

test('2. sem a permissão de salário, o bloco Remuneração some e a Situação fica sozinha', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await signIn(page, 'e2e.rh');
  const id = await seedId(page);
  // O servidor manda "salario" só para quem tem a permissão; sem ela, a ficha não monta o bloco (simulado tirando o campo).
  await page.route(`**/api/colaboradores/${id}`, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    delete body.salario;
    await route.fulfill({ response, json: body });
  });
  await page.goto(`/colaboradores/${id}`);
  await expect(page.locator('section[aria-labelledby="pf-bloco-situacao"]')).toBeVisible();
  await expect(page.locator('section[aria-labelledby="pf-bloco-remuneracao"]')).toHaveCount(0);
  await expect(page.locator('.pf-ficha dt', { hasText: /^Salário$/ })).toHaveCount(0);
});

test('3. editar e novo nos mesmos blocos, com a grade e o padrão de formulário (1366 e 375)', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await signIn(page, 'e2e.rh');
  const id = await seedId(page);
  await page.goto(`/colaboradores/${id}`);
  await page.locator('.pf-ficha-acoes').getByRole('link', { name: 'Editar' }).click();
  await expect(page).toHaveURL(new RegExp(`/colaboradores/${id}/editar$`));

  const form = page.locator('form.pf-ficha-form');
  for (const title of ['Identificação', 'Contrato', 'Lotação', 'Situação']) {
    await expect(form.getByRole('heading', { name: title, level: 2 })).toBeVisible();
  }
  await expect(form.locator('section[data-bloco="identificacao"]').getByLabel('Nome')).toHaveValue(SEED_NAME);
  await expect(form.locator('section[data-bloco="lotacao"]').getByLabel('Turno')).toBeVisible();
  await expect(form.locator('section[data-bloco="situacao"]').getByLabel('Situação')).toBeVisible();
  // Grade: Departamento ao lado de Centro de custo na tela larga.
  const [cc, dept] = [await box(page.locator('#pf-campo-centroCusto')), await box(page.locator('#pf-campo-departamento'))];
  expect(Math.abs(cc.y - dept.y)).toBeLessThan(2);
  await expect(form.getByRole('button', { name: 'Salvar alterações' })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/editar-1366.png`, fullPage: true });

  // Padrão de formulário (Bruno, 08/12, só nesta tela): rótulo sobre a borda da caixa; ações à direita; erro em vermelho.
  const name = page.locator('#pf-campo-nome');
  const nameLabel = page.locator('label[for="pf-campo-nome"]');
  const [input, label] = [await box(name), await box(nameLabel)];
  expect(Math.abs(label.y + label.height / 2 - input.y)).toBeLessThan(3); // o meio do rótulo na borda de cima
  expect(label.x).toBeGreaterThan(input.x);
  const save = form.getByRole('button', { name: 'Salvar alterações' });
  const [saveBox, formBox] = [await box(save), await box(form)];
  expect(Math.abs(saveBox.x + saveBox.width - (formBox.x + formBox.width))).toBeLessThan(2);
  await name.fill('');
  await save.click();
  await expect(name).toHaveAttribute('aria-invalid', 'true'); // nada gravado: o servidor recusa o nome vazio
  const colors = await page.evaluate(() => ({
    label: getComputedStyle(document.querySelector('label[for="pf-campo-nome"]')).color,
    error: getComputedStyle(document.querySelector('#pf-campo-nome-erro')).color,
  }));
  expect(colors.label).toBe(colors.error);
  await page.screenshot({ path: `${SHOTS}/editar-erro-1366.png`, fullPage: false });
  await name.fill(SEED_NAME);

  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: `${SHOTS}/editar-375.png`, fullPage: true });

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/colaboradores/novo');
  for (const title of ['Identificação', 'Contrato', 'Lotação', 'Situação']) {
    await expect(page.locator('form.pf-ficha-form').getByRole('heading', { name: title, level: 2 })).toBeVisible();
  }
  await expect(page.getByLabel('CPF')).toBeEditable();
  await expect(page.getByRole('button', { name: 'Cadastrar' })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/novo-1366.png`, fullPage: true });
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: `${SHOTS}/novo-375.png`, fullPage: true });
});
