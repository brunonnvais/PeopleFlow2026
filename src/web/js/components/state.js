// Estados de tela padronizados (lição do protótipo): carregando, vazio, erro, negado, não encontrado.
// Componente simples em JavaScript puro, no visual do padrão da casa (opção A — F-02).
import { el } from '../dom.js';

const ROLES = { loading: 'status', empty: 'status', error: 'alert', denied: 'alert', notFound: 'alert' };
const SVG_NS = 'http://www.w3.org/2000/svg';

function svg(tag, attributes) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) {
    node.setAttribute(name, value);
  }

  return node;
}

/** Spinner da marca (kit de identidade, F-10): símbolo do PeopleFlow animado em CSS. Decorativo: a mensagem é o texto. */
export function brandSpinner() {
  const root = svg('svg', { class: 'pf-spinner', viewBox: '0 0 64 64', fill: 'none', 'aria-hidden': 'true', focusable: 'false' });
  const arc = (d, extra) => svg('path', { class: `pf-arc${extra}`, d, stroke: '#5ED3C0', 'stroke-width': '6', 'stroke-linecap': 'round' });
  root.append(
    svg('circle', { class: 'pf-head', cx: '32', cy: '17', r: '9', fill: '#F26B4F' }),
    // 1.1-T: o corpo segue o tema pelo CSS (branco no escuro, Petróleo no claro — símbolos do kit)
    svg('path', {
      class: 'pf-body',
      d: 'M16 54 C16 43 23 38 32 38 C41 38 48 43 48 54',
      stroke: '#FFFFFF',
      'stroke-width': '9',
      'stroke-linecap': 'round',
    }),
    arc('M44 27 C52 28 58 34 58 44', ''),
    arc('M20 27 C12 28 6 34 6 44', ' pf-arc2'),
  );
  return root;
}

/**
 * @param {'loading'|'empty'|'error'|'denied'|'notFound'} kind
 * @param {string} message
 * @param {Array<Node>} [actions] ações úteis (ex.: "Voltar ao início"); nunca "tentar novamente" sem efeito
 */
export function stateView(kind, message, actions = []) {
  const box = el('div', { class: 'pf-state', 'data-kind': kind, role: ROLES[kind] }, [el('p', {}, [message])]);
  if (kind === 'loading') {
    box.setAttribute('aria-busy', 'true');
    box.prepend(brandSpinner());
  }

  for (const action of actions) {
    box.append(action);
  }

  return box;
}
