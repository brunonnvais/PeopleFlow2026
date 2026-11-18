// F37 — "Histórico de alterações" no detalhe do colaborador, no navegador real (Edge), servidor real (PF_ENV=test) e banco
// de TESTE pf_test_e2e. Só colaboradores criados pelo teste (matrícula E2E-..., apagados pelo setup). Sem retry.
// P-40: ADMIN e DP veem o histórico; o RH também desde 19/10 (T-15, P-111). 1.1-A1 (T-11): o RH altera e o DP aprova.
import { test, expect } from '@playwright/test';
import { deleteE2ECollaborators } from './e2e-cleanup.js';
import { payrollApiFields } from '../helpers/collaborator-fixtures.js';
import { openSession, trackRequests } from './e2e-approvals.js';

const errors = new WeakMap();
/** 1.1-A1 (T-11): o DP (outra sessão) aprova os pedidos gerados pelo RH. */
let dp;
test.beforeAll(async ({ browser }, testInfo) => {
  dp = await openSession(browser, 'e2e.dp', testInfo.project.use.baseURL);
});

// Os colaboradores criados aqui (E2E-...) saem no fim: a lista do F38 conta só os 30 do seed, em qualquer ordem de execução.
test.afterAll(async () => {
  await dp?.close();
  await deleteE2ECollaborators();
});

test.beforeEach(async ({ page }) => {
  trackRequests(page.context()); // cada teste aprova só os pedidos que ele criou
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

let sequence = 0;
const newRegistration = () => `E2E-H-${Date.now().toString(36)}-${(sequence += 1)}`;

async function signIn(page, login = 'e2e.rh') {
  await page.goto('/login');
  await page.getByLabel('E-mail', { exact: true }).fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

/** Chamada à API de DENTRO da página (o cookie __Host- Secure só vai pelo navegador em http://127.0.0.1). */
const api = (page, method, path, body) =>
  page.evaluate(
    async ({ method: verb, path: url, body: payload }) => {
      const response = await fetch(url, { method: verb, headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      return { status: response.status, body: await response.json() };
    },
    { method, path, body },
  );

async function createCollaborator(page) {
  const registration = newRegistration();
  const { status, body } = await api(page, 'POST', '/api/colaboradores', {
    ...payrollApiFields(70_000 + sequence, { nome: `Pessoa ${registration}` }), // CPF fictício próprio deste arquivo
    matricula: registration,
    admissao: '2025-04-01',
    funcao: 'Conferente',
    vinculo: 'CLT',
    unidade: 'Unidade Teste',
    situacao: 'ativo',
  });
  expect(status).toBe(202);
  const { registro } = await dp.decide(body.aprovacao);
  return { ...(await api(page, 'GET', `/api/colaboradores/${registro}`)).body, registration };
}

/** Alteração pela API (vira pedido) já aprovada pelo DP. */
async function changeApproved(page, id, body) {
  const { status, body: sent } = await api(page, 'PUT', `/api/colaboradores/${id}`, body);
  expect(status).toBe(202);
  await dp.decide(sent.aprovacao);
}

test('RH edita pela tela e vê o item novo no topo do histórico (o DP aprova); o DP abre o mesmo detalhe e vê o histórico', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const created = await createCollaborator(page);
  await page.goto(`/colaboradores/${created.id}`);
  const history = page.locator('.pf-history');
  await expect(history.getByRole('heading', { name: 'Histórico de alterações' })).toBeVisible();
  await expect(history.locator('.pf-history-item')).toHaveCount(1);
  await expect(history.locator('.pf-history-item').first()).toContainText('Cadastro');
  await expect(history.locator('.pf-history-item').first()).toContainText('Valores iniciais:');

  await page.getByRole('link', { name: 'Editar' }).click();
  await page.getByLabel('Situação').selectOption('afastado');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.locator('.pf-flash')).toBeVisible();
  await expect(page.locator('.pf-history-item')).toHaveCount(1); // pedido: o histórico só muda depois de aprovado
  await dp.approveOwn();
  await page.reload();
  const top = page.locator('.pf-history-item').first();
  await expect(top).toContainText('Alteração');
  await expect(top).toContainText('por e2e.rh · aprovada por e2e.dp'); // quem gerou (RH) e quem aprovou (DP, T-11)
  await expect(top).not.toContainText('Aplicada direto');
  await expect(top.locator('dt')).toHaveText(['Situação']); // só o que mudou
  await expect(top.locator('dd')).toHaveText('de Ativo → para Afastado');
  await expect(top.locator('time')).toHaveText(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
  await expect(page.locator('main')).not.toContainText(/#duplicada/i);

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, 'e2e.dp');
  await page.goto(`/colaboradores/${created.id}`);
  await expect(page.locator('.pf-details')).toContainText('Afastado');
  // O DP consulta o histórico (P-40), mas não edita o cadastro (T-11): sem "Editar".
  await expect(page.locator('.pf-history .pf-history-item').first()).toContainText('aprovada por e2e.dp');
  await expect(page.getByRole('link', { name: 'Editar' })).toHaveCount(0);
});

test('"Carregar mais": 20 por vez, o botão some na última página e o foco vai para o primeiro item novo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const created = await createCollaborator(page);
  for (let version = 1; version <= 21; version += 1) {
    // 1.1-ajustes-rh: na edição a função vem do cadastro — alterna entre duas funções dos colaboradores fictícios
    await changeApproved(page, created.id, { funcao: version % 2 ? 'Porteiro' : 'Motorista', versao: version });
  }

  await page.goto(`/colaboradores/${created.id}`);
  const items = page.locator('.pf-history-item');
  await expect(items).toHaveCount(20);
  await expect(items.first().locator('dd')).toHaveText('de Motorista → para Porteiro');
  const more = page.getByRole('button', { name: 'Carregar mais' });
  await expect(more).toBeVisible();
  expect((await more.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await more.click();
  await expect(items).toHaveCount(22);
  await expect(more).toBeHidden();
  await expect(items.nth(20)).toBeFocused();
  await expect(items.last()).toContainText('Cadastro');
});

test('salvar sem mudar nada: "Nenhuma alteração para salvar." e nenhum item novo no histórico', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const created = await createCollaborator(page);
  await page.goto(`/colaboradores/${created.id}/editar`);
  // 1.1-ajustes-rh: na edição a função vem da lista; escolher o mesmo valor não muda nada (espaços extras: teste de unidade F39-TC-020)
  await page.getByLabel('Função').selectOption('Conferente');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.locator('.pf-flash')).toHaveText('Nenhuma alteração para salvar.');
  await expect(page.locator('.pf-history-item')).toHaveCount(1);
  await expect(page.locator('.pf-history-item').first()).toContainText('Cadastro');
});

test.describe('celular 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('histórico em uma coluna, de → para empilhado, sem rolagem horizontal', async ({ page }) => {
    await signIn(page);
    const created = await createCollaborator(page);
    await changeApproved(page, created.id, { unidade: 'Unidade Nova', versao: 1 });
    await page.goto(`/colaboradores/${created.id}`);
    const change = page.locator('.pf-history-item').first().locator('.pf-history-change');
    await expect(change).toBeVisible();
    const layout = await page.evaluate(() => {
      const from = document.querySelector('.pf-history-from').getBoundingClientRect();
      const to = document.querySelector('.pf-history-to').getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        stacked: to.top >= from.bottom - 1 && Math.round(to.left) === Math.round(from.left),
      };
    });
    expect(layout).toEqual({ overflow: false, stacked: true });
    await expect(change).toContainText('de Unidade Teste');
    await expect(change).toContainText('para Unidade Nova');
  });
});
