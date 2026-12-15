// Organograma provisório (pedido do Tadeu, 26/11) no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE
// pf_test_e2e. O ADMIN (e2e.admin) carrega o arquivo FICTÍCIO pela tela, a Diretoria (e2e.diretoria) aprova; o RH vê:
// faixa da versão, só a caixa do topo, "+", próximo/anterior/expandir/recolher, busca, ficha da área, "Ver no
// organograma", tracejado de apoio e a lista recuada abaixo de 720 px. A troca para o automático também vai à Diretoria.
// Os dados saem no fim (provisional_org_charts e a fila). Sem retry.
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { openSession } from './e2e-approvals.js';
import { deleteE2ECollaborators } from './e2e-cleanup.js';

const FIXTURE = fileURLToPath(new URL('../fixtures/organograma-provisorio-ficticio.json', import.meta.url));
const errors = new WeakMap();

test.describe.configure({ mode: 'serial' });
test.beforeAll(deleteE2ECollaborators);
test.afterAll(deleteE2ECollaborators);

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
  await page.getByLabel('E-mail', { exact: true }).fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

const stage = (page) => page.locator('.pf-prov-stage');
const box = (page, name) => stage(page).locator('.pf-prov-box', { hasText: name });
const visibleBoxes = (page) => stage(page).locator('.pf-prov-box:visible');

test('1. o ADMIN carrega o arquivo pela tela; nada muda antes da Diretoria aprovar; quem pede não decide', async ({ page }, testInfo) => {
  await signIn(page, 'e2e.admin');
  await page.goto('/organograma?aba=areas');
  const panel = page.locator('.pf-prov-admin');
  await expect(panel.getByText('Nenhuma versão carregada')).toBeVisible();
  await panel.getByLabel('Arquivo da nova versão (JSON)').setInputFiles(FIXTURE);
  await panel.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.getByText('Versão enviada para aprovação da Diretoria.')).toBeVisible();
  await expect(page.locator('.pf-prov-admin .pf-note')).toContainText(
    'Aguardando a Diretoria: Organograma provisório: nova versão (9 áreas, 5 níveis)',
  );
  await expect(page.locator('.pf-prov-banner')).toHaveCount(0); // nada carregado antes da aprovação
  await expect(page.getByText('O organograma das áreas ainda não foi carregado.')).toBeVisible();

  const board = await openSession(page.context().browser(), 'e2e.diretoria', testInfo.project.use.baseURL);
  try {
    const [id] = await board.pendingIds();
    const detail = await board.page.evaluate(async (requestId) => (await fetch(`/api/aprovacoes/${requestId}`)).json(), id);
    expect(detail.mudancas.map((change) => change.campo)).toContain('Áreas logo abaixo do topo');
    expect(JSON.stringify(detail.mudancas)).not.toContain('Pessoa'); // o pedido mostra o resumo, sem responsáveis
    await board.approveAll();
  } finally {
    await board.close();
  }
});

test('2. o RH vê o provisório: faixa da versão, só o topo, "+" abre o nível de baixo, níveis, expandir e recolher', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await signIn(page, 'e2e.rh');
  await page.goto('/organograma?aba=areas');
  await expect(page.locator('.pf-prov-banner')).toHaveText(/^Organograma provisório — montado pela Diretoria \(versão \d{2}\/\d{2}\)\.$/);
  await expect(visibleBoxes(page)).toHaveCount(1);
  await expect(page.getByText('Nível 1 de 5')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nível anterior −' })).toBeDisabled();
  await expect(page.locator('.pf-prov-admin')).toHaveCount(0); // o RH não carrega

  await page.getByRole('button', { name: 'Mostrar 3 áreas abaixo de Diretoria Geral Fictícia' }).click();
  await expect(visibleBoxes(page)).toHaveCount(4);
  await expect(page.getByText('Nível 2 de 5')).toBeVisible();
  await expect(box(page, 'Secretaria Fictícia')).toHaveClass(/pf-prov-box--apoio/); // tracejado: apoio

  await page.getByRole('button', { name: 'Próximo nível +' }).click();
  await expect(page.getByText('Nível 3 de 5')).toBeVisible();
  await expect(box(page, 'Pessoas Fictício')).toBeVisible();
  await page.getByRole('button', { name: 'Expandir tudo' }).click();
  await expect(visibleBoxes(page)).toHaveCount(9);
  await expect(page.getByRole('button', { name: 'Próximo nível +' })).toBeDisabled();
  await page.getByRole('button', { name: 'Nível anterior −' }).click();
  await expect(page.getByText('Nível 4 de 5')).toBeVisible();
  await expect(box(page, 'Sistema Fictício')).toBeHidden();
  await page.getByRole('button', { name: 'Recolher tudo' }).click();
  await expect(visibleBoxes(page)).toHaveCount(1);
  await page.screenshot({ path: 'test-results/organograma-provisorio/inicio-1366.png' });
  await page.getByRole('button', { name: 'Expandir tudo' }).click();
  await page.screenshot({ path: 'test-results/organograma-provisorio/tudo-1366.png' });
});

test('3. busca por pessoa ou área; ficha da área com responsáveis, reporta a, equipe, também aparece em, caminho', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await signIn(page, 'e2e.rh');
  await page.goto('/organograma?aba=areas');
  const search = page.getByLabel('Buscar pessoa ou área');
  await search.fill('epsilon'); // sem acento também acha
  await page
    .locator('.pf-prov-results')
    .getByRole('button', { name: /Pessoas Fictício/ })
    .click();
  await expect(box(page, 'Pessoas Fictício')).toBeVisible();
  await expect(box(page, 'Pessoas Fictício')).toHaveClass(/pf-prov-box--achada/);
  await expect(box(page, 'Pessoas Fictício')).toBeFocused();
  await search.fill('nada parecido');
  await expect(page.locator('.pf-prov-results')).toContainText('Nada encontrado');
  await search.press('Escape');

  await page.getByRole('button', { name: 'Mostrar 1 área abaixo de Pessoas Fictício' }).click();
  await box(page, 'Folha Fictícia').click();
  const sheet = page.getByRole('dialog', { name: 'Folha Fictícia' });
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('Ficha · Administrativo Fictício');
  await expect(sheet).toContainText('Pessoa Beta');
  await expect(sheet).toContainText('Responsável pela área');
  await expect(sheet.locator('.pf-prov-details')).toContainText('Nível4 de 5');
  await expect(sheet.locator('.pf-prov-section', { hasText: 'Reporta a' })).toContainText('Pessoas Fictício');
  await expect(sheet.locator('.pf-prov-section', { hasText: 'Equipe direta (1)' })).toContainText('Sistema Fictício');
  await expect(sheet.locator('.pf-prov-section', { hasText: 'Também aparece em' })).toContainText('Administrativo Fictício');
  await expect(sheet.locator('.pf-prov-section', { hasText: 'Caminho na hierarquia' }).locator('.pf-prov-chip')).toHaveCount(4);
  await page.screenshot({ path: 'test-results/organograma-provisorio/ficha-1366.png' });

  // navegar pela ficha: o chip abre a ficha da outra área; "Ver no organograma" fecha e mostra a caixa
  await sheet.locator('.pf-prov-section', { hasText: 'Equipe direta' }).getByRole('button', { name: 'Sistema Fictício' }).click();
  const child = page.getByRole('dialog', { name: 'Sistema Fictício' });
  await expect(child).toContainText('Sistema em parceria fictícia');
  await expect(child).toContainText('Nenhum responsável indicado no organograma para esta área.');
  await child.getByRole('button', { name: 'Ver no organograma' }).click();
  await expect(child).toBeHidden();
  await expect(box(page, 'Sistema Fictício')).toBeVisible();
  await expect(box(page, 'Sistema Fictício')).toBeFocused();
  await box(page, 'Sistema Fictício').click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('4. abaixo de 720 px vira lista recuada, sem rolagem horizontal da página', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, 'e2e.rh');
  await page.goto('/organograma?aba=areas');
  await page.getByRole('button', { name: 'Expandir tudo' }).click();
  await expect(visibleBoxes(page)).toHaveCount(9);
  const top = await box(page, 'Diretoria Geral Fictícia').boundingBox();
  const deep = await box(page, 'Sistema Fictício').boundingBox();
  expect(deep.x).toBeGreaterThan(top.x + 30); // recuo por nível
  expect(deep.y).toBeGreaterThan(top.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  for (const handle of await visibleBoxes(page).all()) {
    const rect = await handle.boundingBox();
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.width).toBeLessThanOrEqual(375);
  }
  await page.screenshot({ path: 'test-results/organograma-provisorio/lista-375.png', fullPage: true });
});

test('5. duas abas (Bruno, 07/12): "Gestores" mostra o automático e "Áreas — provisório" o do Tadeu; a aba fica no endereço; uma faixa por aba', async ({
  page,
}) => {
  await signIn(page, 'e2e.rh');
  await page.goto('/organograma');
  const tabs = page.getByRole('tablist', { name: 'Organograma' });
  await expect(tabs.getByRole('tab', { name: 'Gestores' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.pf-prov-banner')).toHaveCount(0); // a faixa do provisório só na aba dele
  await expect(page.locator('.pf-prov-stage')).toHaveCount(0);

  await tabs.getByRole('tab', { name: 'Áreas — provisório' }).click();
  await expect(page).toHaveURL(/\/organograma\?aba=areas$/);
  await expect(tabs.getByRole('tab', { name: 'Áreas — provisório' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.pf-prov-banner')).toHaveCount(1);
  await expect(visibleBoxes(page)).toHaveCount(1);
  await page.reload();
  await expect(tabs.getByRole('tab', { name: 'Áreas — provisório' })).toHaveAttribute('aria-selected', 'true');

  // teclado: seta para a esquerda volta à aba "Gestores"
  await tabs.getByRole('tab', { name: 'Áreas — provisório' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page).toHaveURL(/\/organograma$/);
  await expect(tabs.getByRole('tab', { name: 'Gestores' })).toBeFocused();
  await expect(page.locator('.pf-prov-banner')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Usar o organograma automático/ })).toHaveCount(0); // a troca de fonte saiu
});
