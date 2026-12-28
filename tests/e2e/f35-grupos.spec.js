// F35 — grupos de usuários no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE pf_test_e2e.
// Usuários de teste do setup global: e2e.admin, e2e.dp, e2e.rh, e2e.gestor e e2e.diretoria (senha aleatória da execução).
// b1: toda mudança vira pedido; o RH (outra sessão) aprova (P-94). Todo teste que mexe num grupo OFICIAL devolve o estado
// ao terminar (os outros specs dependem dele). UM clique = UM clique; sem retry.
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { openSession } from './e2e-approvals.js';
import { openFromMenu } from './e2e-menu.js';

const SENT = 'Enviado para aprovação. A mudança só vale depois de aprovada (acompanhe em "Aprovações").';
let rh;
test.beforeAll(async ({ browser }, testInfo) => {
  rh = await openSession(browser, 'e2e.rh', testInfo.project.use.baseURL);
});
test.afterAll(async () => {
  await rh?.close();
});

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
  await page.getByLabel('E-mail', { exact: true }).fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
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
  const { body } = await api(page, 'GET', `/api/grupos?busca=${code}`);
  const item = body.itens.find((row) => row.codigo === code);
  return (await api(page, 'GET', `/api/grupos/${item.id}`)).body;
}

const granted = (detail) =>
  detail.matriz.flatMap((entry) => entry.acoes.filter((a) => a.concedida).map((a) => ({ modulo: entry.modulo, acao: a.acao })));

/** Devolve a matriz original do grupo: decide o que estiver pendente e, se ainda diferente, pede e aprova a volta. */
async function restore(page, code, original) {
  await rh.approveAll();
  const current = await profileByCode(page, code);
  const sent = await api(page, 'PUT', `/api/grupos/${current.id}/permissoes`, { permissoes: granted(original), versao: current.versao });
  if (sent.status === 202) await rh.decide(sent.body.aprovacao);
}

/** Cria um grupo pela API e aprova; devolve o id. */
async function createGroup(page, prefix, nome) {
  const sent = await api(page, 'POST', '/api/grupos', { codigo: `${prefix}${Date.now().toString(36).toUpperCase()}`, nome });
  expect(sent.status).toBe(202);
  return (await rh.decide(sent.body.aprovacao)).registro;
}

test.describe('ADMIN administra grupos', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page, 'e2e.admin');
  });

  test('menu, lista e novo grupo: todos os erros de uma vez; depois o grupo criado com a matriz vazia e o histórico', async ({ page }) => {
    expected.get(page).push('status of 400');
    await openFromMenu(page, 'Grupos de usuários');
    await expect(page).toHaveTitle('Grupos de usuários · PeopleFlow');
    await expect(page.locator('.pf-grid-table tbody tr')).toHaveCount(11); // 9 com identidade técnica (b6: sem COLABORADOR; + Visualiza salário, Segurança e Gestão de pessoas, Tadeu 10/12) + o de teste de salário (F8-g) + o RH sem salário (1.1-S1)
    // Bruno, 14/12: os grupos que nasceram da decisão do Tadeu não aparecem como "da especificação"
    await expect(page.locator('.pf-grid-table tbody tr', { hasText: 'Decisão do Tadeu, 10/12' })).toHaveCount(3);
    await page.getByRole('link', { name: 'Novo grupo' }).click();
    await page.getByRole('button', { name: 'Criar grupo' }).click();
    const summary = page.locator('.pf-form-errors');
    await expect(summary.getByRole('link')).toHaveText(['Informe o código do grupo.', 'Informe o nome do grupo.']);
    await expect(page.getByLabel('Código')).toBeFocused();
    await page.getByLabel('Código').fill(`E2E_${Date.now().toString(36).toUpperCase()}`);
    await page.getByLabel('Nome').fill('  departamento   PESSOAL ');
    await page.getByRole('button', { name: 'Criar grupo' }).click();
    await expect(summary.getByRole('link')).toHaveText(['Já existe um grupo com este nome.']); // sem diferenciar maiúsculas
    await page.getByLabel('Nome').fill(`Grupo de teste ${Date.now()}`);
    await page.getByRole('button', { name: 'Criar grupo' }).click();
    await expect(page.locator('.pf-flash')).toHaveText(SENT);
    await expect(page).toHaveURL(/\/aprovacoes\/[A-Za-z0-9-]+$/); // o grupo só existe depois de aprovado
    await rh.decide(page.url().split('/').at(-1));
    await page.reload();
    await page.getByRole('link', { name: 'Abrir o grupo' }).click();
    await expect(page.locator('.pf-details')).toContainText('Criado na aplicação');
    await expect(page.locator('.pf-matrix input[type="checkbox"]')).toHaveCount(120); // + situação dos e-mails × ver (NSI-364); + leitura do RHiD × ver, criar (NSI-12); + presença × ponto da minha equipe × criar (NSI-12); Ondas 2 e 3 (ponto, ausências, presença, P2P, dispensa, CID e anexo): + 35; + organograma provisório × editar (Tadeu, 26/11); + custo de pessoal ver/criar/editar/aprovar e visão individual ver/exportar (1.2-esocial-custo, AA-18); + lista "Aguardando" ver/editar/aprovar (1.1-F1); + matriz de aprovadores ver/editar/exportar (1.1-C4 parte 4); + procurações ver/criar/editar/exportar (1.1-C4 parte 3); + aprovações (Diretoria), emenda ver/criar/exportar e formulário da emenda (1.1-C4.2); + DE → PARA ver, editar e exportar (1.1-A10); pendências ver e exportar (1.1-A9); + salário da minha equipe (1.1-S1, T-16); + centros de custo (1.1-A), cadastros do RH (1.1-B), gestores × exportar (QA da C), organograma (1.1-D), cargos (1.1-F8) e A1 (aprovações do DP, desligamento, equipe do gestor)
    await expect(page.locator('.pf-matrix input:checked')).toHaveCount(0);
    await expect(page.locator('.pf-history-item').first()).toContainText('Cadastro');
    await expect(page.locator('.pf-history-item').first()).toContainText('aprovada por e2e.rh');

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
      await page.goto(`/grupos/${original.id}`);
      await page.getByLabel('Parametrização — ver').check();
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await expect(page.locator('.pf-flash')).toHaveText(SENT);

      expected.get(page).push('status of 400');
      await page.getByLabel('Grupos de usuários — editar').uncheck();
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await expect(page.getByText('Pelo menos um grupo ativo precisa administrar os grupos.')).toBeVisible();
      await expect(page.locator('.pf-flash')).toHaveCount(0);
      await expect(page.locator('main').getByRole('alert')).toHaveCount(1);
      await expect(page.locator('main').getByText('Pelo menos um grupo ativo precisa administrar os grupos.')).toHaveCount(1);
    } finally {
      await restore(page, 'ADMIN', original);
    }
  });

  test('Q-T4 (substitui a P-87): o Administrador vê salário (seed); dar "Salário da minha equipe — ver" ao próprio grupo é recusado e nada é gravado', async ({
    page,
  }) => {
    expected.get(page).push('status of 400');
    const original = await profileByCode(page, 'ADMIN');
    await page.goto(`/grupos/${original.id}`);
    await expect(page.getByLabel('Salário — ver')).toBeChecked(); // Q-T4: o Administrador tem o alcance total no seed
    const team = page.getByLabel('Salário da minha equipe — ver');
    await expect(team).not.toBeChecked();
    await team.check();
    await expect(page.getByText(/Permissão sensível: ver o salário só dos colaboradores/)).toBeVisible();
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(
      page.locator('main').getByText('Você não pode dar a permissão de ver salário a um grupo do qual faz parte (Q-T4)', { exact: false }),
    ).toHaveCount(1);
    expect((await profileByCode(page, 'ADMIN')).versao).toBe(original.versao); // nada foi gravado
  });

  test('endereço antigo /perfis leva à tela de grupos', async ({ page }) => {
    await page.goto('/perfis');
    await expect(page).toHaveURL(/\/grupos$/);
    await expect(page.locator('h1')).toHaveText('Grupos de usuários');
  });

  test('o menu acompanha a matriz do próprio grupo assim que a mudança é aprovada', async ({ page }) => {
    const original = await profileByCode(page, 'ADMIN');
    const menuItem = page.locator('#pf-sidebar a[href="/colaboradores"]'); // desenhado = permitido (o grupo pode estar fechado)
    try {
      await page.goto(`/grupos/${original.id}`);
      await expect(menuItem).toHaveCount(1);
      await page.getByLabel('Cadastro de colaboradores — ver').uncheck();
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await expect(page.locator('.pf-flash')).toHaveText(SENT);
      await expect(menuItem).toHaveCount(1); // ainda não aprovado
      await rh.approveAll();
      await page.reload();
      await expect(menuItem).toHaveCount(0);
      await page.getByLabel('Cadastro de colaboradores — ver').check();
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await expect(page.locator('.pf-flash')).toHaveText(SENT);
      await rh.approveAll();
      await page.reload();
      await expect(menuItem).toHaveCount(1);
    } finally {
      await restore(page, 'ADMIN', original);
    }
  });

  test('CSV da lista de grupos (F-07): baixa com BOM e ";"; sem "exportar" o botão some e a API dá 403', async ({ page }) => {
    const original = await profileByCode(page, 'ADMIN');
    try {
      await page.goto('/grupos?busca=pessoal');
      await expect(page.locator('.pf-grid-table tbody tr')).toHaveCount(1);
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).click()]);
      expect(download.suggestedFilename()).toMatch(/^peopleflow-grupos-\d{4}-\d{2}-\d{2}\.csv$/);
      const bytes = await readFile(await download.path());
      expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
      expect(bytes.subarray(3).toString('utf8')).toBe(
        'Código;Nome;Situação;Tipo\r\nDP;Departamento Pessoal;Ativo;Oficial (da especificação)\r\n',
      );

      const withoutExport = granted(original).filter((item) => !(item.modulo === 'access-profiles' && item.acao === 'export'));
      const sent = await api(page, 'PUT', `/api/grupos/${original.id}/permissoes`, { permissoes: withoutExport, versao: original.versao });
      expect(sent.status).toBe(202);
      await rh.decide(sent.body.aprovacao);
      await page.goto('/grupos');
      await expect(page.locator('.pf-grid-table tbody tr').first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'CSV' })).toHaveCount(0);
      expected.get(page).push('status of 403');
      expect((await api(page, 'GET', '/api/grupos/exportar.csv')).status).toBe(403);
    } finally {
      await restore(page, 'ADMIN', original);
    }
  });

  test('efeito imediato: tirar "exportar" do DP vale assim que aprovado → o CSV do e2e.dp dá 403 sem novo login; devolver → 200', async ({
    page,
    browser,
  }, testInfo) => {
    const dpContext = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
    const dpPage = await dpContext.newPage();
    await signIn(dpPage, 'e2e.dp');
    const csvStatus = () => dpPage.evaluate(async () => (await fetch('/api/colaboradores/exportar.csv')).status);
    const original = await profileByCode(page, 'DP');
    try {
      expect(await csvStatus()).toBe(200);
      await page.goto(`/grupos/${original.id}`);
      await page.getByLabel('Cadastro de colaboradores — exportar').uncheck();
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await expect(page.locator('.pf-flash')).toHaveText(SENT);
      expect(await csvStatus()).toBe(200); // pedido: ainda vale
      await rh.approveAll();
      expect(await csvStatus()).toBe(403); // a mesma sessão do DP, sem novo login

      await page.reload();
      await page.getByLabel('Cadastro de colaboradores — exportar').check();
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await expect(page.locator('.pf-flash')).toHaveText(SENT);
      await rh.approveAll();
      await page.reload();
      await expect(page.locator('.pf-history-item').first()).toContainText('Permissão concedida');
      expect(await csvStatus()).toBe(200);
      await expect(page.locator('.pf-history-item').first()).toContainText('Cadastro de colaboradores · exportar');
    } finally {
      await restore(page, 'DP', original);
      await dpContext.close();
    }
  });

  test('salvar sem mudança: "Nenhuma alteração para salvar."; nunca sem administrador: o ADMIN não tira de si "editar"', async ({
    page,
  }) => {
    const adminProfile = await profileByCode(page, 'ADMIN');
    await page.goto(`/grupos/${adminProfile.id}`);
    await expect(page.getByText('O grupo Administrador oficial não pode ser inativado (decisão provisória P-63).')).toBeVisible();
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.locator('.pf-flash')).toHaveText('Nenhuma alteração para salvar.');

    expected.get(page).push('status of 400');
    await page.getByLabel('Grupos de usuários — editar').uncheck();
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.getByText('Pelo menos um grupo ativo precisa administrar os grupos.')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Grupos de usuários — editar')).toBeChecked(); // nada foi gravado
  });

  test('duas abas: a segunda é bloqueada até decidir a primeira (P-92)', async ({ page, context }) => {
    expected.get(page).push('status of 409');
    const id = await createGroup(page, 'E2E_C', `Conflito ${Date.now()}`);
    const other = await context.newPage();
    await page.goto(`/grupos/${id}`);
    await other.goto(`/grupos/${id}`);
    await page.getByLabel('Auditoria — ver', { exact: true }).check();
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.locator('.pf-flash')).toHaveText(SENT);
    await other.getByLabel('Parametrização — ver').check();
    await other.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(
      other.getByText('Já existe uma alteração deste registro esperando aprovação. Aguarde a decisão antes de enviar outra.'),
    ).toBeVisible();
    await other.close();
    await rh.approveAll();
  });

  test('inativar um grupo criado: confirmação (Esc cancela e devolve o foco) e situação "Inativo"', async ({ page }) => {
    const id = await createGroup(page, 'E2E_I', `Inativar ${Date.now()}`);
    await page.goto(`/grupos/${id}`);
    const open = page.getByRole('button', { name: 'Inativar grupo' });
    await open.click();
    await expect(page.locator('dialog[open]')).toContainText(
      'Quem está neste grupo perde, na próxima ação, as permissões que vêm só dele.',
    );
    await expect(page.locator('dialog[open]')).toContainText('Pelo menos um grupo ativo precisa administrar os grupos.');
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();
    await open.click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Inativar' }).click();
    await expect(page.locator('.pf-flash')).toHaveText(SENT);
    await expect(page.locator('.pf-details')).toContainText('Ativo');
    await rh.approveAll();
    await page.reload();
    await expect(page.locator('.pf-details')).toContainText('Inativo');
    await expect(page.getByRole('button', { name: 'Ativar grupo' })).toBeVisible();
    await expect(page.locator('.pf-history-item').first()).toContainText('Inativação');
  });
});

test.describe('quem não administra grupos', () => {
  for (const login of ['e2e.rh', 'e2e.dp', 'e2e.gestor']) {
    test(`${login}: sem o item de menu; /grupos mostra "sem permissão"; API 403`, async ({ page }) => {
      expected.get(page).push('status of 403');
      await signIn(page, login);
      await expect(page.getByRole('link', { name: 'Grupos de usuários' })).toHaveCount(0);
      await page.goto('/grupos');
      await expect(page.getByText('Você não tem permissão para ver esta lista.')).toBeVisible();
      expect((await api(page, 'GET', '/api/grupos')).status).toBe(403);
    });
  }
});

test.describe('celular 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('matriz em lista por módulo (uma coluna), caixas com 44 px, sem rolagem horizontal', async ({ page }) => {
    await signIn(page, 'e2e.admin');
    const dp = await profileByCode(page, 'DP');
    await page.goto(`/grupos/${dp.id}`);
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
