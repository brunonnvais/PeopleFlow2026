// 1.1-A8 (Q-T7; U-1 a U-3) — reenviar o e-mail de acesso no navegador real (Edge), servidor real (PF_ENV=test) e banco de
// TESTE pf_test_e2e. Roteiro de QA: o ADMIN abre um usuário com o 1º acesso pendente, reenvia (confirmação; Esc cancela),
// a caixa de saída recebe o e-mail com a senha provisória nova e a antiga deixa de entrar; quem já tem senha própria não tem
// o botão; quem não é ADMIN também não. E-mails FICTÍCIOS. Sem retry.
import { test, expect } from '@playwright/test';
import { openSession } from './e2e-approvals.js';

const errors = new WeakMap();
const email = `e2e.a8.${Date.now().toString(36)}@empresa.example`;

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  page.on('console', (message) => {
    const where = `${message.text()} ${message.location().url}`;
    if (
      message.type() === 'error' &&
      !['/api/usuarios/me', 'status of 401', 'status of 400'].some((fragment) => where.includes(fragment))
    ) {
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
  await page.getByLabel('Usuário (e-mail corporativo)').fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Acessar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

const provisionalOf = (mails, kind) =>
  /Senha provisória: (\S+)/.exec(mails.find((mail) => mail.para === email && mail.tipo === kind).texto)[1];

test('1. o ADMIN reenvia o e-mail de acesso pela tela: senha provisória nova na caixa de saída; a antiga não entra', async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, 'e2e.admin');
  // Cria o usuário pela API (a criação pela tela é do b5) e a Diretoria aprova (grupo com salário: acesso sensível).
  const requestId = await page.evaluate(async (address) => {
    const groups = (await (await fetch('/api/usuarios/grupos')).json()).itens;
    const response = await fetch('/api/usuarios', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: address, grupos: [groups.find((group) => group.codigo === 'DP').id] }),
    });
    return (await response.json()).aprovacao;
  }, email);
  const director = await openSession(browser, 'e2e.diretoria', testInfo.project.use.baseURL);
  try {
    await director.decide(requestId);
  } finally {
    await director.close();
  }

  const mails = () => page.evaluate(async () => (await (await fetch('/api/dev/caixa-de-saida')).json()).itens);
  const first = provisionalOf(await mails(), 'acesso');
  await page.goto('/usuarios');
  await page.locator('#conteudo').getByRole('searchbox').first().fill(email);
  await page.locator('#conteudo').getByRole('searchbox').first().press('Enter');
  await page.getByRole('link', { name: new RegExp(`^Visualizar ${email.replace(/[.]/g, '\\.')}`) }).click();
  await expect(page.locator('.pf-details')).toContainText('Provisória (1º acesso pendente)');

  // Confirmação: foco em Cancelar; Esc cancela e nada é enviado.
  await page.getByRole('button', { name: 'Reenviar e-mail de acesso' }).click();
  await expect(page.locator('dialog[open]').getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect((await mails()).filter((mail) => mail.para === email && mail.tipo === 'reenvio-acesso')).toHaveLength(0);

  await page.getByRole('button', { name: 'Reenviar e-mail de acesso' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Reenviar' }).click();
  // QA da A7: sem SMTP (servidor do E2E), o e-mail fica na caixa de saída de teste — a tela não diz "enviado"
  await expect(page.locator('.pf-flash')).toContainText('E-mail de acesso gravado na caixa de saída de teste');
  const fresh = provisionalOf(await mails(), 'reenvio-acesso');
  expect(fresh).not.toBe(first);

  // Conferir as senhas numa sessão separada (o login troca o cookie da página).
  const other = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
  try {
    const probe = await other.newPage();
    await probe.goto('/login');
    const check = (secret) =>
      probe.evaluate(
        async ({ address, password }) =>
          (
            await fetch('/api/login', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ login: address, password }),
            })
          ).status,
        { address: email, password: secret },
      );
    expect(await check(first)).toBe(401);
    expect(await check(fresh)).toBe(204);
  } finally {
    await other.close();
  }
});

test('2. sem o botão para usuário com senha própria (quem não é ADMIN nem vê a ação: teste HTTP A8-TC-001)', async ({ page }) => {
  await signIn(page, 'e2e.admin');
  await page.goto('/usuarios');
  await page.locator('#conteudo').getByRole('searchbox').first().fill('e2e.dp');
  await page.locator('#conteudo').getByRole('searchbox').first().press('Enter');
  await page
    .getByRole('link', { name: /^Visualizar e2e\.dp/ })
    .first()
    .click();
  await expect(page.locator('.pf-details')).toContainText('Definitiva');
  await expect(page.getByRole('button', { name: 'Reenviar e-mail de acesso' })).toHaveCount(0);
});
