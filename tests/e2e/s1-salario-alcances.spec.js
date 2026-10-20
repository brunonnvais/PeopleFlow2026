// 1.1-S1 — no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE pf_test_e2e: o Gestor vê o salário da
// equipe (T-16); a carga que só preenche o salário de quem já está cadastrado (P-139); o erro "dados diferentes" com os
// campos (N-3); quem aprova a carga com salário tem "Salário × ver" (N-1, o DP no seed). Planilhas FICTÍCIAS, matrículas
// E2E-S1-…, apagadas no fim. Sem retry.
import { test, expect } from '@playwright/test';
import { deleteE2ECollaborators } from './e2e-cleanup.js';
import { openSession, submitViaApi } from './e2e-approvals.js';
import { payrollFields } from '../helpers/collaborator-fixtures.js';

const TEAM_COST_CENTER = '02.001.002.004'; // o mesmo da A1: ativo no simulador, gestor = e2e.gestor
const run = Date.now().toString(36);
const registration = `E2E-S1-${run}-1`;
const errors = new WeakMap();
const HEADER = 'cpf;código da empresa;nome;centro de custo;departamento;turno;matrícula;admissão;função;vínculo;unidade;salário';
const lineOf = (salary, shift = '1º turno') => {
  const fields = payrollFields(9701, { name: `Pessoa ${registration}`, costCenter: TEAM_COST_CENTER, shift });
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

test.describe.configure({ mode: 'serial' });

test.afterAll(async () => {
  await deleteE2ECollaborators();
});

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  page.on('console', (message) => {
    const where = `${message.text()} ${message.location().url}`;
    if (message.type() === 'error' && !['/api/usuarios/me', 'status of 4'].some((fragment) => where.includes(fragment))) {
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

async function preview(page, csv) {
  await page.goto('/importacoes/colaboradores');
  await page
    .getByLabel('Planilha (.xlsx) ou arquivo CSV')
    .setInputFiles({ name: 'carga-s1.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.getByRole('button', { name: 'Ver prévia' }).click();
  await expect(page.getByRole('heading', { name: 'Prévia da importação' })).toBeVisible();
}

/** O RH envia pela tela; o DP confere a amostra e aprova pela API (como em a5a6-salario). */
async function sendAndApprove(page, browser, baseURL) {
  await page.getByRole('button', { name: 'Enviar a carga para conferência' }).click();
  await expect(page).toHaveURL(/\/conferencia$/);
  const executionId = new URL(page.url()).pathname.split('/')[2];
  const dp = await openSession(browser, 'e2e.dp', baseURL);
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
    return await dp.decide(requestId); // N-1: o DP tem "Salário × ver" no seed (Q-T4)
  } finally {
    await dp.close();
  }
}

test('1. preparação: o e2e.gestor é gestor do centro de custo; o RH carrega um colaborador SEM salário', async ({
  page,
  browser,
}, testInfo) => {
  const baseURL = testInfo.project.use.baseURL;
  const admin = await openSession(browser, 'e2e.admin', baseURL);
  const rh = await openSession(browser, 'e2e.rh', baseURL);
  const rh2 = await openSession(browser, 'e2e.rh2', baseURL);
  try {
    await admin.page.evaluate(() =>
      fetch('/api/centros-de-custo/sincronizacoes', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"tipo":"completa"}',
      }),
    );
    const current = await rh.page.evaluate(
      async (key) => (await fetch(`/api/gestores-centro-custo/${encodeURIComponent(key)}`)).json(),
      TEAM_COST_CENTER,
    );
    if (current.gestor !== 'e2e.gestor') {
      const gestorId = await rh.page.evaluate(async () => {
        const { itens } = await (await fetch('/api/gestores-centro-custo/candidatos')).json();
        return itens.find((item) => item.login === 'e2e.gestor').usuario;
      });
      const requestId = await submitViaApi(rh.page, 'PUT', '/api/gestores-centro-custo', {
        centroCusto: TEAM_COST_CENTER,
        usuario: gestorId,
        versao: current.versao ?? 0,
      });
      await rh2.decide(requestId);
    }
  } finally {
    await Promise.all([admin.close(), rh.close(), rh2.close()]);
  }

  await signIn(page, 'e2e.rh');
  await preview(page, [HEADER, lineOf('')].join('\n'));
  await sendAndApprove(page, browser, baseURL);
});

test('2. P-139: a mesma pessoa agora com salário → "Salário a preencher" (aviso), entra no lote; N-3: outra diferença diz o campo', async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, 'e2e.rh');
  await preview(page, [HEADER, lineOf('6.250,00', '3º turno')].join('\n'));
  await expect(page.getByText('Já existe cadastro com a mesma chave e dados diferentes em: Turno, Salário.')).toBeVisible();
  await expect(page.locator('main')).not.toContainText('6.250');

  await preview(page, [HEADER, lineOf('6.250,00')].join('\n'));
  await expect(page.locator('.pf-details')).toContainText('Salário a preencher em já cadastrados (aviso)1');
  await expect(page.getByText('Salário será preenchido pela carga.')).toBeVisible();
  await expect(
    page.locator('.pf-grid-table tbody tr').filter({ hasText: registration }).locator('td[data-label="Na importação"]'),
  ).toHaveText('Salário a preencher');
  await sendAndApprove(page, browser, testInfo.project.use.baseURL);
});

const idOf = (page) =>
  page.evaluate(async (wanted) => {
    const { itens } = await (await fetch(`/api/colaboradores?busca=${encodeURIComponent(wanted)}`)).json();
    return itens.find((item) => item.matricula === wanted).id;
  }, registration);

test('3. T-16: o Gestor vê o salário de quem é da equipe; o valor foi preenchido pela carga', async ({ page }) => {
  await signIn(page, 'e2e.gestor');
  await page.goto(`/colaboradores/${await idOf(page)}`);
  await expect(page.locator('.pf-details dt', { hasText: /^Salário$/ })).toBeVisible();
  await expect(page.locator('.pf-details')).toContainText('R$ 6.250,00');
  // Cargos e salários continua fechado para o Gestor (o alcance de equipe é só do salário dos colaboradores).
  await page.goto('/cargos');
  await expect(page.locator('main')).not.toContainText('Salário praticado');
});
