// 1.1-C4 parte 3 — Procuração de gestor no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE pf_test_e2e.
// Roteiro, no celular (360 px, P2): o gestor pede a procuração pela tela "Procurações"; o RH aprova; o desligamento aberto
// passa ao procurador (a Diretoria), que aprova pela tela; o gestor vê o aviso e não decide; o gestor encerra antes e o RH
// aprova. Dados FICTÍCIOS (colaboradores E2E-PROC-…, procurações e pedidos apagados no fim). Sem retry.
import { test, expect } from '@playwright/test';
import { deleteE2ECollaborators } from './e2e-cleanup.js';
import { openSession, submitViaApi, trackRequests } from './e2e-approvals.js';
import { payrollApiFields } from '../helpers/collaborator-fixtures.js';

const COST_CENTER = '02.01.01.03'; // o mesmo centro de custo ativo da cópia usado na C4.1 (simulador fictício)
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
const noSideScroll = async (page) => {
  const [scroll, width] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(scroll).toBeLessThanOrEqual(width);
};

test('celular (360 px): o gestor pede, o RH aprova; o desligamento passa ao procurador; o gestor encerra antes', async ({
  page,
  browser,
}, testInfo) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const baseURL = testInfo.project.use.baseURL;
  const admin = await openSession(browser, 'e2e.admin', baseURL);
  const rh = await openSession(browser, 'e2e.rh', baseURL);
  const rh2 = await openSession(browser, 'e2e.rh2', baseURL);
  const dp = await openSession(browser, 'e2e.dp', baseURL);
  const diretoria = await openSession(browser, 'e2e.diretoria', baseURL);
  try {
    // gestor do centro de custo (se ainda não for o e2e.gestor): o ADMIN pede, o RH aprova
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

    // colaborador do teste (o RH cadastra; o gestor e o DP aprovam) e o desligamento aberto antes da procuração
    await signIn(page, 'e2e.gestor');
    const gestor = { page, decide: null };
    const registration = `E2E-PROC-${Date.now().toString(36)}`;
    const createId = await submitViaApi(rh.page, 'POST', '/api/colaboradores', {
      ...payrollApiFields(92_000, { nome: `Pessoa ${registration}`, centroCusto: COST_CENTER }),
      matricula: registration,
      admissao: '2025-04-01',
      funcao: 'Conferente',
      vinculo: 'CLT',
      situacao: 'ativo',
    });
    const approve = async (session, id) => {
      const view = await json(session, `/api/aprovacoes/${id}`);
      await session.page.evaluate(
        async ({ requestId, version }) =>
          fetch(`/api/aprovacoes/${requestId}/decisao`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ decisao: 'aprovar', versao: version }),
          }),
        { requestId: id, version: view.versao },
      );
    };
    await approve(gestor, createId);
    await dp.decide(createId);
    const { registro } = await json(gestor, `/api/aprovacoes/${createId}`);
    const terminationId = await submitViaApi(dp.page, 'POST', `/api/colaboradores/${registro}/desligar`, { versao: 1 });

    // a tela "Procurações": o item de menu aparece para o gestor; nova procuração para a Diretoria, só hoje
    // no celular o menu lateral fica fechado: confere que o item não está escondido pela permissão
    await expect(page.locator('#pf-sidebar a[href="/procuracoes"]')).toHaveCount(1); // desenhado = permitido
    await page.goto('/procuracoes');
    await page.getByRole('link', { name: 'Nova procuração' }).click();
    await expect(page.getByLabel('Gestor')).toHaveValue(/.+/); // o próprio gestor já vem escolhido
    // QA (F1): o gestor escolhido não está na lista de procuradores
    await expect(page.getByLabel('Procurador').locator('option', { hasText: /^e2e\.gestor$/ })).toHaveCount(0);
    await page.getByLabel('Procurador').selectOption({ label: 'e2e.diretoria' });
    const today = await page.evaluate(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()));
    await page.getByLabel('Início').fill(today);
    await page.getByLabel('Fim').fill(today);
    await noSideScroll(page);
    await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
    await expect(page.locator('.pf-flash')).toHaveText('Procuração enviada para aprovação (RH). Ela só vale depois de aprovada.');
    await rh2.approveOwn();
    await page.reload();
    const row = page.locator('.pf-grid tr, .pf-grid li', { has: page.getByRole('link', { name: /Abrir a procuração de e2e\.gestor/ }) });
    await expect(row.first()).toContainText('Vigente');
    await expect(page.getByText(/^\d+ procuraç(ão|ões) encontradas?\.$/)).toHaveCount(1); // QA (F2): concordância
    await noSideScroll(page);

    // P3-Q1: o pedido aberto antes passa ao procurador; o gestor vê o aviso e não tem "Aprovar"
    await page.goto(`/aprovacoes/${terminationId}`);
    await expect(page.locator('.pf-approval-steps')).toContainText('procuração para e2e.diretoria');
    await expect(page.getByText('Você deu procuração a e2e.diretoria')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Aprovar' })).toHaveCount(0);
    expect(await diretoria.pendingIds()).toContain(terminationId);
    await diretoria.page.setViewportSize({ width: 360, height: 780 });
    await diretoria.page.goto(`/aprovacoes/${terminationId}`);
    await diretoria.page.getByRole('button', { name: 'Aprovar' }).click();
    await diretoria.page.locator('dialog[open]').getByRole('button', { name: 'Aprovar' }).click();
    await expect(diretoria.page.locator('.pf-flash')).toHaveText('Sua aprovação foi registrada. O pedido segue para a próxima etapa.');
    await page.reload();
    await expect(page.locator('.pf-approval-steps')).toContainText('e2e.diretoria');

    // encerrar antes pela tela (confirmação; foco em "Voltar"); o RH aprova; volta ao gestor na hora
    await page.goto('/procuracoes');
    await page
      .getByRole('link', { name: /Abrir a procuração de e2e\.gestor/ })
      .first()
      .click();
    await page.getByRole('button', { name: 'Encerrar antes' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog.getByRole('button', { name: 'Voltar' })).toBeFocused();
    await dialog.getByRole('button', { name: 'Encerrar' }).click();
    await expect(page.locator('.pf-flash')).toHaveText('Pedido enviado para aprovação (RH). A procuração só muda depois de aprovado.');
    await expect(page.getByText(/Aguardando aprovação/)).toBeVisible();
    await rh2.approveOwn();
    await page.reload();
    await expect(page.locator('.pf-details')).toContainText('Encerrada');
    await expect(page.locator('.pf-details')).toContainText('(encerrada antes)');
    await noSideScroll(page);
  } finally {
    await Promise.all([admin.close(), rh.close(), rh2.close(), dp.close(), diretoria.close()]);
  }
});
