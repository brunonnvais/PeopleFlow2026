// 1.1-F8 (02) — Cargos e salários no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE pf_test_e2e.
// Roteiro de QA: o RH (sem "Salário × ver") cadastra sem salário e não vê a coluna; o e2e.rh2 (grupo de TESTE com salário,
// F8-g) informa o salário; o pedido mostra "valor restrito" a quem não vê; a visualização aparece na tela LGPD; inativar
// pede confirmação; o DP só vê; o gestor não vê; celular. Dados FICTÍCIOS (nomes com "e2e" e o horário). Sem retry.
import { test, expect } from '@playwright/test';
import { openSession } from './e2e-approvals.js';
import { openFromMenu } from './e2e-menu.js';

const run = Date.now().toString(36);
const JOB = `Analista e2e ${run}`;
const errors = new WeakMap();
const expected = new WeakMap();

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  expected.set(page, ['/api/usuarios/me', 'status of 403']);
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

/** `who` aprova o pedido deste cargo (achado na fila dele). */
async function approveAs(browser, testInfo, who) {
  const other = await openSession(browser, who, testInfo.project.use.baseURL);
  try {
    const id = await other.page.evaluate(async (wanted) => {
      const list = await (await fetch('/api/aprovacoes/decidir?tamanho=25')).json();
      return list.itens.find((item) => JSON.stringify(item).includes(wanted))?.id ?? null;
    }, JOB);
    expect(id, `pedido de "${JOB}" na fila de ${who}`).not.toBeNull();
    await other.decide(id);
  } finally {
    await other.close();
  }
}

const row = (page) => page.locator('.pf-grid-table tbody tr', { hasText: JOB });
const SENT = 'Enviado para aprovação (outra pessoa do RH). A lista só muda depois de aprovada.';
const SENT_SALARY = 'Enviado para aprovação (outra pessoa do RH com permissão "Salário × ver"). A lista só muda depois de aprovada.'; // P-132

test('1. o RH (sem "Salário × ver") cadastra o cargo sem salário e não vê a coluna; outro RH aprova', async ({
  page,
  browser,
}, testInfo) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await signIn(page, 'e2e.rh4'); // 1.1-S1: RH sem "Salário × ver" (o seed dá ao RH, Q-T4)
  await openFromMenu(page, 'Cargos e salários');
  await expect(page).toHaveTitle('Cargos e salários · PeopleFlow');
  await page.getByRole('link', { name: 'Novo cargo' }).click();
  await expect(page.getByLabel(/Salário praticado/)).toHaveCount(0);
  await expect(page.getByText('Para informar o salário praticado, é preciso a permissão "Salário × ver".')).toBeVisible();
  await page.getByLabel('Departamento').fill('Recursos Humanos e2e');
  await page.getByLabel('Cargo', { exact: true }).fill(JOB);
  await page.getByLabel('Nível (opcional)').selectOption('Pleno');
  await page.getByLabel('Média de mercado (opcional)').fill('4.800,00');
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.locator('.pf-flash')).toHaveText(SENT);
  await approveAs(browser, testInfo, 'e2e.rh2');
  await page.reload();
  await expect(row(page)).toContainText('Pleno');
  await expect(row(page)).toContainText('R$ 4.800,00');
  await expect(page.getByRole('columnheader', { name: /Salário praticado/ })).toHaveCount(0);
});

test('2. o rh2 (com "Salário × ver") informa o salário; o RH lê "valor restrito" e não decide (P-132); o rh3 aprova; só quem vê salário vê o valor', async ({
  page,
  browser,
}, testInfo) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const rh2 = await openSession(browser, 'e2e.rh2', testInfo.project.use.baseURL);
  try {
    await rh2.page.setViewportSize({ width: 1366, height: 900 });
    await rh2.page.goto(`/cargos?busca=${encodeURIComponent(JOB)}`);
    await expect(rh2.page.getByRole('columnheader', { name: /Salário praticado/ })).toBeVisible();
    await rh2.page
      .locator('.pf-grid-table tbody tr', { hasText: JOB })
      .getByRole('link', { name: /Visualizar/ })
      .click();
    await rh2.page.getByRole('link', { name: 'Alterar' }).click();
    await rh2.page.getByLabel('Salário praticado (opcional)').fill('4.500,00');
    await expect(
      rh2.page.getByText('Quem aprova: outra pessoa do RH com permissão "Salário × ver" (P-132), porque o salário praticado muda.'),
    ).toBeVisible();
    await rh2.page.getByRole('button', { name: 'Enviar para aprovação' }).click();
    await expect(rh2.page.locator('.pf-flash')).toHaveText(SENT_SALARY);

    // O RH abre o pedido (o número vem das solicitações do rh2: o pedido não está na fila de quem não pode decidi-lo).
    const id = await rh2.page.evaluate(async (wanted) => {
      const list = await (await fetch('/api/aprovacoes/minhas?tamanho=25')).json();
      return list.itens.find((item) => JSON.stringify(item).includes(wanted) && item.situacao === 'pendente')?.id ?? null;
    }, JOB);
    expect(id, 'pedido do rh2').not.toBeNull();
    await signIn(page, 'e2e.rh4'); // 1.1-S1: RH sem "Salário × ver" (o seed dá ao RH, Q-T4)
    await page.goto(`/aprovacoes/${id}`);
    await expect(page.locator('main')).toContainText('Salário praticado');
    await expect(page.locator('main')).toContainText('valor restrito');
    await expect(page.locator('main')).not.toContainText('4.500');
    // P-132: o rh não vê salário, então não decide a mudança de salário — aviso e sem botões; o e2e.rh3 aprova.
    await expect(page.getByText('Aguarda decisão de quem pode ver salário.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Aprovar' })).toHaveCount(0);
    await expect(page.locator('main')).toContainText('RH com "Salário × ver"');
    await approveAs(browser, testInfo, 'e2e.rh3');

    await rh2.page.goto(`/cargos?busca=${encodeURIComponent(JOB)}`);
    await expect(rh2.page.locator('.pf-grid-table tbody tr', { hasText: JOB })).toContainText('R$ 4.500,00');
    await page.goto(`/cargos?busca=${encodeURIComponent(JOB)}`);
    await row(page)
      .getByRole('link', { name: /Visualizar/ })
      .click();
    await expect(page.locator('.pf-details')).toContainText('valor restrito');
    await expect(page.locator('main')).not.toContainText('4.500');
  } finally {
    await rh2.close();
  }
});

test('3. a visualização do salário pelo rh2 aparece em "Acessos a dados restritos" (LGPD), sem o valor', async ({ page }) => {
  await signIn(page, 'e2e.admin');
  await page.goto('/lgpd');
  const accesses = page.locator('section', { has: page.getByRole('heading', { name: 'Acessos a dados restritos' }) });
  await expect(accesses.locator('tbody tr', { hasText: 'Cargos e salários (lista)' }).first()).toContainText('Salário');
  await expect(accesses.locator('tbody tr', { hasText: 'Cargos e salários (lista)' }).first()).toContainText('e2e.rh2');
  await expect(accesses).not.toContainText('4.500');
});

test('4. inativar pede confirmação (Cancelar não envia); o DP só vê; o gestor não vê', async ({ page, browser }, testInfo) => {
  await signIn(page, 'e2e.rh');
  await page.goto(`/cargos?busca=${encodeURIComponent(JOB)}`);
  await row(page)
    .getByRole('link', { name: /Visualizar/ })
    .click();
  await expect(page).toHaveTitle(`Cargo: ${JOB} Pleno · PeopleFlow`);
  await page.getByRole('button', { name: 'Inativar' }).click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.locator('.pf-flash')).toHaveCount(0);

  const dp = await openSession(browser, 'e2e.dp', testInfo.project.use.baseURL);
  try {
    await dp.page.goto('/cargos');
    await expect(dp.page.locator('.pf-grid-table tbody tr', { hasText: JOB })).toBeVisible();
    await expect(dp.page.getByRole('link', { name: 'Novo cargo' })).toHaveCount(0);
    await expect(dp.page.getByRole('columnheader', { name: /Salário praticado/ })).toHaveCount(1); // 1.1-S1 (Q-T4): o DP vê salário (alcance total)
  } finally {
    await dp.close();
  }

  const gestor = await openSession(browser, 'e2e.gestor', testInfo.project.use.baseURL);
  try {
    await gestor.page.goto('/');
    await expect(gestor.page.getByRole('navigation').getByRole('link', { name: 'Cargos e salários' })).toHaveCount(0);
    await gestor.page.goto('/cargos');
    await expect(gestor.page.getByText('Você não tem permissão para ver os cargos e salários.')).toBeVisible();
  } finally {
    await gestor.close();
  }
});

test.describe('celular 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('5. lista em cartões e formulário sem rolagem horizontal', async ({ page }) => {
    await signIn(page, 'e2e.rh');
    for (const path of ['/cargos', '/cargos/novo']) {
      await page.goto(path);
      await expect(page.locator('main h1')).toBeVisible();
      await page.waitForTimeout(300);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      expect(overflow, `rolagem horizontal em ${path}`).toBe(false);
    }
  });
});
