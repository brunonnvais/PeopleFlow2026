// 1.1-C4.2 — Emenda de feriados no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE pf_test_e2e. Roteiro: o
// RH abre a campanha pela tela (a data a emendar vem sugerida); outro RH aprova; o gestor acha o formulário na aba "Emenda (n)"
// e preenche no celular (360 px) com os totais ao vivo; o RH aprova e a Diretoria aprova pela tela; o andamento mostra o
// formulário aprovado. Dados FICTÍCIOS (feriado e colaborador E2E-C42-…; colaboradores apagados no fim). Sem retry.
import { test, expect } from '@playwright/test';
import { deleteE2ECollaborators } from './e2e-cleanup.js';
import { openSession, submitViaApi, trackRequests } from './e2e-approvals.js';
import { payrollApiFields } from '../helpers/collaborator-fixtures.js';
import { openFromMenu } from './e2e-menu.js';

const COST_CENTER = '02.01.01.03'; // centro de custo ativo da cópia (simulador fictício), o mesmo das outras entregas
const errors = new WeakMap();

test.afterAll(async () => {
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

async function signIn(page, login) {
  await page.goto('/login');
  await page.getByLabel('E-mail', { exact: true }).fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

const json = (session, path) => session.page.evaluate(async (url) => (await fetch(url)).json(), path);

test('o RH abre a campanha, o gestor preenche no celular, RH e Diretoria aprovam; o andamento mostra "Aprovado"', async ({
  page,
  browser,
}, testInfo) => {
  const baseURL = testInfo.project.use.baseURL;
  const rh2 = await openSession(browser, 'e2e.rh2', baseURL);
  const admin = await openSession(browser, 'e2e.admin', baseURL);
  const gestor = await openSession(browser, 'e2e.gestor', baseURL);
  const dp = await openSession(browser, 'e2e.dp', baseURL);
  const diretoria = await openSession(browser, 'e2e.diretoria', baseURL);
  try {
    const run = Date.now().toString(36);
    // gestor do centro de custo (se ainda não for o e2e.gestor) e um colaborador próprio do teste nele
    await admin.page.evaluate(() =>
      fetch('/api/centros-de-custo/sincronizacoes', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"tipo":"completa"}',
      }),
    );
    const current = await json(admin, `/api/gestores-centro-custo/${COST_CENTER}`);
    if (current.gestor !== 'e2e.gestor') {
      const { itens } = await json(admin, '/api/gestores-centro-custo/candidatos');
      await submitViaApi(admin.page, 'PUT', '/api/gestores-centro-custo', {
        centroCusto: COST_CENTER,
        usuario: itens.find((item) => item.login === 'e2e.gestor').usuario,
        versao: current.versao,
      });
      await rh2.approveOwn();
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page, 'e2e.rh');
    await submitViaApi(page, 'POST', '/api/colaboradores', {
      ...payrollApiFields(92_000, { nome: `Pessoa E2E-C42-${run}`, centroCusto: COST_CENTER }),
      matricula: `E2E-C42-${run}`,
      admissao: '2025-04-01',
      funcao: 'Conferente',
      vinculo: 'CLT',
      situacao: 'ativo',
    });
    for (let round = 0; round < 2; round += 1) for (const session of [gestor, dp]) await session.approveOwn();

    // calendário fictício pela API (o RH pede, outro RH aprova): tipo de feriado, feriado numa terça e o tipo de efeito
    const created = async (path, body) => (await rh2.decide(await submitViaApi(page, 'POST', path, body))).registro;
    const typeId = await created('/api/cadastros-rh/tipos-feriado', { nome: `Nacional E2E-C42-${run}` });
    const scopes = await json({ page }, '/api/cadastros-rh/feriados/opcoes');
    await created('/api/cadastros-rh/feriados', {
      nome: `Feriado E2E-C42-${run}`,
      data: '2026-11-17',
      tipo: typeId,
      abrangencia: 'empresa',
      abrangenciaCodigo: scopes.abrangencias.empresa[0].codigo,
    });
    await created('/api/cadastros-rh/tipos-efeito', { nome: `Compensa E2E-C42-${run}`, exigeCompensacao: 'sim', prazoCompensacao: '30' });

    // 1. o RH abre a campanha pela tela: a data a emendar vem sugerida (segunda, 16/11)
    await openFromMenu(page, 'Emenda de feriados');
    await page.getByRole('link', { name: 'Nova campanha' }).click();
    const holidaySelect = page.getByLabel('Feriado (do calendário)');
    const holidayValue = await holidaySelect.locator('option', { hasText: `Feriado E2E-C42-${run}` }).getAttribute('value');
    await holidaySelect.selectOption(holidayValue);
    await expect(page.getByLabel('Data a emendar')).toHaveValue('2026-11-16');
    await expect(page.getByText('Dia da semana: segunda-feira')).toBeVisible();
    await page.getByLabel('Tipo de efeito').selectOption({ label: `Compensa E2E-C42-${run}` });
    await page.getByLabel('Prazo de resposta dos gestores').fill('2099-12-31');
    await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
    await expect(page.locator('.pf-flash')).toHaveText(
      'Campanha enviada para aprovação (outra pessoa do RH). Os formulários vão aos gestores depois de aprovada.',
    );
    await rh2.approveOwn();

    // 2. o gestor, no celular: aba "Emenda (n)" na Central, preenche com os totais ao vivo e envia
    await gestor.page.setViewportSize({ width: 360, height: 780 });
    await gestor.page.goto('/aprovacoes');
    await expect(gestor.page.getByRole('link', { name: /^Emenda \(\d+\)$/ })).toBeVisible();
    await gestor.page.getByRole('link', { name: /^Emenda \(\d+\)$/ }).click();
    const card = gestor.page.locator('.pf-bridge-forms li', { hasText: `Feriado E2E-C42-${run}` });
    await card.getByRole('link', { name: /Preencher/ }).click();
    const rows = gestor.page.locator('.pf-bridge-row');
    await expect(rows.first()).toBeVisible(); // o formulário carrega do servidor
    const count = await rows.count();
    expect(count).toBeGreaterThan(0);
    await expect(gestor.page.locator('.pf-approval-totals')).toContainText(`Faltam marcar: ${count}`);
    await gestor.page.getByRole('button', { name: 'Enviar para aprovação' }).click();
    await expect(gestor.page.getByText(/Marque Sim ou Não para todos/)).toBeVisible(); // o servidor confere
    for (let index = 0; index < count; index += 1) {
      await rows
        .nth(index)
        .getByLabel(index === 0 ? 'Não' : 'Sim')
        .check();
    }

    await expect(gestor.page.locator('.pf-approval-totals')).toContainText(`Total: ${count} · Trabalharão: 1`);
    const width = await gestor.page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(width[0]).toBeLessThanOrEqual(width[1]); // sem rolagem lateral no celular
    await gestor.page.getByRole('button', { name: 'Enviar para aprovação' }).click();
    await expect(gestor.page.locator('.pf-flash')).toHaveText('Formulário enviado. Segue para o RH e depois para a Diretoria.');

    // 3. o RH aprova (API) e a Diretoria aprova pela tela (a etapa "Diretoria")
    const formId = (await json(gestor, '/api/emenda/formularios')).itens.find((item) => item.feriado === `Feriado E2E-C42-${run}`).id;
    const { aprovacao } = await json(gestor, `/api/emenda/formularios/${formId}`);
    expect(await diretoria.pendingIds()).not.toContain(aprovacao); // em sequência: espera o RH
    await rh2.decide(aprovacao);
    await diretoria.page.goto(`/aprovacoes/${aprovacao}`);
    await expect(diretoria.page.locator('.pf-approval-steps')).toContainText('Diretoria');
    await expect(diretoria.page.locator('.pf-history-changes')).toContainText('Emendarão');
    await diretoria.page.getByRole('button', { name: 'Aprovar' }).click();
    await diretoria.page.locator('dialog[open]').getByRole('button', { name: 'Aprovar' }).click();
    await expect(diretoria.page.locator('.pf-flash')).toHaveText('Pedido aprovado. A alteração foi aplicada e registrada na auditoria.');

    // 4. andamento: o formulário do gestor aprovado; o resumo espera os demais
    await page.goto('/emenda');
    await page.getByRole('link', { name: new RegExp(`Feriado E2E-C42-${run}`) }).click();
    const gestorRow = page.locator('tr', { hasText: 'e2e.gestor' });
    await expect(gestorRow.locator('.pf-status--aprovada')).toHaveText('Aprovado');
    await expect(page.getByText('O resumo sai quando todos os formulários estiverem aprovados.')).toBeVisible();
  } finally {
    await Promise.all([rh2.close(), admin.close(), gestor.close(), dp.close(), diretoria.close()]);
  }
});
