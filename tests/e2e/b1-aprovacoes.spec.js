// b1 — Fila de aprovação no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE pf_test_e2e. Segue o
// roteiro de QA: pendente sem mudar o cadastro; quem gerou não aprova (nem pela API); gestão → gestor do centro de custo;
// RH aprova o resto; reprovar exige motivo; pessoas do Gestor de área → acesso sensível (DIRETORIA). Dados FICTÍCIOS:
// colaboradores E2E-B1-…, apagados no fim, no centro de custo 02.01.01.03 da cópia (simulador fictício, 1.1-C). Sem retry.
import { test, expect } from '@playwright/test';
import { deleteE2ECollaborators } from './e2e-cleanup.js';
import { openSession, submitViaApi, trackRequests } from './e2e-approvals.js';
import { payrollApiFields } from '../helpers/collaborator-fixtures.js';
import { openFromMenu } from './e2e-menu.js';

const COST_CENTER = '02.01.01.03'; // 1.1-C: o gestor só vale para centro de custo ativo da cópia
const errors = new WeakMap();
const expected = new WeakMap();
let sequence = 0;

test.afterAll(async () => {
  await deleteE2ECollaborators();
});

test.beforeEach(async ({ page }) => {
  trackRequests(page.context()); // cada teste aprova só os pedidos que ele criou
  errors.set(page, []);
  expected.set(page, ['/api/usuarios/me']);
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

async function signIn(page, login) {
  await page.goto('/login');
  await page.getByLabel('E-mail', { exact: true }).fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

/** Colaborador próprio do teste, cadastrado pelo RH e aprovado pelo DP (API) — 1.1-A1 (T-11). */
async function createCollaborator(rhPage, dp, overrides = {}) {
  sequence += 1;
  const registration = `E2E-B1-${Date.now().toString(36)}-${sequence}`;
  const requestId = await submitViaApi(rhPage, 'POST', '/api/colaboradores', {
    ...payrollApiFields(80_000 + sequence, { nome: `Pessoa ${registration}`, centroCusto: COST_CENTER }),
    matricula: registration,
    admissao: '2025-04-01',
    funcao: 'Conferente',
    vinculo: 'CLT',
    situacao: 'ativo',
    ...overrides,
  });
  const { registro } = await dp.decide(requestId);
  return { id: registro, registration, name: `Pessoa ${registration}` };
}

test('roteiro: RH altera → pendente; RH não aprova (nem pela API); DP reprova com motivo, depois aprova; trilha com os dois (T-11)', async ({
  page,
  browser,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const dp = await openSession(browser, 'e2e.dp', testInfo.project.use.baseURL);
  try {
    await signIn(page, 'e2e.rh');
    const created = await createCollaborator(page, dp);

    // 1. O RH altera o turno: fica pendente e o cadastro não muda.
    await page.goto(`/colaboradores/${created.id}/editar`);
    await page.getByLabel('Turno').selectOption('3º turno'); // 1.1-ajustes-rh: na edição, escolhido da lista
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.locator('.pf-flash')).toHaveText('Enviado para aprovação. O cadastro só muda depois de aprovado.');
    await expect(page.locator('.pf-details')).toContainText('1º turno');
    await page.getByRole('link', { name: 'Ver o pedido' }).click();

    // 2. Quem gerou não aprova: sem botões e aviso; pela API, 403.
    await expect(page.getByText('Você gerou este pedido: outra pessoa precisa decidi-lo (D51).')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Aprovar' })).toHaveCount(0);
    const requestId = page.url().split('/').at(-1);
    expected.get(page).push('status of 403');
    const forged = await page.evaluate(async (id) => {
      const response = await fetch(`/api/aprovacoes/${id}/decisao`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decisao: 'aprovar', versao: 1 }),
      });
      return { status: response.status, error: (await response.json()).error };
    }, requestId);
    expect(forged).toEqual({ status: 403, error: 'Quem gerou o pedido não pode aprová-lo (D51).' }); // QA do F8b
    await page.goto('/aprovacoes/minhas');
    await expect(page.locator('.pf-grid-table tbody tr').first()).toContainText(created.name);

    // 3. O DP reprova pela tela: sem motivo, erro no campo; com motivo, reprovada e nada muda.
    await openFromMenu(dp.page, 'Aprovações');
    await expect(dp.page.locator('.pf-grid-table tbody tr', { hasText: created.name })).toHaveCount(1);
    await dp.page.locator('.pf-grid-table tbody tr', { hasText: created.name }).getByRole('link', { name: /Abrir/ }).click();
    await expect(dp.page.locator('.pf-history-changes')).toContainText('Turno');
    await expect(dp.page.locator('.pf-history-changes')).toContainText('3º turno');
    await dp.page.getByRole('button', { name: 'Reprovar' }).click();
    await dp.page.locator('dialog[open]').getByRole('button', { name: 'Reprovar' }).click();
    await expect(dp.page.locator('#pf-reprovar-motivo-erro')).toHaveText('Informe o motivo da reprovação.');
    await dp.page.getByLabel('Motivo da reprovação').fill('Turno não confere com a escala');
    await dp.page.locator('dialog[open]').getByRole('button', { name: 'Reprovar' }).click();
    await expect(dp.page.locator('.pf-flash')).toHaveText('Pedido reprovado. Nada foi alterado.');
    await expect(dp.page.locator('.pf-details')).toContainText('Turno não confere com a escala');

    // 4. O RH envia de novo; o DP aprova pela tela; o cadastro muda e o histórico mostra quem gerou e quem aprovou.
    await page.goto(`/colaboradores/${created.id}/editar`);
    await page.getByLabel('Turno').selectOption('2º turno');
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.locator('.pf-flash')).toHaveText('Enviado para aprovação. O cadastro só muda depois de aprovado.');
    const second = (await dp.pendingIds())[0];
    await dp.page.goto(`/aprovacoes/${second}`);
    await dp.page.getByRole('button', { name: 'Aprovar' }).click();
    await dp.page.locator('dialog[open]').getByRole('button', { name: 'Aprovar' }).click();
    await expect(dp.page.locator('.pf-flash')).toHaveText('Pedido aprovado. A alteração foi aplicada e registrada na auditoria.');
    await page.goto(`/colaboradores/${created.id}`);
    await expect(page.locator('.pf-details')).toContainText('2º turno');
    await expect(page.locator('.pf-history-item').first()).toContainText('por e2e.rh · aprovada por e2e.dp');
  } finally {
    await dp.close();
  }
});

test('desligamento (o DP pede) vai ao gestor do centro de custo e ao RH (A2 + Q-T1, P-134); os dois aprovam', async ({
  page,
  browser,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const baseURL = testInfo.project.use.baseURL;
  const rh = await openSession(browser, 'e2e.rh', baseURL);
  const gestor = await openSession(browser, 'e2e.gestor', baseURL);
  const admin = await openSession(browser, 'e2e.admin', baseURL);
  const dpApprover = await openSession(browser, 'e2e.dp', baseURL);
  try {
    // Colaborador do centro de custo, cadastrado pelo RH antes de haver gestor (o DP aprova; com gestor, ele também — P-91).
    const created = await createCollaborator(rh.page, dpApprover);
    await signIn(page, 'e2e.dp');

    // O ADMIN define o gestor do centro de custo pela tela (centro de custo da cópia, 1.1-C); o RH aprova.
    await admin.page.evaluate(() =>
      fetch('/api/centros-de-custo/sincronizacoes', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"tipo":"completa"}',
      }),
    );
    await admin.page.goto(`/gestores-centro-custo/${COST_CENTER}`);
    const select = admin.page.getByLabel('Gestor', { exact: true });
    await expect(select.locator('option', { hasText: 'e2e.gestor' })).toBeAttached();
    await select.selectOption({ label: 'e2e.gestor' });
    await admin.page.getByRole('button', { name: 'Enviar para aprovação' }).click();
    await expect(admin.page.locator('.pf-flash')).toHaveText(
      'Enviado para aprovação (outra pessoa do RH aprova). O gestor só muda depois de aprovado.',
    );
    await rh.approveOwn();
    await admin.page.reload();
    await expect(admin.page.locator('.pf-details')).toContainText('e2e.gestor');

    // O DP desliga o colaborador desse centro de custo: o pedido vai ao gestor e ao RH (os dois aprovam).
    await page.goto(`/colaboradores/${created.id}`);
    await page.locator('.pf-detail-actions').getByRole('button', { name: 'Desligar' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Desligar' }).click();
    await expect(page.getByText('Desligamento enviado para aprovação. O cadastro só muda depois de aprovado.')).toBeVisible();
    const [requestId] = await gestor.pendingIds();
    expect(await rh.pendingIds()).toEqual([]); // 1.1-C4.1: etapas em sequência — o RH (P-134) decide depois do gestor
    await gestor.page.goto(`/aprovacoes/${requestId}`);
    await expect(gestor.page.locator('.pf-approval-steps')).toContainText(`Gestor do centro de custo ${COST_CENTER}`);
    await gestor.page.getByRole('button', { name: 'Aprovar' }).click();
    await gestor.page.locator('dialog[open]').getByRole('button', { name: 'Aprovar' }).click();
    await expect(gestor.page.locator('.pf-flash')).toHaveText('Sua aprovação foi registrada. O pedido segue para a próxima etapa.');
    expect(await rh.pendingIds()).toEqual([requestId]);
    await page.reload();
    await expect(page.locator('.pf-details')).toContainText('Ativo'); // falta o RH
    await rh.decide(requestId);
    await page.reload();
    await expect(page.locator('.pf-details')).toContainText('Desligado');
  } finally {
    await Promise.all([rh.close(), gestor.close(), admin.close(), dpApprover.close()]);
  }
});

test('pessoas do grupo Gestor de área: incluir vai para "acesso sensível" (DIRETORIA, P-93); o RH não decide', async ({
  page,
  browser,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const baseURL = testInfo.project.use.baseURL;
  const rh = await openSession(browser, 'e2e.rh', baseURL);
  const diretoria = await openSession(browser, 'e2e.diretoria', baseURL);
  try {
    await signIn(page, 'e2e.admin');
    await page.goto('/grupos?busca=GESTOR_AREA');
    await page.locator('.pf-grid-table tbody tr', { hasText: 'GESTOR_AREA' }).getByRole('link').click();
    await page.getByLabel('Incluir pessoa').selectOption({ label: 'e2e.gestor' });
    await page.getByRole('button', { name: 'Incluir (enviar para aprovação)' }).click();
    await expect(page.locator('.pf-flash')).toContainText('Enviado para aprovação.');
    expect(await rh.pendingIds()).toEqual([]);
    const [requestId] = await diretoria.pendingIds();
    const decided = await diretoria.decide(requestId);
    expect(decided.etapas.map((step) => step.aprovador)).toEqual(['Aprovação de acesso sensível']);
    await page.reload();
    await expect(page.locator('.pf-members')).toContainText('e2e.gestor');

    // Volta ao estado inicial (também pela fila): tirar a pessoa do grupo.
    await page.locator('.pf-members li', { hasText: 'e2e.gestor' }).getByRole('button', { name: /Tirar/ }).click();
    await expect(page.locator('.pf-flash')).toContainText('Enviado para aprovação.');
    await diretoria.approveOwn();
    await page.reload();
    await expect(page.locator('.pf-members')).not.toContainText('e2e.gestor');
  } finally {
    await Promise.all([rh.close(), diretoria.close()]);
  }
});

test.describe('celular 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('Aprovações em cartões, sem rolagem horizontal, alvos de 44 px', async ({ page }) => {
    await signIn(page, 'e2e.rh');
    await page.goto('/aprovacoes/minhas');
    await expect(page.locator('h1')).toHaveText('Aprovações');
    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      small: [...document.querySelectorAll('main a.pf-tab, main button')].filter((node) => {
        const box = node.getBoundingClientRect();
        return box.width > 0 && box.height < 44;
      }).length,
    }));
    expect(layout).toEqual({ overflow: false, small: 0 });
  });
});
