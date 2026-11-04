// 1.1-A1 (Q-T2; T-11) — O Gestor consulta só os colaboradores dos centros de custo de que é gestor, no navegador real (Edge),
// servidor real (PF_ENV=test) e banco de TESTE pf_test_e2e. O e2e.gestor vira gestor do 02.01.02.04 (o RH pede, o rh2
// aprova); o RH cadastra um colaborador lá (o gestor e o DP aprovam) e outro num centro de custo sem gestor (o DP aprova).
// Dados FICTÍCIOS (matrícula E2E-A1-…, apagados no fim). Sem retry.
import { test, expect } from '@playwright/test';
import { deleteE2ECollaborators } from './e2e-cleanup.js';
import { openSession, submitViaApi } from './e2e-approvals.js';
import { payrollApiFields } from '../helpers/collaborator-fixtures.js';
import { openFromMenu } from './e2e-menu.js';

const TEAM_COST_CENTER = '02.01.02.04'; // ativo no simulador; nenhum outro teste o usa como centro de custo com gestor
const OTHER_COST_CENTER = '01.02.02.04'; // sem gestor
const run = Date.now().toString(36);
const errors = new WeakMap();
const expected = new WeakMap();

test.describe.configure({ mode: 'serial' });

test.afterAll(async () => {
  await deleteE2ECollaborators();
});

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

async function signIn(page, login) {
  await page.goto('/login');
  await page.getByLabel('Usuário (e-mail corporativo)').fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Acessar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

const created = {};

test('1. preparação: o e2e.gestor vira gestor do centro de custo; o RH cadastra um colaborador na equipe e outro fora dela', async ({
  browser,
}, testInfo) => {
  const baseURL = testInfo.project.use.baseURL;
  const admin = await openSession(browser, 'e2e.admin', baseURL);
  const rh = await openSession(browser, 'e2e.rh', baseURL);
  const rh2 = await openSession(browser, 'e2e.rh2', baseURL);
  const dp = await openSession(browser, 'e2e.dp', baseURL);
  const gestor = await openSession(browser, 'e2e.gestor', baseURL);
  try {
    await admin.page.evaluate(() =>
      fetch('/api/centros-de-custo/sincronizacoes', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"tipo":"completa"}',
      }),
    );
    // Gestor do centro de custo (entrega C): o RH pede, outra pessoa do RH aprova.
    const gestorId = await rh.page.evaluate(async () => {
      const { itens } = await (await fetch('/api/gestores-centro-custo/candidatos')).json();
      return itens.find((item) => item.login === 'e2e.gestor').usuario;
    });
    const managerRequest = await submitViaApi(rh.page, 'PUT', '/api/gestores-centro-custo', {
      centroCusto: TEAM_COST_CENTER,
      usuario: gestorId,
      versao: 0,
    });
    await rh2.decide(managerRequest);

    // Na equipe: o cadastro do RH vai ao gestor do centro de custo e ao DP (A2 + T-11).
    const inTeam = `E2E-A1-${run}-1`;
    const teamRequest = await submitViaApi(rh.page, 'POST', '/api/colaboradores', {
      ...payrollApiFields(91_001, { nome: `Pessoa ${inTeam}`, centroCusto: TEAM_COST_CENTER }),
      matricula: inTeam,
      admissao: '2025-04-01',
      funcao: 'Conferente',
      vinculo: 'CLT',
      situacao: 'ativo',
    });
    await gestor.decide(teamRequest);
    const { registro: teamId } = await dp.decide(teamRequest);
    // Fora da equipe (centro de custo sem gestor): o DP aprova (P-134).
    const outside = `E2E-A1-${run}-2`;
    const otherRequest = await submitViaApi(rh.page, 'POST', '/api/colaboradores', {
      ...payrollApiFields(91_002, { nome: `Pessoa ${outside}`, centroCusto: OTHER_COST_CENTER }),
      matricula: outside,
      admissao: '2025-04-01',
      funcao: 'Conferente',
      vinculo: 'CLT',
      situacao: 'ativo',
    });
    const { registro: otherId } = await dp.decide(otherRequest);
    Object.assign(created, { inTeam, outside, teamId, otherId });
  } finally {
    await Promise.all([admin, rh, rh2, dp, gestor].map((session) => session.close()));
  }
});

test('2. o Gestor vê só a sua equipe: lista com o colaborador do seu centro de custo; o de fora não aparece; CPF mascarado', async ({
  page,
}) => {
  await signIn(page, 'e2e.gestor');
  await openFromMenu(page, 'Colaboradores', { exact: true });
  await page.locator('#conteudo').getByRole('searchbox').fill(`E2E-A1-${run}`);
  await page.locator('#conteudo').getByRole('searchbox').press('Enter');
  const rows = page.locator('.pf-grid-table tbody tr');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(created.inTeam);
  await expect(page.getByRole('button', { name: 'CSV' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Novo colaborador' })).toHaveCount(0);
  await rows
    .first()
    .getByRole('link', { name: /Visualizar/ })
    .click();
  await expect(page.locator('h1')).toHaveText(`Colaborador Pessoa ${created.inTeam}`);
  await expect(page.locator('.pf-details')).toContainText(/\*\*\*\.\d{3}\.\d{3}-\*\*/); // CPF mascarado (sem "CPF × ver")
  await expect(page.getByRole('link', { name: 'Editar' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Desligar' })).toHaveCount(0);
});

test('3. colaborador fora da equipe, pelo endereço direto: "não encontrado" (404), nada dele aparece', async ({ page }) => {
  expected.get(page).push('status of 404');
  await signIn(page, 'e2e.gestor');
  await page.goto(`/colaboradores/${created.otherId}`);
  await expect(page.getByText('Colaborador não encontrado.')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(created.outside);
});
