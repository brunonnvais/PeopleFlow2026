// 1.1-A (03; 7.1; R-05) — Centros de custo no navegador real (Edge), servidor real (PF_ENV=test, origem = simulador
// FICTÍCIO) e banco de TESTE pf_test_e2e. Roteiro de QA: conciliação completa pelo ADMIN; lista só com os ativos; o RH vê e
// exporta, sem o registro; o simulador inativa → some na próxima sincronização; item fora do contrato e origem fora do ar
// ficam no registro; celular em cartões; o gestor não vê. Sem retry.
import { test, expect } from '@playwright/test';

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

async function syncNow(page, button) {
  await page.goto('/centros-de-custo/sincronizacoes');
  await page.getByRole('button', { name: button }).click();
  await expect(page.locator('.pf-flash')).toContainText('Sincronização');
  return page.locator('.pf-flash');
}

test('1. ADMIN: registro das sincronizações a partir da lista; conciliação completa; a lista mostra só os 10 ativos', async ({ page }) => {
  await signIn(page, 'e2e.admin');
  await page.getByRole('navigation').getByRole('link', { name: 'Centros de custo' }).click();
  await expect(page.getByRole('heading', { name: 'Centros de custo', level: 1 })).toBeVisible();
  await expect(page.getByText('Cópia somente leitura do cadastro de centros de custo do ERP')).toBeVisible();
  await page.getByRole('link', { name: 'Ver o registro das sincronizações' }).click();
  await expect(page).toHaveURL(/\/centros-de-custo\/sincronizacoes$/);
  const flash = await syncNow(page, 'Conciliação completa');
  await expect(flash).toContainText('concluída');
  await expect(page.locator('section.pf-grid tbody tr').first()).toContainText('Completa');
  await expect(page.locator('section.pf-grid tbody tr').first()).toContainText('Manual — e2e.admin');
  // QA da A (ajuste 2): Início em dd/mm/aaaa hh:mm:ss, sem milissegundos.
  await expect(page.locator('section.pf-grid tbody tr').first().locator('td').first()).toHaveText(
    /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/,
  );
  await page.getByRole('link', { name: 'Voltar aos centros de custo' }).click();
  await expect(page.locator('section.pf-grid tbody tr')).toHaveCount(10); // 12 no simulador, 2 inativos (R-05)
  await expect(page.locator('tbody')).not.toContainText('02.001.002.005'); // inativo desde o início
});

test('2. RH: vê e exporta, sem o registro das sincronizações; busca pela atividade', async ({ page }) => {
  await signIn(page, 'e2e.rh');
  await page.goto('/centros-de-custo');
  await expect(page.locator('section.pf-grid tbody tr')).toHaveCount(10);
  await expect(page.getByRole('link', { name: 'Ver o registro das sincronizações' })).toHaveCount(0);
  await expect(page.getByText(/^Dados atualizados em \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}\.$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'CSV' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Buscar centros de custo' }).fill('Tecnologia');
  await page.getByRole('searchbox', { name: 'Buscar centros de custo' }).press('Enter');
  await expect(page.locator('section.pf-grid tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('01.001.001.005');
});

test('3. simulador inativa um centro de custo → a próxima sincronização (alterados) o tira da lista; nada é excluído', async ({ page }) => {
  await signIn(page, 'e2e.admin');
  await page.goto('/ferramentas-de-teste');
  await page.getByRole('button', { name: 'Inativar um' }).click();
  const info = page.locator('#pf-simulador-titulo ~ p[role="status"]');
  await expect(info).toContainText('Último código afetado');
  const code = /Último código afetado: (\S+)\./.exec(await info.innerText())[1];
  const flash = await syncNow(page, 'Sincronizar agora (alterados)');
  await expect(flash).toContainText('1 alterados, 1 inativados');
  await page.goto('/centros-de-custo');
  await expect(page.locator('section.pf-grid tbody tr')).toHaveCount(9);
  await expect(page.locator('tbody')).not.toContainText(code);
});

test('4. item fora do contrato e origem fora do ar: ficam no registro (falhas com código e motivo); nada muda', async ({ page }) => {
  await signIn(page, 'e2e.admin');
  await page.goto('/ferramentas-de-teste');
  await page.getByRole('button', { name: 'Incluir um item fora do contrato' }).click();
  await expect(page.locator('#pf-simulador-titulo ~ p[role="status"]')).toContainText('1 fora do contrato');
  const partial = await syncNow(page, 'Conciliação completa');
  await expect(partial).toContainText('concluída com falhas');
  await expect(page.getByRole('heading', { name: 'Falhas da última sincronização' })).toBeVisible();
  await expect(page.locator('#pf-cc-falhas ~ ul')).toContainText('Empresa ausente.');

  await page.goto('/ferramentas-de-teste');
  await page.getByRole('button', { name: 'Origem fora do ar' }).click();
  await expect(page.locator('#pf-simulador-titulo ~ p[role="status"]')).toContainText('FORA DO AR');
  const failed = await syncNow(page, 'Sincronizar agora (alterados)');
  await expect(failed).toContainText('falhou');
  await expect(failed).toContainText('Origem fora do ar');
  await expect(page.locator('section.pf-grid tbody tr').first()).toContainText('Falhou');
  await page.goto('/ferramentas-de-teste');
  await page.getByRole('button', { name: 'Origem de volta' }).click();
  await expect(page.locator('#pf-simulador-titulo ~ p[role="status"]')).toContainText('no ar');
  await page.goto('/centros-de-custo');
  await expect(page.locator('section.pf-grid tbody tr')).toHaveCount(9);
});

test('4b. RH depois da falha: a data é a da última concluída, com o aviso de que a última tentativa falhou (QA da A, ajuste 1)', async ({
  page,
}) => {
  await signIn(page, 'e2e.rh');
  await page.goto('/centros-de-custo');
  await expect(page.getByText('(a última tentativa falhou; o TI já foi avisado no registro)', { exact: false })).toBeVisible();
  await expect(page.getByText(/^Dados atualizados em /)).toBeVisible();
});

test.describe('celular 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('5. lista em cartões, sem rolagem horizontal; o registro também', async ({ page }) => {
    await signIn(page, 'e2e.admin');
    for (const path of ['/centros-de-custo', '/centros-de-custo/sincronizacoes']) {
      await page.goto(path);
      await expect(page.locator('section.pf-grid')).toBeVisible();
      await expect(page.locator('section.pf-grid tbody tr, section.pf-grid .pf-card, section.pf-grid li').first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      expect(overflow, `rolagem horizontal em ${path}`).toBe(false);
    }

    // O registro vem do mais recente para o mais antigo: o seletor do celular mostra a ordem do servidor (Início, Decrescente).
    await expect(page.getByLabel('Direção')).toHaveValue('desc');
    await expect(page.getByLabel('Ordenar por')).toHaveValue('inicio');
  });
});

test('6. gestor: sem o item de menu; a tela e a API negam (403)', async ({ page }) => {
  await signIn(page, 'e2e.gestor');
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Centros de custo' })).toHaveCount(0);
  await page.goto('/centros-de-custo');
  await expect(page.getByText('Você não tem permissão para esta ação.')).toBeVisible();
});
