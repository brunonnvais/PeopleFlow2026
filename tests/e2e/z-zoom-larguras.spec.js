// Regra do padrão visual (pedido do Tadeu, 26/11): nenhuma tela pode ter elementos sobrepostos, deslocados ou cortados em
// zoom de 67% a 150% e larguras de 375, 768, 1280, 1366, 1600 e 1920 px. O zoom do navegador muda a largura em CSS da
// janela (largura ÷ zoom); o layout só depende dela. Este teste abre as telas principais (dados FICTÍCIOS do seed de teste)
// em cada combinação e falha se: a página rolar para o lado; um elemento ficar fora da tela (salvo dentro de uma caixa com
// rolagem própria, como tabelas e o organograma); dois elementos se sobrepuserem; o texto não couber no botão ou rótulo.
// Inclui a caixa de "Perguntar" aberta, que tem de ficar dentro do cartão, logo abaixo do botão. Sem retry.
import { test, expect } from '@playwright/test';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { openSession, submitViaApi } from './e2e-approvals.js';
import { deleteE2ECollaborators } from './e2e-cleanup.js';

const WIDTHS = [375, 768, 1280, 1366, 1600, 1920];
const ZOOMS = [0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5];
/** Larguras em CSS (sem repetir): cada largura de tela em cada zoom. */
const CSS_SIZES = [
  ...new Map(
    WIDTHS.flatMap((width) =>
      ZOOMS.map((zoom) => {
        const css = {
          width: Math.round(width / zoom),
          height: Math.round(Math.min(900, width * 1.6) / zoom),
          label: `${width}px a ${Math.round(zoom * 100)}%`,
        };
        return [css.width, css];
      }),
    ),
  ).values(),
];
const PROVISIONAL = JSON.parse(readFileSync(new URL('../fixtures/organograma-provisorio-ficticio.json', import.meta.url), 'utf8'));

test.describe.configure({ mode: 'serial' });

/** Lista completa dos problemas em test-results/zoom-larguras.txt (fora do Git), para corrigir de uma vez. */
function report(found) {
  if (found.length === 0) return;
  mkdirSync('test-results', { recursive: true });
  appendFileSync('test-results/zoom-larguras.txt', `${found.join('\n')}\n`);
}

test.beforeAll(deleteE2ECollaborators);
test.afterAll(deleteE2ECollaborators);

/** Os problemas de layout na tela como está (roda no navegador). */
function layoutProblems() {
  const problems = [];
  const root = document.documentElement;
  const viewport = root.clientWidth;
  const describe = (element) => {
    const text = (element.getAttribute('aria-label') ?? element.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    return `${element.tagName.toLowerCase()}${element.className && typeof element.className === 'string' ? `.${element.className.split(' ')[0]}` : ''} "${text}"`;
  };
  if (root.scrollWidth > viewport + 1) {
    // quem empurra: o elemento mais interno que passa da borda direita
    const culprits = [...document.querySelectorAll('main *')].filter(
      (element) =>
        element.getBoundingClientRect().right > viewport + 1 &&
        ![...element.children].some((child) => child.getBoundingClientRect().right > viewport + 1),
    );
    problems.push(`a página rola para o lado (${root.scrollWidth} > ${viewport}; ${culprits.slice(0, 3).map(describe).join(', ')})`);
  }
  const visible = (element) => {
    const rect = element.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return false;
    if (element.closest('[hidden], dialog:not([open]), [aria-hidden="true"]')) return false;
    if (element.matches('.pf-skip-link:not(:focus)')) return false; // fora da tela de propósito: aparece no foco (acessibilidade)
    // conteúdo de um <details> fechado não é desenhado (o navegador esconde sem mudar a visibilidade); só o <summary> aparece
    const closed = element.closest('details:not([open])');
    if (closed && !element.closest('summary')?.parentElement?.isSameNode(closed)) return false;
    for (let node = element; node && node !== document.body; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
      if (style.clip === 'rect(0px, 0px, 0px, 0px)' || style.clipPath === 'inset(50%)') return false;
    }

    return true;
  };
  /** Ancestral com rolagem própria (tabela larga, organograma): o que passa da tela ali dentro é rolável, não cortado. */
  const scroller = (element) => {
    for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (/(auto|scroll)/.test(style.overflowX) || /(auto|scroll)/.test(style.overflowY)) return node;
    }

    return null;
  };
  const selector = [
    'button',
    'a[href]',
    'input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"])',
    'select',
    'textarea',
    'label',
    'h1',
    'h2',
    'h3',
    'img',
    'th',
    '.pf-chip',
    '.pf-campo',
    '.pf-prov-box',
    '.pf-org-box',
    '.pf-note',
  ].join(',');
  const elements = [...document.querySelectorAll(selector)].filter(visible);
  const boxes = elements.map((element) => ({
    element,
    rect: element.getBoundingClientRect(),
    fixed: Boolean(element.closest('.pf-header, .pf-sidebar, .pf-env-banner, .pf-cert-banner')),
  }));

  for (const { element, rect } of boxes) {
    if (scroller(element)) continue;
    if (rect.left < -1 || rect.right > viewport + 1)
      problems.push(`fora da tela: ${describe(element)} (${Math.round(rect.left)}–${Math.round(rect.right)} de ${viewport})`);
  }

  // texto que não cabe no próprio botão, rótulo ou título de coluna (cortado ou vazando)
  for (const { element } of boxes) {
    if (!['BUTTON', 'LABEL', 'TH'].includes(element.tagName)) continue;
    const style = getComputedStyle(element);
    if (style.display.startsWith('inline') && style.display !== 'inline-block' && style.display !== 'inline-flex') continue;
    if (element.scrollWidth > element.clientWidth + 2 && style.textOverflow !== 'ellipsis') {
      problems.push(`texto não cabe: ${describe(element)} (${element.scrollWidth} > ${element.clientWidth})`);
    }
  }

  // sobreposição entre elementos que não contêm um ao outro (o cabeçalho e o menu fixos ficam à parte)
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i];
      const b = boxes[j];
      if (a.fixed !== b.fixed) continue;
      if (a.element.contains(b.element) || b.element.contains(a.element)) continue;
      if (a.element.tagName === 'LABEL' && a.element.control && (a.element.control === b.element || a.element.contains(b.element)))
        continue;
      if (b.element.tagName === 'LABEL' && b.element.control && (b.element.control === a.element || b.element.contains(a.element)))
        continue;
      const width = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
      const height = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
      if (width > 3 && height > 3) problems.push(`sobrepostos: ${describe(a.element)} × ${describe(b.element)}`);
    }
  }

  return [...new Set(problems)].slice(0, 15);
}

/** Abre a tela e confere em todas as larguras/zooms; `prepare` deixa a tela no estado a conferir (ex.: caixa aberta). */
async function checkAllSizes(page, path, { prepare = null, extra = null } = {}) {
  const found = [];
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  if (prepare) await prepare(page);
  for (const size of CSS_SIZES) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const problems = await page.evaluate(layoutProblems);
    if (extra) problems.push(...(await extra(page)));
    if (problems.length > 0) found.push(`${path} em ${size.label} (${size.width} px em CSS): ${problems.join('; ')}`);
  }

  return found;
}

async function signIn(page, login) {
  await page.goto('/login');
  await page.getByLabel('E-mail', { exact: true }).fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

test('1. telas do RH: início, colaboradores, ficha, edição, cadastros do RH, centros de custo, aprovações', async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, 'e2e.rh');
  const id = await page.evaluate(async () => (await (await fetch('/api/colaboradores')).json()).itens[0].id);
  const found = [];
  for (const path of [
    '/',
    '/colaboradores',
    `/colaboradores/${id}`,
    `/colaboradores/${id}/editar`,
    '/cadastros-rh/feriados',
    '/centros-de-custo',
    '/aprovacoes',
  ]) {
    found.push(...(await checkAllSizes(page, path)));
  }

  report(found);
  expect(found, found.join('\n')).toEqual([]);
});

test('2. a caixa de "Perguntar" abre dentro do cartão, logo abaixo do botão, em qualquer zoom e largura', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  // o RH pede outro nível de corte (vira pedido); outra pessoa do RH abre o pedido e pergunta
  const requester = await openSession(page.context().browser(), 'e2e.rh', testInfo.project.use.baseURL);
  let requestId;
  try {
    const version = await requester.page.evaluate(async () => (await (await fetch('/api/organograma')).json()).versaoCorte);
    requestId = await submitViaApi(requester.page, 'PUT', '/api/organograma/nivel-corte', { valor: 6, versao: version });
  } finally {
    await requester.close();
  }

  await signIn(page, 'e2e.rh2');
  const found = await checkAllSizes(page, `/aprovacoes/${requestId}`, {
    prepare: async (current) => {
      await current.getByRole('button', { name: 'Perguntar' }).click();
      await expect(current.locator('dialog[open]')).toBeVisible();
    },
    extra: async (current) =>
      current.evaluate(() => {
        const dialog = document.querySelector('dialog[open]');
        const opener = [...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Perguntar');
        const card = opener?.closest('section, .pf-detail-actions')?.closest('section') ?? opener?.parentElement;
        if (!dialog || !opener || !card) return ['a caixa de "Perguntar" não está aberta'];
        const box = dialog.getBoundingClientRect();
        const button = opener.getBoundingClientRect();
        const frame = card.getBoundingClientRect();
        const problems = [];
        if (box.top < button.bottom - 1) problems.push('a caixa não fica abaixo do botão');
        if (box.top - button.bottom > 40) problems.push(`a caixa se afasta do botão (${Math.round(box.top - button.bottom)} px)`);
        if (box.left < frame.left - 1 || box.right > frame.right + 1) problems.push('a caixa sai do cartão');
        return problems;
      }),
  });
  report(found);
  expect(found, found.join('\n')).toEqual([]);
});

test('3. organograma provisório (ADMIN carrega, Diretoria aprova) e telas do ADMIN: usuários, grupos, LGPD', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  await signIn(page, 'e2e.admin');
  await submitViaApi(page, 'PUT', '/api/organograma/provisorio', { documento: PROVISIONAL, versao: 0 });
  const board = await openSession(page.context().browser(), 'e2e.diretoria', testInfo.project.use.baseURL);
  try {
    await board.approveAll();
  } finally {
    await board.close();
  }

  const found = [];
  found.push(
    ...(await checkAllSizes(page, '/organograma', {
      prepare: async (current) => current.getByRole('button', { name: 'Expandir tudo' }).click(),
    })),
  );
  for (const path of ['/usuarios', '/grupos', '/lgpd']) found.push(...(await checkAllSizes(page, path)));
  report(found);
  expect(found, found.join('\n')).toEqual([]);
});

test('4. menu aberto no celular (☰): itens dentro da tela, sem sobreposição', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, 'e2e.rh');
  const found = [];
  for (const width of [375, 560, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await page.getByRole('button', { name: /menu/i }).first().click();
    await expect(page.locator('.pf-sidebar')).toBeVisible();
    const problems = await page.evaluate(layoutProblems);
    if (problems.length > 0) found.push(`menu em ${width} px: ${problems.join('; ')}`);
  }

  report(found);
  expect(found, found.join('\n')).toEqual([]);
});
