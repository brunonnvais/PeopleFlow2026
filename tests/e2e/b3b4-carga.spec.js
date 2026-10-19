// b3 + b4 — Importador lendo Excel e a carga inicial no navegador real (Edge), servidor real (PF_ENV=test) e banco de
// TESTE pf_test_e2e. Roteiro de QA: planilha com as regras do CSV (fórmula, mesclagem, data como número do Excel); tudo ou
// nada; amostra de 20% por empresa com quem conferiu cada linha; linha errada → conferir tudo; quem gerou não aprova (o RH
// envia, o DP confere e aprova — 1.1-A1); "Carga inicial" no histórico; reenviar não duplica. Só arquivos FICTÍCIOS (exemplos do
// projeto e uma planilha montada no teste, matrículas E2E-B4-…), apagados no fim. Sem retry.
import { test, expect } from '@playwright/test';
import { importSamples } from '../../scripts/lib/import-samples.js';
import { buildXlsx, dateCell } from '../helpers/xlsx-fixtures.js';
import { fictitiousCpf } from '../helpers/collaborator-fixtures.js';
import { deleteE2ECollaborators } from './e2e-cleanup.js';
import { openSession } from './e2e-approvals.js';

const errors = new WeakMap();
const expected = new WeakMap();
const sample = (name) => {
  const found = importSamples().find((item) => item.name === name);
  return { name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: found.bytes };
};
const VALID = '11-excel-valido-50-linhas.xlsx';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await deleteE2ECollaborators();
});

test.afterAll(async () => {
  await deleteE2ECollaborators();
});

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  expected.set(page, ['/api/usuarios/me', 'status of 400', 'status of 403']);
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
  await page.getByLabel('Usuário (e-mail corporativo)').fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Acessar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

async function uploadFile(page, file) {
  await page.goto('/importacoes/colaboradores');
  await page.getByLabel('Planilha (.xlsx) ou arquivo CSV').setInputFiles(file);
  await page.getByRole('button', { name: 'Ver prévia' }).click();
  await expect(page.getByRole('heading', { name: 'Prévia da importação' })).toBeVisible();
  await expect(page.locator('.pf-details')).toBeVisible();
}

/** Aprova o pedido aberto na tela de aprovação; devolve o texto de erro do diálogo, se houver. */
async function approveOnScreen(page) {
  await page.getByRole('button', { name: 'Aprovar' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Aprovar' }).click();
}

test('1. Excel com as regras do CSV: mesclagem, fórmula sem valor e #N/D são erro; com uma linha errada, nada pode seguir', async ({
  page,
}) => {
  await signIn(page, 'e2e.rh'); // 1.1-A1 (Q-T1): o RH importa
  await uploadFile(page, sample('12-excel-mesclada-formula-e-erro.xlsx'));
  await expect(page.getByText('Célula mesclada: desfaça a mesclagem para cada linha ter o próprio valor.').first()).toBeVisible();
  await expect(page.getByText('Fórmula sem valor calculado — abra no Excel, salve e envie de novo.')).toBeVisible();
  await expect(page.getByText('Célula com erro do Excel (ex.: #N/D).')).toBeVisible();
  await expect(page.locator('.pf-import-commit-off')).toContainText('O arquivo tem linhas com erro');
  await expect(page.getByRole('button', { name: 'Enviar a carga para conferência' })).toHaveCount(0);

  // Ajuste 2: .xls antigo com a mensagem certa (não a de CSV UTF-8).
  await page.goto('/importacoes/colaboradores');
  await page
    .getByLabel('Planilha (.xlsx) ou arquivo CSV')
    .setInputFiles({ ...sample('14-excel-antigo.xls'), mimeType: 'application/vnd.ms-excel' });
  await page.getByRole('button', { name: 'Ver prévia' }).click();
  await expect(page.locator('main').getByRole('alert')).toHaveText('Formato .xls não aceito. Abra no Excel e salve como .xlsx.');

  await uploadFile(page, sample('13-excel-uma-linha-errada.xlsx'));
  await expect(page.locator('.pf-details')).toContainText('Com erro1');
  await expect(page.getByRole('button', { name: 'Enviar a carga para conferência' })).toHaveCount(0);
});

test('2. RH gera a carga da planilha válida; DP confere a amostra (registro de quem conferiu) e aprova; quem gerou não aprova (Q-T1)', async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, 'e2e.rh');
  await uploadFile(page, sample(VALID));
  await expect(page.locator('.pf-details')).toContainText('Novas50');
  await expect(page.locator('.pf-details')).toContainText('Origem do arquivoDados fictícios'); // ajuste 3 (QA do b7)
  await expect(page.getByText('Pessoa Fictícia 0001').first()).toBeVisible(); // nome por fórmula, pelo valor salvo
  await page.getByRole('button', { name: 'Enviar a carga para conferência' }).click();
  await expect(page).toHaveURL(/\/conferencia$/);
  await expect(page.locator('.pf-flash')).toContainText('Carga enviada para conferência');
  await expect(page.locator('.pf-details')).toContainText('Origem do arquivoDados fictícios');
  await expect(page.getByText('Você gerou esta carga')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Correta/ })).toHaveCount(0);
  const summary = await page.locator('.pf-details').innerText();
  expect(summary).toMatch(/FIC-01: \d+ de \d+ · FIC-02: \d+ de \d+/);
  await page.getByRole('link', { name: 'Ver o pedido de aprovação' }).click();
  await expect(page.getByText('Você gerou este pedido: outra pessoa precisa decidi-lo (D51).')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Aprovar' })).toHaveCount(0);
  const requestUrl = page.url();

  const dp = await openSession(browser, 'e2e.dp', testInfo.project.use.baseURL);
  try {
    // Ajuste 5 (QA do b7): em ~1120 px, "Para eu decidir" com a ação visível e sem rolagem lateral da página.
    await dp.page.setViewportSize({ width: 1120, height: 800 });
    await dp.page.goto('/aprovacoes');
    const openAction = dp.page.locator('td.pf-grid-row-action').first().getByRole('link');
    await expect(openAction).toBeInViewport();
    expect((await openAction.boundingBox()).x + (await openAction.boundingBox()).width).toBeLessThanOrEqual(1120);
    expect(await dp.page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // Ajuste 2 (QA do b8): em ~1060 px a coluna Ações fixa não cobre a anterior (as secundárias saem).
    await dp.page.setViewportSize({ width: 1060, height: 800 });
    await expect(dp.page.locator('th.pf-grid-secondary').first()).toBeHidden();
    const lastVisible = await dp.page
      .locator('tbody tr')
      .first()
      .evaluate((row) => {
        const cells = [...row.cells].filter((cell) => getComputedStyle(cell).display !== 'none');
        const action = cells.pop().getBoundingClientRect();
        return { previousRight: cells.at(-1).getBoundingClientRect().right, actionLeft: action.left };
      });
    expect(lastVisible.previousRight).toBeLessThanOrEqual(lastVisible.actionLeft + 1);
    await dp.page.setViewportSize({ width: 1366, height: 800 });
    await dp.page.goto(new URL(requestUrl).pathname);
    await expect(dp.page.locator('main')).toContainText('Origem do arquivo'); // ajuste 3: no pedido de aprovação
    // Aprovar antes de conferir: recusado.
    await approveOnScreen(dp.page);
    await expect(dp.page.locator('dialog[open]')).toContainText('Falta conferir');
    await dp.page.locator('dialog[open]').getByRole('button', { name: 'Cancelar' }).click();

    await dp.page.getByRole('link', { name: 'Abrir a conferência da carga' }).click();
    await expect(dp.page.getByRole('heading', { name: 'Amostra sorteada' })).toBeVisible();
    const required = await dp.page.locator('.pf-review-item').count();
    // QA do b3/b4 (ajuste 3): em 1366 px, sem rolagem lateral e com Correta/Errada visíveis; ações separadas.
    await dp.page.setViewportSize({ width: 1366, height: 800 });
    expect(await dp.page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    const firstCorrect = dp.page.getByRole('button', { name: /^Correta/ }).first();
    await expect(firstCorrect).toBeInViewport();
    const box = await firstCorrect.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(1366);
    const back = await dp.page.getByRole('link', { name: '‹ Enviar outro arquivo' }).boundingBox();
    const request = await dp.page.getByRole('link', { name: 'Ver o pedido de aprovação' }).boundingBox();
    expect(request.x - (back.x + back.width)).toBeGreaterThanOrEqual(12);
    // Ajuste 1 (QA do b8): em ~1060 px, CPF, matrícula e data numa linha; nenhum rótulo quebrado no meio.
    await dp.page.setViewportSize({ width: 1060, height: 800 });
    for (const dd of await dp.page.locator('.pf-review-item').first().locator('.pf-review-field--nowrap dd').all()) {
      expect(await dd.evaluate((node) => getComputedStyle(node).whiteSpace)).toBe('nowrap');
      expect((await dd.boundingBox()).height).toBeLessThan(30);
    }

    for (const dt of await dp.page.locator('.pf-review-item').first().locator('.pf-review-field dt').all()) {
      expect((await dt.boundingBox()).height, await dt.innerText()).toBeLessThan(26);
    }

    expect(await dp.page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // Em 390 px: cartões empilhados, sem rolagem lateral.
    await dp.page.setViewportSize({ width: 390, height: 844 });
    expect(await dp.page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    const card = await dp.page.locator('.pf-review-item').first().boundingBox();
    expect(card.width).toBeLessThanOrEqual(390);
    await dp.page.setViewportSize({ width: 1366, height: 800 });
    for (let index = 0; index < required; index += 1) {
      await dp.page
        .getByRole('button', { name: /^Correta/ })
        .first()
        .click();
      await expect(dp.page.locator('.pf-flash')).toContainText('conferida: correta');
    }

    await expect(dp.page.locator('.pf-review-list')).toContainText('Correta · por e2e.dp');
    await expect(dp.page.locator('.pf-details')).toContainText(`Conferidas${required} de ${required} (amostra)`);
    await dp.page.getByRole('link', { name: 'Ver o pedido de aprovação' }).click();
    await approveOnScreen(dp.page);
    await expect(dp.page.locator('.pf-flash')).toContainText(/aprovad/i);
  } finally {
    await dp.close();
  }

  // Histórico de um colaborador da carga: "Carga inicial · arquivo · por e2e.rh · aprovada por e2e.dp".
  await page.goto('/colaboradores?busca=FIC-X-0001');
  await page
    .getByRole('link', { name: /Visualizar/ })
    .first()
    .click();
  await expect(page.locator('.pf-history-head').first()).toContainText(`Carga inicial · arquivo ${VALID}`);
  await expect(page.locator('.pf-history-head').first()).toContainText('por e2e.rh · aprovada por e2e.dp');
  await expect(page.locator('.pf-history-head').first()).toContainText('origem Dados fictícios'); // ajuste 3
});

test('3. reenviar o mesmo arquivo depois de gravado não duplica: "Nada novo para gravar"', async ({ page }) => {
  await signIn(page, 'e2e.rh');
  await uploadFile(page, sample(VALID));
  await expect(page.locator('.pf-details')).toContainText('Já cadastradas, iguais (aviso)50');
  await expect(page.locator('.pf-import-commit-off')).toContainText('Nada novo para gravar');
  await expect(page.getByRole('button', { name: 'Enviar a carga para conferência' })).toHaveCount(0);
});

test('4. RH gera, DP confere (Q-T1); uma linha errada obriga a conferir todas e impede aprovar; o DP reprova', async ({
  page,
  browser,
}, testInfo) => {
  const header = ['cpf', 'empresa', 'matrícula', 'nome', 'admissão', 'função', 'vínculo', 'centro de custo', 'departamento', 'turno'];
  const rows = Array.from({ length: 8 }, (_, index) => {
    const n = index + 1;
    return [
      fictitiousCpf(71_000 + n),
      n <= 5 ? 'FIC-01' : 'FIC-02',
      `E2E-B4-${n}`,
      `Pessoa E2E ${n}`,
      dateCell(45383),
      'Conferente',
      'CLT',
      '01.002.002.004',
      'Armazenagem',
      '1º turno',
    ];
  });
  const file = {
    name: 'e2e-carga-rh.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: buildXlsx([header, ...rows]),
  };

  await signIn(page, 'e2e.rh');
  await uploadFile(page, file);
  await page.getByRole('button', { name: 'Enviar a carga para conferência' }).click();
  await expect(page).toHaveURL(/\/conferencia$/);
  const reviewPath = new URL(page.url()).pathname;

  const dp = await openSession(browser, 'e2e.dp', testInfo.project.use.baseURL);
  try {
    await dp.page.goto(reviewPath);
    await expect(dp.page.locator('.pf-details')).toContainText('FIC-01: 1 de 5 · FIC-02: 1 de 3');
    // Marcar como errada: confirmação (foco em Cancelar); Esc cancela.
    await dp.page
      .getByRole('button', { name: /^Errada/ })
      .first()
      .click();
    await expect(dp.page.locator('dialog[open]').getByRole('button', { name: 'Cancelar' })).toBeFocused();
    await dp.page.keyboard.press('Escape');
    await expect(dp.page.locator('dialog[open]')).toHaveCount(0);
    await dp.page
      .getByRole('button', { name: /^Errada/ })
      .first()
      .click();
    await dp.page.locator('dialog[open]').getByRole('button', { name: 'Marcar como errada' }).click();
    await expect(dp.page.locator('.pf-flash')).toContainText('Agora é preciso conferir todas as linhas novas');
    await expect(dp.page.getByRole('heading', { name: 'Todas as linhas novas' })).toBeVisible();
    await expect(dp.page.locator('.pf-review-item')).toHaveCount(8);
    await expect(dp.page.getByRole('alert')).toContainText('a carga não pode ser aprovada');

    await dp.page.getByRole('link', { name: 'Ver o pedido de aprovação' }).click();
    await approveOnScreen(dp.page);
    await expect(dp.page.locator('dialog[open]')).toContainText('linha conferida como errada');
    await dp.page.locator('dialog[open]').getByRole('button', { name: 'Cancelar' }).click();
    await dp.page.getByRole('button', { name: 'Reprovar' }).click();
    await dp.page.getByLabel('Motivo da reprovação').fill('Linha diferente do relatório de origem (fictício).');
    await dp.page.locator('dialog[open]').getByRole('button', { name: 'Reprovar' }).click();
    await expect(dp.page.locator('.pf-flash')).toContainText(/reprovad/i);
  } finally {
    await dp.close();
  }

  await page.goto(reviewPath);
  await expect(page.locator('.pf-details')).toContainText('Reprovada');
  await page.goto('/colaboradores?busca=E2E-B4');
  await expect(page.getByText('Nenhum resultado')).toBeVisible();
});
