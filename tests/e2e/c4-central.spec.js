// 1.1-C4.1 — Ações da Central provisória no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE pf_test_e2e.
// Roteiro: o RH pede outro prazo da Central pela tela de parâmetros; outro RH abre (etapa "Vista"), pergunta à Diretoria, que
// responde pela tela; o RH devolve para revisão e a lista de quem pediu mostra "Devolvida". No celular (360 px): reprovar
// voltando à etapa do gestor do centro de custo. Dados FICTÍCIOS (colaboradores E2E-C4-…, apagados no fim). Sem retry.
import { test, expect } from '@playwright/test';
import { deleteE2ECollaborators } from './e2e-cleanup.js';
import { openSession, submitViaApi, trackRequests } from './e2e-approvals.js';
import { payrollApiFields } from '../helpers/collaborator-fixtures.js';
import { openFromMenu } from './e2e-menu.js';

const COST_CENTER = '02.01.01.03'; // o mesmo centro de custo ativo da cópia do b1 (simulador fictício)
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

test('parâmetro do prazo → Vista, Perguntar/Responder pela tela e Revisar; "Devolvida" na lista de quem pediu', async ({
  page,
  browser,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const baseURL = testInfo.project.use.baseURL;
  const rh2 = await openSession(browser, 'e2e.rh2', baseURL);
  const diretoria = await openSession(browser, 'e2e.diretoria', baseURL);
  try {
    await signIn(page, 'e2e.rh');
    await openFromMenu(page, 'Parâmetros');
    const block = page.locator('section', {
      has: page.getByRole('heading', { name: 'Central — prazo de decisão por etapa (dias úteis)' }),
    });
    await expect(block.locator('.pf-details')).toContainText('2');
    await expect(block.getByLabel(/Novo valor/)).toHaveValue(''); // QA da C4.1: começa vazio (o valor em vigor está acima)
    await block.getByLabel(/Novo valor/).pressSequentially('3');
    await block.getByRole('button', { name: 'Enviar para aprovação' }).click();
    await expect(page.locator('.pf-flash')).toHaveText('Enviado para aprovação (RH). O valor só muda depois de aprovado.');
    await expect(block.getByText(/Há um pedido de troca esperando aprovação/)).toBeVisible();
    const requestId = (await block.getByRole('link', { name: 'Ver o pedido' }).getAttribute('href')).split('/').at(-1);

    // outro RH abre: a etapa fica "Vista" e ele pergunta à Diretoria (o pedido continua na fila)
    await rh2.page.goto(`/aprovacoes/${requestId}`);
    await expect(rh2.page.locator('.pf-approval-steps .pf-status--vista')).toHaveText('Vista');
    await expect(rh2.page.locator('.pf-details')).toContainText('Prazo da etapa atual');
    await rh2.page.getByRole('button', { name: 'Perguntar' }).click();
    const askDialog = rh2.page.locator('dialog[open]');
    await expect(askDialog.getByLabel('Para quem')).toBeFocused();
    await askDialog.getByLabel('Para quem').selectOption({ label: 'e2e.diretoria' });
    await askDialog.getByLabel('Pergunta').fill('O prazo de 3 dias foi combinado com a Diretoria?');
    await askDialog.getByRole('button', { name: 'Enviar a pergunta' }).click();
    await expect(rh2.page.locator('.pf-flash')).toHaveText('Pergunta enviada.');
    await expect(rh2.page.locator('.pf-approval-questions')).toContainText('Sem resposta ainda.');

    // a Diretoria vê o pedido (não decide) e responde
    // ela acha o pedido na aba "Perguntas para mim"
    await diretoria.page.goto('/aprovacoes');
    await expect(diretoria.page.getByRole('link', { name: 'Perguntas para mim (1)' })).toBeVisible(); // QA da C4.1: com o número
    await diretoria.page.getByRole('link', { name: 'Perguntas para mim (1)' }).click();
    await diretoria.page.locator(`a[href="/aprovacoes/${requestId}"]`).first().click();
    await expect(diretoria.page).toHaveURL(new RegExp(`/aprovacoes/${requestId}$`));
    await expect(diretoria.page.getByRole('button', { name: 'Aprovar' })).toHaveCount(0);
    await diretoria.page.getByRole('button', { name: 'Responder' }).click();
    await diretoria.page.locator('dialog[open]').getByLabel('Sua resposta').fill('Sim, combinado.');
    await diretoria.page.locator('dialog[open]').getByRole('button', { name: 'Enviar a resposta' }).click();
    await expect(diretoria.page.locator('.pf-flash')).toHaveText('Resposta enviada.');

    // o RH vê a resposta e devolve para revisão (motivo obrigatório)
    await rh2.page.reload();
    await expect(rh2.page.locator('.pf-approval-questions')).toContainText('Sim, combinado.');
    await rh2.page.getByRole('button', { name: 'Revisar' }).click();
    const reviewDialog = rh2.page.locator('dialog[open]');
    await reviewDialog.getByRole('button', { name: 'Devolver para revisão' }).click();
    await expect(reviewDialog.getByText('Informe o motivo da devolução para revisão.')).toBeVisible();
    await reviewDialog.getByLabel('O que precisa ser revisto').fill('Usar 4 dias, como no acordo.');
    await reviewDialog.getByRole('button', { name: 'Devolver para revisão' }).click();
    await expect(rh2.page.locator('.pf-flash')).toHaveText(
      'Pedido devolvido para revisão. Nada foi alterado; quem gerou pode corrigir e enviar de novo.',
    );

    // quem pediu: "Devolvida" (cor + texto) na lista; o parâmetro ficou livre e com o valor de antes
    await page.goto('/aprovacoes/minhas');
    const row = page.locator('tr', { has: page.locator(`a[href="/aprovacoes/${requestId}"]`) });
    await expect(row.locator('.pf-status--devolvida')).toHaveText('Devolvida');
    await page.goto('/parametros');
    await expect(block.getByRole('button', { name: 'Enviar para aprovação' })).toBeVisible();
    await expect(block.locator('.pf-details')).toContainText('2');
  } finally {
    await Promise.all([rh2.close(), diretoria.close()]);
  }
});

test('celular (360 px): o RH reprova voltando à etapa do gestor do centro de custo; o gestor decide de novo', async ({
  page,
  browser,
}, testInfo) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const baseURL = testInfo.project.use.baseURL;
  const admin = await openSession(browser, 'e2e.admin', baseURL);
  const gestor = await openSession(browser, 'e2e.gestor', baseURL);
  const dp = await openSession(browser, 'e2e.dp', baseURL);
  const rh2 = await openSession(browser, 'e2e.rh2', baseURL);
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

    // colaborador próprio do teste (o RH cadastra; o gestor e o DP aprovam, em sequência)
    await signIn(page, 'e2e.rh');
    const registration = `E2E-C4-${Date.now().toString(36)}`;
    const createId = await submitViaApi(page, 'POST', '/api/colaboradores', {
      ...payrollApiFields(91_000, { nome: `Pessoa ${registration}`, centroCusto: COST_CENTER }),
      matricula: registration,
      admissao: '2025-04-01',
      funcao: 'Conferente',
      vinculo: 'CLT',
      situacao: 'ativo',
    });
    for (let round = 0; round < 2; round += 1) for (const session of [gestor, dp]) await session.approveOwn();
    const { registro } = await json({ page }, `/api/aprovacoes/${createId}`);

    // o DP pede o desligamento; o gestor aprova a 1ª etapa; o RH (2ª) reprova voltando ao gestor, pelo celular
    const terminationId = await submitViaApi(dp.page, 'POST', `/api/colaboradores/${registro}/desligar`, { versao: 1 });
    await gestor.decide(terminationId);
    await rh2.page.setViewportSize({ width: 360, height: 780 });
    await rh2.page.goto(`/aprovacoes/${terminationId}`);
    await expect(rh2.page.locator('.pf-approval-steps .pf-status--aprovada')).toHaveText('Aprovada');
    await rh2.page.getByRole('button', { name: 'Reprovar' }).click();
    const dialog = rh2.page.locator('dialog[open]');
    await dialog.getByLabel(`Voltar para: Gestor do centro de custo ${COST_CENTER}`, { exact: false }).check();
    await dialog.getByLabel('Motivo da reprovação').fill('Conferir a data do último dia.');
    await dialog.getByRole('button', { name: 'Reprovar' }).click();
    await expect(rh2.page.locator('.pf-flash')).toHaveText(
      `Pedido reprovado e devolvido para a etapa: Gestor do centro de custo ${COST_CENTER}.`,
    );
    await expect(rh2.page.locator('.pf-approval-events')).toContainText('Reprovou e voltou para');
    const width = await rh2.page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(width[0]).toBeLessThanOrEqual(width[1]); // sem rolagem lateral no celular

    expect(await gestor.pendingIds()).toContain(terminationId); // o gestor decide de novo
    expect(await rh2.pendingIds()).not.toContain(terminationId);
    await gestor.decide(terminationId, 'reprovar', 'Encerrar o teste.');
  } finally {
    await Promise.all([admin.close(), gestor.close(), dp.close(), rh2.close()]);
  }
});
