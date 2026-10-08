// Estados de tela padronizados (lição do protótipo): carregando, vazio, erro, negado, não encontrado.
// Componente simples em JavaScript puro, no visual do padrão da casa (opção A — F-02).
import { el } from '../dom.js';

const ROLES = { loading: 'status', empty: 'status', error: 'alert', denied: 'alert', notFound: 'alert' };

/**
 * @param {'loading'|'empty'|'error'|'denied'|'notFound'} kind
 * @param {string} message
 * @param {Array<Node>} [actions] ações úteis (ex.: "Voltar ao início"); nunca "tentar novamente" sem efeito
 */
export function stateView(kind, message, actions = []) {
  const box = el('div', { class: 'pf-state', 'data-kind': kind, role: ROLES[kind] }, [el('p', {}, [message])]);
  if (kind === 'loading') {
    box.setAttribute('aria-busy', 'true');
  }

  for (const action of actions) {
    box.append(action);
  }

  return box;
}
