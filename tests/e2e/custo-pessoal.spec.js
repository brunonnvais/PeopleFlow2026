// 1.2.1-tela-custo — Custo de pessoal · eSocial no layout do protótipo aprovado (Diretoria, 12/11), no navegador real, com pacote
// SINTÉTICO (tests/helpers/esocial-cost-samples.js; CPFs e empresas fictícios do seed do E2E). Fluxo aprovado: o ADMIN importa →
// o DP classifica a rubrica pendente (outra pessoa do DP aprova o de/para) → o DP aprova e libera → a DIRETORIA consulta a
// tabela → o DP exporta. Bloqueios: o DP que importou não aprova; a DIRETORIA antes da aprovação; o ADMIN sem a tabela.
// Roda no projeto 'custo' (servidor de teste com PF_EMBARALHAR_DADO_REAL=nao, como na homologação). Com PF_E2E_PRINTS=<pasta>,
// grava os prints das 5 abas de cada perfil nessa pasta (fora do repositório).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import * as XLSX from 'xlsx';
import { openSession } from './e2e-approvals.js';
import { FICTITIOUS_COMPANY_REGISTRY, fictitiousCpf } from '../../scripts/lib/fictitious-collaborators.js';
import { RUBRICS, receiptOf, s1200, s5001, s5003, s5011, zipOf } from '../helpers/esocial-cost-samples.js';

test.describe.configure({ mode: 'serial', timeout: 120_000 }); // importação + várias abas por teste

const ROOT = '99999991'; // FIC-01 (seed do E2E)
const ESTABLISHMENT = FICTITIOUS_COMPANY_REGISTRY.find((company) => company.code === 'FIC-01').establishment;
const PENDING_RUBRIC = { code: '7777', table: 'TAB1', nature: '', type: '', cp: '', fgts: '', description: 'RUBRICA SEM NATUREZA' };
const TABS = ['Importar', 'Rubricas', 'Conferência e aprovação', 'Tabela por funcionário', 'Histórico'];

/** Pacote sintético de uma competência: 3 pessoas do cadastro (FIC-01) + 1 fora do cadastro; uma rubrica sem natureza. */
function packageOf(period, offset) {
  const files = [];
  let base = 0;
  let discount = 0;
  const people = [1, 2, 4, 900001].map((n) => ({ n, cpf: fictitiousCpf(n) }));
  people.forEach(({ n, cpf }, index) => {
    const receipt = receiptOf(offset + index);
    const salary = 250000 + index * 50000;
    const items = [
      { rubric: RUBRICS.salario, cents: salary },
      { rubric: RUBRICS.horaExtra, cents: 20000 },
      { rubric: RUBRICS.inss, cents: Math.round((salary + 20000) * 0.09) },
      ...(index === 0 ? [{ rubric: PENDING_RUBRIC, cents: 15000 }] : []),
    ];
    const workerBase = salary + 20000;
    const workerDiscount = Math.round(workerBase * 0.09);
    base += workerBase;
    discount += workerDiscount;
    const registration = `ES-${n}`;
    files.push(
      { name: `S-1200-${n}.xml`, text: s1200({ cpf, registration, items, period, root: ROOT, receipt, establishment: ESTABLISHMENT }) },
      {
        name: `S-5001-${n}.xml`,
        text: s5001({ cpf, registration, baseReceipt: receipt, baseCents: workerBase, discountCents: workerDiscount, period, root: ROOT }),
      },
      {
        name: `S-5003-${n}.xml`,
        text: s5003({
          cpf,
          registration,
          baseReceipt: receipt,
          baseCents: workerBase,
          depositCents: Math.round(workerBase * 0.08),
          period,
          root: ROOT,
        }),
      },
    );
  });
  files.push({ name: 'S-5011.xml', text: s5011({ baseCents: base, discountCents: discount, period, root: ROOT }) });
  return zipOf(files);
}

async function print(page, profile, tab) {
  const folder = process.env.PF_E2E_PRINTS;
  if (!folder) return;
  await page.screenshot({
    path: join(folder, `${profile}-${String(TABS.indexOf(tab) + 1)}-${tab.replace(/\W+/g, '-').toLowerCase()}.png`),
    fullPage: true,
  });
}

async function openTab(page, name) {
  await page.getByRole('tab', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole('tab', { name: new RegExp(`^${name}`) })).toHaveAttribute('aria-selected', 'true');
}

async function printAllTabs(page, profile) {
  for (const tab of TABS) {
    await openTab(page, tab);
    await page.waitForTimeout(150);
    await print(page, profile, tab);
  }
}

/** Registro LGPD completo (o pacote do portal é dado real): o ADMIN registra e a DIRETORIA confirma o que faltar. */
async function completeLgpd(admin, board) {
  const pending = await admin.page.evaluate(async () => {
    const registry = await (await fetch('/api/lgpd')).json();
    const ids = [];
    for (const item of registry.tratamentos) {
      if (item.confirmadoPor) continue;
      const response = await fetch(`/api/lgpd/tratamentos/${item.chave}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ basesLegais: ['art7-II'], versao: item.versao }),
      });
      const body = await response.json();
      if (body.aprovacao) ids.push(body.aprovacao);
    }

    return ids;
  });
  for (const id of pending) await board.decide(id);
}

let admin;
let dp;
let dp2;
let board;

test.beforeAll(async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL;
  admin = await openSession(browser, 'e2e.admin', baseURL);
  dp = await openSession(browser, 'e2e.dp', baseURL);
  dp2 = await openSession(browser, 'e2e.dp2', baseURL);
  board = await openSession(browser, 'e2e.diretoria', baseURL);
  await completeLgpd(admin, board);
});

test.afterAll(async () => {
  for (const session of [admin, dp, dp2, board]) await session?.close();
});

test('1. ADMIN importa (Substituir, com rescisões): progresso, resumo em blocos, selo "aguardando aprovação"; não aprova e não vê a tabela', async () => {
  const page = admin.page;
  await page.goto('/custo-pessoal');
  await expect(page.getByRole('heading', { name: 'Custo de pessoal · eSocial' })).toBeVisible();
  await expect(page.locator('[data-situacao]')).toHaveText('Sem importação');
  await openTab(page, 'Importar');
  await expect(page.getByRole('button', { name: 'Substituir' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Incluir verbas rescisórias (S-2299)')).toBeChecked();
  await page.setInputFiles('#pf-custo-arquivos', {
    name: 'pacote-junho.zip',
    mimeType: 'application/zip',
    buffer: packageOf('2026-06', 6100),
  });
  await expect(page.locator('.pf-cost-files')).toContainText('pacote-junho.zip');
  await page.getByRole('button', { name: 'Complementar' }).click();
  await expect(page.getByText('Complementar: junta com o que já foi importado.')).toBeVisible();
  await page.getByRole('button', { name: 'Substituir' }).click();
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(page.getByText('Importação concluída. Veja o resumo abaixo.')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-situacao]')).toHaveText('Importado · aguardando aprovação');
  const tiles = page.locator('#pf-custo-painel-importar .pf-cost-tile');
  await expect(tiles.filter({ hasText: 'Trabalhadores' })).toContainText('4');
  await expect(tiles.filter({ hasText: /^1Fora do cadastro/ })).toBeVisible();
  await expect(tiles.filter({ hasText: 'Rubricas sem classificação' })).toContainText('1');
  await expect(page.getByText(/Importado por e2e\.admin às/)).toBeVisible();
  await expect(page.getByText(/Importado por e2e\.admin às .*Próximo passo: o DP confere e aprova\./)).toBeVisible();
  await expect(page.getByRole('tab', { name: /Rubricas \(1 pendente\)/ })).toBeVisible();

  await openTab(page, 'Rubricas');
  await expect(page.getByText('Só o DP classifica rubricas. Aqui é só para consulta.')).toBeVisible();
  await openTab(page, 'Conferência e aprovação');
  await expect(page.locator('[data-motivo="not-allowed"]')).toHaveText('Só o DP aprova.');
  await expect(page.getByRole('button', { name: 'Aprovar e liberar' })).toBeDisabled();
  await openTab(page, 'Tabela por funcionário');
  await expect(
    page.getByText('Você não tem permissão para ver valores por funcionário. A T.I. vê só os totais da conferência.'),
  ).toBeVisible();
  await printAllTabs(page, 'admin');
});

test('2. DIRETORIA antes da aprovação: só vê competências aprovadas; não importa', async () => {
  const page = board.page;
  await page.goto('/custo-pessoal');
  await openTab(page, 'Tabela por funcionário');
  await expect(page.getByText(/A Diretoria só vê competências aprovadas/)).toBeVisible();
  await openTab(page, 'Importar');
  await expect(page.getByText('A Diretoria só consulta. A importação é feita pela T.I. ou pelo DP.')).toBeVisible();
  await print(page, 'diretoria-antes', 'Tabela por funcionário');
});

test('3. DP classifica a rubrica pendente pela fila; outra pessoa do DP aprova; a pendência some', async () => {
  const page = dp.page;
  await page.goto('/custo-pessoal?aba=rubricas');
  const row = page.locator('tr', { hasText: '7777' });
  await expect(row.locator('.pf-cost-badge')).toHaveText('pendente');
  await row.getByLabel('Coluna da rubrica 7777').selectOption({ label: 'Outros proventos' });
  await row.getByRole('button', { name: 'Enviar a classificação da rubrica 7777' }).click();
  await expect(page.getByText(/Rubrica 7777: classificação enviada para aprovação/)).toBeVisible();
  await expect(page.locator('tr', { hasText: '7777' }).getByRole('link', { name: 'pedido pendente' })).toBeVisible();
  const requestId = await page.evaluate(async () => {
    const imports = (await (await fetch('/api/custo-pessoal/importacoes')).json()).itens;
    const rubrics = await (await fetch(`/api/custo-pessoal/importacoes/${imports[0].id}/rubricas`)).json();
    return rubrics.rubrics.find((item) => item.code === '7777').pendingRequestId;
  });
  await dp2.decide(requestId); // D51: quem pediu não aprova; outra pessoa do DP aprova
  await page.reload();
  await expect(page.getByRole('tab', { name: /^Rubricas$/ })).toBeVisible();
  await expect(page.locator('tr', { hasText: '7777' }).locator('.pf-cost-badge')).toHaveCount(0);
});

test('4. DP confere e aprova ("Aprovar e liberar"): de/para depois da importação pede importar de novo; selo "Aprovado por", histórico registra', async () => {
  const page = dp.page;
  // revisão do Thiago (18/11, N1): a rubrica classificada DEPOIS da importação não está nos valores gravados
  await page.goto('/custo-pessoal?aba=conferencia');
  await expect(page.locator('[data-motivo="reimport"]')).toContainText('Importe de novo');
  await expect(page.getByRole('button', { name: 'Aprovar e liberar' })).toBeDisabled();
  const importer = admin.page;
  await importer.goto('/custo-pessoal');
  await openTab(importer, 'Importar');
  await importer.setInputFiles('#pf-custo-arquivos', {
    name: 'pacote-junho.zip',
    mimeType: 'application/zip',
    buffer: packageOf('2026-06', 6100),
  });
  await importer.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(importer.getByText(/^Importação concluída\./)).toBeVisible({ timeout: 60_000 });
  await page.goto('/custo-pessoal?aba=conferencia');
  await expect(page.getByRole('table', { name: /Totais por empresa/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Notas para a conferência' })).toBeVisible();
  const approve = page.getByRole('button', { name: 'Aprovar e liberar' });
  await expect(approve).toBeEnabled();
  await printAllTabs(page, 'dp-antes-de-aprovar');
  await openTab(page, 'Conferência e aprovação');
  await approve.click();
  await expect(page.getByText(/Competência 06\/2026 aprovada e liberada/)).toBeVisible();
  await expect(page.locator('[data-situacao]')).toHaveText(/^Aprovado por e2e\.dp em \d{2}\/\d{2}\/\d{4}/);
  // revisão da Priscila (04/12, item 15): depois de aprovada, o resumo não diz mais "próximo passo: o DP confere e aprova"
  await expect(page.getByText(/Importado por e2e\.admin às .*Aprovada por e2e\.dp em \d{2}\/\d{2}\/\d{4}/)).toHaveCount(1);
  await expect(page.getByText(/Próximo passo: o DP confere e aprova/)).toHaveCount(0);
  await openTab(page, 'Histórico');
  await expect(page.locator('.pf-cost-log')).toContainText('Aprovou e liberou a competência');
  await expect(page.locator('.pf-cost-log')).toContainText('Classificou a rubrica 7777 como "Outros proventos"');
  await expect(page.locator('.pf-cost-log')).toContainText(/Importou 1 pacote \(substituição, com rescisões\)/);
});

test('5. DIRETORIA depois da aprovação: consulta a tabela (Total e Média), sem exportar; conferência só leitura', async () => {
  const page = board.page;
  await page.goto('/custo-pessoal?aba=tabela');
  const table = page.getByRole('table', { name: 'Tabela por funcionário' }).or(page.locator('.pf-cost-table--wide'));
  await expect(table).toContainText('Pessoa Fictícia 001');
  await expect(table).toContainText('Total (4 pessoas)');
  await expect(table).toContainText('Média por pessoa');
  await expect(page.getByRole('link', { name: 'Baixar Excel' })).toHaveCount(0);
  await expect(page.getByText('A Diretoria consulta a tabela; a exportação fica com o DP.')).toBeVisible();
  await printAllTabs(page, 'diretoria');
});

test('6. DP filtra (busca e "Só fora do cadastro") e exporta o Excel com o rodapé "Aprovado por"', async () => {
  const page = dp.page;
  await page.goto('/custo-pessoal?aba=tabela');
  const table = page.locator('.pf-cost-table--wide');
  await expect(table).toContainText('Total (4 pessoas)');
  await page.getByLabel('Só fora do cadastro').check();
  await expect(table).toContainText('Total (1 pessoas)');
  await expect(table.locator('.pf-cost-badge')).toHaveText('Fora do cadastro');
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(table).toContainText('Total (4 pessoas)'); // a tabela voltou antes de buscar (sem aproveitar o Total do filtro anterior)
  await page.getByLabel('Buscar nome ou matrícula').fill('Fictícia 002');
  await expect(table).toContainText('Total (1 pessoas)');
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(table).toContainText('Total (4 pessoas)');
  await page.waitForTimeout(500); // depois do atraso da busca (350 ms): nada volta depois de limpar
  await expect(table).toContainText('Total (4 pessoas)');
  // F38: toda coluna ordenável (clicar de novo inverte)
  await table.getByRole('button', { name: 'Nome' }).click();
  await expect(table.locator('th[data-ordem="nome"]')).toHaveAttribute('aria-sort', 'ascending');
  await table.getByRole('button', { name: /^Nome/ }).click();
  await expect(table.locator('th[data-ordem="nome"]')).toHaveAttribute('aria-sort', 'descending');
  await expect(table.locator('tbody tr').first()).toContainText('Pessoa Fictícia 004');
  await printAllTabs(page, 'dp');
  await openTab(page, 'Tabela por funcionário');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Baixar Excel' }).click()]);
  const book = XLSX.read(readFileSync(await download.path()), { type: 'buffer' });
  const lines = XLSX.utils.sheet_to_json(book.Sheets['Custo eSocial'], { header: 1 }).map((line) => String(line[0] ?? ''));
  expect(lines.some((line) => /^Competência 06\/2026 · Aprovado por e2e\.dp em \d{2}\/\d{2}\/\d{4}$/.test(line))).toBe(true);
  await openTab(page, 'Histórico');
  await expect(page.locator('.pf-cost-log')).toContainText('Exportou o Excel (4 linhas)');
});

test('7. bloqueio: o DP que importou não aprova o próprio pacote (dupla checagem)', async () => {
  const page = dp.page;
  await page.goto('/custo-pessoal?aba=importar');
  await page.setInputFiles('#pf-custo-arquivos', {
    name: 'pacote-maio.zip',
    mimeType: 'application/zip',
    buffer: packageOf('2026-05', 6200),
  });
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(page.getByText('Importação concluída. Veja o resumo abaixo.')).toBeVisible({ timeout: 60_000 });
  await openTab(page, 'Conferência e aprovação');
  await expect(page.locator('[data-motivo="self-imported"]')).toHaveText(
    'Quem importou não pode aprovar o próprio pacote (dupla checagem). Peça para a T.I. importar, ou outra pessoa do DP.',
  );
  await expect(page.getByRole('button', { name: 'Aprovar e liberar' })).toBeDisabled();
});

test('8. celular (360 px) e tema claro: sem rolagem horizontal na página (só as tabelas rolam, na própria caixa); abas e ações alcançáveis', async () => {
  const page = dp.page;
  await page.setViewportSize({ width: 360, height: 800 });
  for (const tab of ['Conferência e aprovação', 'Tabela por funcionário', 'Importar']) {
    await page.goto('/custo-pessoal');
    await expect(page.locator('#pf-custo-competencia')).toBeVisible(); // dados carregados (não mede a tela vazia)
    await openTab(page, tab);
    if (tab !== 'Importar') await expect(page.locator('[role="tabpanel"]:not([hidden]) .pf-cost-scroll').first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, tab).toBeLessThanOrEqual(1);
    await print(page, 'dp-celular', tab);
  }

  const scroll = page.locator('.pf-cost-scroll').first();
  await expect(scroll).toHaveAttribute('tabindex', '0');
  // tema claro (o botão do cabeçalho troca o tema)
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('button', { name: /tema/i }).first().click();
  await openTab(page, 'Conferência e aprovação');
  await print(page, 'dp-tema-claro', 'Conferência e aprovação');
  await openTab(page, 'Tabela por funcionário');
  await print(page, 'dp-tema-claro', 'Tabela por funcionário');
});

test('9. pacote com duas competências: "Cancelar importação" desiste sem gravar e libera o próximo envio (revisão do Thiago, 18/11, N3)', async () => {
  const page = admin.page;
  const mixed = zipOf(
    [
      [1, '2026-04'],
      [2, '2026-04'],
      [4, '2026-03'],
    ].map(([n, period], index) => ({
      name: `S-1200-${n}-${period}.xml`,
      text: s1200({
        cpf: fictitiousCpf(n),
        registration: `ES-${n}`,
        items: [{ rubric: RUBRICS.salario, cents: 300000 }],
        period,
        root: ROOT,
        receipt: receiptOf(6900 + index),
        establishment: ESTABLISHMENT,
      }),
    })),
  );
  await page.goto('/custo-pessoal');
  await openTab(page, 'Importar');
  await page.setInputFiles('#pf-custo-arquivos', { name: 'pacote-misturado.zip', mimeType: 'application/zip', buffer: mixed });
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(page.getByText('O pacote mistura competências. Escolha qual importar:')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Sem escolha em 30 minutos, a importação expira e nada é gravado.')).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar importação' }).click();
  await expect(page.getByText('Importação cancelada. Nada foi gravado.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirmar competência' })).toHaveCount(0);
  const competences = await page.evaluate(async () =>
    (await (await fetch('/api/custo-pessoal/importacoes')).json()).itens.map((item) => item.competence),
  );
  expect(competences.filter((item) => item === '2026-04' || item === '2026-03')).toEqual([]);
  // a trava foi liberada: o envio seguinte é aceito
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(page.getByText('O pacote mistura competências. Escolha qual importar:')).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Cancelar importação' }).click();
  await expect(page.getByText('Importação cancelada. Nada foi gravado.')).toBeVisible();
});
