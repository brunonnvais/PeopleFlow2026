// Menu agrupado (pedido do Tadeu, 04/11) no navegador real (Edge), servidor real (PF_ENV=test) e banco de TESTE
// pf_test_e2e. ☰ recolhe e guarda a escolha; acordeão; grupo da tela atual; pesquisa e Enter; teclado; contador de
// "Aprovações"; permissões (o que aparece = menu.js com as permissões da sessão); tela estreita por cima; tema claro.
// Usuários FICTÍCIOS do setup global. Sem retry.
import { test, expect } from '@playwright/test';
import { MENU, visibleMenu } from '../../src/web/js/menu.js';
import { mainMenu, openFromMenu } from './e2e-menu.js';

const errors = new WeakMap();

test.beforeEach(async ({ page }) => {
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

async function signIn(page, login = 'e2e.admin') {
  await page.goto('/login');
  await page.getByLabel('E-mail', { exact: true }).fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(process.env.PF_E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.pf-user-name')).toHaveText(login);
}

const menuButton = (page) => page.locator('.pf-menu-button');
const group = (page, name) => mainMenu(page).getByRole('button', { name, exact: true });

test.describe('tela larga (1280 px)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('1. ☰ recolhe e mostra o menu; recolhido, a tela ocupa a largura toda; a escolha fica depois de recarregar', async ({ page }) => {
    await signIn(page);
    const button = menuButton(page);
    await expect(button).toHaveAttribute('aria-controls', 'pf-sidebar');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(button).toHaveAccessibleName('Fechar menu');
    await expect(page.locator('#pf-sidebar')).toBeVisible();
    expect((await page.locator('#conteudo').boundingBox()).x).toBe(256);

    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toHaveAccessibleName('Abrir menu');
    await expect(page.locator('#pf-sidebar')).toBeHidden();
    expect((await page.locator('#conteudo').boundingBox()).x).toBe(0);
    await expect(page.locator('.pf-backdrop')).toBeHidden(); // tela larga: nada por cima
    expect(await page.evaluate(() => window.localStorage.getItem('pf-menu'))).toBe('recolhido');

    await page.reload();
    await expect(page.locator('.pf-user-name')).toBeVisible();
    await expect(page.locator('#pf-sidebar')).toBeHidden();
    await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'false');
    // navegar não abre o menu recolhido
    await page.goto('/sobre');
    await expect(page.locator('#pf-sidebar')).toBeHidden();

    await menuButton(page).click();
    await expect(page.locator('#pf-sidebar')).toBeVisible();
    expect(await page.evaluate(() => window.localStorage.getItem('pf-menu'))).toBe('aberto');
  });

  test('2. acordeão: o grupo abre e fecha (▸/▾, aria-expanded/aria-controls); o grupo da tela atual abre sozinho', async ({ page }) => {
    await signIn(page);
    const estrutura = group(page, 'Estrutura');
    await expect(estrutura).toHaveAttribute('aria-expanded', 'false');
    await expect(estrutura).toContainText('▸');
    const panel = page.locator(`#${await estrutura.getAttribute('aria-controls')}`);
    await expect(panel).toBeHidden();
    await estrutura.click();
    await expect(estrutura).toHaveAttribute('aria-expanded', 'true');
    await expect(estrutura).toContainText('▾');
    await expect(panel.getByRole('link', { name: 'Organograma' })).toBeVisible();
    await estrutura.click();
    await expect(panel).toBeHidden();

    await page.goto('/centros-de-custo/sincronizacoes'); // tela interna de "Centros de custo" (Estrutura)
    await expect(group(page, 'Estrutura')).toHaveAttribute('aria-expanded', 'true');
    await expect(mainMenu(page).locator('a[aria-current="page"]')).toHaveText('Centros de custo');
    await expect(group(page, 'Segurança')).toHaveAttribute('aria-expanded', 'false');
  });

  test('3. pesquisa: filtra pelo nome (sem acento), abre os grupos com resultado; Enter abre o primeiro; Esc limpa', async ({ page }) => {
    await signIn(page);
    const search = page.getByRole('searchbox', { name: 'Pesquisar no menu' });
    await search.fill('centro');
    const links = mainMenu(page).getByRole('link');
    await expect(links).toHaveText(['Centros de custo', 'Gestores de centro de custo']);
    await expect(group(page, 'Estrutura')).toHaveAttribute('aria-expanded', 'true');
    await expect(group(page, 'Pessoas')).toHaveCount(0);

    await search.fill('USUARIO'); // sem acento e em maiúsculas
    await expect(links).toHaveText(['Usuários', 'Grupos de usuários']);
    await expect(group(page, 'Segurança')).toHaveAttribute('aria-expanded', 'true');
    await search.fill('nada-disso');
    await expect(links).toHaveCount(0);
    await expect(page.locator('.pf-menu-empty')).toBeVisible();
    await search.press('Escape');
    await expect(search).toHaveValue('');
    await expect(page.locator('.pf-menu-empty')).toBeHidden();
    await expect(mainMenu(page).getByRole('link', { name: 'Início' })).toBeVisible();

    await search.fill('lgpd');
    await search.press('Enter');
    await expect(page).toHaveURL(/\/lgpd$/);
    await expect(page.locator('h1')).toHaveText('LGPD');
    await expect(search).toHaveValue('');
    await expect(mainMenu(page).locator('a[aria-current="page"]')).toHaveText('LGPD');
  });

  test('4. teclado: Tab chega aos grupos; Enter/Espaço abrem; ↓/↑ andam; ← volta ao grupo e fecha; foco visível', async ({ page }) => {
    await signIn(page);
    const estrutura = group(page, 'Estrutura');
    await estrutura.focus();
    await page.keyboard.press('Enter');
    await expect(estrutura).toHaveAttribute('aria-expanded', 'true');
    await expect(estrutura).toBeFocused(); // redesenhado, o foco continua no grupo
    const outline = await estrutura.evaluate((node) => getComputedStyle(node).outlineStyle);
    expect(outline).not.toBe('none');
    await page.keyboard.press('ArrowDown');
    await expect(mainMenu(page).getByRole('link', { name: 'Empresas do grupo' })).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(estrutura).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(estrutura).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Space');
    await expect(estrutura).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/empresas$/);
  });

  test('5. contador de "Aprovações": o total de "Para eu decidir"; zero não mostra número', async ({ page }) => {
    let total = 3;
    await page.route('**/api/aprovacoes/decidir?tamanho=5', (route) => route.fulfill({ json: { itens: [], total } }));
    await signIn(page);
    const approvals = mainMenu(page).getByRole('link', { name: /^Aprovações/ });
    await expect(approvals.locator('.pf-menu-badge')).toHaveText('3');
    await expect(approvals).toHaveAccessibleName('Aprovações, 3 para decidir');
    total = 0;
    await page.goto('/sobre');
    await expect(approvals.locator('.pf-menu-badge')).toHaveCount(0);
    await expect(approvals).toHaveAccessibleName('Aprovações');
  });

  test('6. permissões (F35): o menu mostra só o que a sessão pode ver; grupo vazio some', async ({ page }) => {
    // sem contador: o texto do rótulo fica só com o nome da tela
    await page.route('**/api/aprovacoes/decidir?tamanho=5', (route) => route.fulfill({ json: { itens: [], total: 0 } }));
    for (const login of ['e2e.gestor', 'e2e.admin']) {
      await signIn(page, login);
      const me = await page.evaluate(async () => (await fetch('/api/usuarios/me')).json());
      const expected = visibleMenu(MENU, new Set(me.permissions)).map((node) => node.label);
      const shown = await mainMenu(page)
        .locator('.pf-menu > li > a .pf-menu-label, .pf-menu > li > button > span:last-child')
        .allTextContents();
      expect(shown, login).toEqual(expected);
      await page.getByRole('button', { name: 'Sair' }).click();
      await expect(page).toHaveURL(/\/login$/);
    }
  });

  test('7. tema claro: o menu usa os tokens do claro (texto, item atual e campo de pesquisa)', async ({ page }) => {
    await signIn(page);
    await page.getByRole('button', { name: 'Usar tema claro' }).click();
    await page.goto('/sobre');
    await expect(group(page, 'Sistema')).toHaveAttribute('aria-expanded', 'true');
    const colors = await page.evaluate(() => {
      const css = getComputedStyle(document.documentElement);
      const toRgb = (value) => {
        const probe = document.createElement('span');
        probe.style.color = value;
        document.body.append(probe);
        const rgb = getComputedStyle(probe).color;
        probe.remove();
        return rgb;
      };
      return {
        toggle: getComputedStyle(document.querySelector('.pf-menu-group-toggle')).color,
        nav: toRgb(css.getPropertyValue('--pf-nav-text')),
        current: getComputedStyle(document.querySelector('.pf-menu-link[aria-current="page"]')).backgroundColor,
        active: toRgb(css.getPropertyValue('--pf-brand-active')),
        sidebar: getComputedStyle(document.querySelector('#pf-sidebar')).backgroundColor,
      };
    });
    expect(colors.toggle).toBe(colors.nav);
    expect(colors.current).toBe(colors.active);
    expect(colors.sidebar).toBe('rgb(255, 255, 255)');
    await page.getByRole('button', { name: 'Usar tema escuro' }).click(); // deixa o escuro
  });
});

test.describe('tela estreita (900 px)', () => {
  test.use({ viewport: { width: 900, height: 800 } });

  test('8. começa fechado (mesmo com a escolha "aberto"), abre por cima; Esc fecha; escolher um item fecha', async ({ page }) => {
    await signIn(page);
    await page.evaluate(() => window.localStorage.setItem('pf-menu', 'aberto'));
    await page.reload();
    await expect(page.locator('.pf-user-name')).toBeVisible();
    const button = menuButton(page);
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#pf-sidebar')).toBeHidden();
    expect((await page.locator('#conteudo').boundingBox()).x).toBe(0);

    await button.click();
    await expect(page.locator('#pf-sidebar')).toBeVisible();
    await expect(page.locator('.pf-backdrop')).toBeVisible(); // por cima, com o fundo escurecido
    expect((await page.locator('#conteudo').boundingBox()).x).toBe(0); // a tela não se mexe
    await page.keyboard.press('Escape');
    await expect(page.locator('#pf-sidebar')).toBeHidden();
    await expect(button).toBeFocused();

    await openFromMenu(page, 'Organograma');
    await expect(page).toHaveURL(/\/organograma$/);
    await expect(page.locator('#pf-sidebar')).toBeHidden();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    // na tela estreita o ☰ não muda a escolha guardada para a tela larga
    expect(await page.evaluate(() => window.localStorage.getItem('pf-menu'))).toBe('aberto');
  });

  test('9. Esc na pesquisa com texto só limpa; sem texto, fecha o menu', async ({ page }) => {
    await signIn(page);
    await menuButton(page).click();
    const search = page.getByRole('searchbox', { name: 'Pesquisar no menu' });
    await search.fill('cargo');
    await search.press('Escape');
    await expect(search).toHaveValue('');
    await expect(page.locator('#pf-sidebar')).toBeVisible();
    await search.press('Escape');
    await expect(page.locator('#pf-sidebar')).toBeHidden();
  });
});

test('10. sem armazenamento (localStorage bloqueado), o ☰ continua funcionando e o menu começa aberto', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('bloqueado');
      },
    });
  });
  await signIn(page);
  await expect(page.locator('#pf-sidebar')).toBeVisible();
  await menuButton(page).click();
  await expect(page.locator('#pf-sidebar')).toBeHidden();
  await menuButton(page).click();
  await expect(page.locator('#pf-sidebar')).toBeVisible();
});

test('11. linha do grupo aberto (Bruno, 18/11): 2 px sob a seta, do primeiro ao último filho; no item atual, cor de destaque; título do grupo atual realçado mesmo fechado; só decoração', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page);
  await page.goto('/sobre');
  const security = group(page, 'Segurança');
  await security.click();
  const rail = await page.evaluate(() => {
    const css = getComputedStyle(document.documentElement);
    const toRgb = (value) => {
      const probe = document.createElement('span');
      probe.style.color = value;
      document.body.append(probe);
      const rgb = getComputedStyle(probe).color;
      probe.remove();
      return rgb;
    };
    const list = document.querySelector('#pf-menu-grupo-seguranca');
    const line = getComputedStyle(list, '::before');
    const box = list.getBoundingClientRect();
    const items = [...list.querySelectorAll(':scope > li')].map((li) => li.getBoundingClientRect());
    const arrow = document.querySelector('[data-group="seguranca"] .pf-menu-arrow').getBoundingClientRect();
    const current = document.querySelector('.pf-menu-link[aria-current="page"]');
    const currentToggle = document.querySelector('[data-group="sistema"]');
    return {
      width: line.width,
      color: line.backgroundColor,
      border: toRgb(css.getPropertyValue('--pf-shell-border')),
      accent: toRgb(css.getPropertyValue('--pf-accent-text')),
      lineX: box.left + parseFloat(line.left) + 1,
      arrowX: arrow.left + arrow.width / 2,
      top: box.top + parseFloat(line.top),
      bottom: box.bottom - parseFloat(line.bottom),
      firstTop: items[0].top,
      lastBottom: items[items.length - 1].bottom,
      linkStart: list.querySelector('.pf-menu-link').getBoundingClientRect().left,
      marker: getComputedStyle(current, '::before').backgroundColor,
      markerWidth: getComputedStyle(current, '::before').width,
      currentBg: getComputedStyle(current).backgroundColor,
      toggleColor: getComputedStyle(currentToggle).color,
      toggleWeight: getComputedStyle(currentToggle).fontWeight,
      otherColor: getComputedStyle(document.querySelector('[data-group="seguranca"]')).color,
      nav: toRgb(css.getPropertyValue('--pf-nav-text')),
      active: toRgb(css.getPropertyValue('--pf-brand-active')),
    };
  });
  expect(rail.width).toBe('2px');
  expect(rail.color).toBe(rail.border);
  expect(Math.abs(rail.lineX - rail.arrowX)).toBeLessThanOrEqual(1.5); // logo abaixo da seta
  expect(Math.abs(rail.top - rail.firstTop)).toBeLessThanOrEqual(1); // do primeiro filho…
  expect(rail.lastBottom - rail.bottom).toBeGreaterThanOrEqual(0); // …ao último (sem passar da margem dele)
  expect(rail.linkStart).toBeGreaterThan(rail.lineX + 1); // os filhos começam depois da linha
  expect(rail.marker).toBe(rail.accent); // no item atual, a linha fica na cor de destaque
  expect(rail.markerWidth).toBe('2px');
  expect(rail.currentBg).toBe(rail.active); // o destaque do item atual não muda
  expect(rail.toggleColor).toBe(rail.accent);
  expect(rail.toggleWeight).toBe('700');
  expect(rail.otherColor).toBe(rail.nav);

  // fechado, o título do grupo da tela atual continua realçado
  const system = group(page, 'Sistema');
  await system.click();
  await expect(system).toHaveAttribute('aria-expanded', 'false');
  await expect(system).toHaveClass(/pf-menu-group-toggle--current/);
  // só decoração: nome acessível e ordem do teclado de sempre
  await expect(system).toHaveAccessibleName('Sistema');
  await security.focus();
  await page.keyboard.press('ArrowDown');
  await expect(mainMenu(page).getByRole('link', { name: 'Usuários', exact: true })).toBeFocused();

  // na pesquisa, a linha aparece nos grupos abertos pelo resultado
  await page.getByLabel('Pesquisar no menu').fill('gru');
  const width = await page.evaluate(() => getComputedStyle(document.querySelector('#pf-menu-grupo-seguranca'), '::before').width);
  expect(width).toBe('2px');
});
