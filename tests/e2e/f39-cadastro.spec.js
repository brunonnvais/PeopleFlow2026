// F39 — detalhe, cadastrar, editar e desligar no navegador real (Edge), sobre o servidor real (PF_ENV=test: portão D10
// provisório que aplica direto e políticas de TESTE) e o banco de TESTE pf_test_e2e. Os testes só criam e alteram
// colaboradores próprios (matrícula E2E-...), apagados pelo setup a cada execução. UM clique = UM clique; sem retry.
import { test, expect } from '@playwright/test';

const errors = new WeakMap();
const expected = new WeakMap();

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  expected.set(page, ['/api/usuarios/me']); // 401 ao verificar a sessão antes do login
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

let sequence = 0;
const newRegistration = () => `E2E-${Date.now().toString(36)}-${(sequence += 1)}`;

async function signIn(page, login = process.env.PF_E2E_LOGIN) {
  await page.goto('/login');
  await page.getByLabel('Usuário').fill(login);
  await page.getByLabel('Senha').fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Acessar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

/**
 * Cria um colaborador pela API com a sessão do DP, de DENTRO da página (como a tela faz): o cookie __Host- é Secure e só
 * o navegador o envia em http://127.0.0.1 (contexto seguro); o cliente HTTP do Playwright não o enviaria.
 */
async function createViaApi(page, overrides = {}) {
  const registration = newRegistration();
  const data = {
    matricula: registration,
    admissao: '2025-04-01',
    funcao: 'Conferente',
    vinculo: 'CLT',
    unidade: 'Unidade Teste',
    situacao: 'ativo',
    ...overrides,
  };
  const { status, body } = await page.evaluate(async (payload) => {
    const response = await fetch('/api/colaboradores', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return { status: response.status, body: await response.json() };
  }, data);
  expect(status).toBe(201);
  return { ...body, registration };
}

test.describe('DP mantém o cadastro', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page);
  });

  test('cadastrar pela lista: erro do servidor no campo, aviso D10 antes de salvar, detalhe e volta com o filtro', async ({ page }) => {
    expected.get(page).push('status of 400');
    await page.goto('/colaboradores?filtro.situacao=afastado');
    await expect(page.locator('.pf-grid-table')).toBeVisible();
    await page.getByRole('link', { name: 'Novo colaborador' }).click();
    await expect(page).toHaveURL(/\/colaboradores\/novo$/);
    await expect(page).toHaveTitle('Novo colaborador · PeopleFlow');
    const notice = page.locator('.pf-d10');
    await expect(notice).toContainText('A dupla checagem e aprovação (D10) ainda não está implementada');
    await expect(notice).toContainText('P-23');
    await expect(page.locator('main')).not.toContainText(/aprovad[ao]/i);

    await page.getByRole('button', { name: 'Cadastrar' }).click();
    await expect(page.getByText('Informe o campo "matrícula".')).toBeVisible();
    await expect(page.getByLabel('Matrícula')).toBeFocused();
    await expect(page.getByLabel('Matrícula')).toHaveAttribute('aria-invalid', 'true');

    const registration = newRegistration();
    await page.getByLabel('Matrícula').fill(registration);
    await expect(page.getByText('Informe o campo "matrícula".')).toBeHidden(); // some ao corrigir (B7)
    await page.getByLabel('Admissão').fill('2025-03-10');
    await page.getByLabel('Função').fill('Conferente');
    await page.getByLabel('Vínculo').fill('CLT');
    await page.getByRole('button', { name: 'Cadastrar' }).click();

    await expect(page.locator('.pf-flash')).toHaveText('Alteração gravada e registrada na auditoria.');
    await expect(page.locator('h1')).toHaveText(`Colaborador ${registration}`);
    await expect(page).toHaveTitle('Colaborador · PeopleFlow'); // a aba nunca repete o id
    await expect(page.locator('.pf-details')).toContainText('10/03/2025');
    await page.getByRole('link', { name: '‹ Voltar à lista' }).click();
    await expect(page).toHaveURL(/\/colaboradores\?filtro\.situacao=afastado$/);
  });

  test('editar: ativo → afastado; o detalhe mostra a nova situação', async ({ page }) => {
    const created = await createViaApi(page);
    await page.goto(`/colaboradores/${created.id}`);
    await page.getByRole('link', { name: 'Editar' }).click();
    await expect(page).toHaveTitle('Editar colaborador · PeopleFlow');
    await page.getByLabel('Situação').selectOption('afastado');
    await page.getByLabel('Função').fill('Operador');
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.locator('.pf-flash')).toHaveText('Alteração gravada e registrada na auditoria.');
    await expect(page.locator('.pf-details')).toContainText('Afastado');
    await expect(page.locator('.pf-details')).toContainText('Operador');
  });

  test('desligar: confirmação (Esc cancela e devolve o foco); depois só "Editar" (P-61), sem "Desligar"', async ({ page }) => {
    const created = await createViaApi(page);
    await page.goto(`/colaboradores/${created.id}`);
    const open = page.locator('.pf-detail-actions').getByRole('button', { name: 'Desligar' });
    await open.click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toContainText(`Desligar o colaborador ${created.registration}?`);
    await expect(dialog.locator('.pf-d10')).toContainText('P-23');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(open).toBeFocused();

    await open.click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Desligar' }).click();
    await expect(page.getByText('Colaborador desligado. Alteração gravada e registrada na auditoria.')).toBeVisible();
    await expect(page.locator('.pf-details')).toContainText('Desligado');
    await expect(page.locator('.pf-detail-actions').getByRole('button', { name: 'Desligar' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Editar' }).click();
    await expect(page.getByText('Desligado (a readmissão depende de decisão — P-37)')).toBeVisible();
  });

  test('duas abas editando o mesmo colaborador: a segunda recebe conflito e pode recarregar', async ({ page, context }) => {
    expected.get(page).push('status of 409');
    const created = await createViaApi(page);
    const other = await context.newPage();
    await page.goto(`/colaboradores/${created.id}/editar`);
    await other.goto(`/colaboradores/${created.id}/editar`);
    await expect(other.getByLabel('Função')).toHaveValue('Conferente');
    await page.getByLabel('Função').fill('Primeira aba');
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.locator('.pf-flash')).toBeVisible();

    // A segunda aba não tem o verificador de console (o 409 dela é o comportamento esperado).
    await other.getByLabel('Função').fill('Segunda aba');
    await other.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(other.getByText('O registro foi alterado por outra pessoa. Recarregue e tente novamente.')).toBeVisible();
    await other.getByRole('button', { name: 'Recarregar os dados' }).click();
    await expect(other.getByLabel('Função')).toHaveValue('Primeira aba');
    await other.close();
  });

  test('colaborador inexistente: "não encontrado" com volta à lista', async ({ page }) => {
    expected.get(page).push('status of 404');
    await page.goto('/colaboradores/nao-existe');
    await expect(page.getByText('Colaborador não encontrado.')).toBeVisible();
    await expect(page.getByRole('link', { name: '‹ Voltar à lista' })).toBeVisible();
  });
});

test.describe('permissões do cadastro (F39, P-51)', () => {
  test('RH vê o detalhe só para leitura: sem "Novo", "Editar" nem "Desligar"; /novo diz sem permissão', async ({ page }) => {
    await signIn(page);
    const created = await createViaApi(page);
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await signIn(page, 'e2e.rh');
    await page.goto('/colaboradores');
    await expect(page.locator('.pf-grid-table')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Novo colaborador' })).toHaveCount(0);
    await page.goto(`/colaboradores/${created.id}`);
    await expect(page.locator('h1')).toHaveText(`Colaborador ${created.registration}`);
    await expect(page.getByRole('link', { name: 'Editar' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Desligar' })).toHaveCount(0);
    await page.goto('/colaboradores/novo');
    await expect(page.getByText('Você não tem permissão para cadastrar colaboradores.')).toBeVisible();
  });

  test('GESTOR pelo endereço direto do detalhe: sem permissão (403), nada do colaborador aparece', async ({ page }) => {
    expected.get(page).push('status of 403');
    await signIn(page);
    const created = await createViaApi(page);
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await signIn(page, 'e2e.gestor');
    await page.goto(`/colaboradores/${created.id}`);
    await expect(page.getByText('Você não tem permissão para ver este colaborador.')).toBeVisible();
    await expect(page.locator('main')).not.toContainText(created.registration);
  });
});

test.describe('celular 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('formulário e detalhe sem rolagem horizontal, alvos de 44 px', async ({ page }) => {
    await signIn(page);
    await page.goto('/colaboradores/novo');
    await expect(page.getByRole('button', { name: 'Cadastrar' })).toBeVisible();
    const check = () =>
      page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        small: [...document.querySelectorAll('main button, main input, main select, main a.pf-button')].filter((node) => {
          const box = node.getBoundingClientRect();
          return box.width > 0 && box.height < 44;
        }).length,
      }));
    expect(await check()).toEqual({ overflow: false, small: 0 });
    const created = await createViaApi(page);
    await page.goto(`/colaboradores/${created.id}`);
    await expect(page.locator('.pf-details')).toBeVisible();
    expect(await check()).toEqual({ overflow: false, small: 0 });
  });
});
