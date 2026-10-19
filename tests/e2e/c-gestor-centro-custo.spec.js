// 1.1-C (42) — Gestor por centro de custo no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE pf_test_e2e.
// Roteiro de QA: a lista mostra os centros de custo ativos da cópia (simulador FICTÍCIO da entrega A) com "sem gestor"; o RH
// define, troca e retira o gestor do 01.002.001.001 e OUTRO RH aprova (P-127, P-94); histórico; retirar pede confirmação; o
// DP só vê; o gestor não vê; celular. A aprovação de gestão chegando ao gestor está no b1 (sobre a cópia). Sem retry.
import { test, expect } from '@playwright/test';
import { openSession } from './e2e-approvals.js';

const COST_CENTER = '01.002.001.001'; // ativo no simulador; nenhum outro teste mexe nele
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

/** O outro RH aprova o pedido pendente deste centro de custo. */
async function approveAsOtherRh(browser, testInfo) {
  const other = await openSession(browser, 'e2e.rh2', testInfo.project.use.baseURL);
  try {
    const id = await other.page.evaluate(async (wanted) => {
      const list = await (await fetch('/api/aprovacoes/decidir?tamanho=25')).json();
      return list.itens.find((item) => JSON.stringify(item).includes(wanted))?.id ?? null;
    }, COST_CENTER);
    expect(id, 'pedido na fila do segundo RH').not.toBeNull();
    await other.decide(id);
  } finally {
    await other.close();
  }
}

/** Escolhe o gestor (a lista de usuários chega depois da tela) e envia. */
async function sendManager(page, login) {
  const select = page.getByLabel('Gestor', { exact: true });
  await expect(select.locator('option', { hasText: login })).toBeAttached();
  await select.selectOption({ label: login });
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.locator('.pf-flash')).toHaveText(
    'Enviado para aprovação (outra pessoa do RH aprova). O gestor só muda depois de aprovado.',
  );
}

const details = (page) => page.locator('.pf-details');

test('1. lista: centros de custo ativos da cópia, com "sem gestor"; abrir a linha leva à tela do centro de custo', async ({
  page,
  browser,
}, testInfo) => {
  // Garante a cópia (conciliação do ADMIN no simulador fictício).
  const admin = await openSession(browser, 'e2e.admin', testInfo.project.use.baseURL);
  await admin.page.evaluate(() =>
    fetch('/api/centros-de-custo/sincronizacoes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"tipo":"completa"}',
    }),
  );
  await admin.close();

  await page.setViewportSize({ width: 1366, height: 900 });
  await signIn(page, 'e2e.rh');
  await page.getByRole('navigation').getByRole('link', { name: 'Gestores de centro de custo' }).click();
  await expect(page).toHaveTitle('Gestores de centro de custo · PeopleFlow');
  await page.getByRole('searchbox').fill(COST_CENTER);
  await page.getByRole('searchbox').press('Enter');
  const row = page.locator('.pf-grid-table tbody tr', { hasText: COST_CENTER });
  await expect(row).toContainText('sem gestor');
  await expect(row).toContainText('Sem gestor');
  await expect(row).toContainText('Filial Fictícia Norte · Sede Fictícia · Administração (fictícia)');
  await row.getByRole('link', { name: /Abrir/ }).click();
  await expect(page).toHaveURL(new RegExp(`/gestores-centro-custo/${COST_CENTER.replaceAll('.', '\\.')}$`));
  await expect(page).toHaveTitle(`Gestor do centro de custo: ${COST_CENTER} · PeopleFlow`);
  await expect(page.getByRole('heading', { name: `Centro de custo ${COST_CENTER}`, level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Definir o gestor' })).toBeVisible();
  // A trilha é append-only: execuções anteriores deixam histórico neste centro de custo (o banco de teste não a apaga).
  await expect(page.getByRole('heading', { name: 'Histórico de alterações' })).toBeVisible();
});

test('2. RH define o gestor; outro RH aprova; a tela mostra o gestor e o histórico (quem pediu, quem aprovou)', async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, 'e2e.rh');
  await page.goto(`/gestores-centro-custo/${COST_CENTER}`);
  await sendManager(page, 'e2e.gestor');
  await expect(details(page)).toContainText('sem gestor'); // só muda depois de aprovado
  // QA da C: pedido pendente — quem pediu e quando, o link do pedido, sem formulário nem 'Retirar'.
  const note = page.locator('.pf-note', { hasText: 'Aguardando aprovação' });
  await expect(note).toContainText(/Aguardando aprovação \(pedido de \d{2}\/\d{2} por e2e\.rh\)\./);
  await expect(note.getByRole('link', { name: 'Ver o pedido' })).toHaveAttribute('href', /^\/aprovacoes\//);
  await expect(page.getByRole('button', { name: 'Enviar para aprovação' })).toHaveCount(0);
  await approveAsOtherRh(browser, testInfo);
  await page.reload();
  await expect(details(page)).toContainText('e2e.gestor');
  const item = page.locator('.pf-history-item').first();
  await expect(item).toContainText('Gestor definido');
  await expect(item).toContainText('por e2e.rh');
  await expect(item).toContainText('aprovada por e2e.rh2');
});

test('3. trocar: o mesmo formulário ("Trocar o gestor"); aprovado, o histórico mostra de quem para quem', async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, 'e2e.rh');
  await page.goto(`/gestores-centro-custo/${COST_CENTER}`);
  await expect(page.getByRole('heading', { name: 'Trocar o gestor' })).toBeVisible();
  // QA da C: o gestor atual não aparece na troca.
  const select = page.getByLabel('Gestor', { exact: true });
  await expect(select.locator('option', { hasText: 'e2e.diretoria' })).toBeAttached();
  await expect(select.locator('option', { hasText: 'e2e.gestor' })).toHaveCount(0);
  await sendManager(page, 'e2e.diretoria');
  await approveAsOtherRh(browser, testInfo);
  await page.reload();
  await expect(details(page)).toContainText('e2e.diretoria');
  const item = page.locator('.pf-history-item').first();
  await expect(item).toContainText('Gestor trocado');
  await expect(item.locator('.pf-history-from')).toContainText('e2e.gestor');
  await expect(item.locator('.pf-history-to')).toContainText('e2e.diretoria');
});

test('4. retirar pede confirmação (Cancelar não envia); confirmado e aprovado, volta a "sem gestor"', async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, 'e2e.rh');
  await page.goto(`/gestores-centro-custo/${COST_CENTER}`);
  const open = page.getByRole('button', { name: 'Retirar o gestor' });
  await open.click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByRole('heading')).toHaveText(`Retirar e2e.diretoria do centro de custo ${COST_CENTER}?`);
  await expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(open).toBeFocused();
  await expect(page.locator('.pf-flash')).toHaveCount(0);
  await open.click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Retirar', exact: true }).click();
  await expect(page.locator('.pf-flash')).toContainText('Enviado para aprovação');
  await approveAsOtherRh(browser, testInfo);
  await page.reload();
  await expect(details(page)).toContainText('sem gestor');
  await expect(page.locator('.pf-history-item').first()).toContainText('Gestor retirado');
  await expect(page.getByRole('button', { name: 'Retirar o gestor' })).toHaveCount(0);
});

test('5. DP vê a lista e a tela (com o histórico), sem definir nem retirar; o gestor não vê', async ({ page, browser }, testInfo) => {
  await signIn(page, 'e2e.dp');
  await page.getByRole('navigation').getByRole('link', { name: 'Gestores de centro de custo' }).click();
  await expect(page.locator('.pf-grid-table tbody tr', { hasText: COST_CENTER })).toBeVisible();
  await page.goto(`/gestores-centro-custo/${COST_CENTER}`);
  await expect(details(page)).toContainText(COST_CENTER);
  await expect(page.locator('.pf-history-item').first()).toContainText('Gestor retirado'); // o DP tem "Auditoria × ver"
  await expect(page.getByRole('button', { name: 'Enviar para aprovação' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Retirar o gestor' })).toHaveCount(0);

  const gestor = await openSession(browser, 'e2e.gestor', testInfo.project.use.baseURL);
  try {
    await gestor.page.goto('/');
    await expect(gestor.page.getByRole('navigation').getByRole('link', { name: 'Gestores de centro de custo' })).toHaveCount(0);
    await gestor.page.goto('/gestores-centro-custo');
    await expect(gestor.page.getByText('Você não tem permissão para ver os gestores de centro de custo.')).toBeVisible();
  } finally {
    await gestor.close();
  }
});

test.describe('celular 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('6. lista em cartões e tela do centro de custo sem rolagem horizontal; "Abrir" com 44 px', async ({ page }) => {
    await signIn(page, 'e2e.rh');
    await page.goto(`/gestores-centro-custo?busca=${COST_CENTER}`);
    const open = page.getByRole('link', { name: /Abrir/ }).first();
    await expect(open).toBeVisible();
    expect(Math.round((await open.boundingBox()).height)).toBeGreaterThanOrEqual(44);
    for (const path of ['/gestores-centro-custo', `/gestores-centro-custo/${COST_CENTER}`]) {
      await page.goto(path);
      await expect(page.locator('main h1')).toBeVisible();
      await page.waitForTimeout(300);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      expect(overflow, `rolagem horizontal em ${path}`).toBe(false);
    }
  });
});

test('7. QA da C: no cadastro do colaborador, o centro de custo é escolhido da lista dos ativos da cópia (com busca)', async ({ page }) => {
  await signIn(page, 'e2e.rh'); // 1.1-A1 (T-11): quem cadastra é o RH
  await page.goto('/colaboradores/novo');
  const field = page.getByLabel('Centro de custo');
  await expect(field).toHaveAttribute('list', 'pf-campo-centroCusto-opcoes');
  const options = page.locator('#pf-campo-centroCusto-opcoes option');
  await expect(options.first()).toBeAttached();
  await expect(page.locator(`#pf-campo-centroCusto-opcoes option[value="${COST_CENTER}"]`)).toHaveAttribute(
    'label',
    `${COST_CENTER} — Filial Fictícia Norte · Sede Fictícia · Administração (fictícia)`,
  );
  await expect(page.getByText('Escolha da lista: digite o código ou o nome para buscar.')).toBeVisible();
});
