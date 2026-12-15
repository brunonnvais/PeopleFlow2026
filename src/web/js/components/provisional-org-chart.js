// Organograma provisório (pedido do Tadeu, 26/11): o organograma de ÁREAS montado pela Diretoria, com o comportamento da
// referência (organograma-tadeu-26-11): começa só com a caixa do topo; o "+" de cada caixa abre o nível de baixo; Próximo
// nível / Nível anterior / Expandir tudo / Recolher tudo; busca por pessoa ou área; clicar na caixa abre a ficha da área.
// Abaixo de 720 px vira lista recuada (CSS). Cores e fonte do PeopleFlow. Só apresentação do documento que o servidor manda:
// o responsável é texto (não abre ficha de colaborador nem dá permissão nenhuma).
import { el } from '../dom.js';

const SEARCH_LIMIT = 8;
const fold = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
const initials = (name) => {
  const words = name.split(/\s+/).filter(Boolean);
  return `${words[0]?.[0] ?? '?'}${words.length > 1 ? words[1][0] : ''}`.toUpperCase();
};
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/** Monta o modelo: nós com pai, filhos (na ordem do arquivo), profundidade, ramo herdado e cor. */
function buildModel(document) {
  const branches = new Map(document.ramos.map((branch) => [branch.codigo, branch]));
  const nodes = document.areas.map((area) => ({ ...area, children: [], parent: null, depth: 0 }));
  const byCode = new Map(nodes.map((node) => [node.codigo, node]));
  for (const node of nodes) {
    if (node.superior !== null) {
      node.parent = byCode.get(node.superior) ?? null;
      node.parent?.children.push(node);
    }
  }

  const root = nodes.find((node) => node.parent === null);
  const walk = (node, depth, branchCode) => {
    node.depth = depth;
    node.branch = branches.get(node.ramo ?? branchCode) ?? null;
    node.color = node.cor ?? node.branch?.cor ?? 'cinza';
    node.children.forEach((child) => walk(child, depth + 1, node.ramo ?? branchCode));
  };
  walk(root, 0, root.ramo);
  const total = Math.max(...nodes.map((node) => node.depth)) + 1;
  const byPerson = new Map();
  for (const node of nodes) {
    for (const person of node.responsaveis) byPerson.set(person.nome, [...(byPerson.get(person.nome) ?? []), node]);
  }

  return { root, nodes, total, byPerson, branches: document.ramos };
}

const countBelow = (node) => node.children.reduce((sum, child) => sum + 1 + countBelow(child), 0);
const peopleText = (node) => node.responsaveis.map((person) => person.nome).join(' / ');

/**
 * @param {{ documento: object, versaoRotulo: string|null }} data o que GET /api/organograma/provisorio devolve
 * @returns {Node[]}
 */
export function provisionalOrgChart(data) {
  const model = buildModel(data.documento);
  const { root, nodes, total } = model;
  const levelText = el('span', { class: 'pf-prov-level', 'aria-live': 'polite' });
  const next = el('button', { type: 'button', class: 'pf-button pf-button--confirm' }, ['Próximo nível +']);
  const previous = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Nível anterior −']);
  const expandAll = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Expandir tudo']);
  const collapseAll = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Recolher tudo']);
  const stage = el('div', { class: 'pf-prov-stage' });

  // ---------------------------------------------------------------- árvore
  function setOpen(node, open) {
    if (node.children.length === 0) return;
    node.open = open;
    node.list.hidden = !open;
    node.toggle.setAttribute('aria-expanded', String(open));
    node.toggle.replaceChildren(open ? '−' : `+ ${node.children.length}`);
    node.toggle.setAttribute(
      'aria-label',
      `${open ? 'Esconder' : 'Mostrar'} ${plural(node.children.length, 'área', 'áreas')} abaixo de ${node.area}`,
    );
  }

  const visibleLevels = (node) => (node.open ? Math.max(node.depth + 1, ...node.children.map(visibleLevels)) : node.depth + 1);

  function refresh() {
    const visible = visibleLevels(root);
    levelText.textContent = `Nível ${visible} de ${total}`;
    next.disabled = visible >= total;
    previous.disabled = visible <= 1;
  }

  function setLevels(levels) {
    nodes.forEach((node) => setOpen(node, node.depth < levels - 1));
    refresh();
  }

  function build(node) {
    const box = el('button', { type: 'button', class: `pf-prov-box${node.apoio ? ' pf-prov-box--apoio' : ''}`, 'data-cor': node.color }, [
      el('span', { class: 'pf-prov-title' }, [node.area]),
      ...(node.responsaveis.length > 0 ? [el('span', { class: 'pf-prov-people' }, [peopleText(node)])] : []),
      ...(node.observacao ? [el('span', { class: 'pf-prov-note' }, [node.observacao])] : []),
    ]);
    box.addEventListener('click', () => openSheet(node));
    node.box = box;
    const row = el('div', { class: 'pf-prov-node' }, [box]);
    const item = el('li', { class: 'pf-prov-item', 'data-cor': node.color }, [row]);
    if (node.children.length > 0) {
      node.toggle = el('button', { type: 'button', class: 'pf-prov-toggle', 'aria-expanded': 'false' });
      node.toggle.addEventListener('click', () => {
        setOpen(node, !node.open);
        refresh();
      });
      row.append(node.toggle);
      node.list = el('ul', { class: 'pf-prov-children', hidden: '' }, node.children.map(build));
      item.append(node.list);
      setOpen(node, false);
    }

    return item;
  }

  stage.append(el('ul', { class: 'pf-prov-tree', 'aria-label': 'Organograma provisório' }, [build(root)]));
  next.addEventListener('click', () => setLevels(visibleLevels(root) + 1));
  previous.addEventListener('click', () => setLevels(Math.max(1, visibleLevels(root) - 1)));
  expandAll.addEventListener('click', () => setLevels(total));
  collapseAll.addEventListener('click', () => setLevels(1));

  function reveal(node) {
    for (let parent = node.parent; parent; parent = parent.parent) setOpen(parent, true);
    refresh();
  }

  function focusNode(node) {
    reveal(node);
    node.box.classList.remove('pf-prov-box--achada');
    void node.box.offsetWidth; // reinicia o destaque
    node.box.classList.add('pf-prov-box--achada');
    setTimeout(() => node.box.classList.remove('pf-prov-box--achada'), 3600);
    node.box.scrollIntoView({ block: 'nearest', inline: 'center' });
    node.box.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- ficha da área
  const sheet = el('dialog', { class: 'pf-dialog pf-prov-sheet', 'aria-labelledby': 'pf-prov-ficha-titulo' });
  sheet.addEventListener('click', (event) => {
    if (event.target === sheet) sheet.close(); // clique fora do conteúdo
  });

  const chip = (node, withPeople) =>
    el('button', { type: 'button', class: 'pf-prov-chip', 'data-cor': node.color }, [
      node.area,
      ...(withPeople && node.responsaveis.length > 0 ? [el('small', {}, [` · ${peopleText(node)}`])] : []),
    ]);

  function section(title, children) {
    return el('section', { class: 'pf-prov-section' }, [el('h3', {}, [title]), el('div', { class: 'pf-prov-chips' }, children)]);
  }

  function openSheet(node) {
    const linkTo = (target, withPeople) => {
      const button = chip(target, withPeople);
      button.addEventListener('click', () => openSheet(target));
      return button;
    };
    const people =
      node.responsaveis.length > 0
        ? node.responsaveis.map((person) => {
            const name = person.nomeCompleto ?? person.nome;
            return el('div', { class: 'pf-prov-person' }, [
              el('span', { class: 'pf-prov-avatar', 'data-cor': node.color, 'aria-hidden': 'true' }, [initials(name)]),
              el('span', {}, [el('strong', {}, [name]), el('span', { class: 'pf-muted' }, [person.papel ?? 'Responsável pela área'])]),
            ]);
          })
        : [el('p', { class: 'pf-muted' }, ['Nenhum responsável indicado no organograma para esta área.'])];
    const below = countBelow(node);
    const details = el('dl', { class: 'pf-prov-details' }, [
      el('dt', {}, ['Área']),
      el('dd', {}, [node.area]),
      el('dt', {}, ['Empresa / ramo']),
      el('dd', {}, [node.branch?.nome ?? '—']),
      el('dt', {}, ['Nível']),
      el('dd', {}, [`${node.depth + 1} de ${total}`]),
      ...(below > 0 ? [el('dt', {}, ['Estrutura abaixo']), el('dd', {}, [plural(below, 'área', 'áreas')])] : []),
      ...(node.apoio ? [el('dt', {}, ['Tipo']), el('dd', {}, ['Área de apoio à diretoria'])] : []),
    ]);
    const others = [];
    for (const person of node.responsaveis) {
      for (const other of model.byPerson.get(person.nome) ?? []) if (other !== node && !others.includes(other)) others.push(other);
    }

    const path = [];
    for (let step = node; step; step = step.parent) path.unshift(step);
    const close = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Fechar']);
    const show = el('button', { type: 'button', class: 'pf-button pf-button--confirm' }, ['Ver no organograma']);
    close.addEventListener('click', () => sheet.close());
    show.addEventListener('click', () => {
      sheet.close();
      focusNode(node);
    });
    sheet.replaceChildren(
      el('p', { class: 'pf-prov-kicker' }, [`Ficha · ${node.branch?.nome ?? 'Organograma provisório'}`]),
      el('h2', { id: 'pf-prov-ficha-titulo' }, [node.area]),
      ...(node.observacao ? [el('p', { class: 'pf-muted' }, [node.observacao])] : []),
      el('div', { class: 'pf-prov-people-list' }, people),
      details,
      ...(node.parent ? [section('Reporta a', [linkTo(node.parent, true)])] : []),
      ...(node.children.length > 0
        ? [
            section(
              `Equipe direta (${node.children.length})`,
              node.children.map((child) => linkTo(child, true)),
            ),
          ]
        : []),
      ...(others.length > 0
        ? [
            section(
              'Também aparece em',
              others.map((other) => linkTo(other, false)),
            ),
          ]
        : []),
      section(
        'Caminho na hierarquia',
        path.map((step) => linkTo(step, false)),
      ),
      el('div', { class: 'pf-dialog-actions' }, [close, show]),
    );
    if (!sheet.open) sheet.showModal();
    close.focus();
  }

  // ---------------------------------------------------------------- busca
  const searchId = 'pf-prov-busca';
  const search = el('input', {
    id: searchId,
    type: 'search',
    class: 'pf-prov-search-input',
    autocomplete: 'off',
    'aria-controls': 'pf-prov-resultados',
  });
  const results = el('ul', { id: 'pf-prov-resultados', class: 'pf-prov-results', hidden: '', 'aria-label': 'Resultados da busca' });
  const index = nodes.map((node) => ({
    node,
    key: fold([node.area, ...node.responsaveis.flatMap((person) => [person.nome, person.nomeCompleto ?? ''])].join(' ')),
  }));
  function pick(node) {
    results.hidden = true;
    search.value = '';
    focusNode(node);
  }

  search.addEventListener('input', () => {
    const wanted = fold(search.value.trim());
    if (!wanted) {
      results.hidden = true;
      results.replaceChildren();
      return;
    }

    const hits = index.filter((entry) => entry.key.includes(wanted)).slice(0, SEARCH_LIMIT);
    results.replaceChildren(
      ...(hits.length === 0
        ? [el('li', {}, [el('span', { class: 'pf-muted' }, ['Nada encontrado'])])]
        : hits.map(({ node }) => {
            const button = el('button', { type: 'button' }, [
              node.responsaveis.length > 0 ? `${peopleText(node)} · ` : '',
              el('small', {}, [node.area]),
            ]);
            button.addEventListener('click', () => pick(node));
            return el('li', {}, [button]);
          })),
    );
    results.hidden = false;
  });
  search.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      results.querySelector('button')?.click();
    } else if (event.key === 'Escape') {
      results.hidden = true;
    }
  });

  refresh();
  const legend = el('ul', { class: 'pf-prov-legend', 'aria-label': 'Legenda' }, [
    ...model.branches.map((branch) =>
      el('li', {}, [el('span', { class: 'pf-prov-swatch', 'data-cor': branch.cor, 'aria-hidden': 'true' }), branch.nome]),
    ),
    el('li', {}, [
      el('span', { class: 'pf-prov-swatch pf-prov-swatch--apoio', 'aria-hidden': 'true' }),
      'Tracejado: áreas de apoio à diretoria',
    ]),
  ]);
  return [
    el('p', { class: 'pf-note pf-prov-banner', role: 'note' }, [
      el('strong', {}, ['Organograma provisório']),
      ` — montado pela Diretoria${data.versaoRotulo ? ` (versão ${data.versaoRotulo})` : ''}.`,
    ]),
    el('div', { class: 'pf-prov-toolbar' }, [
      el('div', { class: 'pf-prov-actions' }, [next, previous, expandAll, collapseAll, levelText]),
      el('div', { class: 'pf-prov-search' }, [el('label', { for: searchId }, ['Buscar pessoa ou área']), search, results]),
    ]),
    el('p', { class: 'pf-muted' }, ['Clique no + abaixo de uma caixa para ver as áreas de baixo. Clique na caixa para abrir a ficha.']),
    stage,
    legend,
    sheet,
  ];
}
