// 1.1-D (01) — Organograma no navegador real (Edge), servidor real (PF_ENV=test, fonte FICTÍCIA da hierarquia) e banco de
// TESTE pf_test_e2e, sobre os 30 colaboradores fictícios do seed. Roteiro de QA: aberta até o corte (4); expandir e
// retrair; "tudo"; nome até o corte; função × quantidade abrindo a lista e o cadastro; quantidade 1 abre direto; o gestor
// vê sem abrir; o RH troca o corte e outro RH aprova; celular. Sem retry.
import { test, expect } from '@playwright/test';
import { openSession } from './e2e-approvals.js';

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

const tree = (page) => page.getByRole('list', { name: 'Organograma' });
const boxNamed = (page, name) => tree(page).locator('.pf-org-box', { hasText: name });

test('1. aberta até o corte (até coordenador): nome e numeração; legenda por nível; abaixo do corte, fechado', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await signIn(page, 'e2e.rh');
  await page.getByRole('navigation').getByRole('link', { name: 'Organograma' }).click();
  await expect(page).toHaveTitle('Organograma · PeopleFlow');
  await expect(page.getByText('Estrutura de demonstração:')).toBeVisible();
  await expect(page.getByText('Até o nível 4, a caixa mostra o nome.')).toBeVisible();
  const legend = page.getByRole('list', { name: 'Cor por nível' });
  await expect(legend.getByRole('listitem')).toHaveText(['Presidência', 'Diretoria', 'Gerência', 'Coordenação', 'Nível 5 ou mais']); // QA da D
  await expect(boxNamed(page, 'Pessoa Fictícia 001')).toContainText('1');
  await expect(boxNamed(page, 'Pessoa Fictícia 008')).toContainText('1.1.1.1');
  await expect(boxNamed(page, 'Pessoa Fictícia 008')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Expandir Pessoa Fictícia 008' })).toHaveAttribute('aria-expanded', 'false');
  await expect(tree(page).locator('.pf-org-box', { hasText: '× 2' }).first()).toBeHidden(); // abaixo do corte: fechado
  // 1.1-C1: abre em "Posição ocupada" (sem vagas); "Quadro aprovado" mostra as vagas, com o aviso de fictício (Q-T6).
  const vacant = tree(page).locator('.pf-org-box--vacant', { hasText: 'Gerente (fictício)' });
  await expect(page.getByLabel('Posição ocupada')).toBeChecked();
  await expect(vacant).toHaveCount(0);
  await page.getByLabel('Quadro aprovado').check();
  await expect(page).toHaveURL(/quadro=aprovado/);
  await expect(page.getByText('Quadro aprovado fictício:')).toBeVisible();
  await expect(vacant).toContainText('Vaga');
  await page.reload();
  await expect(page.getByLabel('Quadro aprovado')).toBeChecked(); // o filtro fica no endereço
});

test('2. expandir a coordenação: função × 2 (com a etiqueta PJ) abre a lista; um nome abre o cadastro', async ({ page }) => {
  await signIn(page, 'e2e.rh');
  await page.goto('/organograma');
  const toggle = page.getByRole('button', { name: 'Expandir Pessoa Fictícia 008' });
  await toggle.click();
  await expect(page.getByRole('button', { name: 'Retrair Pessoa Fictícia 008' })).toHaveAttribute('aria-expanded', 'true');
  const pj = tree(page).locator('button.pf-org-box', { hasText: 'PJ' }).first();
  await expect(pj).toContainText('× 2');
  await expect(pj).not.toContainText('Pessoa Fictícia'); // abaixo do corte: sem nome na caixa
  await pj.click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByRole('link')).toHaveText(['Pessoa Fictícia 013', 'Pessoa Fictícia 023']);
  await dialog.getByRole('link', { name: 'Pessoa Fictícia 013' }).click();
  await expect(page.locator('h1')).toHaveText('Colaborador Pessoa Fictícia 013');
});

test('3. "Expandir tudo" abre até o fim (quem tem subordinados abaixo do corte); "Retrair tudo" deixa só a presidência', async ({
  page,
}) => {
  await signIn(page, 'e2e.rh');
  await page.goto('/organograma');
  await page.getByRole('button', { name: 'Expandir tudo' }).click();
  await expect(tree(page).locator('.pf-org-children[hidden]')).toHaveCount(0);
  const single = tree(page).locator('a.pf-org-box', { hasText: '× 1' }).first();
  await expect(single).toHaveAttribute('href', /^\/colaboradores\//); // quantidade 1: abre direto
  await page.getByRole('button', { name: 'Retrair tudo' }).click();
  await expect(boxNamed(page, 'Pessoa Fictícia 001')).toBeVisible();
  await expect(boxNamed(page, 'Pessoa Fictícia 002')).toBeHidden();
});

test('4. o gestor vê a árvore (nomes até o corte), mas nenhuma caixa abre o cadastro; sem o nível de corte', async ({ page }) => {
  await signIn(page, 'e2e.gestor');
  await page.getByRole('navigation').getByRole('link', { name: 'Organograma' }).click();
  await expect(boxNamed(page, 'Pessoa Fictícia 001')).toBeVisible();
  await page.getByRole('button', { name: 'Expandir tudo' }).click();
  await expect(tree(page).locator('a.pf-org-box, button.pf-org-box')).toHaveCount(0);
  await expect(page.getByLabel('Nível de corte da liderança')).toHaveCount(0);
});

test('5. o RH pede o corte 3 (aguardando aprovação); outro RH aprova; a coordenação passa a mostrar só a função', async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, 'e2e.rh');
  await page.goto('/organograma');
  await page.getByLabel('Nível de corte da liderança').fill('3');
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.locator('.pf-flash')).toHaveText(
    'Enviado para aprovação (outra pessoa do RH aprova). O nível de corte só muda depois de aprovado.',
  );
  const note = page.locator('.pf-note', { hasText: 'Aguardando aprovação do nível de corte 3' });
  await expect(note).toContainText(/Aguardando aprovação do nível de corte 3 \(pedido de \d{2}\/\d{2} por e2e\.rh\)/); // QA da D
  await expect(page.getByLabel('Nível de corte da liderança')).toHaveCount(0);

  const other = await openSession(browser, 'e2e.rh2', testInfo.project.use.baseURL);
  try {
    const [id] = await other.pendingIds();
    await other.decide(id);
  } finally {
    await other.close();
  }

  await page.reload();
  await expect(page.getByText('Até o nível 3, a caixa mostra o nome.')).toBeVisible();
  await page.getByRole('button', { name: 'Expandir tudo' }).click();
  await expect(boxNamed(page, 'Pessoa Fictícia 004')).toContainText('1.1.1');
  await expect(tree(page).locator('.pf-org-box', { hasText: 'Pessoa Fictícia 008' })).toHaveCount(0); // abaixo do corte, sem nome
});

test.describe('celular 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('6. árvore em lista recuada, sem rolagem horizontal; +/− com 44 px', async ({ page }) => {
    await signIn(page, 'e2e.rh');
    await page.goto('/organograma');
    await page.getByRole('button', { name: 'Expandir tudo' }).click();
    const toggle = tree(page).locator('.pf-org-toggle').first();
    const size = await toggle.boundingBox();
    expect([Math.round(size.width), Math.round(size.height)]).toEqual([44, 44]);
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow, 'rolagem horizontal da página').toBe(false);
  });
});
