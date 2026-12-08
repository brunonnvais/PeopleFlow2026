// 1.1-D (01; 6.1 G1–G7) — Organograma: árvore em cascata, da presidência para baixo, com expandir e retrair (+/−) em cada
// caixa que tem subordinados e "Expandir tudo"/"Retrair tudo". Começa aberta até o nível de corte (P-129). Só apresentação
// do que o servidor manda: quem vê o quê, o corte, os grupos e os ids para abrir o cadastro vêm prontos (sem regra aqui).
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { requestJson } from '../api.js';
import { provisionalOrgChart } from '../components/provisional-org-chart.js';
import { managerBoard } from '../components/manager-board.js';

const SENT = 'Enviado para aprovação (outra pessoa do RH aprova). O nível de corte só muda depois de aprovado.';
const formatDay = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const levelOf = (node) => String(Math.min(node.nivel, 5)); // cor por nível (G7); do 5º em diante, a mesma

/** Lista das pessoas de uma caixa com quantidade (G5): cada nome abre o cadastro. */
function peopleDialog(node) {
  const close = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Fechar']);
  const title = `${node.funcao} × ${node.quantidade}${node.vagas ? ` (${node.vagas} ${node.vagas === 1 ? 'vaga' : 'vagas'})` : ''}`;
  const dialog = el('dialog', { class: 'pf-dialog', 'aria-label': title }, [
    el('h2', {}, [title]),
    el(
      'ul',
      { class: 'pf-org-people' },
      node.pessoas.map((person) =>
        el('li', {}, [el('a', { href: `/colaboradores/${encodeURIComponent(person.id)}`, 'data-link': '' }, [person.nome])]),
      ),
    ),
    el('div', { class: 'pf-dialog-actions' }, [close]),
  ]);
  close.addEventListener('click', () => dialog.close());
  // Navegar por um dos links fecha o diálogo (a tela troca).
  dialog.addEventListener('click', (event) => {
    if (event.target instanceof HTMLAnchorElement) dialog.close();
  });
  return dialog;
}

/** Conteúdo da caixa: numeração e nome até o corte (G3); abaixo, função × quantidade (G4); vaga em destaque. */
function boxContent(node) {
  const tag = node.regime ? [el('span', { class: 'pf-org-tag' }, [node.regime])] : [];
  if (node.tipo === 'vaga') {
    return [
      ...(node.numero ? [el('span', { class: 'pf-org-number' }, [node.numero])] : []),
      el('strong', { class: 'pf-org-vacant' }, ['Vaga']),
      el('span', { class: 'pf-org-role' }, [node.funcao]),
    ];
  }

  if (node.tipo === 'grupo' || node.tipo === 'vaga-grupo') {
    // 1.1-C1: no quadro aprovado, a quantidade inclui as vagas da mesma função
    const vacancies = node.vagas ? ` (${node.vagas} ${node.vagas === 1 ? 'vaga' : 'vagas'})` : '';
    return [
      ...(node.tipo === 'vaga-grupo' ? [el('strong', { class: 'pf-org-vacant' }, ['Vaga'])] : []),
      el('span', { class: 'pf-org-role pf-org-role--group' }, [`${node.funcao} × ${node.quantidade}${vacancies}`]),
      ...tag,
    ];
  }

  return [
    ...(node.numero ? [el('span', { class: 'pf-org-number' }, [node.numero])] : []),
    ...(node.nome ? [el('strong', { class: 'pf-org-name' }, [node.nome])] : []),
    el('span', { class: 'pf-org-role' }, [node.funcao]),
    ...tag,
  ];
}

/** A caixa é atalho (G5): cadastro (com nome ou quantidade 1) ou a lista das pessoas; sem permissão, só leitura. */
function box(node, extra) {
  const attributes = {
    class: `pf-org-box${node.tipo === 'vaga' || node.tipo === 'vaga-grupo' ? ' pf-org-box--vacant' : ''}`,
    'data-nivel': levelOf(node),
  };
  if (node.colaborador) {
    return [el('a', { ...attributes, href: `/colaboradores/${encodeURIComponent(node.colaborador)}`, 'data-link': '' }, boxContent(node))];
  }

  // revisão: com vagas (quadro aprovado), mesmo uma pessoa abre a lista (a quantidade conta as vagas)
  if (node.tipo === 'grupo' && Array.isArray(node.pessoas) && (node.pessoas.length > 1 || (node.pessoas.length === 1 && node.vagas > 0))) {
    const dialog = peopleDialog(node);
    const button = el('button', { ...attributes, type: 'button', 'aria-haspopup': 'dialog' }, boxContent(node));
    button.addEventListener('click', () => dialog.showModal());
    dialog.addEventListener('close', () => button.focus());
    extra.push(dialog);
    return [button];
  }

  return [el('div', attributes, boxContent(node))];
}

/** @param {{ navigate: Function, takeFlash: () => string|null }} context */
export function orgChartPage({ navigate, takeFlash }) {
  const title = el('h1', {}, ['Organograma']);
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-org-page' }, [stateView('loading', 'Carregando o organograma…')]);
  /** Cada caixa com subordinados: [botão +/−, lista dos filhos] para o "tudo". */
  const toggles = [];

  function setOpen([button, list, label], open) {
    button.setAttribute('aria-expanded', String(open));
    button.textContent = open ? '−' : '+';
    button.setAttribute('aria-label', `${open ? 'Retrair' : 'Expandir'} ${label}`);
    list.hidden = !open;
  }

  function item(node, cut) {
    const extra = [];
    const row = el('div', { class: 'pf-org-row' }, box(node, extra));
    const parts = [row];
    if (node.filhos.length > 0) {
      const list = el(
        'ul',
        { class: 'pf-org-children' },
        node.filhos.map((child) => item(child, cut)),
      );
      const toggle = el('button', { type: 'button', class: 'pf-org-toggle' }, []);
      const entry = [toggle, list, node.nome ?? node.funcao];
      toggles.push(entry);
      setOpen(entry, node.nivel < cut); // aberta até o nível de corte (P-129)
      toggle.addEventListener('click', () => setOpen(entry, toggle.getAttribute('aria-expanded') !== 'true'));
      row.prepend(toggle);
      parts.push(list);
    } else {
      row.prepend(el('span', { class: 'pf-org-spacer', 'aria-hidden': 'true' }));
    }

    return el('li', { class: 'pf-org-item' }, [...parts, ...extra]);
  }

  function cutControl(data) {
    const region = createStatusRegion();
    if (data.pendenteCorte) {
      const pending = data.pendenteCorte;
      return el('p', { class: 'pf-note', role: 'note' }, [
        `Aguardando aprovação do nível de corte ${pending.valor ?? '—'} (pedido de ${formatDay(pending.pedidoEm)} por ${pending.pedidoPor ?? '—'}). `,
        el('a', { href: `/aprovacoes/${encodeURIComponent(pending.aprovacao)}`, 'data-link': '' }, ['Ver o pedido']),
      ]);
    }

    const input = el('input', {
      id: 'pf-org-corte',
      name: 'valor',
      type: 'number',
      inputmode: 'numeric',
      min: '1',
      max: '10',
      step: '1',
      value: String(data.nivelCorte),
      'aria-describedby': 'pf-org-corte-dica',
    });
    const send = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Enviar para aprovação']);
    const form = el('form', { class: 'pf-form pf-org-cut', novalidate: '' }, [
      el('div', { class: 'pf-field' }, [
        el('label', { for: input.id }, ['Nível de corte da liderança']),
        el('p', { id: 'pf-org-corte-dica', class: 'pf-field-hint' }, [
          'Até este nível a caixa mostra o nome (1 presidência, 2 diretoria, 3 gerência, 4 coordenação). De 1 a 10.',
        ]),
        input,
      ]),
      el('div', { class: 'pf-form-actions' }, [send]),
      region.node,
    ]);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      region.clear();
      send.disabled = true;
      const { status: code, body: result } = await requestJson('PUT', '/api/organograma/nivel-corte', {
        valor: input.value,
        versao: data.versaoCorte,
      });
      send.disabled = false;
      const here = `/organograma${window.location.search}`; // revisão: mantém o filtro
      if (code === 202) return navigate(here, { notice: SENT });
      if (code === 200) return navigate(here, { notice: 'Nenhuma alteração para enviar.' });
      region.error(code === 0 ? 'Não foi possível conectar ao servidor. Nada foi enviado.' : (result?.error ?? 'Não foi possível enviar.'));
      return undefined;
    });
    return form;
  }

  /** 1.1-C1 (T-14): "Posição ocupada" (padrão) ou "Quadro aprovado" (ocupadas + vagas). */
  function viewFilter(current) {
    const name = 'pf-org-quadro';
    const option = (value, label) => {
      const id = `${name}-${value}`;
      const radio = el('input', { type: 'radio', name, id, value });
      radio.checked = current === value;
      // revisão (acessibilidade): troca no lugar, sem recarregar a tela; o endereço guarda o filtro e o foco fica no rádio
      radio.addEventListener('change', async () => {
        if (!radio.checked) return;
        window.history.replaceState(window.history.state, '', value === 'aprovado' ? '/organograma?quadro=aprovado' : '/organograma');
        await load();
        document.getElementById(id)?.focus();
      });
      return el('div', { class: 'pf-picker-option' }, [radio, el('label', { for: id }, [label])]);
    };
    return el('fieldset', { class: 'pf-picker-results pf-org-view' }, [
      el('legend', {}, ['Mostrar']),
      option('ocupadas', 'Posição ocupada'),
      option('aprovado', 'Quadro aprovado'),
    ]);
  }

  /**
   * Organograma provisório (Tadeu, 26/11): para quem tem "Organograma provisório × editar" (o ADMIN), carregar uma versão
   * (arquivo JSON) e trocar a fonte. As duas coisas viram pedido; a Diretoria aprova. Nada muda antes da aprovação.
   */
  function provisionalPanel(provisional) {
    const region = createStatusRegion();
    const here = `/organograma${window.location.search}`;
    const pending = provisional.pendente
      ? el('p', { class: 'pf-note', role: 'note' }, [
          `Aguardando a Diretoria: ${provisional.pendente.rotulo ?? 'pedido do organograma'} (pedido de ${formatDay(provisional.pendente.pedidoEm)} por ${provisional.pendente.pedidoPor ?? '—'}). `,
          el('a', { href: `/aprovacoes/${encodeURIComponent(provisional.pendente.aprovacao)}`, 'data-link': '' }, ['Ver o pedido']),
        ])
      : null;
    const file = el('input', {
      id: 'pf-prov-arquivo',
      type: 'file',
      accept: '.json,application/json',
      'aria-describedby': 'pf-prov-arquivo-dica',
    });
    const send = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Enviar para aprovação']);
    const problems = el('ul', { class: 'pf-prov-problems' });
    const form = el('form', { class: 'pf-form', novalidate: '' }, [
      el('div', { class: 'pf-field' }, [
        el('label', { for: file.id }, ['Arquivo da nova versão (JSON)']),
        el('p', { id: 'pf-prov-arquivo-dica', class: 'pf-field-hint' }, [
          'Áreas, responsáveis (texto), empresas/ramos e cores. A versão nova só vale depois que a Diretoria aprovar; quem pede não aprova.',
        ]),
        file,
      ]),
      el('div', { class: 'pf-form-actions' }, [send]),
      region.node,
      problems,
    ]);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      region.clear();
      problems.replaceChildren();
      const chosen = file.files?.[0];
      if (!chosen) return region.error('Escolha o arquivo JSON do organograma.');
      let documento;
      try {
        documento = JSON.parse(await chosen.text());
      } catch {
        return region.error('O arquivo não é um JSON válido.');
      }

      send.disabled = true;
      const { status: code, body: result } = await requestJson('PUT', '/api/organograma/provisorio', {
        documento,
        versao: provisional.versao,
      });
      send.disabled = false;
      if (code === 202)
        return navigate(here, { notice: 'Versão enviada para aprovação da Diretoria. O organograma só muda depois de aprovado.' });
      region.error(code === 0 ? 'Não foi possível conectar ao servidor. Nada foi enviado.' : (result?.error ?? 'Não foi possível enviar.'));
      for (const problem of result?.problemas ?? []) problems.append(el('li', {}, [`${problem.campo}: ${problem.mensagem}`]));
      return undefined;
    });

    return el('section', { class: 'pf-block pf-prov-admin', 'aria-labelledby': 'pf-prov-admin-titulo' }, [
      el('h2', { id: 'pf-prov-admin-titulo' }, ['Organograma provisório (administração)']),
      el('p', { class: 'pf-muted' }, [
        provisional.carregado ? `Versão em vigor: ${provisional.versaoRotulo ?? '—'}.` : 'Nenhuma versão carregada.',
      ]),
      ...(pending ? [pending] : [form]),
    ]);
  }

  /** Aba "Áreas — provisório" (Tadeu, 26/11; duas abas, Bruno 07/12): o organograma das áreas montado pela Diretoria. */
  async function loadAreas(ticket) {
    const { status: code, body: provisional } = await requestJson('GET', '/api/organograma/provisorio');
    if (ticket !== loads) return; // trocou de aba enquanto carregava: esta resposta não vale mais
    if (code !== 200) {
      body.replaceChildren(
        code === 403
          ? stateView('denied', 'Você não tem permissão para ver o organograma.')
          : stateView('error', provisional?.error ?? 'Não foi possível carregar o organograma. Verifique a conexão e tente novamente.'),
      );
      return;
    }
    const admin = provisional.podeEditar ? [provisionalPanel(provisional)] : [];
    body.replaceChildren(
      ...(provisional.documento
        ? provisionalOrgChart(provisional)
        : [stateView('empty', 'O organograma das áreas ainda não foi carregado.')]),
      ...admin,
    );
  }

  /**
   * Aba "Gestores" (1.2.10, Bruno 07/12): primeiro o quadro por centro de custo (ficha, provisório ou sem gestor; a única
   * faixa da aba é a do provisório); abaixo, quando houver, a árvore automática (cada pessoa abaixo do gestor, P-78).
   */
  async function loadManagers(ticket) {
    const { status: boardCode, body: board } = await requestJson('GET', '/api/organograma/gestores');
    if (ticket !== loads) return;
    const boardNodes =
      boardCode === 200
        ? [
            el('section', { class: 'pf-mgr-section', 'aria-labelledby': 'pf-mgr-titulo' }, [
              el('h2', { id: 'pf-mgr-titulo' }, ['Gestor de cada centro de custo']),
              ...managerBoard(board, {
                // depois do envio, a tela recarrega com o aviso no alto (o quadro só muda quando aprovarem)
                reload: async () => {},
                say: (text) => navigate(`/organograma${window.location.search}`, { notice: text }),
              }),
            ]),
          ]
        : [];
    const treeTitle = el('h2', { id: 'pf-org-arvore-titulo' }, ['Pessoas abaixo do gestor (automático)']);

    // 1.1-C1: o filtro fica no endereço (recarregar volta igual)
    const wanted = new URLSearchParams(window.location.search).get('quadro') === 'aprovado' ? 'aprovado' : 'ocupadas';
    const { status: code, body: data } = await requestJson('GET', `/api/organograma?quadro=${wanted}`);
    if (ticket !== loads) return;
    if (code !== 200) {
      body.replaceChildren(
        ...boardNodes,
        code === 403
          ? stateView('denied', 'Você não tem permissão para ver o organograma.')
          : stateView('error', data?.error ?? 'Não foi possível carregar o organograma. Verifique a conexão e tente novamente.'),
      );
      return;
    }

    if (!data.configurado) {
      body.replaceChildren(...boardNodes);
      return;
    }

    // P-78 (gestor do centro de custo): sem nenhum gestor com colaborador ligado, ainda não há quadro.
    const outsideNote =
      data.fonte === 'centro-de-custo' && data.foraDoQuadro > 0
        ? [
            el('p', { class: 'pf-muted', 'data-fora-do-quadro': String(data.foraDoQuadro) }, [
              el('strong', {}, [
                `${data.foraDoQuadro.toLocaleString('pt-BR')} ${data.foraDoQuadro === 1 ? 'colaborador ativo fica' : 'colaboradores ativos ficam'} fora do quadro: `,
              ]),
              'centro de custo sem gestor (Estrutura › Gestores de centro de custo) ou gestor cujo usuário não está ligado ao cadastro dele.',
            ]),
          ]
        : [];
    if (data.fonte === 'centro-de-custo' && data.raizes.length === 0) {
      // sem árvore automática ainda: só o quadro (uma faixa por aba — nenhuma outra aqui)
      body.replaceChildren(...boardNodes);
      return;
    }

    const cut = data.nivelCorte;
    const expandAll = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Expandir tudo']);
    const collapseAll = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Retrair tudo']);
    expandAll.addEventListener('click', () => toggles.forEach((entry) => setOpen(entry, true)));
    collapseAll.addEventListener('click', () => toggles.forEach((entry) => setOpen(entry, false)));
    const tree = el(
      'ul',
      { class: 'pf-org', 'aria-label': 'Organograma' },
      data.raizes.map((node) => item(node, cut)),
    );
    body.replaceChildren(
      ...boardNodes,
      treeTitle,
      ...(data.fonte === 'ficticia'
        ? [
            el('p', { class: 'pf-muted' }, [
              el('strong', {}, ['Estrutura de demonstração: ']),
              'a hierarquia é fictícia (pessoas do cadastro fictício). Fora do desenvolvimento e do teste, cada pessoa fica abaixo do gestor do centro de custo dela (P-78).',
            ]),
          ]
        : []),
      ...(data.fonte === 'centro-de-custo'
        ? [el('p', { class: 'pf-muted' }, ['Cada pessoa fica abaixo do gestor do centro de custo dela (P-78).'])]
        : []),
      ...outsideNote,
      el('p', { class: 'pf-muted' }, [
        `Até o nível ${cut}, a caixa mostra o nome. Abaixo, a função e a quantidade. `,
        data.podeAbrir ? 'Clique numa caixa para abrir o cadastro ou a lista das pessoas.' : '',
      ]),
      viewFilter(data.quadro),
      ...(data.quadroFicticio
        ? [
            el('p', { class: 'pf-muted' }, [
              el('strong', {}, ['Quadro aprovado fictício: ']),
              'as vagas vêm da fonte de teste até existirem vagas de verdade (entrega 2.1).',
            ]),
          ]
        : []),
      el('div', { class: 'pf-org-toolbar' }, [expandAll, collapseAll]),
      el(
        'ul',
        { class: 'pf-org-legend', 'aria-label': 'Cor por nível' },
        data.niveis.map((level) =>
          el('li', {}, [
            el('span', { class: 'pf-org-swatch', 'data-nivel': String(Math.min(level.nivel, 5)), 'aria-hidden': 'true' }),
            level.rotulo,
          ]),
        ),
      ),
      el('div', { class: 'pf-org-scroll' }, [tree]),
      ...(data.podeAlterarCorte ? [el('section', { class: 'pf-block', 'aria-label': 'Nível de corte' }, [cutControl(data)])] : []),
    );
  }

  // Duas abas dentro de "Organograma" (Bruno, 07/12): a aba fica no endereço (?aba=areas); recarregar volta igual.
  const TABS = [
    ['gestores', 'Gestores'],
    ['areas', 'Áreas — provisório'],
  ];
  const currentTab = () => (new URLSearchParams(window.location.search).get('aba') === 'areas' ? 'areas' : 'gestores');
  const tabButtons = new Map();
  const tablist = el('div', { class: 'pf-tabs pf-org-tabs', role: 'tablist', 'aria-label': 'Organograma' }, []);
  body.setAttribute('role', 'tabpanel');
  body.id = 'pf-org-painel';
  for (const [key, label] of TABS) {
    const button = el('button', { type: 'button', class: 'pf-tab', role: 'tab', id: `pf-org-aba-${key}`, 'aria-controls': body.id }, [
      label,
    ]);
    button.addEventListener('click', () => selectTab(key));
    button.addEventListener('keydown', (event) => {
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const index = TABS.findIndex(([name]) => name === key);
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? TABS.length - 1
            : (index + (event.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length;
      selectTab(TABS[next][0]);
      tabButtons.get(TABS[next][0]).focus();
    });
    tabButtons.set(key, button);
    tablist.append(button);
  }

  function renderTabs() {
    const active = currentTab();
    for (const [key, button] of tabButtons) {
      const selected = key === active;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      button.classList.toggle('pf-tab--active', selected);
    }
    body.setAttribute('aria-labelledby', `pf-org-aba-${active}`);
  }

  function selectTab(key) {
    const url = new URL(window.location.href);
    if (key === 'areas') url.searchParams.set('aba', 'areas');
    else url.searchParams.delete('aba');
    window.history.replaceState(window.history.state, '', url);
    load();
  }

  // Cada carga tem um número; a resposta de uma carga antiga (aba trocada no meio) é descartada.
  let loads = 0;
  async function load() {
    const ticket = ++loads;
    renderTabs();
    toggles.length = 0;
    body.replaceChildren(stateView('loading', 'Carregando o organograma…'));
    if (currentTab() === 'areas') await loadAreas(ticket);
    else await loadManagers(ticket);
  }

  load();
  return [title, status.node, tablist, body];
}
