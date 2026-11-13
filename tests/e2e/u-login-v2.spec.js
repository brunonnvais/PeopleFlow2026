// ui-login-v2 — Tela de login aprovada (13/11/2026), no navegador real (Edge). Só a apresentação mudou: o envio, as
// mensagens do servidor e o "Esqueci a senha" são os mesmos. Confere: entrar, erro de senha, campo vazio, mostrar senha,
// link de recuperar senha, "Entrando…", teclado e foco, contraste AA, o layout em 1440 px e em 390 px e o selo de
// homologação ligado e desligado. Os prints vão para test-results/ui-login-v2 (fora do Git).
// Usuários FICTÍCIOS (e2e.*); o erro de senha usa um login inexistente, para não somar falhas num usuário de teste. Sem retry.
import { test, expect } from '@playwright/test';

const HOMOLOG = { ambiente: 'homologacao', faixa: 'HOMOLOGAÇÃO', versao: 'ui-login-v2-e2e' };
const PRINTS = 'test-results/ui-login-v2';
const errors = new WeakMap();

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  page.on('console', (message) => {
    const where = `${message.text()} ${message.location().url}`;
    // 401 da verificação de sessão e do login recusado são esperados
    if (message.type() === 'error' && !where.includes('/api/usuarios/me') && !where.includes('/api/login')) errors.get(page).push(where);
  });
  page.on('pageerror', (error) => errors.get(page).push(error.message));
});

test.afterEach(async ({ page }) => {
  expect(errors.get(page), 'erros de console/página').toEqual([]);
});

const email = (page) => page.getByLabel('E-mail', { exact: true });
const password = (page) => page.getByLabel('Senha', { exact: true });
const enter = (page) => page.getByRole('button', { name: 'Entrar' });

async function openLogin(page, { homologation = false, width = 1440, height = 900 } = {}) {
  if (homologation) await page.route('**/api/ambiente', (route) => route.fulfill({ json: HOMOLOG }));
  await page.setViewportSize({ width, height });
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Entrar no PeopleFlow', level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test('1. entrar com e-mail e senha leva ao início', async ({ page }) => {
  await openLogin(page);
  await expect(email(page)).toBeFocused(); // o foco já começa no e-mail
  await email(page).fill('e2e.rh');
  await password(page).fill(process.env.PF_E2E_PASSWORD);
  await enter(page).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.pf-entrada')).toHaveCount(0);
});

test('2. senha errada: mensagem do servidor acima do botão, borda do campo de senha em destaque, senha limpa', async ({ page }) => {
  await openLogin(page);
  await email(page).fill('e2e.login-v2-inexistente');
  await password(page).fill('Senha-Errada-Ficticia-1!');
  await enter(page).click();
  const alert = page.getByRole('alert');
  await expect(alert).toHaveText('Usuário ou senha inválidos.');
  await expect(page).toHaveURL(/\/login$/);
  await expect(password(page)).toHaveValue('');
  await expect(password(page)).toBeFocused();
  await expect(password(page)).toHaveAttribute('aria-invalid', 'true');

  const look = await page.evaluate(() => {
    const css = (selector, property) => getComputedStyle(document.querySelector(selector))[property];
    return {
      background: css('.pf-entrada-erro', 'backgroundColor'),
      color: css('.pf-entrada-erro', 'color'),
      border: css('#pf-password', 'borderTopColor'),
    };
  });
  expect(look).toEqual({ background: 'rgb(253, 233, 228)', color: 'rgb(163, 50, 26)', border: 'rgb(217, 87, 59)' });
  const alertBox = await alert.boundingBox();
  const buttonBox = await enter(page).boundingBox();
  expect(alertBox.y + alertBox.height).toBeLessThanOrEqual(buttonBox.y); // a caixa fica acima do botão

  await page.screenshot({ path: `${PRINTS}/login-1440-erro.png` });
});

test('3. campo vazio: avisa sem enviar e põe o foco no campo que falta', async ({ page }) => {
  let sent = 0;
  await page.route('**/api/login', (route) => {
    sent += 1;
    return route.continue();
  });
  await openLogin(page);
  await enter(page).click();
  await expect(page.getByRole('alert')).toHaveText('Informe usuário e senha.');
  await expect(email(page)).toBeFocused();
  await email(page).fill('e2e.rh');
  await enter(page).click();
  await expect(password(page)).toBeFocused();
  expect(sent).toBe(0);
});

test('4. mostrar senha: o olho alterna o campo, com aria-label e aria-pressed, sem enviar', async ({ page }) => {
  await openLogin(page);
  await password(page).fill('Senha-Ficticia-1!');
  const eye = page.getByRole('button', { name: 'Mostrar senha' });
  await expect(eye).toHaveAttribute('aria-pressed', 'false');
  await eye.click();
  await expect(password(page)).toHaveAttribute('type', 'text');
  await expect(page.getByRole('button', { name: 'Ocultar senha' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Ocultar senha' }).click();
  await expect(password(page)).toHaveAttribute('type', 'password');
  await expect(page.getByRole('alert')).toBeHidden();
  await expect(page).toHaveURL(/\/login$/);
});

test('5. "Recuperar senha" leva ao fluxo atual de "Esqueci a senha"', async ({ page }) => {
  await openLogin(page);
  await expect(page.locator('.pf-entrada-ajuda')).toHaveText(
    'Esqueceu a senha ou não tem acesso? Recuperar senha ou procure a T.I. (ramal 6422). Cada entrada fica registrada no histórico de acessos.',
  );
  await page.getByRole('link', { name: 'Recuperar senha' }).click();
  await expect(page).toHaveURL(/\/esqueci-senha$/);
  await expect(page.getByRole('heading', { name: 'Esqueci a senha', level: 1 })).toBeVisible();
});

test('6. enquanto envia, o botão mostra "Entrando…" e não aceita outro clique', async ({ page }) => {
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route('**/api/login', async (route) => {
    await held;
    await route.continue();
  });
  await openLogin(page);
  await email(page).fill('e2e.rh');
  await password(page).fill(process.env.PF_E2E_PASSWORD);
  await enter(page).click();
  const busy = page.locator('.pf-entrada-botao');
  await expect(busy).toHaveText('Entrando…');
  await expect(busy).toBeDisabled();
  release();
  await expect(page).toHaveURL(/\/$/);
});

test('7. teclado: e-mail → senha → olho → Entrar → Recuperar senha, com anel de foco visível; rótulos e autocomplete', async ({ page }) => {
  await openLogin(page);
  await expect(email(page)).toHaveAttribute('autocomplete', 'username');
  await expect(password(page)).toHaveAttribute('autocomplete', 'current-password');
  await expect(email(page)).toHaveAttribute('placeholder', 'nome@serbom.com.br');
  await expect(email(page)).toBeFocused();
  const ring = () =>
    page.evaluate(() => {
      const style = getComputedStyle(document.activeElement);
      return { outline: style.outlineStyle, width: parseFloat(style.outlineWidth), color: style.outlineColor };
    });
  expect(await ring()).toEqual({ outline: 'solid', width: 3, color: 'rgb(92, 207, 178)' });
  for (const target of [
    password(page),
    page.getByRole('button', { name: 'Mostrar senha' }),
    enter(page),
    page.getByRole('link', { name: 'Recuperar senha' }),
  ]) {
    await page.keyboard.press('Tab');
    await expect(target).toBeFocused();
    expect((await ring()).outline).toBe('solid');
  }
});

/** Razão de contraste WCAG entre duas cores "rgb(r, g, b)" ou hexadecimais. */
function contrast(a, b) {
  const rgb = (color) =>
    color.startsWith('#') ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) : color.match(/\d+/g).slice(0, 3).map(Number);
  const luminance = (color) => {
    const [r, g, b2] = rgb(color).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b2;
  };
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

test('8. contraste AA dos textos (cores calculadas pelo navegador)', async ({ page }) => {
  await openLogin(page, { homologation: true });
  const colors = await page.evaluate(() => {
    const color = (selector) => getComputedStyle(document.querySelector(selector)).color;
    return {
      eyebrow: color('.pf-entrada-sobretitulo'),
      text: color('.pf-entrada-texto'),
      complement: color('.pf-entrada-fluxos li span:last-child'),
      footer: color('.pf-entrada-rodape'),
      title: color('.pf-entrada-titulo'),
      heading: color('#pf-login-title'),
      support: color('.pf-entrada-cabecalho p'),
      label: color('.pf-entrada-form label'),
      help: color('.pf-entrada-ajuda'),
      link: color('.pf-entrada-ajuda a'),
      button: color('.pf-entrada-botao'),
      buttonBg: getComputedStyle(document.querySelector('.pf-entrada-botao')).backgroundColor,
      seal: color('.pf-entrada-selo'),
      sealBg: getComputedStyle(document.querySelector('.pf-entrada-selo')).backgroundColor,
    };
  });
  // Fundo escuro no ponto mais claro do gradiente (o brilho verde-água a 16% sobre #131d29) e no brilho coral.
  const darkWorst = '#1f3a3f';
  const coralWorst = '#221a1c';
  const light = '#f4f6f8';
  const pairs = [
    ['sobretítulo', colors.eyebrow, darkWorst],
    ['texto', colors.text, darkWorst],
    ['complemento', colors.complement, darkWorst],
    ['rodapé', colors.footer, coralWorst],
    ['título', colors.title, darkWorst],
    ['título do acesso', colors.heading, light],
    ['apoio', colors.support, light],
    ['rótulo', colors.label, light],
    ['ajuda', colors.help, light],
    ['link', colors.link, light],
    ['botão', colors.button, colors.buttonBg],
    ['selo', colors.seal, colors.sealBg],
    ['erro', '#a3321a', '#fde9e4'],
  ];
  const below = pairs.filter(([, fg, bg]) => contrast(fg, bg) < 4.5).map(([name, fg, bg]) => `${name} ${fg}/${bg}`);
  expect(below).toEqual([]);
});

test.describe('layout', () => {
  test('9. 1440 px: duas colunas (apresentação ~55% à esquerda, acesso à direita, bloco até 416 px)', async ({ page }) => {
    await openLogin(page);
    const left = await page.locator('.pf-entrada-apresentacao').boundingBox();
    const right = await page.locator('.pf-entrada-acesso').boundingBox();
    const block = await page.locator('.pf-entrada-bloco').boundingBox();
    expect(left.x).toBe(0);
    expect(Math.abs(left.width / 1440 - 0.55)).toBeLessThan(0.01);
    expect(right.x).toBeGreaterThanOrEqual(left.width - 1);
    expect(Math.abs(right.y - left.y)).toBeLessThan(1);
    expect(block.width).toBeLessThanOrEqual(416);
    expect(left.height).toBeGreaterThanOrEqual(900 - 1); // tela cheia
    await expect(page.locator('.pf-entrada-fluxos li')).toHaveText(['Solicitar→aprovar', 'Cadastrar→conferir', 'Importar→liberar']);
    await expect(page.locator('.pf-entrada-rodape')).toHaveText('Grupo Serbom');
    await expect(page.locator('.pf-entrada-selo')).toBeHidden();
    await page.screenshot({ path: `${PRINTS}/login-1440-producao.png` });
  });

  test('10. 390 px: empilha (apresentação compacta em cima), sem rolagem horizontal e com alvos de toque de 44 px', async ({ page }) => {
    await openLogin(page, { width: 390, height: 844 });
    const top = await page.locator('.pf-entrada-apresentacao').boundingBox();
    const access = await page.locator('.pf-entrada-acesso').boundingBox();
    expect(top.width).toBeCloseTo(390, 0);
    expect(access.y).toBeGreaterThanOrEqual(top.y + top.height - 1);
    expect(top.height).toBeLessThan(260); // compacta
    await expect(page.locator('.pf-entrada-texto')).toBeHidden();
    await expect(page.locator('.pf-entrada-titulo')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
    const small = await page.$$eval(
      '.pf-entrada-form input, .pf-entrada-form button',
      (targets) => targets.filter((target) => target.getBoundingClientRect().height < 44).length,
    );
    expect(small).toBe(0);
    const button = await enter(page).boundingBox();
    expect(button.y + button.height).toBeLessThanOrEqual(844); // o botão cabe na primeira tela do celular
    await page.screenshot({ path: `${PRINTS}/login-390-producao.png`, fullPage: true });
  });

  test('11. selo de homologação ligado (mesma resposta da faixa): 1440 px no canto superior direito; 390 px acima do formulário', async ({
    page,
  }) => {
    await openLogin(page, { homologation: true });
    const seal = page.locator('.pf-entrada-selo');
    await expect(seal).toBeVisible();
    await expect(seal).toHaveText('HOMOLOGAÇÃO');
    await expect(page.locator('.pf-env-banner')).toBeVisible(); // a faixa (b10) continua
    const sealBox = await seal.boundingBox();
    const access = await page.locator('.pf-entrada-acesso').boundingBox();
    expect(sealBox.x + sealBox.width).toBeGreaterThan(access.x + access.width - 60);
    expect(sealBox.y).toBeLessThan(access.y + 40);
    await page.screenshot({ path: `${PRINTS}/login-1440-homologacao.png` });

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileSeal = await seal.boundingBox();
    const heading = await page.locator('#pf-login-title').boundingBox();
    expect(mobileSeal.y + mobileSeal.height).toBeLessThanOrEqual(heading.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
    await page.screenshot({ path: `${PRINTS}/login-390-homologacao.png`, fullPage: true });
  });

  test('12. selo desligado fora da homologação (este ambiente de teste)', async ({ page }) => {
    await openLogin(page);
    await expect(page.locator('.pf-entrada-selo')).toBeHidden();
    await expect(page.locator('.pf-env-banner')).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-faixa');
  });
});

test.describe('arte animada', () => {
  /** Animações CSS rodando na arte (luzes, pontos, cartões, pulsos) e o deslocamento atual de uma luz. */
  const artState = (page) =>
    page.evaluate(() => {
      const art = document.querySelector('.pf-arte-camadas');
      const running = document.getAnimations().filter((a) => art.contains(a.effect.target) && a.playState === 'running');
      return {
        running: running.length,
        names: [...new Set(running.map((a) => a.animationName))].sort(),
        hidden: art.getAttribute('aria-hidden'),
        dashOffset: getComputedStyle(document.querySelector('.pf-arte-luz:not(.pf-arte-halo)')).strokeDashoffset,
        cards: document.querySelectorAll('.pf-arte-flutua').length,
      };
    });

  test('13. ligada: luzes, trilhas de pontos, 7 cartões flutuando e pulsos animam; a arte é decorativa (aria-hidden)', async ({ page }) => {
    await openLogin(page);
    const state = await artState(page);
    expect(state.hidden).toBe('true');
    expect(state.cards).toBe(7);
    expect(state.names).toEqual(['pf-arte-flutua', 'pf-arte-luz', 'pf-arte-pontos', 'pf-arte-pulso']);
    expect(state.running).toBeGreaterThanOrEqual(20);
    // só propriedades baratas: nenhuma animação mexe em layout
    const properties = await page.evaluate(() =>
      [
        ...new Set(
          document
            .getAnimations()
            .flatMap((a) => a.effect.getKeyframes())
            .flatMap((frame) => Object.keys(frame).filter((key) => !['offset', 'easing', 'composite', 'computedOffset'].includes(key))),
        ),
      ].sort(),
    );
    expect(properties).toEqual(['opacity', 'strokeDashoffset', 'transform']);
  });

  test('14. prefers-reduced-motion: reduce → nenhuma animação; a luz fica parada num ponto do caminho', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openLogin(page);
    const state = await artState(page);
    expect(state.running).toBe(0);
    expect(state.dashOffset).toBe('600px');
    await page.screenshot({ path: `${PRINTS}/login-1440-movimento-reduzido.png` });
  });

  test('15. celular: apresentação compacta, sem os cartões de ícones', async ({ page }) => {
    await openLogin(page, { width: 390, height: 844 });
    await expect(page.locator('.pf-arte-cartoes')).toBeHidden();
    await expect(page.locator('.pf-arte-camadas')).toBeVisible();
  });
});

test('16. aba escondida: a arte pausa; ao voltar, retoma (com a aba visível, roda sem parar)', async ({ page }) => {
  await openLogin(page);
  const states = () =>
    page.evaluate(() => {
      const art = document.querySelector('.pf-arte-camadas');
      return [
        ...new Set(
          document
            .getAnimations()
            .filter((a) => art.contains(a.effect.target))
            .map((a) => a.playState),
        ),
      ];
    });
  expect(await states()).toEqual(['running']);
  // simula a troca de aba (o Edge sem janela não esconde a página): visibilityState + o evento do navegador
  const setVisibility = (state) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  await setVisibility('hidden');
  await expect(page.locator('.pf-arte-camadas')).toHaveClass(/pf-arte-camadas--pausada/);
  expect(await states()).toEqual(['paused']);
  await setVisibility('visible');
  await expect(page.locator('.pf-arte-camadas')).not.toHaveClass(/pf-arte-camadas--pausada/);
  expect(await states()).toEqual(['running']);
});
