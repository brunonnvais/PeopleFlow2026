// 1.1-B (36; 46; 43; 44) — Cadastros do RH no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE
// pf_test_e2e. Roteiro de QA: o RH pede (etiqueta, tipo de feriado, feriado, tipo de efeito) e OUTRO RH aprova (P-125); a
// etiqueta nova aparece no regime do formulário do colaborador; inativada, some da escolha; o DP só vê; celular; o gestor
// não vê. Dados FICTÍCIOS (nomes com "e2e" e o horário da execução). Sem retry.
import { test, expect } from '@playwright/test';
import { openSession } from './e2e-approvals.js';

const errors = new WeakMap();
const expected = new WeakMap();
const run = Date.now().toString(36);
const TAG = `Aprendiz e2e ${run}`;
const TYPE = `Municipal e2e ${run}`;
const HOLIDAY = `Aniversário da cidade e2e ${run}`;
const EFFECT = `Abonado e2e ${run}`;

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  expected.set(page, ['/api/usuarios/me', 'status of 403', 'status of 400']);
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

/** O outro RH aprova SÓ o pedido deste item (achado pelo nome na fila dele). */
async function approveAs(browser, testInfo, name) {
  const other = await openSession(browser, 'e2e.rh2', testInfo.project.use.baseURL);
  try {
    const id = await other.page.evaluate(async (wanted) => {
      const list = await (await fetch('/api/aprovacoes/decidir?tamanho=25')).json();
      return list.itens.find((item) => JSON.stringify(item).includes(wanted))?.id ?? null;
    }, name);
    expect(id, `pedido de "${name}" na fila do segundo RH`).not.toBeNull();
    await other.decide(id);
  } finally {
    await other.close();
  }
}

async function openRegister(page, label) {
  await page.getByRole('navigation').getByRole('link', { name: 'Cadastros do RH' }).click();
  await expect(page.getByRole('heading', { name: 'Cadastros do RH', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: label }).click();
  await expect(page.getByRole('heading', { name: label, level: 1 })).toBeVisible();
}

test('1. RH pede uma etiqueta de regime: vai para aprovação; outro RH aprova; aparece na lista', async ({ page, browser }, testInfo) => {
  await signIn(page, 'e2e.rh');
  await openRegister(page, 'Etiquetas de regime de contratação');
  await page.getByRole('link', { name: 'Nova etiqueta' }).click();
  await expect(page.locator('.pf-d10')).toContainText('outra pessoa do RH');
  await page.getByLabel('Nome').fill('clt');
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.locator('#pf-cad-nome-erro')).toContainText('CLT é o padrão');
  await page.getByLabel('Nome').fill(TAG);
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.locator('.pf-flash')).toContainText('Enviado para aprovação');
  await expect(page.locator('tbody')).not.toContainText(TAG); // só depois de aprovado
  await approveAs(browser, testInfo, TAG);
  await page.reload();
  await expect(page.locator('tbody')).toContainText(TAG);
});

test('2. a etiqueta nova aparece no regime do formulário do colaborador (RH, que cadastra — T-11); o DP só vê o cadastro', async ({
  page,
}) => {
  await signIn(page, 'e2e.rh');
  await page.goto('/colaboradores/novo');
  await expect(page.getByLabel('Regime de contratação')).toHaveValue('CLT');
  await expect(page.getByLabel('Regime de contratação').locator('option', { hasText: TAG })).toHaveCount(1);
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, 'e2e.dp');
  await openRegister(page, 'Etiquetas de regime de contratação');
  await expect(page.getByRole('link', { name: 'Nova etiqueta' })).toHaveCount(0);
  await page
    .getByRole('row', { name: new RegExp(TAG) })
    .getByRole('link', { name: /Visualizar/ })
    .click();
  await expect(page.getByRole('button', { name: 'Inativar' })).toHaveCount(0);
});

test('3. feriado: tipo do cadastro, abrangência da cópia dos centros de custo e dia da semana calculado', async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, 'e2e.rh');
  await openRegister(page, 'Tipos de feriado');
  await page.getByRole('link', { name: 'Novo tipo de feriado' }).click();
  await page.getByLabel('Nome').fill(TYPE);
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.locator('.pf-flash')).toContainText('Enviado para aprovação');
  await approveAs(browser, testInfo, TYPE);

  // A abrangência vem da cópia dos centros de custo: garante a cópia (conciliação do ADMIN, simulador fictício).
  const admin = await openSession(browser, 'e2e.admin', testInfo.project.use.baseURL);
  await admin.page.evaluate(() =>
    fetch('/api/centros-de-custo/sincronizacoes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"tipo":"completa"}',
    }),
  );
  await admin.close();

  await page.goto('/cadastros-rh/feriados/novo');
  await page.getByLabel('Nome').fill(HOLIDAY);
  await page.getByLabel('Data').fill('2026-12-08');
  await expect(page.getByText('Dia da semana: terça-feira')).toBeVisible();
  await page.getByLabel('Tipo').selectOption({ label: TYPE });
  await page.getByLabel('Abrangência').selectOption('local');
  await page.getByLabel('Qual').selectOption({ label: '001 — Sede Fictícia' });
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.locator('.pf-flash')).toContainText('Enviado para aprovação');
  await approveAs(browser, testInfo, HOLIDAY);
  await page.reload();
  const row = page.getByRole('row', { name: new RegExp(HOLIDAY) });
  await expect(row).toContainText('08/12/2026');
  await expect(row).toContainText('terça-feira');
  await expect(row).toContainText('Local 001 — Sede Fictícia');
});

test('4. tipo de efeito com os campos do efeito (P-123, 1.1-C4.2): os dias só aparecem com o Sim', async ({ page, browser }, testInfo) => {
  await signIn(page, 'e2e.rh');
  await openRegister(page, 'Tipos de efeito da emenda');
  await expect(page.getByText('debita férias e exige compensação (P-123)')).toBeVisible();
  await page.getByRole('link', { name: 'Novo tipo de efeito' }).click();
  await page.getByLabel('Nome').fill(EFFECT);
  await page.getByLabel('Descrição (opcional)').fill('Tipo fictício do teste automatizado.');
  await expect(page.locator('form .pf-field:visible')).toHaveCount(6); // nome, descrição e os 4 Sim/Não
  await expect(page.getByLabel(/Prazo para compensar/)).toBeHidden();
  await page.getByLabel('Exige compensação').selectOption('sim');
  await page.getByLabel(/Prazo para compensar/).fill('30');
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.locator('.pf-flash')).toContainText('Enviado para aprovação');
  await approveAs(browser, testInfo, EFFECT);
  await page.reload();
  await expect(page.locator('tbody')).toContainText(EFFECT);
});

test('5. inativar a etiqueta pela fila: some da escolha do regime; nada é excluído', async ({ page, browser }, testInfo) => {
  await signIn(page, 'e2e.rh');
  await page.goto('/cadastros-rh/etiquetas-regime');
  await page
    .getByRole('row', { name: new RegExp(TAG) })
    .getByRole('link', { name: /Visualizar/ })
    .click();
  // QA da B: confirmação antes de enviar (como "Inativar usuário"); Cancelar não envia e devolve o foco.
  await expect(page).toHaveTitle(`Etiqueta: ${TAG} · PeopleFlow`);
  const open = page.getByRole('button', { name: 'Inativar' });
  await open.click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog).toContainText(`Inativar etiqueta "${TAG}"?`);
  await expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(open).toBeFocused();
  await expect(page.locator('.pf-flash')).toHaveCount(0);
  await open.click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Inativar' }).click();
  await expect(page.locator('.pf-flash')).toContainText('Enviado para aprovação');
  await approveAs(browser, testInfo, TAG);
  await page.reload();
  await expect(page.getByRole('row', { name: new RegExp(TAG) })).toContainText('Inativo');

  // A etiqueta inativa não é mais oferecida para um cadastro novo (o formulário é do RH, 1.1-A1 T-11).
  await page.goto('/colaboradores/novo');
  await expect(page.getByLabel('Regime de contratação')).toHaveValue('CLT');
  await expect(page.getByLabel('Regime de contratação').locator('option', { hasText: TAG })).toHaveCount(0);
});

test.describe('celular 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('6. índice, lista e formulário sem rolagem horizontal', async ({ page }) => {
    await signIn(page, 'e2e.rh');
    for (const path of ['/cadastros-rh', '/cadastros-rh/feriados', '/cadastros-rh/feriados/novo']) {
      await page.goto(path);
      await expect(page.locator('main h1')).toBeVisible();
      await page.waitForTimeout(300);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      expect(overflow, `rolagem horizontal em ${path}`).toBe(false);
    }
  });
});

test('7. gestor: sem o item de menu; a tela nega', async ({ page }) => {
  await signIn(page, 'e2e.gestor');
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Cadastros do RH' })).toHaveCount(0);
  await page.goto('/cadastros-rh');
  await expect(page.getByText('Você não tem permissão para este cadastro.')).toBeVisible();
});

test('8. ajustes da B: textos e endereços em português, títulos da aba, endereço antigo redirecionado, dia da semana no computador', async ({
  page,
}) => {
  await signIn(page, 'e2e.rh');
  await page.goto('/cadastros-rh/holidays'); // endereço antigo (nome interno em inglês)
  await expect(page).toHaveURL(/\/cadastros-rh\/feriados$/);
  await expect(page).toHaveTitle('Feriados · PeopleFlow');
  await expect(page.getByRole('searchbox', { name: 'Buscar feriados' })).toBeVisible();
  await expect(page.locator('main')).not.toContainText('holidays');
  await page.setViewportSize({ width: 1366, height: 900 });
  await expect(page.getByRole('columnheader', { name: /Dia da semana/ })).toBeVisible();
  await page.getByRole('link', { name: 'Novo feriado' }).click();
  await expect(page).toHaveTitle('Novo feriado · PeopleFlow');
  await page.goto('/cadastros-rh/tipos-efeito');
  await expect(page.getByText(/tipos? de efeito/).first()).toBeVisible();
  await expect(page.locator('main')).not.toContainText('effect-types');
});

test('9. filtro "Regime" na lista de colaboradores: lista com CLT e as etiquetas (inclusive inativas)', async ({ page }) => {
  await signIn(page, 'e2e.dp');
  await page.goto('/colaboradores');
  await page.getByRole('button', { name: 'Filtros' }).click();
  const regime = page.getByRole('group', { name: 'Regime' });
  await expect(regime.getByRole('checkbox', { name: 'CLT' })).toBeVisible();
  await expect(regime.getByRole('checkbox', { name: 'PJ' })).toBeVisible();
  await expect(regime.getByRole('checkbox', { name: TAG })).toBeVisible(); // inativada no teste 5, ainda filtra
  await regime.getByRole('checkbox', { name: 'PJ' }).check(); // a lista aplica ao marcar (F38-AC-05)
  await expect(page).toHaveURL(/filtro\.regime=PJ/);
  const cells = page.locator('tbody td[data-label="Regime"]');
  await expect(cells.first()).toHaveText('PJ');
  expect(new Set(await cells.allInnerTexts())).toEqual(new Set(['PJ']));
});
