// 1.1-T — Contraste AA (WCAG 2.x) dos dois temas, lido do próprio tokens.css: texto ≥ 4,5:1 e borda de campo/foco ≥ 3:1.
// O tema claro herda do escuro o que não redefine (como no navegador). Cores com transparência são misturadas ao fundo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../src/web/css/tokens.css', import.meta.url), 'utf8');

function block(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `bloco ${selector} no tokens.css`);
  const body = css.slice(start, css.indexOf('\n}', start));
  return Object.fromEntries([...body.matchAll(/--pf-([a-z0-9-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
}

const dark = block(':root');
const themes = { escuro: dark, claro: { ...dark, ...block(":root[data-tema='claro']") } };

const rgb = (value) => {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) return { c: [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)), a: 1 };
  const rgba = /^rgba?\(([^)]+)\)$/i.exec(value);
  assert.ok(rgba, `cor não reconhecida: ${value}`);
  const parts = rgba[1].split(',').map((part) => Number(part.trim()));
  return { c: parts.slice(0, 3), a: parts[3] ?? 1 };
};
const blend = (front, back) => front.c.map((channel, i) => channel * front.a + back[i] * (1 - front.a));
const luminance = (channels) =>
  channels
    .map((v) => v / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);

function ratio(theme, front, back) {
  const tokens = themes[theme];
  const background = rgb(tokens[back]).c;
  const [a, b] = [luminance(blend(rgb(tokens[front]), background)), luminance(background)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const TEXT = [
  ...['bg-page', 'bg-surface', 'bg-shell', 'bg-paper', 'bg-table-head', 'hover', 'login-card', 'login-input'].map((bg) => [
    'text-primary',
    bg,
  ]),
  ...['bg-page', 'bg-surface', 'bg-table-head', 'hover', 'bg-paper', 'login-card'].map((bg) => ['text-secondary', bg]),
  ...['bg-page', 'bg-surface'].flatMap((bg) => [
    ['accent-text', bg],
    ['focus', bg], // links
    ['danger-text', bg],
    ['warning-text', bg],
  ]),
  // revisão: ícone de ordenação no cabeçalho da tabela; link no cartão do login; vago na linha em destaque
  ['accent-text', 'bg-table-head'],
  ['focus', 'login-card'],
  ['warning-text', 'hover'],
  ['nav-text', 'bg-shell'],
  ['nav-text', 'hover'],
  ['text-on-color', 'success'],
  ['text-on-color', 'danger'],
  ['text-on-color', 'brand-active'],
  ['text-on-light', 'primary'],
  ['text-on-light', 'view'],
  // ui-login-v2: login com visual próprio (tokens --pf-entrada-*, iguais nos dois temas)
  ...['entrada-sobre-cor', 'entrada-escuro-texto', 'entrada-escuro-rodape', 'entrada-agua'].map((front) => [front, 'entrada-escuro']),
  // ui-login-escuro: a coluna do login no escuro — o início (#091119) e o fim (#12222b) do gradiente
  ...['entrada-acesso', 'entrada-acesso-fim'].flatMap((back) =>
    ['entrada-texto', 'entrada-apoio', 'entrada-rotulo', 'entrada-agua'].map((front) => [front, back]),
  ),
  ['entrada-texto', 'entrada-campo'],
  ['entrada-placeholder', 'entrada-campo'],
  ['entrada-erro-texto', 'entrada-erro-fundo'],
  ['entrada-sobre-cor', 'entrada-verde'],
  ['entrada-sobre-cor', 'entrada-verde-escuro'],
];
const COMPONENT = [
  ['field-border', 'bg-surface'],
  ['field-border', 'bg-page'],
  ['field-border', 'bg-paper'], // campo dentro de diálogo
  ['login-input-border', 'login-card'],
  ['login-input-border', 'login-input'],
  ['focus', 'bg-page'],
  ['focus', 'bg-surface'],
  ['cancel-border', 'bg-shell'],
  // ui-login-v2: borda do campo (normal e com erro) e a linha escura do anel de foco
  ['entrada-borda', 'entrada-campo'],
  ['entrada-borda', 'entrada-acesso-fim'],
  ['entrada-erro-borda', 'entrada-campo'],
  ['entrada-agua', 'entrada-acesso-fim'], // anel de foco
  // revisão: cor com significado (legenda do organograma, G7; faixa de aviso; bolinha de situação) — WCAG 1.4.11
  ...['org-1', 'org-2', 'org-3', 'org-4', 'org-5', 'warning', 'positive'].flatMap((mark) => [
    [mark, 'bg-surface'],
    [mark, 'bg-page'],
  ]),
];

for (const theme of Object.keys(themes)) {
  test(`T-TC-001 tema ${theme}: texto com contraste ≥ 4,5:1`, () => {
    const failures = TEXT.map(([front, back]) => [front, back, ratio(theme, front, back)]).filter(([, , value]) => value < 4.5);
    assert.deepEqual(
      failures.map(([f, b, v]) => `${f} sobre ${b}: ${v.toFixed(2)}`),
      [],
    );
  });

  test(`T-TC-002 tema ${theme}: borda de campo e foco com contraste ≥ 3:1`, () => {
    const failures = COMPONENT.map(([front, back]) => [front, back, ratio(theme, front, back)]).filter(([, , value]) => value < 3);
    assert.deepEqual(
      failures.map(([f, b, v]) => `${f} sobre ${b}: ${v.toFixed(2)}`),
      [],
    );
  });
}

for (const theme of Object.keys(themes)) {
  test(`T-TC-007 tema ${theme}: a linha do grupo no menu se vê (≥ 3:1 sobre o Sidebar) sem passar do destaque do item atual`, () => {
    const rail = ratio(theme, 'menu-rail', 'bg-shell');
    assert.ok(rail >= 3, `menu-rail sobre bg-shell: ${rail.toFixed(2)}`);
    assert.ok(rail < ratio(theme, 'accent-text', 'bg-shell'), 'a linha fica abaixo do destaque');
  });
}

test('T-TC-004 base.css não tem cor fixa fora da lista (cor nova entra como token, com o par no teste de contraste)', () => {
  const base = readFileSync(new URL('../../src/web/css/base.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  // legíveis nos dois temas: aviso e informação do login (fundo claro fixo) e a faixa da homologação (branco sobre âmbar)
  const allowed = new Set(['#ffebee', '#b71c1c', '#e8f5e9', '#1b5e20', '#8a5a00', '#fff']);
  const found = [...base.matchAll(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi)].map(([color]) => color.toLowerCase());
  assert.deepEqual([...new Set(found.filter((color) => !allowed.has(color)))], []);
});

test('T-TC-005 sem "piscar": /js/tema.js é síncrono e vem antes das folhas de estilo e do app', () => {
  const html = readFileSync(new URL('../../src/web/index.html', import.meta.url), 'utf8');
  const script = html.indexOf('<script src="/js/tema.js"></script>');
  assert.ok(script > 0, 'script clássico, sem defer, async nem type=module');
  assert.ok(script < html.indexOf('<link rel="stylesheet"'));
  assert.ok(script < html.indexOf('/js/app.js'));
});

test('T-TC-003 o padrão é o escuro: o claro só existe sob data-tema="claro" e nada segue o sistema operacional', () => {
  assert.match(css, /:root \{\s*color-scheme: dark;/);
  assert.match(css, /:root\[data-tema='claro'\] \{\s*color-scheme: light;/);
  const base = readFileSync(new URL('../../src/web/css/base.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css + base, /prefers-color-scheme/);
});

test('T-TC-006 ui-login-v2: o login tem visual próprio — os tokens --pf-entrada-* não mudam no tema claro', () => {
  const light = block(":root[data-tema='claro']");
  assert.deepEqual(
    Object.keys(light).filter((name) => name.startsWith('entrada-')),
    [],
  );
  assert.ok(Object.keys(dark).filter((name) => name.startsWith('entrada-')).length >= 20);
});
