// F35 fase A — perfis de acesso no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE pf_test_e2e.
// Usuários de teste do setup global: e2e.admin, e2e.dp, e2e.rh e e2e.gestor (senha aleatória da execução). Perfis criados
// aqui são apagados pelo setup na próxima execução; todo teste que mexe num perfil OFICIAL devolve o estado ao terminar
// (os outros specs dependem dele). UM clique = UM clique; sem retry.
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';

const errors = new WeakMap();
const expected = new WeakMap();

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  expected.set(page, ['/api/usuarios/me']);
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
  await page.getByLabel('Usuário').fill(login);
  await page.getByLabel('Senha').fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Acessar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

/** Chamada à API de dentro da página (o cookie __Host- Secure só vai pelo navegador em http://127.0.0.1). */
const api = (page, method, path, body) =>
  page.evaluate(
    async ({ method: verb, path: url, body: payload }) => {
      const response = await fetch(url, {
        method: verb,
        headers: payload === undefined ? {} : { 'content-type': 'application/json' },
        body: payload === undefined ? undefined : JSON.stringify(payload),
      });
      return { status: response.status, body: await response.json().catch(() => ({})) };
    },
    { method, path, body },
  );

async function profileByCode(page, code) {
  const { body } = await api(page, 'GET', `/api/perfis?busca=${code}`);
  const item = body.itens.find((row) => row.codigo === code);
  return (await api(page, 'GET', `/api/perfis/${item.id}`)).body;
}

const granted = (detail) =>
  detail.matriz.flatMap((entry) => entry.acoes.filter((a) => a.concedida).map((a) => ({ modulo: entry.modulo, acao: a.acao })));

test.describe('ADMIN administra perfis', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page, 'e2e.admin');
  });

  test('menu, lista e novo perfil: todos os erros de uma vez; depois o perfil criado com a matriz vazia e o histórico', async ({
    page,
  }) => {
    expected.get(page).push('status of 400');
    await page.getByRole('link', { name: 'Perfis de acesso' }).click();
    await expect(page).toHaveTitle('Perfis de acesso · PeopleFlow');
    await expect(page.locator('.pf-grid-table tbody tr')).toHaveCount(5);
    await page.getByRole('link', { name: 'Novo perfil' }).click();
    await page.getByRole('button', { name: 'Criar perfil' }).click();
    const summary = page.locator('.pf-form-errors');
    await expect(summary.getByRole('link')).toHaveText(['Informe o código do perfil.', 'Informe o nome do perfil.']);
    await expect(page.getByLabel('Código')).toBeFocused();
    await page.getByLabel('Código').fill(`E2E_${Date.now().toString(36).toUpperCase()}`);
    await page.getByLabel('Nome').fill('  departamento   PESSOAL ');
    await page.getByRole('button', { name: 'Criar perfil' }).click();
    await expect(summary.getByRole('link')).toHaveText(['Já existe um perfil com este nome.']); // sem diferenciar maiúsculas
    await page.getByLabel('Nome').fill(`Perfil de teste ${Date.now()}`);
    await page.getByRole('button', { name: 'Criar perfil' }).click();
    await expect(page.locator('.pf-flash')).toHaveText('Alteração gravada e registrada na auditoria.');
    await expect(page.locator('.pf-details')).toContainText('Criado na aplicação');
    await expect(page.locator('.pf-matrix input[type="checkbox"]')).toHaveCount(16);
    await expect(page.locator('.pf-matrix input:checked')).toHaveCount(0);
    await expect(page.locator('.pf-history-item').first()).toContainText('Cadastro');

    // Permissão sensível: aviso junto da caixa só enquanto marcada (P-48; não cria regra).
    const sensitive = page.getByLabel('Valores sensíveis da auditoria — ver');
    const warning = page.getByText('Permissão sensível: quem pode ver valores sensíveis ainda não foi definido (P-48).');
    await expect(warning).toBeHidden();
    await sensitive.check();
    await expect(warning).toBeVisible();
    await expect(sensitive).toHaveAttribute('aria-describedby', /-aviso$/);
    await sensitive.uncheck();
    await expect(warning).toBeHidden();
  });

  test('sucesso → recusa: some o verde antigo e fica UMA só região de erro', async ({ page }) => {
    const original = await profileByCode(page, 'ADMIN');
    try {
      await page.goto(`/perfis/${original.id}`);
      await page.getByLabel('Parametrização — ver').check();
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await expect(page.locator('.pf-flash')).toHaveText('Alteração gravada e registrada na auditoria.');

      expected.get(page).push('status of 400');
      await page.getByLabel('Perfis de acesso — editar').uncheck();
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await expect(page.getByText('Pelo menos um perfil ativo precisa administrar perfis.')).toBeVisible();
      await expect(page.locator('.pf-flash')).toHaveCount(0);
      await expect(page.locator('main').getByRole('alert')).toHaveCount(1);
      await expect(page.locator('main').getByText('Pelo menos um perfil ativo precisa administrar perfis.')).toHaveCount(1);
    } finally {
      const current = await profileByCode(page, 'ADMIN');
      await api(page, 'PUT', `/api/perfis/${current.id}/permissoes`, { permissoes: granted(original), versao: current.versao });
    }
  });

  test('o menu acompanha a matriz do próprio perfil sem recarregar a página', async ({ page }) => {
    const original = await profileByCode(page, 'ADMIN');
    const menuItem = page.getByRole('link', { name: 'Colaboradores', exact: true });
    try {
      await page.goto(`/perfis/${original.id}`);
      await expect(menuItem).toBeVisible();
      await page.getByLabel('Cadastro de colaboradores — ver').uncheck();
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await expect(page.locator('.pf-flash')).toBeVisible();
      await expect(menuItem).toHaveCount(0);
      await page.getByLabel('Cadastro de colaboradores — ver').check();
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await expect(menuItem).toBeVisible();
    } finally {
      const current = await profileByCode(page, 'ADMIN');
      await api(page, 'PUT', `/api/perfis/${current.id}/permissoes`, { permissoes: granted(original), versao: current.versao });
    }
  });

  test('CSV da lista de perfis (F-07): baixa com BOM e ";"; sem "exportar" o botão some e a API dá 403', async ({ page }) => {
    const original = await profileByCode(page, 'ADMIN');
    try {
      await page.goto('/perfis?busca=pessoal');
      await expect(page.locator('.pf-grid-table tbody tr')).toHaveCount(1);
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).click()]);
      expect(download.suggestedFilename()).toMatch(/^peopleflow-perfis-\d{4}-\d{2}-\d{2}\.csv$/);
      const bytes = await readFile(await download.path());
      expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
      expect(bytes.subarray(3).toString('utf8')).toBe(
        'Código;Nome;Situação;Tipo\r\nDP;Departamento Pessoal;Ativo;Oficial (da especificação)\r\n',
      );

      const withoutExport = granted(original).filter((item) => !(item.modulo === 'access-profiles' && item.acao === 'export'));
      expect(
        (await api(page, 'PUT', `/api/perfis/${original.id}/permissoes`, { permissoes: withoutExport, versao: original.versao })).status,
      ).toBe(200);
      await page.goto('/perfis');
      await expect(page.locator('.pf-grid-table tbody tr').first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'CSV' })).toHaveCount(0);
      expected.get(page).push('status of 403');
      expect((await api(page, 'GET', '/api/perfis/exportar.csv')).status).toBe(403);
    } finally {
      const current = await profileByCode(page, 'ADMIN');
      await api(page, 'PUT', `/api/perfis/${current.id}/permissoes`, { permissoes: granted(original), versao: current.versao });
    }
  });

  test('efeito imediato: tirar "exportar" do DP → o CSV do e2e.dp dá 403 sem novo login; devolver → 200', async ({ page, browser }) => {
    const dpContext = await browser.newContext();
    const dpPage = await dpContext.newPage();
    await signIn(dpPage, 'e2e.dp');
    const csvStatus = () => dpPage.evaluate(async () => (await fetch('/api/colaboradores/exportar.csv')).status);
    const original = await profileByCode(page, 'DP');
    try {
      expect(await csvStatus()).toBe(200);
      await page.goto(`/perfis/${original.id}`);
      await page.getByLabel('Cadastro de colaboradores — exportar').uncheck();
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await expect(page.locator('.pf-flash')).toHaveText('Alteração gravada e registrada na auditoria.');
      expect(await csvStatus()).toBe(403); // a mesma sessão do DP, sem novo login

      await page.getByLabel('Cadastro de colaboradores — exportar').check();
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await expect(page.locator('.pf-history-item').first()).toContainText('Permissão concedida');
      expect(await csvStatus()).toBe(200);
      await expect(page.locator('.pf-history-item').first()).toContainText('Cadastro de colaboradores · exportar');
    } finally {
      const current = await profileByCode(page, 'DP');
      await api(page, 'PUT', `/api/perfis/${current.id}/permissoes`, { permissoes: granted(original), versao: current.versao });
      await dpContext.close();
    }
  });

  test('salvar sem mudança: "Nenhuma alteração para salvar."; nunca sem administrador: o ADMIN não tira de si "editar"', async ({
    page,
  }) => {
    const adminProfile = await profileByCode(page, 'ADMIN');
    await page.goto(`/perfis/${adminProfile.id}`);
    await expect(page.getByText('O perfil Administrador oficial não pode ser inativado (decisão provisória P-63).')).toBeVisible();
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.locator('.pf-flash')).toHaveText('Nenhuma alteração para salvar.');

    expected.get(page).push('status of 400');
    await page.getByLabel('Perfis de acesso — editar').uncheck();
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.getByText('Pelo menos um perfil ativo precisa administrar perfis.')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Perfis de acesso — editar')).toBeChecked(); // nada foi gravado
  });

  test('duas abas: a segunda recebe conflito e pode recarregar', async ({ page, context }) => {
    expected.get(page).push('status of 409');
    const created = await api(page, 'POST', '/api/perfis', {
      codigo: `E2E_C${Date.now().toString(36).toUpperCase()}`,
      nome: `Conflito ${Date.now()}`,
    });
    expect(created.status).toBe(201);
    const other = await context.newPage();
    await page.goto(`/perfis/${created.body.id}`);
    await other.goto(`/perfis/${created.body.id}`);
    await page.getByLabel('Auditoria — ver', { exact: true }).check();
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.locator('.pf-flash')).toBeVisible();
    await other.getByLabel('Parametrização — ver').check();
    await other.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(other.getByText('O registro foi alterado por outra pessoa. Recarregue e tente novamente.')).toBeVisible();
    await other.getByRole('button', { name: 'Recarregar os dados' }).click();
    await expect(other.getByLabel('Auditoria — ver', { exact: true })).toBeChecked();
    await other.close();
  });

  test('inativar um perfil criado: confirmação (Esc cancela e devolve o foco) e situação "Inativo"', async ({ page }) => {
    const created = await api(page, 'POST', '/api/perfis', {
      codigo: `E2E_I${Date.now().toString(36).toUpperCase()}`,
      nome: `Inativar ${Date.now()}`,
    });
    await page.goto(`/perfis/${created.body.id}`);
    const open = page.getByRole('button', { name: 'Inativar perfil' });
    await open.click();
    await expect(page.locator('dialog[open]')).toContainText('Quem usa este perfil perde, na próxima ação, as permissões que vêm só dele.');
    await expect(page.locator('dialog[open]')).toContainText('Pelo menos um perfil ativo precisa administrar perfis.');
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();
    await open.click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Inativar' }).click();
    await expect(page.locator('.pf-details')).toContainText('Inativo');
    await expect(page.getByRole('button', { name: 'Ativar perfil' })).toBeVisible();
    await expect(page.locator('.pf-history-item').first()).toContainText('Inativação');
  });
});

test.describe('quem não administra perfis', () => {
  for (const login of ['e2e.rh', 'e2e.dp', 'e2e.gestor']) {
    test(`${login}: sem o item de menu; /perfis mostra "sem permissão"; API 403`, async ({ page }) => {
      expected.get(page).push('status of 403');
      await signIn(page, login);
      await expect(page.getByRole('link', { name: 'Perfis de acesso' })).toHaveCount(0);
      await page.goto('/perfis');
      await expect(page.getByText('Você não tem permissão para ver esta lista.')).toBeVisible();
      expect((await api(page, 'GET', '/api/perfis')).status).toBe(403);
    });
  }
});

test.describe('celular 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('matriz em lista por módulo (uma coluna), caixas com 44 px, sem rolagem horizontal', async ({ page }) => {
    await signIn(page, 'e2e.admin');
    const dp = await profileByCode(page, 'DP');
    await page.goto(`/perfis/${dp.id}`);
    await expect(page.locator('.pf-matrix')).toBeVisible();
    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      columns: new Set([...document.querySelectorAll('.pf-matrix-module')].map((node) => Math.round(node.getBoundingClientRect().left)))
        .size,
      small: [...document.querySelectorAll('.pf-matrix-option, main button, main a.pf-button')].filter((node) => {
        const box = node.getBoundingClientRect();
        return box.width > 0 && box.height < 44;
      }).length,
    }));
    expect(layout).toEqual({ overflow: false, columns: 1, small: 0 });
  });
});
