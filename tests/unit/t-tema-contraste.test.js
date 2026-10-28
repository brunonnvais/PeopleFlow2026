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
  ...['bg-page', 'bg-surface', 'bg-table-head'].map((bg) => ['text-secondary', bg]),
  ...['bg-page', 'bg-surface'].flatMap((bg) => [
    ['accent-text', bg],
    ['focus', bg], // links
    ['danger-text', bg],
    ['warning-text', bg],
  ]),
  ['nav-text', 'bg-shell'],
  ['nav-text', 'hover'],
  ['text-on-color', 'success'],
  ['text-on-color', 'danger'],
  ['text-on-color', 'brand-active'],
  ['text-on-light', 'primary'],
  ['text-on-light', 'view'],
];
const COMPONENT = [
  ['field-border', 'bg-surface'],
  ['login-input-border', 'login-card'],
  ['focus', 'bg-page'],
  ['focus', 'bg-surface'],
  ['cancel-border', 'bg-shell'],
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

test('T-TC-003 o padrão é o escuro: o claro só existe sob data-tema="claro"', () => {
  assert.match(css, /:root \{\s*color-scheme: dark;/);
  assert.match(css, /:root\[data-tema='claro'\] \{\s*color-scheme: light;/);
});
