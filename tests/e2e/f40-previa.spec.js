// F40 fase A — prévia da importação no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE pf_test_e2e.
// Arquivos 100% FICTÍCIOS gerados pelo projeto (scripts/lib/import-samples.js), enviados pela tela. Nada é gravado.
// UM clique = UM clique; sem retry.
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { importSamples } from '../../scripts/lib/import-samples.js';
import { openFromMenu } from './e2e-menu.js';

const samples = Object.fromEntries(importSamples().map((sample) => [sample.name, sample]));
const asFile = (name) => ({ name, mimeType: 'text/csv', buffer: samples[name].bytes });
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

const totalCollaborators = (page) => page.evaluate(async () => (await (await fetch('/api/colaboradores?tamanho=5')).json()).total);

async function sendFile(page, name) {
  await page.getByLabel('Arquivo CSV').setInputFiles(asFile(name));
  await page.getByRole('button', { name: 'Ver prévia' }).click();
}

test.describe('RH envia arquivos fictícios (Q-T1)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page, 'e2e.rh'); // 1.1-A1 (Q-T1): o RH importa
  });

  test('arquivo válido: prévia com endereço próprio, totais, amostra, relatório vazio e o envio para conferência (b4); nada gravado', async ({
    page,
  }) => {
    const before = await totalCollaborators(page);
    await openFromMenu(page, 'Importar colaboradores');
    await expect(page).toHaveTitle('Importar colaboradores · PeopleFlow');
    await expect(page.getByText('Somente arquivos fictícios:')).toBeVisible();
    await sendFile(page, '01-valido-50-linhas.csv');
    await expect(page).toHaveURL(/\/importacoes\/[A-Za-z0-9-]+$/);
    await expect(page).toHaveTitle('Prévia da importação · PeopleFlow');
    const details = page.locator('.pf-details');
    await expect(details).toContainText('01-valido-50-linhas.csv');
    await expect(details.locator('dt:has-text("Novas") + dd')).toHaveText('50');
    // b4: sem erro, a carga pode ser enviada para conferência (a gravação só depois da aprovação por outra pessoa).
    await expect(page.getByRole('button', { name: 'Enviar a carga para conferência' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Gravar/ })).toHaveCount(0);
    await expect(page.getByText('Nenhum erro ou aviso: todas as linhas estão certas.')).toBeVisible();
    await expect(page.locator('section.pf-grid').last().locator('tbody tr')).toHaveCount(20);
    await page.reload(); // a prévia continua no mesmo endereço
    await expect(details.locator('dt:has-text("Novas") + dd')).toHaveText('50');
    expect(await totalCollaborators(page)).toBe(before);
  });

  test('relatório: numeração do Excel, coluna do arquivo como texto, filtro por tipo e CSV com fórmula neutralizada', async ({ page }) => {
    await page.goto('/importacoes/colaboradores');
    await sendFile(page, '08-aspas-quebras-e-colunas-extras.csv');
    await expect(page.getByText('Linha 1 = cabeçalho; linha 2 = primeira linha de dados (como no Excel).').first()).toBeVisible();
    const rows = page.locator('section.pf-grid').first().locator('tbody tr');
    await expect(rows).toHaveCount(3);
    await expect(page.locator('section.pf-grid [aria-live]').first()).toHaveText('3 erros e avisos encontrados.');
    expect(await page.locator('section.pf-grid [id*=" "]').count()).toBe(0); // ids sem espaço (rótulos e foco)
    await expect(rows.nth(1)).toContainText('=1+1'); // exibido como texto
    await expect(rows.nth(2)).toContainText('4'); // a 3ª linha de dados é a linha 4, apesar da quebra dentro de aspas
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).first().click()]);
    expect(download.suggestedFilename()).toMatch(/^peopleflow-importacao-relatorio-\d{4}-\d{2}-\d{2}\.csv$/);
    const content = (await readFile(await download.path())).subarray(3).toString('utf8');
    expect(content).toContain("1;Aviso;'=1+1;Coluna fora do cadastro: foi ignorada.");
    expect(content).not.toMatch(/;=1\+1;/);
  });

  test('recusas: sem arquivo, separador vírgula, Windows-1252 (tela e servidor), só cabeçalho — uma só mensagem de erro', async ({
    page,
  }) => {
    expected.get(page).push('status of 400');
    await page.goto('/importacoes/colaboradores');
    await page.getByRole('button', { name: 'Ver prévia' }).click();
    await expect(page.locator('main').getByRole('alert')).toHaveText('Escolha a planilha (.xlsx) ou o arquivo CSV.');

    await sendFile(page, '05-separador-virgula.csv');
    await expect(page.locator('main').getByRole('alert')).toContainText('O arquivo usa vírgula como separador.');
    await expect(page.locator('main').getByRole('alert')).toHaveCount(1);

    await sendFile(page, '06-codificacao-windows-1252.csv');
    await expect(page.locator('main').getByRole('alert')).toHaveText('Salve o arquivo como CSV UTF-8.');

    await sendFile(page, '07-so-cabecalho.csv');
    await expect(page.locator('main').getByRole('alert')).toContainText('não tem linhas de dados');
    await expect(page).toHaveURL(/\/importacoes\/colaboradores$/);

    // O servidor confere a codificação mesmo sem a tela (nunca confia só na validação do navegador).
    const server = await page.evaluate(async () => {
      const bytes = new Uint8Array([0x6d, 0x61, 0x74, 0x72, 0xed, 0x63, 0x75, 0x6c, 0x61, 0x3b, 0x78, 0x0d, 0x0a, 0x31, 0x3b, 0x32]);
      const response = await fetch('/api/importacoes/colaboradores/previa', {
        method: 'POST',
        headers: { 'content-type': 'text/csv', 'x-nome-arquivo': 'latin1.csv' },
        body: bytes,
      });
      return { status: response.status, error: (await response.json()).error };
    });
    expect(server).toEqual({ status: 400, error: 'Salve o arquivo como CSV UTF-8.' });
  });
});

test.describe('quem não importa', () => {
  // 1.1-A1 (Q-T1): o RH gera a carga e o DP aprova; gestor e ADMIN não importam.
  for (const login of ['e2e.gestor', 'e2e.admin']) {
    test(`${login}: sem o item de menu; a tela diz "sem permissão"; API 403`, async ({ page }) => {
      expected.get(page).push('status of 403');
      await signIn(page, login);
      await expect(page.getByRole('link', { name: 'Importar colaboradores' })).toHaveCount(0);
      await page.goto('/importacoes/colaboradores');
      await expect(page.getByText('Você não tem permissão para importar colaboradores.')).toBeVisible();
      const status = await page.evaluate(
        async () =>
          (await fetch('/api/importacoes/colaboradores/previa', { method: 'POST', headers: { 'content-type': 'text/csv' }, body: 'x' }))
            .status,
      );
      expect(status).toBe(403);
    });
  }
});

test.describe('celular 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('envio e prévia: sem rolagem horizontal, relatório em cartões, alvos de 44 px', async ({ page }) => {
    await signIn(page, 'e2e.rh');
    await page.goto('/importacoes/colaboradores');
    await sendFile(page, '02-erros-por-linha.csv');
    await expect(page).toHaveURL(/\/importacoes\/[A-Za-z0-9-]+$/);
    await expect(page.locator('section.pf-grid').first().locator('tbody tr').first()).toBeVisible();
    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      // cartões: cabeçalho escondido visualmente (fica para leitor de tela) e células em bloco com o rótulo
      headerHidden: document.querySelector('.pf-grid-table thead').getBoundingClientRect().height <= 1,
      cards: getComputedStyle(document.querySelector('.pf-grid-table tbody td:nth-child(2)'), '::before').content === '"Tipo"',
      small: [...document.querySelectorAll('main button, main a.pf-button')].filter((node) => {
        const box = node.getBoundingClientRect();
        return box.width > 0 && box.height < 44;
      }).length,
    }));
    expect(layout).toEqual({ overflow: false, headerHidden: true, cards: true, small: 0 });
  });
});
