// b5 — Usuários e senha no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE pf_test_e2e. Segue o
// roteiro de QA: criar pela fila (quem cria não aprova); 1º acesso pelo e-mail com troca obrigatória e sem navegar antes;
// política de senha; 90 dias com data simulada (só dev/teste); "esqueci a senha" com link de uso único e mensagem que não
// revela o e-mail; caixa de saída só para o ADMIN; vínculo ao colaborador com CPF mascarado; inativar derruba a sessão.
// E-mails e senhas FICTÍCIOS; a senha provisória é lida da caixa de saída de teste. Sem retry.
import { test, expect } from '@playwright/test';
import { openSession } from './e2e-approvals.js';
import { openFromMenu } from './e2e-menu.js';

const errors = new WeakMap();
const expected = new WeakMap();
const email = `e2e.b5.${Date.now().toString(36)}@empresa.example`;
const FIRST = 'Primeira-Senha-B5!';
const SECOND = 'Segunda-Senha-B5!';
const THIRD = 'Terceira-Senha-B5!';

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  // 401/403 esperados: sessão encerrada, troca obrigatória e as recusas que o roteiro provoca.
  expected.set(page, ['/api/usuarios/me', 'status of 401', 'status of 403', 'status of 400']);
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

async function signIn(page, login, password = process.env.PF_E2E_PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('E-mail', { exact: true }).fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

/** Texto dos e-mails da caixa de saída (ADMIN, pela tela "Ferramentas de teste"). */
async function outboxText(adminPage) {
  await adminPage.goto('/ferramentas-de-teste');
  await expect(adminPage.locator('.pf-mail').first()).toBeVisible();
  return adminPage.locator('.pf-mail-list').innerText();
}

async function newContextPage(browser, baseURL) {
  const context = await browser.newContext({ baseURL });
  return { page: await context.newPage(), close: () => context.close() };
}

test('1. criar usuário: tela do ADMIN → pedido; quem criou não aprova; a Diretoria aprova (DP tem salário: acesso sensível, P-143); e-mail na caixa de saída; CPF mascarado', async ({
  page,
  browser,
}, testInfo) => {
  const rh = await openSession(browser, 'e2e.diretoria', testInfo.project.use.baseURL); // 1.1-S1 (Q-T4; S5/P-93)
  try {
    await signIn(page, 'e2e.admin');
    await expect(page).toHaveURL(/\/$/);
    await openFromMenu(page, 'Usuários', { exact: true });
    await page.getByRole('link', { name: 'Novo usuário' }).click();
    await page.getByLabel('E-mail corporativo').fill(email);
    await page.getByLabel('Departamento Pessoal (DP)').check();
    await page.getByLabel('Buscar colaborador (nome ou matrícula)').fill('Fictícia 001');
    await page.getByRole('button', { name: 'Buscar' }).click();
    await page.getByLabel(/Pessoa Fictícia 001 · matrícula/).check();
    await expect(page.getByLabel(/Pessoa Fictícia 001 · matrícula/)).toHaveAccessibleName(/CPF \*{3}\.\d{3}\.\d{3}-\*{2}/);
    await page.getByRole('button', { name: 'Enviar para aprovação' }).click();

    // Quem criou não aprova (D51): sem botões; a Diretoria decide (o DP tem "Salário × ver": acesso sensível).
    await expect(page.locator('.pf-flash')).toContainText('Enviado para aprovação');
    await expect(page.getByText('Você gerou este pedido: outra pessoa precisa decidi-lo (D51).')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Aprovar' })).toHaveCount(0);
    await rh.decide(page.url().split('/').at(-1));

    // O e-mail de acesso chega à caixa de saída (só dev/teste) com a senha provisória; o pedido nunca a mostra.
    await page.reload();
    await expect(page.getByText(/Senha provisória/)).toHaveCount(0);
    expect(await outboxText(page)).toContain(`Para ${email}`);

    // Detalhe: vínculo ao colaborador com o CPF mascarado para o ADMIN.
    await page.goto(`/usuarios?busca=${encodeURIComponent(email)}`);
    await page.getByRole('link', { name: `Visualizar ${email}` }).click();
    await expect(page.locator('.pf-details')).toContainText('Provisória (1º acesso pendente)');
    await expect(page.locator('.pf-details')).toContainText(/Pessoa Fictícia 001 · matrícula F-0001 · .* · CPF \*{3}\.\d{3}\.\d{3}-\*{2}/);
  } finally {
    await rh.close();
  }
});

test('2. 1º acesso pelo e-mail: só a troca de senha; política recusa senha fraca; depois navega', async ({ page, browser }, testInfo) => {
  const admin = await newContextPage(browser, testInfo.project.use.baseURL);
  try {
    await signIn(admin.page, 'e2e.admin');
    await expect(admin.page).toHaveURL(/\/$/);
    const mails = await outboxText(admin.page);
    const temporary = new RegExp(`Usuário: ${email.replace(/\./g, '\\.')}\\s+Senha provisória: (\\S+)`).exec(mails)[1];

    await signIn(page, email, temporary);
    await expect(page).toHaveURL(/\/trocar-senha$/);
    await expect(page.getByRole('heading', { name: 'Troque a sua senha' })).toBeVisible();
    await expect(page.getByRole('navigation').getByRole('link')).toHaveCount(0); // menu escondido
    await page.goto('/colaboradores');
    await expect(page).toHaveURL(/\/trocar-senha$/); // não navega antes de trocar

    await page.getByLabel('Senha provisória').fill(temporary);
    await page.getByLabel('Nova senha', { exact: true }).fill('curta');
    await page.getByLabel('Repita a nova senha').fill('curta');
    await page.getByRole('button', { name: 'Trocar a senha' }).click();
    await expect(page.locator('.pf-form-summary')).toContainText('12');
    await expect(page.locator('.pf-form-summary')).toContainText(/A nova senha não atende a \d+ regras:/); // QA do b5
    // Ajuste 1 (QA do b7): link de cada item em bloco (marcador na 1ª linha), com 44 px de toque.
    const errorLink = page.locator('.pf-form-errors li a').first();
    expect(await errorLink.evaluate((link) => getComputedStyle(link).display)).toBe('block');
    expect((await errorLink.boundingBox()).height).toBeGreaterThanOrEqual(44);
    const [itemTop, linkTop] = await page
      .locator('.pf-form-errors li')
      .first()
      .evaluate((item) => [item.getBoundingClientRect().top, item.querySelector('a').getBoundingClientRect().top]);
    expect(Math.abs(itemTop - linkTop)).toBeLessThanOrEqual(2);
    // Embaixo do campo, a PRIMEIRA regra violada (ajuste 4); marcadores das regras alinhados ao texto.
    await expect(page.locator('#pf-senha-nova-erro')).toHaveText('A senha precisa ter pelo menos 12 caracteres.');
    expect(
      await page
        .locator('.pf-password-rules')
        .evaluate((list) => [getComputedStyle(list).listStylePosition, getComputedStyle(list).textAlign]),
    ).toEqual(['outside', 'left']);

    await page.getByLabel('Nova senha', { exact: true }).fill(FIRST);
    await page.getByLabel('Repita a nova senha').fill(FIRST);
    await page.getByRole('button', { name: 'Trocar a senha' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('.pf-flash')).toHaveText('Senha trocada. As outras sessões foram encerradas.');
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Aprovações' })).toBeVisible();
  } finally {
    await admin.close();
  }
});

test('3. esqueci a senha: mesma mensagem exista ou não o e-mail; link de uso único; entra com a nova', async ({
  page,
  browser,
}, testInfo) => {
  const admin = await newContextPage(browser, testInfo.project.use.baseURL);
  try {
    const ask = async (address) => {
      await page.goto('/login');
      await page.getByRole('link', { name: 'Recuperar senha' }).click();
      await page.getByLabel('E-mail corporativo').fill(address);
      await page.getByRole('button', { name: 'Enviar o link' }).click();
      await expect(page.locator('.pf-login-info')).toBeVisible();
      return page.locator('.pf-login-info').innerText();
    };
    const unknown = await ask('ninguem.b5@empresa.example');
    const known = await ask(email);
    expect(known).toBe(unknown);
    expect(known).toContain('O link vale 30 minutos e só pode ser usado uma vez.');

    await signIn(admin.page, 'e2e.admin');
    await expect(admin.page).toHaveURL(/\/$/);
    await expect
      .poll(async () => (await outboxText(admin.page)).includes('PeopleFlow: criar uma nova senha'), { timeout: 5000 })
      .toBe(true);
    const mails = await outboxText(admin.page);
    expect(mails).not.toContain('ninguem.b5@empresa.example');
    const link = /\/redefinir-senha#token=\S+/.exec(mails)[0];

    await page.goto(link);
    await page.getByLabel('Nova senha', { exact: true }).fill(SECOND);
    await page.getByLabel('Repita a nova senha').fill(SECOND);
    // 1.1-olho-senha: na redefinição, os dois campos têm o olhinho e cada um alterna sozinho.
    const eye = (id) => page.locator(`button.pf-password-toggle[aria-controls="${id}"]`);
    await eye('pf-senha-nova').click();
    await expect(page.locator('#pf-senha-nova')).toHaveAttribute('type', 'text');
    await expect(eye('pf-senha-nova')).toHaveAttribute('aria-label', 'Ocultar senha');
    await expect(page.locator('#pf-senha-confirmacao')).toHaveAttribute('type', 'password');
    await eye('pf-senha-confirmacao').click();
    await expect(page.locator('#pf-senha-confirmacao')).toHaveAttribute('type', 'text');
    await eye('pf-senha-nova').click();
    await expect(page.locator('#pf-senha-nova')).toHaveAttribute('type', 'password');
    await expect(page.locator('#pf-senha-confirmacao')).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Criar a senha' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator('.pf-login-info')).toHaveText('Senha criada. Entre com a nova senha.');

    // O mesmo link não vale de novo: a mensagem já ao abrir, sem o formulário (QA do b5).
    await page.goto(link);
    await expect(page.getByText('Este link é inválido, já foi usado ou venceu.')).toBeVisible();
    await expect(page.getByLabel('Nova senha', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Pedir um novo link' })).toBeVisible();

    await signIn(page, email, SECOND);
    await expect(page).toHaveURL(/\/$/);
  } finally {
    await admin.close();
  }
});

test('4. 90 dias com data simulada (ADMIN, só dev/teste): no meio do uso leva à troca; a senha atual não serve de nova', async ({
  page,
  browser,
}, testInfo) => {
  const admin = await newContextPage(browser, testInfo.project.use.baseURL);
  await signIn(page, email, SECOND);
  await expect(page).toHaveURL(/\/$/);
  try {
    await signIn(admin.page, 'e2e.admin');
    await expect(admin.page).toHaveURL(/\/$/);
    await admin.page.goto('/ferramentas-de-teste');
    await admin.page.getByLabel('Dias à frente (0 = data real)').fill('91');
    await admin.page.getByRole('button', { name: 'Aplicar' }).click();
    await expect(admin.page.getByText(/91 dias à frente/)).toBeVisible();

    await openFromMenu(page, 'Aprovações');
    await expect(page).toHaveURL(/\/trocar-senha$/);
    await expect(page.getByText('A sua senha passou de 90 dias')).toBeVisible();
    await page.getByLabel('Senha atual').fill(SECOND);
    await page.getByLabel('Nova senha', { exact: true }).fill(SECOND);
    await page.getByLabel('Repita a nova senha').fill(SECOND);
    await page.getByRole('button', { name: 'Trocar a senha' }).click();
    await expect(page.locator('.pf-form-summary')).toContainText('5 últimas');
    await page.getByLabel('Nova senha', { exact: true }).fill(THIRD);
    await page.getByLabel('Repita a nova senha').fill(THIRD);
    await page.getByRole('button', { name: 'Trocar a senha' }).click();
    await expect(page).toHaveURL(/\/$/);
  } finally {
    // Volta a data real (a API do relógio passa mesmo com a senha do ADMIN vencida).
    await admin.page.evaluate(() =>
      fetch('/api/dev/relogio', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dias: 0 }) }),
    );
    await admin.close();
  }
});

test('5. caixa de saída e data simulada só para o ADMIN (RH: sem menu, tela negada e API 403)', async ({ page }) => {
  await signIn(page, 'e2e.rh');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Ferramentas de teste' })).toBeHidden();
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Usuários', exact: true })).toBeHidden();
  await page.goto('/ferramentas-de-teste');
  await expect(page.getByText('Só o administrador, e só em desenvolvimento e teste.')).toBeVisible();
  expect(await page.evaluate(async () => (await fetch('/api/dev/caixa-de-saida')).status)).toBe(403);
});

test('6. inativar o usuário: vira pedido; aprovado, a sessão dele cai na próxima ação', async ({ page, browser }, testInfo) => {
  const rh = await openSession(browser, 'e2e.diretoria', testInfo.project.use.baseURL); // 1.1-S1: usuário do DP → acesso sensível
  const user = await newContextPage(browser, testInfo.project.use.baseURL);
  try {
    await signIn(user.page, email, THIRD);
    await expect(user.page).toHaveURL(/\/$/);

    await signIn(page, 'e2e.admin');
    await expect(page).toHaveURL(/\/$/);
    await page.goto(`/usuarios?busca=${encodeURIComponent(email)}`);
    await page.getByRole('link', { name: `Visualizar ${email}` }).click();
    // "Voltar aos usuários" separado de "Inativar usuário" (ajuste 4).
    const backLink = await page.getByRole('link', { name: '‹ Voltar aos usuários' }).boundingBox();
    const deactivate = await page.getByRole('button', { name: 'Inativar usuário' }).boundingBox();
    expect(deactivate.x - (backLink.x + backLink.width)).toBeGreaterThanOrEqual(12);
    // Confirmação no diálogo (QA do b5): foco em Cancelar; Esc cancela sem enviar.
    await page.getByRole('button', { name: 'Inativar usuário' }).click();
    await expect(page.locator('dialog[open]').getByRole('button', { name: 'Cancelar' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Inativar usuário' })).toBeFocused();
    await page.getByRole('button', { name: 'Inativar usuário' }).click();
    const sent = page.waitForResponse(
      (response) => response.request().method() === 'PUT' && new URL(response.url()).pathname.endsWith('/situacao'),
    );
    await page.locator('dialog[open]').getByRole('button', { name: 'Inativar' }).click();
    await expect(page.locator('.pf-flash')).toContainText('Enviado para aprovação');
    // Aprova só o pedido deste teste: no E2E completo, outras specs deixam pedidos esperando a Diretoria, e o
    // approveAll (até 25) passava dos 30 s ou nem chegava a este pedido (fix/e2e-inativar-usuario, 18/11).
    const response = await sent;
    expect(response.status()).toBe(202);
    await rh.decide((await response.json()).aprovacao);

    await openFromMenu(user.page, 'Aprovações');
    await expect(user.page).toHaveURL(/\/login$/);
    await signIn(user.page, email, THIRD);
    await expect(user.page.locator('.pf-login-alert')).toBeVisible();
    await expect(user.page).toHaveURL(/\/login$/);
  } finally {
    await rh.close();
    await user.close();
  }
});

test('7. data simulada: a leitura inicial que chega atrasada não apaga o que foi digitado nem desfaz o "Aplicar"', async ({ page }) => {
  // Instabilidade vista no CI de 16/10 (teste 4): o GET inicial respondeu depois do "Aplicar" e voltou o campo para 0.
  let releaseInitialRead;
  const initialReadHeld = new Promise((resolve) => {
    releaseInitialRead = resolve;
  });
  await page.route('**/api/dev/relogio', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch(); // o servidor responde já (data real, 0)…
    await initialReadHeld; // …mas a resposta só chega à tela depois do "Aplicar"
    return route.fulfill({ response });
  });
  await signIn(page, 'e2e.admin');
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/ferramentas-de-teste');
  try {
    await page.getByLabel('Dias à frente (0 = data real)').fill('3');
    await page.getByRole('button', { name: 'Aplicar' }).click();
    await expect(page.getByText(/3 dias à frente/)).toBeVisible();
    const initialRead = page.waitForResponse(
      (response) => response.url().endsWith('/api/dev/relogio') && response.request().method() === 'GET',
    );
    releaseInitialRead();
    await initialRead;
    await expect(page.getByLabel('Dias à frente (0 = data real)')).toHaveValue('3');
    await expect(page.getByText(/3 dias à frente/)).toBeVisible();
  } finally {
    releaseInitialRead();
    await page.getByLabel('Dias à frente (0 = data real)').fill('0');
    await page.getByRole('button', { name: 'Aplicar' }).click();
    await expect(page.getByText('Data real (nenhum avanço).')).toBeVisible();
  }
});
