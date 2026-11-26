// ui-login-v2 — Tela de login aprovada (13/11/2026), no navegador real (Edge). Só a apresentação mudou: o envio, as
// mensagens do servidor e o "Esqueci a senha" são os mesmos. Confere: entrar, erro de senha, campo vazio, mostrar senha,
// link de recuperar senha, "Entrando…", teclado e foco, contraste AA, o layout em 1440 px e em 390 px.
// ui-login-escuro (13/11): login no escuro, sem emenda com a arte (medida por pixel em 1440, 1920 e 390 px) e sem o selo
// "HOMOLOGAÇÃO" (as faixas do topo avisam). Os prints vão para test-results/ui-login-v2 (fora do Git).
// Usuários FICTÍCIOS (e2e.*); o erro de senha usa um login inexistente, para não somar falhas num usuário de teste. Sem retry.
import { test, expect } from '@playwright/test';

const HOMOLOG = {
  ambiente: 'homologacao',
  faixa: 'HOMOLOGAÇÃO',
  versao: 'ui-login-v2-e2e',
  certificado: 'Conexão com certificado de teste. Use só na rede interna.',
};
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
  expect(look).toEqual({ background: 'rgb(59, 31, 34)', color: 'rgb(252, 165, 165)', border: 'rgb(217, 87, 59)' });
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

test('8. contraste AA dos textos, campos e botão (cores calculadas pelo navegador)', async ({ page }) => {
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
      input: color('#pf-login'),
      inputBorder: getComputedStyle(document.querySelector('#pf-login')).borderTopColor,
      placeholder: getComputedStyle(document.querySelector('#pf-login'), '::placeholder').color,
    };
  });
  // Fundo escuro no ponto mais claro do gradiente (o brilho verde-água a 16% sobre #131d29) e no brilho coral.
  const darkWorst = '#1f3a3f';
  const coralWorst = '#221a1c';
  // coluna do login: o ponto mais claro é o fim do gradiente (#12222b) com o brilho verde-água a 10%; o campo é
  // rgba(9,17,25,.75) sobre ele
  const light = '#193338';
  const field = '#0d1920';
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
    ['texto digitado', colors.input, field],
    ['placeholder', colors.placeholder, field],
    ['erro', '#fca5a5', '#3b1f22'],
  ];
  const below = pairs.filter(([, fg, bg]) => contrast(fg, bg) < 4.5).map(([name, fg, bg]) => `${name} ${fg}/${bg}`);
  expect(below).toEqual([]);
  // borda do campo (componente, WCAG 1.4.11): ≥ 3:1 sobre o campo e sobre o fundo mais claro
  expect(contrast(colors.inputBorder, field)).toBeGreaterThanOrEqual(3);
  expect(contrast(colors.inputBorder, light)).toBeGreaterThanOrEqual(3);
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

  test('11. homologação: as faixas do topo avisam (homologação e certificado); o login não tem selo; prints com e sem erro', async ({
    page,
  }) => {
    for (const [width, height] of [
      [1440, 900],
      [1920, 1080],
      [390, 844],
    ]) {
      await page.unrouteAll();
      await openLogin(page, { homologation: true, width, height });
      await expect(page.locator('.pf-env-banner')).toBeVisible();
      await expect(page.locator('.pf-cert-banner')).toBeVisible();
      await expect(page.getByText('HOMOLOGAÇÃO', { exact: true })).toHaveCount(0); // sem selo no login
      // o conteúdo começa abaixo das duas faixas
      const banners = await page.locator('.pf-cert-banner').boundingBox();
      expect((await page.locator('.pf-entrada').boundingBox()).y).toBeGreaterThanOrEqual(banners.y + banners.height - 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
      await page.screenshot({ path: `${PRINTS}/login-${width}-homologacao.png`, fullPage: width < 1000 });
      // um login inexistente por largura: 3 erros seguidos na mesma conta já ativam a espera progressiva (1.2.2)
      await email(page).fill(`e2e.login-escuro-${width}`);
      await password(page).fill('Senha-Errada-Ficticia-1!');
      await enter(page).click();
      await expect(page.getByRole('alert')).toHaveText('Usuário ou senha inválidos.');
      await page.screenshot({ path: `${PRINTS}/login-${width}-homologacao-erro.png`, fullPage: width < 1000 });
    }
  });

  test('12. fora da homologação: nem faixa nem selo', async ({ page }) => {
    await openLogin(page);
    await expect(page.locator('.pf-env-banner')).toHaveCount(0);
    await expect(page.locator('.pf-cert-banner')).toHaveCount(0);
    await expect(page.getByText('HOMOLOGAÇÃO', { exact: true })).toHaveCount(0);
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

// ui-login-escuro (diagonal) — um fundo só: nenhuma emenda onde antes ficava a borda das colunas. A arte agora atravessa essa
// linha (os traços finos dão picos isolados), então a medida é a diferença MÉDIA entre os pixels vizinhos: ≤ 3 (de 255).
// Arte parada (movimento reduzido) para a medida ser estável.
test.describe('fundo único, sem emenda', () => {
  for (const [width, height] of [
    [1440, 900],
    [1920, 1080],
    [390, 844],
  ]) {
    test(`17. ${width} px: nenhuma linha nem degrau entre a apresentação e o login`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openLogin(page, { width, height });
      await page.waitForTimeout(300);
      const art = await page.locator('.pf-entrada-apresentacao').boundingBox();
      const shot = await page.screenshot();
      const mean = await page.evaluate(
        async ({ data, art, stacked }) => {
          const image = new Image();
          image.src = `data:image/png;base64,${data}`;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext('2d');
          context.drawImage(image, 0, 0);
          const pixel = (x, y) => [...context.getImageData(x, y, 1, 1).data.slice(0, 3)];
          const gap = (a, b) => Math.max(...a.map((value, i) => Math.abs(value - b[i])));
          const gaps = [];
          if (stacked) {
            const y = Math.round(art.y + art.height) - 1;
            for (let x = 2; x < image.width - 2; x += 4) gaps.push(gap(pixel(x, y), pixel(x, y + 1)));
          } else {
            const x = Math.round(art.x + art.width) - 1;
            for (let y = Math.ceil(art.y) + 2; y < art.y + art.height - 2; y += 4) gaps.push(gap(pixel(x, y), pixel(x + 1, y)));
          }
          return gaps.reduce((sum, value) => sum + value, 0) / gaps.length;
        },
        { data: shot.toString('base64'), art, stacked: width < 1025 },
      );
      expect(mean).toBeLessThanOrEqual(3);
    });
  }
});

// ui-login-escuro (diagonal) — camadas: fundo (.pf-entrada) → arte (0) → véu diagonal (1) → conteúdo (2). A arte não é mais
// cortada na coluna (largura da coluna + 360 px); o login não tem fundo próprio; o véu é estático. A diagonal (a parada de
// 57%) cruza a base perto de 38% da largura e o topo perto de 76–82%, conferida pela geometria do gradiente de 126°.
for (const [width, height] of [
  [1440, 900],
  [1920, 1080],
]) {
  test(`18. ${width} px: camadas na ordem, arte sem corte por baixo do login, véu estático e a diagonal no lugar`, async ({ page }) => {
    await openLogin(page, { homologation: true, width, height });
    const layers = await page.evaluate(() => {
      const css = (element, property, pseudo = null) => getComputedStyle(element, pseudo)[property];
      const root = document.querySelector('.pf-entrada');
      const art = document.querySelector('.pf-arte-camadas');
      const column = document.querySelector('.pf-entrada-apresentacao');
      const access = document.querySelector('.pf-entrada-acesso');
      const text = document.querySelector('.pf-entrada-chamada');
      const veil = css(root, 'backgroundImage', '::before');
      return {
        artZ: css(art, 'zIndex'),
        veilZ: css(root, 'zIndex', '::before'),
        textZ: css(text, 'zIndex'),
        accessZ: css(access, 'zIndex'),
        accessBackground: css(access, 'backgroundColor') + ' ' + css(access, 'backgroundImage'),
        extra: art.getBoundingClientRect().width - column.getBoundingClientRect().width,
        veilAnimated: css(root, 'animationName', '::before') !== 'none',
        veilIsDiagonal: veil.includes('126deg'),
        box: { width: root.getBoundingClientRect().width, height: root.getBoundingClientRect().height },
      };
    });
    expect(layers).toMatchObject({ artZ: '0', veilZ: '1', textZ: '2', accessZ: '2', veilAnimated: false, veilIsDiagonal: true });
    expect(layers.accessBackground).toBe('rgba(0, 0, 0, 0) none');
    expect(layers.extra).toBeCloseTo(360, 0);
    // onde a parada de 57% do gradiente de 126° cruza a base e o topo
    const { width: w, height: h } = layers.box;
    const angle = (126 * Math.PI) / 180;
    const [dx, dy] = [Math.sin(angle), -Math.cos(angle)];
    const length = Math.abs(w * dx) + Math.abs(h * dy);
    const crossing = (y) => (w / 2 + ((0.57 - 0.5) * length - (y - h / 2) * dy) / dx) / w;
    expect(crossing(h)).toBeGreaterThan(0.33);
    expect(crossing(h)).toBeLessThan(0.43);
    expect(crossing(0)).toBeGreaterThan(0.72);
    expect(crossing(0)).toBeLessThan(0.86);
    // o texto e o formulário ficam por cima de tudo: o ponto do meio do título e do botão é deles
    for (const selector of ['.pf-entrada-titulo', '#pf-login-title', '.pf-entrada-botao']) {
      const box = await page.locator(selector).boundingBox();
      const hit = await page.evaluate(
        ([x, y, selector]) => document.elementFromPoint(x, y)?.closest(selector) !== null,
        [box.x + box.width / 2, box.y + box.height / 2, selector],
      );
      expect(hit, selector).toBe(true);
    }
  });
}

// ui-login-ajustes — a arte vai até a borda direita da tela, sem o corte reto na borda da caixa (coluna + 360 px): o SVG
// desenha fora da própria caixa (overflow visível) e as curvas seguem para a direita; quem recorta é a tela. O véu diagonal
// continua por cima, cobrindo a direita.
for (const [width, height] of [
  [1440, 900],
  [1920, 1080],
  [2560, 1440],
]) {
  test(`19. ${width} px: a arte vai até a borda direita da tela, sem corte reto na borda da caixa`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openLogin(page, { width, height });
    const art = await page.evaluate(() =>
      ['pf-arte--fundo', 'pf-arte--movimento'].map((name) => {
        const svg = document.querySelector(`.${name}`);
        const drawing = svg.getBBox();
        const matrix = svg.getScreenCTM();
        return {
          name,
          overflow: getComputedStyle(svg).overflow,
          box: svg.getBoundingClientRect().right,
          drawingRight: (drawing.x + drawing.width) * matrix.a + matrix.e,
        };
      }),
    );
    for (const layer of art) {
      expect(layer.overflow, layer.name).toBe('visible');
      expect(layer.box, layer.name).toBeLessThan(width); // a caixa termina antes da borda…
      expect(layer.drawingRight, layer.name).toBeGreaterThanOrEqual(width); // …mas o desenho chega até ela
    }
    // a tela recorta: nada de rolagem horizontal; o véu diagonal continua na tela toda
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.pf-entrada'), '::before').backgroundImage)).toContain(
      '126deg',
    );
  });
}

// ui-login-ajustes — 390 px: a faixa da homologação cabe na largura (sem "— ambiente de teste"; a versão termina em "…" se
// faltar espaço). O texto inteiro continua no DOM e no title; nas telas largas, a faixa mostra tudo.
test('20. faixa da homologação: no celular cabe na tela; nas telas largas, o texto inteiro', async ({ page }) => {
  for (const [width, height, shortened] of [
    [390, 844, true],
    [1440, 900, false],
  ]) {
    await page.unrouteAll();
    await openLogin(page, { homologation: true, width, height });
    const banner = page.locator('.pf-env-banner');
    await expect(banner).toHaveText(`HOMOLOGAÇÃO — ambiente de teste · versão ${HOMOLOG.versao}`);
    await expect(banner).toHaveAttribute('title', `HOMOLOGAÇÃO — ambiente de teste · versão ${HOMOLOG.versao}`);
    const fit = await page.evaluate(() => {
      const text = document.querySelector('.pf-env-banner-texto');
      const box = text.getBoundingClientRect();
      return {
        inside: box.left >= 0 && box.right <= innerWidth,
        cut: text.scrollWidth > text.clientWidth,
        ellipsis: getComputedStyle(text).textOverflow,
      };
    });
    expect(fit.inside, `${width} px`).toBe(true);
    expect(fit.ellipsis).toBe('ellipsis');
    await expect(page.locator('.pf-env-banner-detalhe')).toBeVisible({ visible: !shortened });
    if (!shortened) expect(fit.cut).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
    await page.screenshot({ path: `${PRINTS}/login-${width}-faixa.png`, fullPage: width < 1000 });
  }
});

test('21. "Esqueci a senha" e "Criar uma nova senha" mostram o logo, um por tema (pedido do Tadeu, 26/11)', async ({ page }) => {
  for (const path of ['/esqueci-senha', '/redefinir-senha']) {
    await page.goto(path);
    const card = page.locator('.pf-login-card');
    await expect(card.locator('.pf-login-brand')).toBeVisible();
    const visibleLogo = card.locator('.pf-login-logo:visible');
    await expect(visibleLogo).toHaveCount(1);
    await expect(visibleLogo).toHaveAttribute('src', '/img/peopleflow-logo-horizontal-compacto-escuro.svg');
    await expect(visibleLogo).toHaveAttribute('alt', 'PeopleFlow');
    expect(await visibleLogo.evaluate((image) => image.complete && image.naturalWidth > 0), 'a imagem carregou').toBe(true);

    await page.getByRole('button', { name: 'Usar tema claro' }).click();
    await expect(visibleLogo).toHaveCount(1);
    await expect(visibleLogo).toHaveAttribute('src', '/img/peopleflow-logo-horizontal-compacto-claro.svg');
    expect(await visibleLogo.evaluate((image) => image.complete && image.naturalWidth > 0)).toBe(true);
    await page.getByRole('button', { name: 'Usar tema escuro' }).click();

    // o logo fica acima do título, dentro do cartão, e não passa da largura no celular
    const [logoBox, titleBox] = await Promise.all([visibleLogo.boundingBox(), card.getByRole('heading', { level: 1 }).boundingBox()]);
    expect(logoBox.y + logoBox.height).toBeLessThanOrEqual(titleBox.y);
    await page.setViewportSize({ width: 360, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
    await page.screenshot({ path: `${PRINTS}/logo${path.replace('/', '-')}-360.png` });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: `${PRINTS}/logo${path.replace('/', '-')}-1440.png` });
  }
});
