// 1.1-A10 (M-06) — DE → PARA de centros de custo no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE
// pf_test_e2e. Roteiro de QA: o DP carrega a planilha (linha com erro bloqueia; corrigida, vira UM pedido), o RH aprova; a
// carga de colaboradores sem a coluna "centro de custo" mostra "Departamento X (Alterdata) → código" e o aviso da linha sem
// correspondência; aprovada, o colaborador sem centro de custo aparece em Pendências; celular. Dados FICTÍCIOS. Sem retry.
import { test, expect } from '@playwright/test';
import { fictitiousCpf } from '../helpers/collaborator-fixtures.js';
import { deleteE2ECollaborators } from './e2e-cleanup.js';
import { openSession } from './e2e-approvals.js';
import { openFromMenu } from './e2e-menu.js';

const errors = new WeakMap();
const run = Date.now().toString(36);
const DEPARTMENT = `Armazenagem e2e ${run}`;
const ORPHAN = `Setor sem par e2e ${run}`;
const CODE = '01.02.02.04';
const csvFile = (name, lines) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(lines.join('\n'), 'utf8') });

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

test.afterAll(async () => {
  await deleteE2ECollaborators();
});

async function signIn(page, login) {
  await page.goto('/login');
  await page.getByLabel('Usuário (e-mail corporativo)').fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Acessar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

test('1. o DP carrega a planilha: linha com erro bloqueia o envio; corrigida, vira UM pedido; o RH aprova', async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, 'e2e.dp');
  await openFromMenu(page, 'Cadastros do RH');
  await page.getByRole('link', { name: 'DE → PARA de centros de custo' }).click();
  await expect(page.getByRole('heading', { name: 'DE → PARA de centros de custo', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Carregar planilha' }).click();
  await expect(page.getByRole('heading', { name: 'Carregar planilha do DE → PARA', level: 1 })).toBeVisible();

  const input = page.getByLabel('Planilha (.xlsx) ou arquivo CSV');
  await input.setInputFiles(
    csvFile('de-para-erro.csv', ['Departamento;Centro de custo', `${DEPARTMENT};${CODE}`, `Portaria e2e ${run};NAO.EXISTE`]),
  );
  await page.getByRole('button', { name: 'Conferir planilha' }).click();
  await expect(page.getByRole('heading', { name: 'Prévia (nada foi gravado)' })).toBeVisible();
  await expect(page.getByText('2 linhas: 1 nova, 0 alteradas, 0 iguais, 1 com erro.')).toBeVisible();
  await expect(page.locator('main')).toContainText('Escolha um centro de custo ativo da cópia do Vértice.');
  await expect(page.getByRole('button', { name: /^Enviar para aprovação/ })).toHaveCount(0);

  await input.setInputFiles(csvFile('de-para.csv', ['Departamento;Centro de custo', `${DEPARTMENT};${CODE}`]));
  await page.getByRole('button', { name: 'Conferir planilha' }).click();
  await expect(page.getByText('1 linha: 1 nova, 0 alteradas, 0 iguais, 0 com erro.')).toBeVisible();
  await page.getByRole('button', { name: 'Enviar para aprovação (1 correspondência)' }).click();
  await expect(page).toHaveURL(/\/cadastros-rh\/de-para-centros-custo$/);
  await expect(page.locator('.pf-flash')).toContainText('Planilha enviada para aprovação');

  const rh = await openSession(browser, 'e2e.rh', testInfo.project.use.baseURL);
  try {
    const id = await rh.page.evaluate(async () => {
      const list = await (await fetch('/api/aprovacoes/decidir?tamanho=25')).json();
      return list.itens.find((item) => JSON.stringify(item).includes('de-para.csv'))?.id ?? null;
    });
    expect(id, 'pedido da planilha na fila do RH').not.toBeNull();
    await rh.page.goto(`/aprovacoes/${id}`);
    await expect(rh.page.locator('main')).toContainText(`Departamento ${DEPARTMENT}`);
    await rh.decide(id);
  } finally {
    await rh.close();
  }

  await page.reload();
  await page.locator('#conteudo').getByRole('searchbox').first().fill(run);
  await expect(page.locator('main')).toContainText(DEPARTMENT);
  await expect(page.locator('main')).toContainText(CODE);
});

test('2. carga de colaboradores sem "centro de custo": convertido pelo DE → PARA; sem correspondência, aviso e Pendências', async ({
  page,
  browser,
}, testInfo) => {
  const header = 'cpf;empresa;matrícula;nome;admissão;função;departamento;turno';
  const row = (n, department) =>
    `${fictitiousCpf(74_000 + n)};FIC-01;E2E-A10-${n};Pessoa E2E ${n};01/04/2024;Conferente;${department};1º turno`;
  await signIn(page, 'e2e.rh');
  await page.goto('/importacoes/colaboradores');
  await page
    .getByLabel('Planilha (.xlsx) ou arquivo CSV')
    .setInputFiles(csvFile('e2e-de-para-carga.csv', [header, row(1, DEPARTMENT.toUpperCase()), row(2, ORPHAN)]));
  await page.getByRole('button', { name: 'Ver prévia' }).click();
  await expect(page.getByRole('heading', { name: 'Prévia da importação' })).toBeVisible();
  await expect(page.locator('main')).toContainText(`Departamento ${DEPARTMENT.toUpperCase()} (Alterdata) → ${CODE}`);
  await expect(page.locator('main')).toContainText('Departamento do Alterdata sem correspondência no DE → PARA');
  await page.getByRole('button', { name: 'Enviar a carga para conferência' }).click();
  await expect(page).toHaveURL(/\/conferencia$/);
  const executionId = new URL(page.url()).pathname.split('/')[2];

  const dp = await openSession(browser, 'e2e.dp', testInfo.project.use.baseURL);
  try {
    const requestId = await dp.page.evaluate(async (id) => {
      const review = await (await fetch(`/api/importacoes/${id}/conferencia`)).json();
      for (const { linha } of review.linhas) {
        await fetch(`/api/importacoes/${id}/conferencia/${linha}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ correta: true }),
        });
      }

      return review.aprovacao;
    }, executionId);
    await dp.decide(requestId);
  } finally {
    await dp.close();
  }

  await page.goto('/aprovacoes/pendencias');
  await page.locator('#conteudo').getByRole('searchbox').first().fill('E2E-A10-2');
  await expect(page.locator('main')).toContainText('E2E-A10-2');
  await expect(page.locator('main')).not.toContainText('E2E-A10-1');
});

test('3. celular (390 px): a tela da planilha e a prévia sem rolagem horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await signIn(page, 'e2e.dp');
  await page.goto('/cadastros-rh/de-para-centros-custo/planilha');
  await page
    .getByLabel('Planilha (.xlsx) ou arquivo CSV')
    .setInputFiles(csvFile('de-para.csv', ['Departamento;Centro de custo', `${DEPARTMENT};${CODE}`, `Outro e2e ${run};${CODE}`]));
  await page.getByRole('button', { name: 'Conferir planilha' }).click();
  await expect(page.getByText('2 linhas: 1 nova, 0 alteradas, 1 igual, 0 com erro.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
