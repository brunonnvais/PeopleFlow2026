// Menu lateral agrupado: pesquisa, grupos recolhíveis (acordeão, até 3 níveis), item atual e contador de "Aprovações".
// A árvore e as regras ficam em ../menu.js (sem DOM); aqui só o desenho e o teclado. Itens são links reais (data-link):
// quem navega é a casca (app.js). Grupos são <button> com aria-expanded e aria-controls.
import { el } from '../dom.js';
import { MENU, currentGroups, isCurrent, searchMenu, visibleMenu } from '../menu.js';

const groupId = (id) => `pf-menu-grupo-${id}`;

/**
 * @param {HTMLElement} container onde o menu é desenhado (dentro do <nav>)
 * @returns {{ update(state: { permissions: Set<string>, locked: boolean, route: object }): void, setBadge(name: string, count: number): void }}
 */
export function createSideMenu(container) {
  let permissions = new Set();
  let locked = false;
  let route = null;
  let query = '';
  const opened = new Set(); // grupos abertos pela pessoa (ou pela tela atual)
  const closedInSearch = new Set(); // grupos que a pessoa fechou durante a pesquisa
  const badges = new Map();

  const input = el('input', {
    type: 'search',
    id: 'pf-menu-pesquisa',
    class: 'pf-menu-search-input',
    placeholder: 'Pesquisar no menu',
    autocomplete: 'off',
    'aria-controls': 'pf-menu-lista',
  });
  const search = el('div', { class: 'pf-menu-search', role: 'search' }, [
    el('label', { class: 'pf-visually-hidden', for: 'pf-menu-pesquisa' }, ['Pesquisar no menu']),
    input,
  ]);
  const list = el('ul', { class: 'pf-menu', id: 'pf-menu-lista' });
  const status = el('p', { class: 'pf-visually-hidden', role: 'status' }); // quantas telas a pesquisa achou
  const empty = el('p', { class: 'pf-menu-empty pf-muted', hidden: '' }, ['Nenhuma tela com esse nome.']);
  container.replaceChildren(search, status, empty, list);

  function link(node) {
    const attributes = { href: node.href, 'data-link': '', class: 'pf-menu-link' };
    if (isCurrent(node, route)) attributes['aria-current'] = 'page';
    const children = [el('span', { class: 'pf-menu-label' }, [node.label])];
    const count = node.badge ? badges.get(node.badge) : 0;
    if (count > 0) {
      // o leitor de tela ouve "Aprovações, 3 para decidir" (o nome começa pelo texto visível)
      attributes['aria-label'] = `${node.label}, ${count} para decidir`;
      children.push(el('span', { class: 'pf-menu-badge', 'aria-hidden': 'true' }, [count > 99 ? '99+' : String(count)]));
    }

    return el('li', {}, [el('a', attributes, children)]);
  }

  function groupNode(node, depth, searching, openBySearch) {
    const onPath = currentGroups(MENU, route).includes(node.id); // o grupo da tela atual: título realçado (só CSS)
    const expanded = searching ? openBySearch.has(node.id) && !closedInSearch.has(node.id) : opened.has(node.id);
    const toggle = el(
      'button',
      {
        type: 'button',
        class: onPath ? 'pf-menu-group-toggle pf-menu-group-toggle--current' : 'pf-menu-group-toggle',
        'aria-expanded': String(expanded),
        'aria-controls': groupId(node.id),
        'data-group': node.id,
      },
      [el('span', { class: 'pf-menu-arrow', 'aria-hidden': 'true' }, [expanded ? '▾' : '▸']), el('span', {}, [node.label])],
    );
    toggle.addEventListener('click', () => {
      if (searching) {
        if (closedInSearch.has(node.id)) closedInSearch.delete(node.id);
        else closedInSearch.add(node.id);
      } else if (opened.has(node.id)) {
        opened.delete(node.id);
      } else {
        opened.add(node.id);
      }

      paint(); // o botão é redesenhado e o foco continua nele
    });
    const children = el('ul', { id: groupId(node.id), class: 'pf-menu-children', 'data-depth': String(depth + 1) });
    if (!expanded) children.hidden = true;
    children.append(...nodes(node.children, depth + 1, searching, openBySearch));
    return el('li', { class: 'pf-menu-group' }, [toggle, children]);
  }

  function nodes(tree, depth, searching, openBySearch) {
    return tree.map((node) => (node.children ? groupNode(node, depth, searching, openBySearch) : link(node)));
  }

  /** Redesenha a lista; o foco que estava num item ou grupo volta para o mesmo (os nós são novos). */
  function paint() {
    const active = list.contains(document.activeElement) ? document.activeElement : null;
    const focusKey = active?.dataset.group
      ? `[data-group="${active.dataset.group}"]`
      : active?.getAttribute('href')
        ? `a[href="${active.getAttribute('href')}"]`
        : null;
    const visible = visibleMenu(MENU, permissions, { locked });
    search.hidden = locked || visible.length === 0;
    const result = searchMenu(visible, query);
    const searching = result.count !== null;
    list.replaceChildren(...nodes(result.tree, 1, searching, result.open));
    if (focusKey) list.querySelector(focusKey)?.focus();
    empty.hidden = !(searching && result.count === 0);
    status.textContent = searching ? `${result.count} ${result.count === 1 ? 'tela encontrada' : 'telas encontradas'}` : '';
    return result;
  }

  input.addEventListener('input', () => {
    query = input.value;
    closedInSearch.clear();
    paint();
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      const first = list.querySelector('a.pf-menu-link');
      if (searchMenu(visibleMenu(MENU, permissions, { locked }), query).first && first) {
        clear();
        first.click(); // a casca intercepta o link (data-link) e navega
      }
    } else if (event.key === 'Escape' && input.value) {
      event.stopPropagation(); // Esc com texto só limpa a pesquisa; sem texto, segue e fecha o menu sobreposto
      clear();
    }
  });

  function clear() {
    input.value = '';
    query = '';
    closedInSearch.clear();
    paint();
  }

  // Teclado: ↑/↓ andam pelos itens visíveis; → abre o grupo; ← fecha o grupo ou volta ao grupo de cima.
  list.addEventListener('keydown', (event) => {
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (!target || !['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const items = [...list.querySelectorAll('a.pf-menu-link, button.pf-menu-group-toggle')].filter((node) => !node.closest('[hidden]'));
    const index = items.indexOf(target);
    if (index < 0) return;
    event.preventDefault();
    const isToggle = target.matches('button.pf-menu-group-toggle');
    if (event.key === 'ArrowDown') items[Math.min(index + 1, items.length - 1)].focus();
    else if (event.key === 'ArrowUp') items[Math.max(index - 1, 0)].focus();
    else if (event.key === 'Home') items[0].focus();
    else if (event.key === 'End') items[items.length - 1].focus();
    else if (event.key === 'ArrowRight' && isToggle && target.getAttribute('aria-expanded') === 'false') target.click();
    else if (event.key === 'ArrowLeft') {
      if (isToggle && target.getAttribute('aria-expanded') === 'true') target.click();
      else target.closest('.pf-menu-children')?.closest('.pf-menu-group')?.querySelector(':scope > button')?.focus();
    }
  });

  return {
    update(state) {
      const routeChanged = state.route?.path !== route?.path;
      permissions = state.permissions;
      locked = state.locked;
      route = state.route;
      // O grupo da tela atual abre sozinho (a pessoa pode fechá-lo depois).
      if (routeChanged) for (const id of currentGroups(MENU, route)) opened.add(id);
      paint();
    },
    setBadge(name, count) {
      if ((badges.get(name) ?? 0) === count) return;
      badges.set(name, count);
      paint();
    },
  };
}
