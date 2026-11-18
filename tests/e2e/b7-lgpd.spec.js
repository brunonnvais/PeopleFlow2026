// b7 — Mínimo de LGPD no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE pf_test_e2e. Roteiro de QA:
// registro com o encarregado e a IA da carga; base legal registrada pelo ADMIN e confirmada pela DIRETORIA (dupla checagem);
// dados reais recusados com o registro incompleto; trilha de quem viu o CPF sem máscara; retenção provisória; só ADMIN e
// DIRETORIA veem a tela. Dados FICTÍCIOS. Sem retry.
import { test, expect } from '@playwright/test';
import { importSamples } from '../../scripts/lib/import-samples.js';
import { openSession, trackRequests } from './e2e-approvals.js';
import { deleteE2ECollaborators } from './e2e-cleanup.js';
import { openFromMenu } from './e2e-menu.js';

const errors = new WeakMap();
const expected = new WeakMap();

test.describe.configure({ mode: 'serial' });

test.afterAll(async () => {
  await deleteE2ECollaborators();
});

test.beforeEach(async ({ page }) => {
  trackRequests(page.context()); // cada teste aprova só os pedidos que ele criou
  errors.set(page, []);
  expected.set(page, ['/api/usuarios/me', 'status of 403', 'status of 422']);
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

async function signIn(page, login) {
  await page.goto('/login');
  await page.getByLabel('E-mail', { exact: true }).fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

test('1. registro: encarregado e IA da carga; incompleto; o ADMIN registra a base legal e a DIRETORIA confirma', async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, 'e2e.admin');
  await openFromMenu(page, 'LGPD');
  await expect(page.locator('.pf-details').first()).toContainText('Encarregado (D56)Antonio Tadeu');
  await expect(page.locator('.pf-details').first()).toContainText('Claude (IA da Anthropic); uso aprovado por Antonio Tadeu');
  await expect(page.getByText('Registro incompleto: dados reais ainda não podem entrar.')).toBeVisible();
  // T-10 (Tadeu, 19/10): cargas de colaboradores sem prazo; o prazo em dias vale só para os relatórios do eSocial (P-133).
  await expect(page.getByText(/as linhas das prévias aprovadas e rejeitadas ficam guardadas sem prazo/)).toBeVisible();
  await expect(page.getByText(/Valor provisório \(P-133\)/)).toBeVisible();

  const card = page.locator('#pf-lgpd-collaborators');
  await card.getByText('Registrar base legal e retenção').click();
  await card.getByLabel('Cumprimento de obrigação legal ou regulatória (art. 7º, II)').check();
  await card.getByLabel('Execução de contrato ou procedimentos preliminares (art. 7º, V)').check();
  await card.getByLabel('Retenção (texto livre, opcional)').fill('Enquanto durar o vínculo e o prazo legal (texto fictício).');
  await card.getByRole('button', { name: 'Enviar para confirmação' }).click();
  await expect(page.locator('.pf-flash')).toContainText('Enviado para confirmação do encarregado');
  await expect(page.locator('#pf-lgpd-collaborators')).toContainText('Não confirmada');
  // Ajuste 4 (QA do b7): pendente → "Aguardando confirmação (pedido de dd/mm por X)", sem permitir outro envio.
  await expect(page.locator('#pf-lgpd-collaborators')).toContainText(/Aguardando confirmação \(pedido de \d{2}\/\d{2} por e2e\.admin\)/);
  await expect(page.locator('#pf-lgpd-collaborators').getByText('Registrar base legal e retenção')).toHaveCount(0);

  const diretoria = await openSession(browser, 'e2e.diretoria', testInfo.project.use.baseURL);
  try {
    await diretoria.approveOwn();
    await diretoria.page.goto('/lgpd');
    await expect(diretoria.page.locator('#pf-lgpd-collaborators')).toContainText('Confirmada por e2e.diretoria');
    await expect(diretoria.page.locator('#pf-lgpd-collaborators')).toContainText('art. 7º, II');
    await expect(diretoria.page.getByText('Registrar base legal e retenção')).toHaveCount(0); // a DIRETORIA confirma, não registra
  } finally {
    await diretoria.close();
  }
});

test('2. dados reais recusados enquanto o registro estiver incompleto (com o que falta); fictícios seguem', async ({ page }) => {
  const sample = importSamples().find((item) => item.name === '11-excel-valido-50-linhas.xlsx');
  const file = { name: sample.name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: sample.bytes };
  await signIn(page, 'e2e.rh'); // 1.1-A1 (Q-T1): o RH importa
  await page.goto('/importacoes/colaboradores');
  // 1.1-E (AA-Q2): registro incompleto → o aviso fixo continua restritivo (o servidor diz)
  await expect(page.locator('[data-dado-real="recusado"]')).toBeVisible();
  await expect(page.getByText('Somente arquivos fictícios:')).toBeVisible();
  await page.getByLabel('Planilha (.xlsx) ou arquivo CSV').setInputFiles(file);
  await page.getByLabel(/Planilha do RH/).check(); // 1.1-E (AA-Q1): a origem da carga real também é recusada
  await page.getByRole('button', { name: 'Ver prévia' }).click();
  await expect(page.locator('main').getByRole('alert')).toContainText(
    'Dados reais só com o registro LGPD completo. Falta: base legal confirmada de "Acesso ao sistema"',
  );
  await page.getByLabel('Dados fictícios de teste').check();
  await page.getByRole('button', { name: 'Ver prévia' }).click();
  await expect(page.getByRole('heading', { name: 'Prévia da importação' })).toBeVisible();
});

test('3. trilha: o DP vê o CPF sem máscara (lista e detalhe) e a DIRETORIA vê o registro desses acessos, sem o CPF', async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, 'e2e.dp');
  await page.goto('/colaboradores?busca=F-0001');
  await page
    .getByRole('link', { name: /Visualizar/ })
    .first()
    .click();
  await expect(page.locator('.pf-details')).toContainText(/\d{3}\.\d{3}\.\d{3}-\d{2}/);

  const diretoria = await openSession(browser, 'e2e.diretoria', testInfo.project.use.baseURL);
  try {
    await diretoria.page.goto('/lgpd?filtro.quem=e2e.dp');
    const trail = diretoria.page.locator('#pf-lgpd-acessos-titulo').locator('..');
    await expect(trail).toContainText('Detalhe do colaborador');
    await expect(trail).toContainText('Lista de colaboradores');
    await expect(trail).not.toContainText(/\d{3}\.\d{3}\.\d{3}-\d{2}/);
    await expect(trail).toContainText(/F-0001 — /); // ajuste 2: registro legível (matrícula — nome), sem o id
  } finally {
    await diretoria.close();
  }
});

test('4. só ADMIN e DIRETORIA: o RH não tem o item de menu e a tela é negada', async ({ page }) => {
  await signIn(page, 'e2e.rh');
  await expect(page.getByRole('navigation').getByRole('link', { name: 'LGPD' })).toBeHidden();
  await page.goto('/lgpd');
  await expect(page.locator('main').getByRole('alert')).toContainText('Você não tem permissão para esta ação.');
});
