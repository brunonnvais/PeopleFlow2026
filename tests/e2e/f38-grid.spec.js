// F38 × F39 — lista de colaboradores no navegador real (Edge), sobre o servidor real e o banco de TESTE pf_test_e2e com
// 30 colaboradores FICTÍCIOS (F-0001…F-0030, "Pessoa Fictícia 001…030"; ordem padrão por nome; afastados: 7, 14, 21, 28; desligados: 9, 18, 27; "Unidade São João": 3, 8,
// 13, 18, 23, 28). UM clique = UM clique; sem retry. Critérios: docs/planos/f38-grid-padrao.md (F38-AC-xx).
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { openFromMenu } from './e2e-menu.js';

const errors = new WeakMap();
const expected = new WeakMap(); // trechos de erro de console esperados em cada teste (ex.: 503 simulado)

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  expected.set(page, ['/api/usuarios/me']); // 401 ao verificar a sessão antes do login
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const where = `${message.text()} ${message.location().url}`;
    if (!expected.get(page).some((fragment) => where.includes(fragment))) errors.get(page).push(where);
  });
  page.on('pageerror', (error) => errors.get(page).push(error.message));
});

test.afterEach(async ({ page }) => {
  expect(errors.get(page), 'erros de console/página').toEqual([]);
});

async function signIn(page, login = process.env.PF_E2E_LOGIN) {
  await page.goto('/login');
  await page.getByLabel('E-mail', { exact: true }).fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

const rows = (page) => page.locator('.pf-grid-table tbody tr');
const firstCell = (page) => rows(page).first().locator('td').first();

async function openList(page, query = '') {
  await page.goto(`/colaboradores${query}`);
  await expect(page.locator('.pf-grid-table')).toBeVisible();
}

test.describe('lista de colaboradores (DP)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page);
  });

  test('item de menu, título, 25 por página, resumo e paginação', async ({ page }) => {
    await openFromMenu(page, 'Colaboradores', { exact: true });
    await expect(page).toHaveURL(/\/colaboradores$/);
    await expect(page).toHaveTitle('Colaboradores · PeopleFlow');
    await expect(rows(page)).toHaveCount(25);
    await expect(page.locator('.pf-grid-summary')).toHaveText('1–25 de 30');
    await expect(firstCell(page)).toHaveText('Pessoa Fictícia 001'); // ordem padrão: nome (b2)
    await page.getByRole('button', { name: 'Próxima ›' }).click();
    await expect(page).toHaveURL(/pagina=2/);
    await expect(rows(page)).toHaveCount(5);
    await expect(page.getByRole('button', { name: 'Próxima ›' })).toBeDisabled();
    await expect(page.getByRole('button', { name: '‹ Anterior' })).toBeFocused();
  });

  test('cabeçalho ordena no servidor, indica a ordem (aria-sort) e mantém o foco; teclado funciona', async ({ page }) => {
    // QA da A9 + regra do zoom (Tadeu, 26/11): a lista de 12 colunas só cabe como tabela a partir de ~2.100 px; abaixo vira cartões.
    await page.setViewportSize({ width: 2200, height: 900 });
    await openList(page);
    const header = page.getByRole('button', { name: /^Nome/ });
    await header.click();
    await expect(page).toHaveURL(/ordem=nome&direcao=desc/);
    await expect(firstCell(page)).toHaveText('Pessoa Fictícia 030');
    await expect(page.locator('th', { has: page.getByRole('button', { name: /^Nome/ }) })).toHaveAttribute('aria-sort', 'descending');
    await expect(page.getByRole('button', { name: /^Nome/ })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/direcao=asc/);
    await expect(firstCell(page)).toHaveText('Pessoa Fictícia 001');
    // Outra coluna começa em ordem crescente.
    await page.getByRole('button', { name: /^Matrícula/ }).click();
    await expect(page).toHaveURL(/ordem=matricula&direcao=asc/);
    await expect(rows(page).first().locator('td').nth(1)).toHaveText('F-0001');
  });

  test('busca com lupa só aplica com Enter/Filtrar; ignora acento e maiúscula', async ({ page }) => {
    await openList(page);
    const search = page.getByLabel('Buscar colaboradores');
    await search.fill('sao joao');
    await page.waitForTimeout(400);
    await expect(rows(page)).toHaveCount(25); // digitar não filtra (B8)
    await search.press('Enter');
    await expect(page).toHaveURL(/busca=sao\+joao/);
    await expect(page.locator('.pf-grid-summary')).toHaveText('1–6 de 6');
    await expect(page.getByLabel('Buscar colaboradores')).toHaveValue('sao joao');
  });

  test('filtro de lista aplica na seleção; vazio por filtro ≠ sem cadastro, com "Limpar filtros"', async ({ page }) => {
    await openList(page);
    await page.getByRole('button', { name: 'Filtros' }).click();
    await page.getByLabel('Afastado').check();
    await expect(page).toHaveURL(/filtro\.situacao=afastado/);
    await expect(page.locator('.pf-grid-summary')).toHaveText('1–4 de 4');
    await page.getByLabel('Buscar colaboradores').fill('não existe nenhum assim');
    await page.getByRole('button', { name: 'Filtrar' }).first().click();
    await expect(page.getByText('Nenhum resultado para a busca e os filtros aplicados.')).toBeVisible();
    await page.locator('.pf-grid-results').getByRole('button', { name: 'Limpar filtros' }).click();
    await expect(page).toHaveURL(/\/colaboradores$/);
    await expect(page.locator('.pf-grid-summary')).toHaveText('1–25 de 30');
  });

  test('estado na URL: refresh, link copiado e voltar/avançar reproduzem a lista', async ({ page }) => {
    await openList(page, '?ordem=admissao&direcao=desc&tamanho=10&pagina=2');
    await expect(page.locator('.pf-grid-summary')).toHaveText('11–20 de 30');
    const firstOnPage2 = await firstCell(page).textContent();
    await page.reload();
    await expect(firstCell(page)).toHaveText(firstOnPage2);
    await page.getByRole('button', { name: 'Próxima ›' }).click();
    await expect(page.locator('.pf-grid-summary')).toHaveText('21–30 de 30');
    await page.goBack();
    await expect(page.locator('.pf-grid-summary')).toHaveText('11–20 de 30');
    await page.goForward();
    await expect(page.locator('.pf-grid-summary')).toHaveText('21–30 de 30');
  });

  test('resposta atrasada não sobrescreve a atual; lista inerte enquanto carrega', async ({ page }) => {
    await openList(page);
    await page.route('**/api/colaboradores?busca=Motorista', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    const search = page.getByLabel('Buscar colaboradores');
    await search.fill('Motorista');
    await search.press('Enter');
    await expect(page.locator('.pf-grid-results')).toHaveAttribute('aria-busy', 'true');
    expect(await page.locator('.pf-grid-results').evaluate((node) => node.inert)).toBe(true);
    await search.fill('Porteiro');
    await search.press('Enter');
    await expect(page.locator('.pf-grid-summary')).toHaveText('1–3 de 3');
    await page.waitForTimeout(1800); // a resposta lenta chega depois e é descartada
    await expect(page.locator('.pf-grid-summary')).toHaveText('1–3 de 3');
    await expect(page.locator('.pf-grid-table tbody td[data-label="Função"]').first()).toHaveText('Porteiro');
  });

  test('erro do servidor: mensagem explícita e "Tentar novamente" que de fato recarrega', async ({ page }) => {
    expected.get(page).push('status of 503');
    await page.route('**/api/colaboradores', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
    await page.goto('/colaboradores');
    await expect(page.getByText('Não foi possível carregar colaboradores.')).toBeVisible();
    await page.unroute('**/api/colaboradores');
    await page.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(rows(page)).toHaveCount(25);
  });

  test('CSV: baixa as linhas filtradas com as colunas visíveis; acima do limite, mensagem clara', async ({ page }) => {
    await openList(page, '?filtro.situacao=desligado');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).click()]);
    expect(download.suggestedFilename()).toMatch(/^peopleflow-colaboradores-\d{4}-\d{2}-\d{2}\.csv$/);
    const text = await readFile(await download.path(), 'utf8');
    expect(text.split('\r\n')).toEqual([
      '﻿Nome;Matrícula;Empresa;CPF;Admissão;Função;Nível;Centro de custo;Departamento;Turno;Regime;Unidade;Situação', // W-6
      expect.stringMatching(/^Pessoa Fictícia 009;F-0009;FIC-02;000\.000\.009-/), // o DP vê o CPF (P-83)
      expect.stringMatching(/^Pessoa Fictícia 018;F-0018;FIC-02;/),
      expect.stringMatching(/^Pessoa Fictícia 027;F-0027;FIC-02;/),
      '',
    ]);

    expected.get(page).push('status of 413');
    await page.route('**/api/colaboradores/exportar.csv**', (route) =>
      route.fulfill({
        status: 413,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'A exportação teria 12.345 linhas; o limite é 10.000. Use a busca ou os filtros para reduzir a lista.',
        }),
      }),
    );
    await page.getByRole('button', { name: 'CSV' }).click();
    await expect(
      page.getByText('A exportação teria 12.345 linhas; o limite é 10.000. Use a busca ou os filtros para reduzir a lista.'),
    ).toBeVisible();
  });
});

test.describe('permissões da lista (P-51, T-13, Q-T2)', () => {
  test('RH vê a lista e também exporta (T-13, Tadeu 19/10: RH e DP exportam)', async ({ page }) => {
    await signIn(page, 'e2e.rh');
    await openFromMenu(page, 'Colaboradores', { exact: true });
    await expect(rows(page)).toHaveCount(25);
    await expect(page.getByRole('button', { name: 'CSV' })).toHaveCount(1);
  });

  test('GESTOR sem equipe (Q-T2): vê o item de menu e a lista vazia da sua equipe, que diz isso; sem CSV (403)', async ({ page }) => {
    expected.get(page).push('status of 403');
    await signIn(page, 'e2e.gestor');
    await openFromMenu(page, 'Colaboradores', { exact: true });
    await expect(page.getByText('Nenhum colaborador nos centros de custo de que você é gestor.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'CSV' })).toHaveCount(0);
    const status = await page.evaluate(async () => (await fetch('/api/colaboradores/exportar.csv')).status);
    expect(status).toBe(403);
  });
});

test.describe('celular 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('cartões com rótulos, sem rolagem horizontal, alvos de 44 px; ordenação pelo seletor', async ({ page }) => {
    await signIn(page);
    await openList(page, '?tamanho=5');
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
    const card = rows(page).first();
    await expect(card.locator('td').first()).toHaveText('Pessoa Fictícia 001');
    expect(
      await card
        .locator('td')
        .nth(1)
        .evaluate((td) => getComputedStyle(td, '::before').content),
    ).toBe('"Matrícula"');
    const small = await page.$$eval(
      '.pf-grid button, .pf-grid input, .pf-grid select',
      (targets) =>
        targets.filter((target) => {
          const box = target.getBoundingClientRect();
          return box.width > 0 && box.height < 44;
        }).length,
    );
    expect(small).toBe(0);
    await page.getByLabel('Direção').selectOption('desc');
    await expect(page).toHaveURL(/direcao=desc/);
    await expect(rows(page).first().locator('td').first()).toHaveText('Pessoa Fictícia 030');
  });
});

test.describe('painel de filtros em telas largas', () => {
  for (const width of [1280, 2400]) {
    test(`a ${width} px, todos os campos de filtro têm a mesma altura (44 px), sem esticar`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await signIn(page);
      await openList(page);
      await page.getByRole('button', { name: 'Filtros' }).click();
      const heights = await page.$$eval('.pf-grid-filters input:not([type="checkbox"])', (inputs) =>
        inputs.map((input) => Math.round(input.getBoundingClientRect().height)),
      );
      expect(heights.length).toBe(12); // 10 campos de texto (com o CPF, que o DP vê, e o Nível, W-6; o regime virou lista) + admissão de/até
      expect(new Set(heights)).toEqual(new Set([44]));
    });
  }
});
