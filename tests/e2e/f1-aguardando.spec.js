// 1.1-F1 (AA-15) — Lista "Aguardando" pela tela: o ADMIN cadastra o item (o que falta, de quem, de onde, desde, telas), a
// Diretoria aprova; o aviso aparece na tela escolhida e na Situação do projeto; marcado como Resolvido, some. Dados fictícios;
// o item é marcado como Resolvido no fim (o banco do E2E é compartilhado com os outros testes).
import { test, expect } from '@playwright/test';
import { openSession } from './e2e-approvals.js';
import { openFromMenu } from './e2e-menu.js';

const errors = new WeakMap();
const run = Date.now().toString(36);
const ITEM = `Item fictício do E2E ${run}`;

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  page.on('console', (message) => {
    const where = `${message.text()} ${message.location().url}`;
    // o 400 de propósito (formulário sem tela) é esperado
    const expectedError = where.includes('/api/usuarios/me') || where.includes('status of 400');
    if (message.type() === 'error' && !expectedError) errors.get(page).push(where);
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

/** A Diretoria aprova SÓ o pedido deste item (achado na fila dela). */
async function approveAsBoard(browser, testInfo) {
  const board = await openSession(browser, 'e2e.diretoria', testInfo.project.use.baseURL);
  try {
    const id = await board.page.evaluate(async (wanted) => {
      const list = await (await fetch('/api/aprovacoes/decidir?tamanho=25')).json();
      return list.itens.find((item) => JSON.stringify(item).includes(wanted))?.id ?? null;
    }, ITEM);
    expect(id, 'pedido do item na fila da Diretoria').not.toBeNull();
    await board.decide(id);
  } finally {
    await board.close();
  }
}

test('1. o ADMIN cadastra o item pela tela; a Diretoria aprova; o aviso aparece em Cargos e salários e na Situação do projeto', async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, 'e2e.admin');
  await openFromMenu(page, 'Cadastros do RH');
  await page.getByRole('link', { name: 'Aguardando (o que falta no sistema)' }).click();
  await page.getByRole('link', { name: 'Novo item' }).click();
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.locator('#pf-cad-telas-erro')).toHaveText('Escolha uma ou mais telas da lista.');
  await page.getByLabel('O que falta').fill(ITEM);
  await page.getByLabel('De quem').fill('Pessoa Fictícia');
  await page.getByLabel('De onde').fill('planilha fictícia');
  await page.getByLabel('Cargos e salários').check();
  await expect(page.getByText('Quem aprova: outra pessoa com "Lista Aguardando × aprovar"')).toBeVisible();
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  // QA da F1 (T1): a lista "Aguardando" é aprovada pela Diretoria, não por "outra pessoa do RH"
  await expect(page.locator('.pf-flash')).toContainText('(no início, a Diretoria)');
  await expect(page.locator('.pf-flash')).not.toContainText('outra pessoa do RH');
  await approveAsBoard(browser, testInfo);

  await page.goto('/cargos');
  const notice = page.locator('.pf-awaiting', { hasText: ITEM });
  await expect(notice).toHaveText(
    new RegExp(`^Aguardando: ${ITEM} — planilha fictícia \\(Pessoa Fictícia\\)\\. Desde \\d{2}/\\d{2}/\\d{4}\\.$`),
  );
  await page.goto('/empresas');
  await expect(page.locator('.pf-awaiting', { hasText: ITEM })).toHaveCount(0); // só nas telas escolhidas
  await page.goto('/sobre');
  await expect(page.locator('.pf-awaiting-table tr', { hasText: ITEM })).toContainText('Aguardando');
});

test.describe('celular 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('2. aviso e lista sem rolagem horizontal (a lista vira cartões)', async ({ page }) => {
    await signIn(page, 'e2e.rh');
    for (const path of ['/cargos', '/sobre']) {
      await page.goto(path);
      await expect(page.locator('main')).toContainText(ITEM);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    await expect(page.locator('.pf-awaiting-table thead')).toBeHidden();
  });
});

test('3. marcado como Resolvido (aprovado), o aviso some da tela e a lista mostra "Resolvido"', async ({ page, browser }, testInfo) => {
  await signIn(page, 'e2e.admin');
  await page.goto('/cadastros-rh/aguardando');
  await page.locator('#conteudo').getByRole('searchbox').first().fill(ITEM);
  await page.locator('#conteudo').getByRole('searchbox').first().press('Enter');
  await page.getByRole('link', { name: new RegExp(`Visualizar ${ITEM}`) }).click();
  // QA da F1 (T2): uma só "Situação" (Aguardando/Resolvido) e nenhum "Inativar": encerra-se por Resolvido
  await expect(page.getByRole('heading', { name: ITEM, level: 1 })).toBeVisible();
  await expect(page.locator('.pf-details dt', { hasText: /^Situação$/ })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Inativar' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Alterar' }).click();
  await page.getByLabel('Situação').selectOption('resolvido');
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.locator('.pf-flash')).toBeVisible();
  await approveAsBoard(browser, testInfo);

  await page.goto('/cargos');
  await expect(page.getByRole('heading', { name: 'Cargos e salários', level: 1 })).toBeVisible();
  await expect(page.locator('.pf-awaiting', { hasText: ITEM })).toHaveCount(0);
  await page.goto('/sobre');
  await expect(page.locator('.pf-awaiting-table tr', { hasText: ITEM })).toContainText('Resolvido');
});
