// 1.1-A6 (Q-T3) — salário vindo da carga, no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE
// pf_test_e2e. O e2e.rh envia uma planilha FICTÍCIA com a coluna "salário" (vê "valor restrito"); o e2e.dp confere e
// aprova; o e2e.rh2 (grupo de teste com "Salário × ver") vê o valor no detalhe; o e2e.rh4 (sem a permissão) não vê a linha. O embaralhamento
// (P-112) só vale para origem com dado real e está nos testes de unidade e de integração. Matrículas E2E-A6-…, apagadas no fim.
import { test, expect } from '@playwright/test';
import { deleteE2ECollaborators } from './e2e-cleanup.js';
import { openSession } from './e2e-approvals.js';
import { payrollFields } from '../helpers/collaborator-fixtures.js';

const run = Date.now().toString(36);
const errors = new WeakMap();
const HEADER = 'cpf;código da empresa;nome;centro de custo;departamento;turno;matrícula;admissão;função;vínculo;unidade;salário';
const lineOf = (n, registration, salary) => {
  const fields = payrollFields(n, { name: `Pessoa ${registration}`, costCenter: '01.002.002.004' });
  return [
    fields.cpf,
    'FIC-01',
    fields.name,
    fields.costCenter,
    fields.department,
    fields.shift,
    registration,
    '01/03/2024',
    'Conferente',
    'CLT',
    'U',
    salary,
  ].join(';');
};
const withSalary = `E2E-A6-${run}-1`;
const withoutSalary = `E2E-A6-${run}-2`;

test.describe.configure({ mode: 'serial' });

test.afterAll(async () => {
  await deleteE2ECollaborators();
});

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

async function signIn(page, login) {
  await page.goto('/login');
  await page.getByLabel('Usuário (e-mail corporativo)').fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Acessar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

test('1. o RH envia a planilha com salário: a amostra mostra "valor restrito" (sem "Salário × ver"); o DP confere e aprova', async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, 'e2e.rh4'); // 1.1-S1: RH sem "Salário × ver" (o seed dá ao RH, Q-T4)
  await page.goto('/importacoes/colaboradores');
  const csv = [HEADER, lineOf(9601, withSalary, '4.500,00'), lineOf(9602, withoutSalary, '')].join('\n');
  await page
    .getByLabel('Planilha (.xlsx) ou arquivo CSV')
    .setInputFiles({ name: 'salarios.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.getByRole('button', { name: 'Ver prévia' }).click();
  await expect(page.getByRole('heading', { name: 'Prévia da importação' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Salário' })).toBeVisible();
  const first = page.locator('.pf-grid-table tbody tr').filter({ hasText: withSalary });
  await expect(first.locator('td[data-label="Salário"]')).toHaveText('valor restrito');
  await expect(page.locator('main')).not.toContainText('4.500');
  await expect(page.locator('[data-embaralhado]')).toHaveCount(0); // dados fictícios: nada embaralhado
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
});

/** Id do colaborador pela matrícula (busca da lista, como a tela). */
const idOf = (page, registration) =>
  page.evaluate(async (wanted) => {
    const { itens } = await (await fetch(`/api/colaboradores?busca=${encodeURIComponent(wanted)}`)).json();
    return itens.find((item) => item.matricula === wanted).id;
  }, registration);

test('2. quem tem "Salário × ver" (e2e.rh2) vê o salário no detalhe; sem salário, "—"', async ({ page }) => {
  await signIn(page, 'e2e.rh2');
  await page.goto(`/colaboradores/${await idOf(page, withSalary)}`);
  const details = page.locator('.pf-details');
  await expect(details.locator('dt', { hasText: /^Salário$/ })).toBeVisible();
  await expect(details).toContainText('R$ 4.500,00');
  await page.goto(`/colaboradores/${await idOf(page, withoutSalary)}`);
  await expect(details.locator('dt', { hasText: /^Salário$/ }).locator('xpath=following-sibling::dd[1]')).toHaveText('—');
});

test('3. sem "Salário × ver" (e2e.rh4, RH de teste sem a permissão): o detalhe não tem a linha "Salário" nem o valor', async ({ page }) => {
  await signIn(page, 'e2e.rh4'); // 1.1-S1 (Q-T4): o DP passou a ver salário
  await page.goto(`/colaboradores/${await idOf(page, withSalary)}`);
  await expect(page.locator('.pf-details')).toContainText(withSalary);
  await expect(page.locator('.pf-details dt', { hasText: /^Salário$/ })).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('4.500');
});
