// F41 fase A — checagem eSocial só na leitura no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE
// pf_test_e2e (com os 30 colaboradores do seed fictício). XML 100% FICTÍCIOS gerados pelo projeto, enviados pela tela.
// Nada é gravado. UM clique = UM clique; sem retry.
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { esocialPackageSamples, esocialSamples } from '../../scripts/lib/esocial-samples.js';
import { openFromMenu } from './e2e-menu.js';

const samples = Object.fromEntries(esocialSamples().map((sample) => [sample.folder, sample]));
const filesOf = (folder) => samples[folder].files.map(({ name, bytes }) => ({ name, mimeType: 'text/xml', buffer: bytes }));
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

async function sendFolder(page, folder) {
  await page.getByLabel('Arquivos XML').setInputFiles(filesOf(folder));
  await page.getByRole('button', { name: 'Checar' }).click();
}

const reportRows = (page) => page.locator('section.pf-grid tbody tr');

test.describe('DP checa XML fictícios', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page, 'e2e.dp');
  });

  test('função diferente: resultado com endereço próprio, só leitura, sem valores; CSV; nada gravado', async ({ page }) => {
    const before = await page.evaluate(async () => (await (await fetch('/api/colaboradores?tamanho=5')).json()).total);
    await openFromMenu(page, 'Checagem eSocial');
    await expect(page).toHaveTitle('Checagem eSocial · PeopleFlow');
    await expect(page.getByText('Só leitura:')).toBeVisible();
    await sendFolder(page, '04-funcao-diferente');
    await expect(page).toHaveURL(/\/esocial\/[A-Za-z0-9-]+$/);
    await expect(page).toHaveTitle('Resultado da checagem eSocial · PeopleFlow');
    await expect(page.locator('.pf-details dt:has-text("Divergências") + dd')).toHaveText('1');
    await expect(reportRows(page)).toHaveCount(1);
    await expect(reportRows(page).first()).toContainText('F-0004');
    await expect(page.locator('section.pf-grid [aria-live]')).toHaveText('1 ocorrência encontrada.'); // concordância
    await expect(reportRows(page).first()).toContainText('Função diferente entre o cadastro e o S-2200');
    await expect(page.locator('main')).not.toContainText('Supervisor Fictício'); // valor do XML nunca aparece
    await expect(page.getByText(/Comparação de salário só depois de cargos e salários e das faixas/)).toBeVisible();
    await expect(page.locator('.pf-details')).toContainText('OrigemXML fictício de teste'); // b9
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).click()]);
    expect(download.suggestedFilename()).toMatch(/^peopleflow-esocial-checagem-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = (await readFile(await download.path())).subarray(3).toString('utf8');
    expect(csv).toContain('Divergência;F-0004;Função diferente entre o cadastro e o S-2200');
    await page.reload();
    await expect(reportRows(page)).toHaveCount(1);
    expect(await page.evaluate(async () => (await (await fetch('/api/colaboradores?tamanho=5')).json()).total)).toBe(before);
  });

  test('salário pendente (P-28) e arquivos recusados (DOCTYPE/XXE, expansão, malformado) e outro tipo de evento ignorado (1.1-G)', async ({
    page,
  }) => {
    await page.goto('/esocial');
    await sendFolder(page, '06-salario-pendente-p28');
    await expect(reportRows(page)).toHaveCount(1);
    await expect(reportRows(page).first()).toContainText('comparação de salário pendente (P-28)');
    await expect(page.locator('main')).not.toContainText('2345');

    await page.goto('/esocial');
    await sendFolder(page, '08-recusados-por-arquivo');
    await expect(page.locator('.pf-details dt:has-text("Arquivos recusados") + dd')).toHaveText('3');
    await expect(page.locator('main')).toContainText('XML com DOCTYPE ou ENTITY não é aceito.');
    await expect(page.locator('.pf-details dt:has-text("Arquivos ignorados (outros tipos)") + dd')).toHaveText('1 — S-2206: 1');
  });

  test('recusas do envio: sem arquivo, ISO-8859-1 (tela e servidor), mais de 50 — uma só mensagem', async ({ page }) => {
    expected.get(page).push('status of 400');
    await page.goto('/esocial');
    await page.getByRole('button', { name: 'Checar' }).click();
    await expect(page.locator('main').getByRole('alert')).toHaveText('Escolha os arquivos XML ou os .zip do portal.');
    await sendFolder(page, '09-codificacao-iso-8859-1');
    await expect(page.locator('main').getByRole('alert')).toHaveText(
      'O arquivo "s2200-iso-8859-1.xml" não está em UTF-8. Salve o XML em UTF-8.',
    );
    await sendFolder(page, '11-mais-de-1000-arquivos');
    await expect(page.locator('main').getByRole('alert')).toHaveText('Envie de 1 a 1.000 arquivos XML.');
    await expect(page.locator('main').getByRole('alert')).toHaveCount(1);

    // O servidor confere a codificação mesmo sem a tela.
    const [iso] = samples['09-codificacao-iso-8859-1'].files;
    const server = await page.evaluate(async (content) => {
      const response = await fetch('/api/esocial/checagens', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ arquivos: [{ nome: 'iso.xml', conteudo: content }] }),
      });
      return { status: response.status, error: (await response.json()).error };
    }, iso.bytes.toString('base64'));
    expect(server).toEqual({ status: 400, error: 'O arquivo "iso.xml" não está em UTF-8. Salve o XML em UTF-8.' });
  });

  test('1.1-G: o .zip do portal vai sozinho; comparados e ignorados por tipo; .zip dentro de .zip recusado', async ({ page }) => {
    expected.get(page).push('status of 400');
    const [portal, nested] = esocialPackageSamples();
    const zipFile = (sample) => ({ name: sample.name, mimeType: 'application/zip', buffer: sample.bytes });
    await page.goto('/esocial');
    // .zip junto com XML soltos: a tela avisa antes de enviar
    await page.getByLabel('Arquivos XML').setInputFiles([zipFile(portal), ...filesOf('01-sem-divergencia')]);
    await page.getByRole('button', { name: 'Checar' }).click();
    await expect(page.locator('main').getByRole('alert')).toHaveText('Envie só os .zip do portal ou só arquivos XML soltos.');

    await page.getByLabel('Arquivos XML').setInputFiles([zipFile(portal)]);
    await page.getByRole('button', { name: 'Checar' }).click();
    await expect(page).toHaveURL(/\/esocial\/[A-Za-z0-9-]+$/);
    await expect(page.locator('.pf-details dt:has-text("Arquivos") + dd').first()).toHaveText('20-pacote-do-portal.zip');
    await expect(page.locator('.pf-details dt:has-text("Arquivos enviados") + dd')).toHaveText('7');
    await expect(page.locator('.pf-details dt:has-text("Arquivos ignorados (outros tipos)") + dd')).toHaveText(
      '4 — S-1210: 2; S-2205: 1; não XML: 1',
    );
    await expect(reportRows(page)).toHaveCount(0);

    await page.goto('/esocial');
    await page.getByLabel('Arquivos XML').setInputFiles([zipFile(nested)]);
    await page.getByRole('button', { name: 'Checar' }).click();
    await expect(page.locator('main').getByRole('alert')).toHaveText(
      '.zip dentro de .zip não é aceito. Envie o pacote do portal como ele vem.',
    );
  });

  test('1.1-G2: dois .zip do mesmo mês numa checagem, com progresso e competência; meses diferentes recusados', async ({ page }) => {
    expected.get(page).push('status of 400');
    const [, , firstPart, secondPart, otherMonth] = esocialPackageSamples();
    const zipFile = (sample) => ({ name: sample.name, mimeType: 'application/zip', buffer: sample.bytes });
    await page.goto('/esocial');
    // a resposta demora: a tela mostra que o envio terminou e a comparação está em andamento
    await page.route('**/api/esocial/checagens/pacote', async (route) => {
      const response = await route.fetch();
      await new Promise((resolve) => setTimeout(resolve, 800));
      await route.fulfill({ response });
    });
    await page.getByLabel('Arquivos XML').setInputFiles([zipFile(firstPart), zipFile(secondPart)]);
    await page.getByRole('button', { name: 'Checar' }).click();
    await expect(page.locator('#pf-esocial-progresso-texto')).toHaveText(/^(Enviando… \d+%|Enviado\. Comparando com o cadastro…)$/);
    await expect(page.getByRole('button', { name: 'Enviando…' })).toBeDisabled();
    await expect(page).toHaveURL(/\/esocial\/[A-Za-z0-9-]+$/);
    await page.unroute('**/api/esocial/checagens/pacote');
    await expect(page.locator('.pf-details dt:has-text("Arquivos") + dd').first()).toHaveText(
      '22-mes-em-dois-zips-parte-1.zip + 22-mes-em-dois-zips-parte-2.zip',
    );
    await expect(page.locator('.pf-details dt:has-text("Competência dos S-1200") + dd')).toHaveText('09/2026');
    await expect(page.locator('.pf-details dt:has-text("Arquivos enviados") + dd')).toHaveText('4');
    await expect(page.locator('.pf-details dt:has-text("Divergências") + dd')).toHaveText('0');

    await page.goto('/esocial');
    await page.getByLabel('Arquivos XML').setInputFiles([zipFile(secondPart), zipFile(otherMonth)]);
    await page.getByRole('button', { name: 'Checar' }).click();
    await expect(page.locator('main').getByRole('alert')).toHaveText(
      'Os .zip são de meses diferentes (1º: 09/2026; 2º: 08/2026). Envie só os .zip de um mesmo mês.',
    );
    // depois do envio, a barra some e a região anunciada fica vazia (continua na página)
    await expect(page.locator('.pf-upload-progress progress')).toBeHidden();
    await expect(page.locator('#pf-esocial-progresso-texto')).toHaveText('');
  });
});

test.describe('quem não faz a checagem', () => {
  for (const login of ['e2e.rh', 'e2e.gestor', 'e2e.admin']) {
    test(`${login}: sem o item de menu; a tela diz "sem permissão"; API 403`, async ({ page }) => {
      expected.get(page).push('status of 403');
      await signIn(page, login);
      await expect(page.getByRole('link', { name: 'Checagem eSocial' })).toHaveCount(0);
      await page.goto('/esocial');
      await expect(page.getByText('Você não tem permissão para a checagem eSocial.')).toBeVisible();
      const status = await page.evaluate(
        async () =>
          (await fetch('/api/esocial/checagens', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status,
      );
      expect(status).toBe(403);
    });
  }
});

test.describe('celular 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('resultado com divergências e avisos: cartões, sem rolagem horizontal, alvos de 44 px', async ({ page }) => {
    await signIn(page, 'e2e.dp');
    await page.goto('/esocial');
    await sendFolder(page, '07-avisos-p46');
    await expect(page).toHaveURL(/\/esocial\/[A-Za-z0-9-]+$/);
    await expect(reportRows(page).first()).toBeVisible();
    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      headerHidden: document.querySelector('.pf-grid-table thead').getBoundingClientRect().height <= 1,
      cards: getComputedStyle(document.querySelector('.pf-grid-table tbody td:nth-child(1)'), '::before').content === '"Tipo"',
      small: [...document.querySelectorAll('main button, main a.pf-button')].filter((node) => {
        const box = node.getBoundingClientRect();
        return box.width > 0 && box.height < 44;
      }).length,
    }));
    expect(layout).toEqual({ overflow: false, headerHidden: true, cards: true, small: 0 });
  });
});
