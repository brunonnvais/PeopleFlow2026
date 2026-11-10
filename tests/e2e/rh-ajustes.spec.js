// 1.1-ajustes-rh — correções do teste do RH (Ivonilda, 10/11) no navegador real (Edge), servidor real (PF_ENV=test) e banco
// de TESTE pf_test_e2e. Dados FICTÍCIOS. Sem retry.
// 1. Cargos e salários: o filtro por nível mostra só os cargos daquele nível (o total bate com o servidor); "Limpar filtros" volta.
// 2. Colaboradores: o filtro por Empresa mostra só os daquela empresa, com "Filtrar" e com Enter.
// 3. Edição do colaborador: função e turno em lista fechada (o que já está no cadastro); o servidor recusa outro valor.
import { test, expect } from '@playwright/test';
import { openSession } from './e2e-approvals.js';

const errors = new WeakMap();
const expected = new WeakMap();

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  expected.set(page, ['/api/usuarios/me']);
  page.on('console', (message) => {
    const where = `${message.text()} ${message.location().url}`;
    if (message.type() === 'error' && !expected.get(page).some((fragment) => where.includes(fragment))) errors.get(page).push(where);
  });
  page.on('pageerror', (error) => errors.get(page).push(error.message));
});

test.afterEach(async ({ page }) => {
  expect(errors.get(page), 'erros de console/página').toEqual([]);
});

async function signIn(page, login = 'e2e.rh') {
  await page.goto('/login');
  await page.getByLabel('Usuário (e-mail corporativo)').fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Acessar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

/** Total que o servidor devolve para a consulta (a mesma da tela). */
const serverTotal = (page, path) => page.evaluate(async (url) => (await (await fetch(url)).json()).total, path);
const summaryOf = (total) => new RegExp(`de ${total.toLocaleString('pt-BR')}$`);

/** Garante cargos fictícios na lista (o banco de teste começa vazio): um Júnior e um sem nível, aprovados por outro RH. */
async function ensureJobTitles(page, browser, testInfo) {
  const run = Date.now().toString(36);
  const names = [];
  for (const nivel of ['Júnior', '']) {
    const cargo = `Cargo e2e-aj ${run} ${nivel || 'sem nível'}`;
    names.push(cargo);
    const status = await page.evaluate(
      async (body) =>
        (await fetch('/api/cargos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }))
          .status,
      { departamento: 'Departamento e2e-aj', cargo, nivel, mediaMercado: null },
    );
    expect(status).toBe(202);
  }

  const other = await openSession(browser, 'e2e.rh2', testInfo.project.use.baseURL);
  try {
    const ids = await other.page.evaluate(async (wanted) => {
      const list = await (await fetch('/api/aprovacoes/decidir?tamanho=25')).json();
      return list.itens.filter((item) => wanted.some((name) => JSON.stringify(item).includes(name))).map((item) => item.id);
    }, names);
    expect(ids).toHaveLength(2);
    for (const id of ids) await other.decide(id);
  } finally {
    await other.close();
  }
}

async function openFilters(page) {
  const toggle = page.getByRole('button', { name: /^Filtros/ });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
}

test('RH-AJ-E2E-001 Cargos e salários: o filtro por nível mostra só os cargos daquele nível; "Limpar filtros" volta à lista completa', async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page);
  await page.goto('/cargos');
  await ensureJobTitles(page, browser, testInfo);
  await page.reload();
  const all = await serverTotal(page, '/api/cargos');
  await expect(page.locator('.pf-grid-summary').first()).toHaveText(summaryOf(all));

  for (const level of ['Sem nível', 'Júnior', 'Pleno', 'Sênior']) {
    const total = await serverTotal(page, `/api/cargos?${new URLSearchParams({ 'filtro.nivel': level })}`);
    await page.goto('/cargos');
    await openFilters(page);
    await page.getByRole('group', { name: 'Nível' }).getByLabel(level, { exact: true }).check();
    await expect(page).toHaveURL(new RegExp(`filtro\\.nivel=${encodeURIComponent(level).replace(/%20/g, '\\+')}`));
    if (total === 0) {
      await expect(page.locator('.pf-grid-table')).toHaveCount(0);
      continue;
    }

    await expect(page.locator('.pf-grid-summary').first()).toHaveText(summaryOf(total));
    const levels = await page.locator('.pf-grid-table td[data-label="Nível"]').allTextContents();
    expect(new Set(levels), `só ${level} na página`).toEqual(new Set([level]));
  }

  await openFilters(page);
  await page.locator('.pf-grid-filter-actions').getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(page).toHaveURL(/\/cargos$/);
  await expect(page.locator('.pf-grid-summary').first()).toHaveText(summaryOf(all));
});

test('RH-AJ-E2E-002 Colaboradores: o filtro por Empresa mostra só os daquela empresa (com "Filtrar" e com Enter)', async ({ page }) => {
  await signIn(page);
  await page.goto('/colaboradores');
  // as empresas das duas pontas da lista ordenada por empresa (o tamanho máximo da página é 25)
  const companies = await page.evaluate(async () => {
    const ends = await Promise.all(
      ['asc', 'desc'].map(
        async (direcao) => (await (await fetch(`/api/colaboradores?tamanho=5&ordem=empresa&direcao=${direcao}`)).json()).itens[0].empresa,
      ),
    );
    return [...new Set(ends)];
  });
  expect(companies.length, 'há colaboradores fictícios de mais de uma empresa').toBeGreaterThan(1);

  for (const [index, company] of companies.slice(0, 2).entries()) {
    const total = await serverTotal(page, `/api/colaboradores?${new URLSearchParams({ 'filtro.empresa': company })}`);
    await page.goto('/colaboradores');
    await openFilters(page);
    await page.getByLabel('Empresa', { exact: true }).fill(company);
    if (index === 0) await page.locator('.pf-grid-filter-actions').getByRole('button', { name: 'Filtrar' }).click();
    else await page.getByLabel('Empresa', { exact: true }).press('Enter');
    await expect(page).toHaveURL(new RegExp(`filtro\\.empresa=${encodeURIComponent(company)}`));
    await expect(page.locator('.pf-grid-summary').first()).toHaveText(summaryOf(total));
    const shown = await page.locator('.pf-grid-table td[data-label="Empresa"]').allTextContents();
    expect(shown.length).toBeGreaterThan(0);
    expect(
      shown.every((value) => value.includes(company)),
      `só ${company}`,
    ).toBe(true);
  }
});

test('RH-AJ-E2E-003 edição do colaborador: função e turno em lista fechada; outro valor é recusado pelo servidor', async ({ page }) => {
  expected.get(page).push('status of 400');
  await signIn(page);
  await page.goto('/colaboradores');
  const { id, options } = await page.evaluate(async () => {
    const list = await (await fetch('/api/colaboradores?tamanho=5&filtro.situacao=ativo')).json();
    return { id: list.itens[0].id, options: await (await fetch('/api/colaboradores/funcoes-e-turnos')).json() };
  });
  await page.goto(`/colaboradores/${id}/editar`);
  const jobFunction = page.getByLabel('Função');
  const shift = page.getByLabel('Turno');
  await expect(jobFunction).toHaveJSProperty('tagName', 'SELECT');
  await expect(shift).toHaveJSProperty('tagName', 'SELECT');
  const values = (select) => select.locator('option').evaluateAll((items) => items.map((item) => item.value).filter(Boolean));
  expect(new Set(await values(jobFunction))).toEqual(new Set(options.funcoes));
  expect(new Set(await values(shift))).toEqual(new Set(options.turnos));

  // pelo servidor: valor fora do cadastro é recusado e nada muda
  const refused = await page.evaluate(async (target) => {
    const detail = await (await fetch(`/api/colaboradores/${target}`)).json();
    const response = await fetch(`/api/colaboradores/${target}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ funcao: 'Função inventada e2e', versao: detail.versao }),
    });
    return { status: response.status, campo: (await response.json()).campo };
  }, id);
  expect(refused).toEqual({ status: 400, campo: 'funcao' });

  // celular: a lista continua um campo de 44 px
  await page.setViewportSize({ width: 360, height: 800 });
  await page.reload();
  expect((await page.getByLabel('Função').boundingBox()).height).toBeGreaterThanOrEqual(44);
});
