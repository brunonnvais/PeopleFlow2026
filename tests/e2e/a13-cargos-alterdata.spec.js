// 1.1-A13 (M-02; P-136) — carga da tabela de funções do Alterdata no navegador real (Edge), servidor real (PF_ENV=test) e
// banco de TESTE pf_test_e2e. Roteiro de QA: o RH confere a tabela FICTÍCIA, filtra as marcadas, revisa os níveis e envia
// UM pedido; outro RH aprova; a lista mostra os cargos "Sem departamento"; o detalhe mostra código, nome e CBO do Alterdata;
// celular. Sem retry.
import { test, expect } from '@playwright/test';
import { functionSamples } from '../../scripts/lib/function-samples.js';
import { openSession } from './e2e-approvals.js';
import { openFromMenu } from './e2e-menu.js';

const errors = new WeakMap();
const sample = functionSamples().find((item) => item.name === 'funcoes-alterdata-ficticia.xlsx');
const file = { name: sample.name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: sample.bytes };

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  page.on('console', (message) => {
    const where = `${message.text()} ${message.location().url}`;
    if (message.type() === 'error' && !['status of 400', '/api/usuarios/me'].some((fragment) => where.includes(fragment))) {
      errors.get(page).push(where);
    }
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

test('1. o RH confere a tabela, revisa os níveis marcados e envia UM pedido; outro RH aprova; cargos "Sem departamento"', async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, 'e2e.rh');
  await openFromMenu(page, 'Cargos e salários');
  await page.getByRole('link', { name: 'Carregar funções do Alterdata' }).click();
  await expect(page.getByRole('heading', { name: 'Carregar funções do Alterdata', level: 1 })).toBeVisible();
  await page.getByLabel('Planilha (.xlsx) ou arquivo CSV').setInputFiles(file);
  await page.getByRole('button', { name: 'Conferir planilha' }).click();
  await expect(page.getByText('23 linhas: 20 novas, 0 alteradas, 0 iguais, 3 repetidas, 0 com erro. Revisar nível: 8.')).toBeVisible();

  // Sem revisar: não envia.
  await page.getByRole('button', { name: 'Enviar para aprovação (20 cargos)' }).click();
  await expect(page.locator('main').getByRole('alert')).toContainText('Revise o nível das 8 funções marcadas');

  await page.getByLabel('Mostrar só as 8 marcadas para revisar o nível').check();
  const selects = page.locator('select.pf-funcoes-nivel');
  await expect(selects).toHaveCount(8);
  await page.getByLabel('Nível de 900111 TECNICO DE MANUTENCAO MASTER').selectOption('Sênior');
  for (let index = 0; index < 8; index += 1) {
    const select = selects.nth(index);
    if ((await select.inputValue()) === '') await select.selectOption('sem-nivel');
  }

  // A escolha sobrevive ao filtro.
  await page.getByLabel('Mostrar só as 8 marcadas para revisar o nível').uncheck();
  await expect(page.getByLabel('Nível de 900111 TECNICO DE MANUTENCAO MASTER')).toHaveValue('Sênior');
  await page.getByRole('button', { name: 'Enviar para aprovação (20 cargos)' }).click();
  await expect(page).toHaveURL(/\/cargos$/);
  await expect(page.locator('.pf-flash')).toContainText('Tabela de funções enviada para aprovação');

  const rh2 = await openSession(browser, 'e2e.rh2', testInfo.project.use.baseURL);
  try {
    const id = await rh2.page.evaluate(async () => {
      const list = await (await fetch('/api/aprovacoes/decidir?tamanho=25')).json();
      return list.itens.find((item) => JSON.stringify(item).includes('funcoes-alterdata-ficticia.xlsx'))?.id ?? null;
    });
    expect(id, 'pedido da carga de funções na fila do outro RH').not.toBeNull();
    await rh2.page.goto(`/aprovacoes/${id}`);
    await expect(rh2.page.locator('main')).toContainText('Código 900111 (nível revisado)');
    await expect(rh2.page.locator('main')).toContainText('TECNICO DE MANUTENCAO MASTER · Sênior · CBO 3131-05');
    await rh2.decide(id);
  } finally {
    await rh2.close();
  }

  await page.reload();
  await page.locator('#conteudo').getByRole('searchbox').first().fill('ANALISTA DE SISTEMAS');
  await expect(page.locator('main')).toContainText('Sem departamento');
  await page
    .getByRole('link', { name: /^Visualizar ANALISTA DE SISTEMAS/ })
    .first()
    .click();
  await expect(page.locator('.pf-details')).toContainText('Código no Alterdata');
  await expect(page.locator('.pf-details')).toContainText('2124-05');
});

test('2. o DP não vê a carga; celular (390 px) sem rolagem horizontal na prévia', async ({ page }) => {
  await signIn(page, 'e2e.dp');
  const listed = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/cargos');
  await page.goto('/cargos');
  await listed; // CI da main (22/10): sem esperar, a lista em voo voltava 401 depois de limpar os cookies
  await expect(page.getByRole('link', { name: 'Carregar funções do Alterdata' })).toHaveCount(0);
  await page.context().clearCookies(); // outra pessoa entra
  await page.setViewportSize({ width: 390, height: 800 });
  await signIn(page, 'e2e.rh');
  await page.goto('/cargos/funcoes-alterdata');
  await page.getByLabel('Planilha (.xlsx) ou arquivo CSV').setInputFiles(file);
  await page.getByRole('button', { name: 'Conferir planilha' }).click();
  await expect(page.getByText(/23 linhas: 0 novas, 0 alteradas, 20 iguais/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
