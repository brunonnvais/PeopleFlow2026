// 1.1-C4 parte 4 — Matriz de aprovadores no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE pf_test_e2e.
// Roteiro, no celular (360 px, P2): o RH vê o padrão do sistema de cada processo, cria a linha do Desligamento para todos os
// centros de custo (Gestor → RH → DP), outra pessoa do RH aprova, a lista mostra "Matriz"; volta ao padrão. O ADMIN usa
// "Escalonar agora" nas Ferramentas de teste. Linhas da matriz e pedidos apagados no fim. Sem retry.
import { test, expect } from '@playwright/test';
import { deleteE2ECollaborators } from './e2e-cleanup.js';
import { openSession, trackRequests } from './e2e-approvals.js';

const errors = new WeakMap();

test.afterAll(async () => {
  await deleteE2ECollaborators();
});

test.beforeEach(async ({ page }) => {
  trackRequests(page.context()); // cada teste aprova só os pedidos que ele criou
  errors.set(page, []);
  page.on('console', (message) => {
    const where = `${message.text()} ${message.location().url}`;
    // o teste provoca um 400 (aprovador repetido): o navegador o registra no console
    if (message.type() === 'error' && !['/api/usuarios/me', 'status of 400'].some((fragment) => where.includes(fragment))) {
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
  await page.getByLabel('E-mail', { exact: true }).fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

const noSideScroll = async (page) => {
  const [scroll, width] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(scroll).toBeLessThanOrEqual(width);
};

test('celular (360 px): o RH define a sequência do desligamento, outro RH aprova, a lista mostra "Matriz"; volta ao padrão', async ({
  page,
  browser,
}, testInfo) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const rh2 = await openSession(browser, 'e2e.rh2', testInfo.project.use.baseURL);
  try {
    await signIn(page, 'e2e.rh');
    await expect(page.locator('#pf-sidebar a[href="/matriz-aprovadores"]')).toHaveCount(1); // desenhado = permitido
    await page.goto('/matriz-aprovadores');
    const card = (text) => page.locator('.pf-grid tr', { hasText: text });
    await expect(card('Desligamento').first()).toContainText('Gestor do centro de custo (aprovador padrão) → RH');
    await expect(card('Desligamento').first()).toContainText('Padrão do sistema');
    await noSideScroll(page);

    await page.getByRole('link', { name: 'Nova linha' }).click();
    await page.getByLabel('Processo').selectOption({ label: 'Desligamento' });
    await expect(page.getByText('Hoje vale: Gestor do centro de custo (aprovador padrão) → RH (padrão do sistema).')).toBeVisible();
    await page.getByLabel('1º aprovador').selectOption({ label: 'Gestor do centro de custo (aprovador padrão)' });
    await page.getByLabel('2º aprovador').selectOption({ label: 'RH' });
    await page.getByLabel('3º aprovador').selectOption({ label: 'RH' }); // repetido: o servidor recusa
    await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
    await expect(page.locator('#pf-matriz-etapas-erro')).toHaveText('O mesmo aprovador não pode aparecer duas vezes.');
    await expect(page.getByLabel('3º aprovador')).toBeFocused(); // QA M6: o foco vai ao repetido
    await page.getByLabel('3º aprovador').selectOption({ label: 'DP' });
    await noSideScroll(page);
    await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
    await expect(page.locator('.pf-flash')).toHaveText(
      'Enviado para aprovação (outra pessoa do RH aprova). A matriz só muda depois de aprovada, e vale para pedidos novos.',
    );
    await rh2.approveOwn();
    await page.reload();
    await expect(card('Desligamento').first()).toContainText('Gestor do centro de custo (aprovador padrão) → RH → DP');
    await expect(card('Desligamento').first()).toContainText('Matriz');

    // detalhe e voltar ao padrão (confirmação; foco em Cancelar)
    await card('Desligamento').first().getByRole('link', { name: /Abrir/ }).click();
    await expect(page.locator('.pf-details')).toContainText('Todos os centros de custo');
    await noSideScroll(page);
    await page.getByRole('button', { name: 'Voltar ao padrão do sistema' }).click();
    await expect(page.locator('dialog[open]').getByRole('button', { name: 'Cancelar' })).toBeFocused();
    await page.locator('dialog[open]').getByRole('button', { name: 'Voltar ao padrão' }).click();
    await expect(page.locator('.pf-flash')).toContainText('Enviado para aprovação');
    await rh2.approveOwn();
    await page.reload();
    await expect(card('Desligamento').first()).toContainText('Padrão do sistema');
  } finally {
    await rh2.close();
  }
});

test('Ferramentas de teste: "Escalonar agora" (só ADMIN) informa quantas etapas subiram', async ({ page }) => {
  await signIn(page, 'e2e.admin');
  await page.goto('/ferramentas-de-teste');
  await page.getByRole('button', { name: 'Escalonar agora (prazo vencido)' }).click();
  await expect(page.getByText(/^Etapas escalonadas: \d+\.$/)).toBeVisible();
});
