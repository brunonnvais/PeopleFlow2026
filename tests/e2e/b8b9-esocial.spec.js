// b8 + b9 — eSocial com a chave CPF + código da empresa e o leitor de XML real, no navegador real (Edge), servidor real
// (PF_ENV=test) e banco de TESTE pf_test_e2e. Roteiro de QA: Empresas do grupo pela dupla checagem; empresa sem código;
// mesmo CPF em outra empresa; pacote do download na versão S-1.2; versão desconhecida; não celetista; XML do portal
// recusado sem o registro LGPD completo. XML FICTÍCIOS (npm run esocial:exemplos). Sem retry.
import { cnpjCheckDigits, formatCnpj } from '../../src/server/core/companies/inscriptions.js';
import { test, expect } from '@playwright/test';
import { esocialSamples } from '../../scripts/lib/esocial-samples.js';
import { openSession } from './e2e-approvals.js';
import { openFromMenu } from './e2e-menu.js';

/** 1.1-A14: filial FICTÍCIA da FIC-01 (mesma raiz, outro estabelecimento). */
const BRANCH_OF_FIC_01 = formatCnpj(`999999910002${cnpjCheckDigits('999999910002')}`);

const samples = Object.fromEntries(esocialSamples().map((sample) => [sample.folder, sample]));
const filesOf = (folder) => samples[folder].files.map(({ name, bytes }) => ({ name, mimeType: 'text/xml', buffer: bytes }));
const errors = new WeakMap();
const expected = new WeakMap();

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  expected.set(page, ['/api/usuarios/me', 'status of 400', 'status of 422']);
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

async function check(page, folder) {
  await page.goto('/esocial');
  // revisão da Priscila (04/12, item 17): nenhuma instrução de linha de comando na tela
  await expect(page.locator('#pf-esocial-arquivos-dica')).toHaveText('Escolha juntos todos os .zip do mês (ou os XML soltos).');
  await expect(page.getByText(/npm run/)).toHaveCount(0);
  await page.getByLabel('Arquivos XML').setInputFiles(filesOf(folder));
  await page.getByRole('button', { name: 'Checar' }).click();
  await expect(page).toHaveURL(/\/esocial\/[A-Za-z0-9-]+$/);
  return page.locator('section.pf-grid');
}

test('1. Empresas do grupo: o DP vê FIC-01 e FIC-02, inclui a FIC-03 (vira pedido) e o RH aprova; raiz inválida recusada', async ({
  page,
  browser,
}, testInfo) => {
  await signIn(page, 'e2e.dp');
  await openFromMenu(page, 'Empresas do grupo');
  await expect(page.locator('tbody')).toContainText('FIC-01');
  await expect(page.locator('tbody')).toContainText('CNPJ 99.999.992'); // 1.1-A14: empregador (raiz) e estabelecimento
  await expect(page.locator('tbody tr', { hasText: 'FIC-07' })).toContainText(/CPF \*{3}\.\d{3}\.\d{3}-\*{2}/); // CPF mascarado
  // Ajuste 3 (QA do b8): a lista segue o padrão — busca, CSV e ordenação.
  await expect(page.getByRole('searchbox', { name: 'Buscar empresas' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'CSV' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Buscar empresas' }).fill('FIC-02');
  await page.getByRole('searchbox', { name: 'Buscar empresas' }).press('Enter');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.goto('/empresas');
  await page.getByLabel('Código da empresa (o mesmo do cadastro e da carga)').fill('FIC-08');
  await page.locator('#pf-empresa-nome').fill('Empresa Fictícia 08');
  await expect(page.getByLabel('CPF do empregador')).toBeHidden(); // pessoa jurídica: só o CNPJ completo
  await page.getByLabel(/^CNPJ completo do estabelecimento/).fill('123');
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.locator('#pf-empresa-cnpj-erro')).toHaveText(
    'Informe o CNPJ completo do estabelecimento (14 caracteres: letras ou números, os 2 últimos números; dígitos verificadores corretos).',
  ); // 1.1-A15
  // Filial da FIC-01 (mesma raiz): aceita.
  await page.getByLabel(/^CNPJ completo do estabelecimento/).fill(BRANCH_OF_FIC_01);
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.locator('.pf-flash')).toContainText('Enviado para aprovação (RH)');
  await expect(page.locator('tbody')).not.toContainText('FIC-08');

  const rh = await openSession(browser, 'e2e.rh', testInfo.project.use.baseURL);
  try {
    await rh.approveAll();
  } finally {
    await rh.close();
  }

  await page.reload();
  await expect(page.locator('tbody tr', { hasText: 'FIC-08' })).toContainText('CNPJ 99.999.991');
  await expect(page.locator('tbody tr', { hasText: 'FIC-08' })).toContainText(BRANCH_OF_FIC_01);
});

test('2. chave CPF + empresa: CNPJ sem código recusado; mesmo CPF em outra empresa não é o colaborador; origem mostrada', async ({
  page,
}) => {
  await signIn(page, 'e2e.dp');
  const unknown = await check(page, '12-empresa-sem-codigo');
  await expect(unknown).toContainText('Empresa do XML (CNPJ raiz 99999999) sem código cadastrado em "Empresas do grupo" (P-107)');
  await expect(page.locator('.pf-details')).toContainText('OrigemXML fictício de teste');
  const otherCompany = await check(page, '13-mesmo-cpf-outra-empresa');
  await expect(otherCompany).toContainText('Colaborador não encontrado no cadastro (CPF + empresa)');
  await expect(otherCompany).not.toContainText('Função diferente');
});

test('3. leitor real: pacote do download em S-1.2 lido sem ocorrências; versão desconhecida avisada; não celetista recusado', async ({
  page,
}) => {
  await signIn(page, 'e2e.dp');
  await check(page, '14-portal-embrulhado-s1-2');
  await expect(page.getByText('Nenhuma divergência, aviso ou erro.')).toBeVisible();
  const unknownVersion = await check(page, '15-versao-desconhecida');
  await expect(unknownVersion).toContainText('Versão do leiaute não reconhecida (v_S_01_09_00)');
  const notCeletista = await check(page, '16-nao-celetista');
  await expect(notCeletista).toContainText('S-2200 sem dados de celetista (infoCeletista)');
});

test('4. XML do portal é dado real: recusado enquanto o registro LGPD estiver incompleto, com o que falta', async ({ page }) => {
  await signIn(page, 'e2e.dp');
  await page.goto('/esocial');
  await expect(page.locator('[data-dado-real="recusado"]')).toBeVisible(); // 1.1-E (AA-Q2)
  await expect(page.getByText('Somente arquivos fictícios:')).toBeVisible();
  await page.getByLabel('Arquivos XML').setInputFiles(filesOf('04-funcao-diferente'));
  await page.getByLabel(/XML baixados do portal do eSocial/).check();
  await page.getByRole('button', { name: 'Checar' }).click();
  await expect(page.locator('main').getByRole('alert')).toContainText('Dados reais só com o registro LGPD completo. Falta:');
});

test('5. 1.1-A15 (P-146): CNPJ alfanumérico pela tela, no celular — minúsculas viram maiúsculas, o RH aprova e a lista mostra a máscara', async ({
  page,
  browser,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'e2e.dp');
  await page.goto('/empresas');
  await page.getByLabel('Código da empresa (o mesmo do cadastro e da carga)').fill('FIC-A1');
  await page.locator('#pf-empresa-nome').fill('Matriz alfanumérica (fictícia)');
  const cnpj = page.getByLabel(/^CNPJ completo do estabelecimento/);
  await expect(cnpj).not.toHaveAttribute('inputmode', 'numeric'); // o teclado aceita letras
  await cnpj.fill('12.abc.345/01de-35'); // exemplo público da Receita Federal
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.locator('.pf-flash')).toContainText('Enviado para aprovação (RH)');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  const rh = await openSession(browser, 'e2e.rh', testInfo.project.use.baseURL);
  try {
    await rh.approveAll();
  } finally {
    await rh.close();
  }

  await page.reload();
  await expect(page.locator('main')).toContainText('CNPJ 12.ABC.345/01DE-35');
});
