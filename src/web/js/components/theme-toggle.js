// 1.1-T — Botão de tema (claro/escuro). Padrão escuro (F-10); a escolha fica no navegador (localStorage "pf-tema"), não no
// usuário. O tema salvo é aplicado antes da pintura por /js/tema.js; aqui só a troca. Sem armazenamento, vale na página aberta.
const KEY = 'pf-tema';
const SVG_NS = 'http://www.w3.org/2000/svg';

const current = () => (document.documentElement.dataset.tema === 'claro' ? 'claro' : 'escuro');

function svg(tag, attributes, children = []) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

/** Sol (no escuro: o clique leva ao claro) ou lua (no claro: o clique leva ao escuro). Decorativo: o rótulo diz a ação. */
function icon(theme) {
  const attrs = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' };
  const root = svg('svg', { ...attrs, 'aria-hidden': 'true', focusable: 'false' });
  if (theme === 'escuro') {
    root.append(
      svg('circle', { cx: '12', cy: '12', r: '4' }),
      svg('path', { d: 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4' }),
    );
  } else {
    root.append(svg('path', { d: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z' }));
  }

  return root;
}

/** Desenha o botão conforme o tema atual (rótulo = o que o clique faz). */
function paint(button) {
  const label = current() === 'escuro' ? 'Usar tema claro' : 'Usar tema escuro';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.replaceChildren(icon(current()));
}

function apply(theme) {
  if (theme === 'claro') document.documentElement.dataset.tema = 'claro';
  else delete document.documentElement.dataset.tema;
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme === 'claro' ? 'light' : 'dark');
  try {
    window.localStorage.setItem(KEY, theme);
  } catch {
    // armazenamento bloqueado: a troca vale só nesta página
  }

  for (const button of document.querySelectorAll('.pf-theme-toggle')) paint(button);
}

/**
 * @param {string} [extraClass] classe de posição (ex.: no cartão do login)
 * @returns {HTMLButtonElement}
 */
export function themeToggle(extraClass = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `pf-theme-toggle ${extraClass}`.trim();
  paint(button);
  button.addEventListener('click', () => apply(current() === 'escuro' ? 'claro' : 'escuro'));
  return button;
}
