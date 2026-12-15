// b1 — "Aprovações" (D10, D51; v2.4 6.9): "Para eu decidir" e "Minhas solicitações" no grid padrão, e o detalhe do pedido
// com Aprovar/Reprovar. 1.1-C4.1 (9.1; D40: esta fila é a Central provisória): etapas em sequência, Revisar, Reprovar
// voltando a uma etapa, Perguntar/Responder, "visto" e prazo. Sem regra de negócio: quem pode decidir, quem gerou não aprova e o motivo obrigatório são do
// servidor (a tela só não mostra o que ele diz que a pessoa não pode fazer). Desenhada para virar a Central (32) na 1.1.
import { openInline } from '../components/inline-dialog.js';
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { createGrid } from '../components/grid.js';
import { requestJson } from '../api.js';
import { approvalAccessSuffix } from '../access-email-notice.js';

const LISTS = Object.freeze({
  decidir: { path: '/aprovacoes', label: 'Para eu decidir', empty: 'Nenhum pedido esperando a sua decisão.' },
  minhas: { path: '/aprovacoes/minhas', label: 'Minhas solicitações', empty: 'Você ainda não enviou nenhuma alteração para aprovação.' },
  // 1.1-C4.1: pedidos com pergunta para esta pessoa responder
  perguntas: { path: '/aprovacoes/perguntas', label: 'Perguntas para mim', empty: 'Nenhuma pergunta esperando a sua resposta.' },
});
/** 1.1-A9 (P-118, T-08): a aba "Pendências" da Central provisória, só para quem tem "Pendências × ver". */
const PENDING_TAB = Object.freeze({ path: '/aprovacoes/pendencias', label: 'Pendências' });
/** 1.1-C4.2 (45, passo 2): os formulários da emenda desta pessoa (o gestor; o RH no "sem gestor"), com o número a preencher. */
const BRIDGE_TAB = Object.freeze({ path: '/aprovacoes/emenda', label: 'Emenda' });
const fillsBridge = (user) => can(user, 'holiday-bridge-forms:edit') || can(user, 'holiday-bridge:create');
const can = (user, permission) => (user?.permissions ?? []).includes(permission);

/** Abas das listas (links: cada lista tem o próprio endereço). A de pendências mostra o número, lido do servidor. */
function tabs(current, user) {
  const link = (key, { path, label }) =>
    el('a', { href: path, 'data-link': '', class: 'pf-tab', ...(key === current ? { 'aria-current': 'page' } : {}) }, [label]);
  const links = Object.entries(LISTS).map(([key, list]) => link(key, list));
  // QA da C4.1: a aba "Perguntas para mim" mostra o número, como "Pendências (n)"
  const questionsTab = links[Object.keys(LISTS).indexOf('perguntas')];
  requestJson('GET', '/api/aprovacoes/perguntas?tamanho=5').then(({ status, body }) => {
    if (status === 200) questionsTab.textContent = `${LISTS.perguntas.label} (${body.total})`;
  });
  if (can(user, 'pending-items:view')) {
    const pending = link('pendencias', PENDING_TAB);
    links.push(pending);
    requestJson('GET', '/api/pendencias?tamanho=5').then(({ status, body }) => {
      if (status === 200) pending.textContent = `${PENDING_TAB.label} (${body.total})`;
    });
  }

  // a aba aparece para quem preenche formulários (GESTOR, RH) ou para quem o servidor diz ter algum (o gestor registrado de
  // outro grupo — revisão da C4.2); o número vem do servidor
  const bridge = link('emenda', BRIDGE_TAB);
  if (fillsBridge(user) || current === 'emenda') links.push(bridge);
  const nav = el('nav', { class: 'pf-tabs', 'aria-label': 'Listas de aprovação' }, links);
  requestJson('GET', '/api/emenda/formularios').then(({ status, body }) => {
    if (status !== 200) return;
    bridge.textContent = `${BRIDGE_TAB.label} (${body.paraPreencher})`;
    if (!bridge.isConnected && body.itens.length > 0) nav.append(bridge);
  });
  return nav;
}

/** @param {'decidir'|'minhas'} list */
export function approvalsPage(list, { user } = {}) {
  const config = LISTS[list];
  return [
    el('h1', {}, ['Aprovações']),
    el('p', { class: 'pf-muted' }, [
      'Toda alteração de dado passa por aprovação antes de valer (D10). Quem gerou o pedido não pode aprová-lo (D51).',
    ]),
    tabs(list, user),
    createGrid({
      endpoint: `/api/aprovacoes/${list}`,
      exportEndpoint: `/api/aprovacoes/${list}/exportar.csv`,
      label: { decidir: 'pedidos para decidir', minhas: 'minhas solicitações', perguntas: 'perguntas para mim' }[list],
      singular: 'pedido',
      emptyText: config.empty,
      rowAction: (item) =>
        el(
          'a',
          { href: `/aprovacoes/${encodeURIComponent(item.id)}`, 'data-link': '', class: 'pf-button pf-button--view pf-button--small' },
          ['Abrir', el('span', { class: 'pf-visually-hidden' }, [` ${item.oque}`])],
        ),
    }),
  ];
}

/** 1.1-C4.2 (45, passo 2): aba "Emenda" — os formulários desta pessoa; abre o formulário para preencher. */
export function bridgeFormsPage({ user, takeFlash } = {}) {
  const title = el('h1', {}, ['Aprovações']);
  const status = createStatusRegion({ notice: takeFlash?.() ?? null });
  const body = el('div', {}, [stateView('loading', 'Carregando os formulários…')]);
  const tones = { 'a-preencher': 'pendente', 'em-aprovacao': 'visto', devolvido: 'devolvida', aprovado: 'aprovada' };
  requestJson('GET', '/api/emenda/formularios').then(({ status: code, body: data }) => {
    if (code !== 200) {
      body.replaceChildren(stateView('error', data?.error ?? 'Não foi possível carregar os formulários.'));
      return;
    }

    body.replaceChildren(
      data.itens.length === 0
        ? stateView('empty', 'Nenhum formulário da emenda para você.')
        : el(
            'ul',
            { class: 'pf-bridge-forms' },
            data.itens.map((item) =>
              el('li', { class: 'pf-card' }, [
                el('p', {}, [el('strong', {}, [`${item.feriado}`]), ` — emendar ${item.dataEmenda}`]),
                el('p', {}, [
                  statusBadge(tones[item.situacao], item.situacaoRotulo),
                  ...(item.etapa ? [` (${item.etapa})`] : []),
                  ...(item.prazoVencido ? [' ', statusBadge('vencido', 'Prazo vencido')] : []),
                ]),
                el('p', { class: 'pf-muted' }, [
                  `${item.gestor} · ${item.pessoas} ${item.pessoas === 1 ? 'pessoa' : 'pessoas'} · prazo ${item.prazo}`,
                ]),
                // 1.1-C4 parte 3: no período da procuração, quem preenche é o procurador
                ...(item.procuracao
                  ? [el('p', { class: 'pf-note' }, [`Procuração para ${item.procuracao.procurador} até ${item.procuracao.ate}.`])]
                  : []),
                el(
                  'a',
                  {
                    href: `/emenda/formularios/${encodeURIComponent(item.id)}`,
                    'data-link': '',
                    class: 'pf-button pf-button--view pf-button--small',
                  },
                  [
                    item.possoPreencher !== false && (item.situacao === 'a-preencher' || item.situacao === 'devolvido')
                      ? 'Preencher'
                      : 'Abrir',
                    el('span', { class: 'pf-visually-hidden' }, [` o formulário de ${item.feriado}`]),
                  ],
                ),
              ]),
            ),
          ),
    );
  });
  return [title, status.node, tabs('emenda', user), body];
}

/**
 * 1.1-A9 (P-118, T-08): pendências da Central provisória — colaboradores num centro de custo inativado no Vértice ou sem
 * centro de custo. Calculadas pelo servidor; somem quando o colaborador é corrigido (pela fila). A ação abre o colaborador.
 */
export function pendingItemsPage({ user } = {}) {
  const title = el('h1', {}, ['Aprovações']);
  if (!can(user, 'pending-items:view')) {
    return [title, stateView('denied', 'Você não tem permissão para ver as pendências.')];
  }

  return [
    title,
    el('p', { class: 'pf-muted' }, [
      'Pendências: o que precisa ser corrigido no cadastro. Some sozinha quando o colaborador é corrigido (a correção passa pela aprovação, como toda alteração).',
    ]),
    tabs('pendencias', user),
    createGrid({
      endpoint: '/api/pendencias',
      exportEndpoint: '/api/pendencias/exportar.csv',
      label: 'pendências',
      singular: 'pendência',
      gender: 'f',
      emptyText: 'Nenhuma pendência.',
      rowAction: (item) =>
        el(
          'a',
          {
            href: `/colaboradores/${encodeURIComponent(item.colaboradorId)}`,
            'data-link': '',
            class: 'pf-button pf-button--view pf-button--small',
          },
          ['Abrir o colaborador', el('span', { class: 'pf-visually-hidden' }, [` ${item.colaborador}`])],
        ),
    }),
  ];
}

/** Lista "campo: de → para" (no cadastro, só os valores iniciais). */
function changesList(changes) {
  if (changes.length === 0) return el('p', { class: 'pf-muted' }, ['Sem mudança nos campos da tela.']);
  const isCreation = changes.every((change) => change.antes === null);
  const list = el('dl', { class: 'pf-history-changes' });
  for (const change of changes) {
    list.append(
      el('dt', {}, [change.campo]),
      isCreation
        ? el('dd', {}, [change.depois])
        : el('dd', { class: 'pf-history-change' }, [
            el('span', { class: 'pf-history-from' }, [el('span', { class: 'pf-history-label' }, ['de ']), change.antes]),
            el('span', { class: 'pf-history-arrow', 'aria-hidden': 'true' }, [' → ']),
            el('span', { class: 'pf-history-to' }, [el('span', { class: 'pf-history-label' }, ['para ']), change.depois]),
          ]),
    );
  }

  return el('div', {}, [...(isCreation ? [el('p', { class: 'pf-history-note' }, ['Valores iniciais:'])] : []), list]);
}

/** 1.1-C4.1: situação com marcador colorido e o texto (a cor nunca sozinha). */
const statusBadge = (tone, text) => el('span', { class: `pf-status pf-status--${tone}` }, [text]);

/**
 * Diálogo com um texto obrigatório (motivo, pergunta ou resposta; o servidor confere). Esc cancela e o foco volta ao botão.
 * @returns {{ dialog: HTMLDialogElement, open: () => void }}
 */
function textDialog({ id, title, text, label, maxlength, confirm, confirmClass, extra = [], opener, onConfirm }) {
  const input = el('textarea', { id, rows: '3', maxlength: String(maxlength), 'aria-describedby': `${id}-erro` });
  const error = el('p', { id: `${id}-erro`, class: 'pf-field-error', hidden: '' });
  const yes = el('button', { type: 'button', class: `pf-button ${confirmClass}` }, [confirm]);
  const no = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Cancelar']);
  const message = el('div', { class: 'pf-dialog-message' });
  const dialog = el('dialog', { class: 'pf-dialog', 'aria-labelledby': `${id}-titulo` }, [
    el('h2', { id: `${id}-titulo` }, [title]),
    el('p', {}, [text]),
    ...extra,
    el('div', { class: 'pf-field' }, [el('label', { for: id }, [label]), input, error]),
    message,
    el('div', { class: 'pf-dialog-actions' }, [no, yes]),
  ]);
  const clearError = () => {
    error.hidden = true;
    input.removeAttribute('aria-invalid');
  };
  no.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => opener.focus());
  input.addEventListener('input', clearError);
  yes.addEventListener('click', async () => {
    message.replaceChildren();
    yes.disabled = true;
    const outcome = await onConfirm(input.value);
    yes.disabled = false;
    if (outcome.ok) return;
    if (outcome.code === 400 && (!outcome.field || outcome.field === 'motivo' || outcome.field === 'texto')) {
      error.textContent = outcome.error;
      error.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    } else {
      message.replaceChildren(stateView('error', outcome.error));
    }
  });
  return {
    dialog,
    open() {
      message.replaceChildren();
      clearError();
      openInline(dialog);
      // o primeiro campo: a escolha (para quem / o que fazer), se houver; senão o texto
      (dialog.querySelector('select, input:checked') ?? input).focus();
    },
  };
}

/** @param {string} id @param {{ navigate: Function, takeFlash: () => string|null }} context */
export function approvalDetailPage(id, { navigate, takeFlash }) {
  const title = el('h1', {}, ['Pedido de aprovação']);
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando o pedido…')]);
  const back = () => el('a', { href: '/aprovacoes', 'data-link': '', class: 'pf-back-link' }, ['‹ Voltar às aprovações']);
  const reload = (notice) => navigate(`/aprovacoes/${encodeURIComponent(id)}`, { notice });

  async function load() {
    const { status: code, body: data } = await requestJson('GET', `/api/aprovacoes/${encodeURIComponent(id)}`);
    if (code !== 200) {
      const message =
        code === 404
          ? 'Pedido não encontrado. Só quem gerou o pedido e quem pode decidi-lo o veem.'
          : (data?.error ?? 'Não foi possível carregar o pedido. Verifique a conexão e tente novamente.');
      body.replaceChildren(stateView(code === 404 ? 'notFound' : 'error', message, [back()]));
      return;
    }

    title.textContent = data.oQue;
    const summary = el('dl', { class: 'pf-details' });
    // 1.1-C4.1: o motivo é da reprovação ou da devolução para revisão (o da volta de etapa fica em "Decisões")
    const reasonLabel = data.situacao === 'devolvida' ? 'Motivo da devolução' : 'Motivo da reprovação';
    for (const [label, value] of [
      ['Operação', data.operacao],
      ['Situação', statusBadge(data.situacao, data.situacaoRotulo)],
      ['Pedido por', data.pedidoPor ?? '—'],
      ['Pedido em', data.pedidoEm],
      ...(data.prazo
        ? [
            [
              'Prazo da etapa atual',
              el('span', {}, [
                `até ${data.prazo.ate} (${data.prazo.dias} ${data.prazo.dias === 1 ? 'dia útil' : 'dias úteis'})`,
                ...(data.prazo.vencido ? [' ', statusBadge('vencido', 'Prazo vencido')] : []),
              ]),
            ],
          ]
        : []),
      ...(data.decididoEm ? [['Decidido em', data.decididoEm]] : []),
      ...(data.motivo ? [[reasonLabel, data.motivo]] : []),
    ]) {
      summary.append(el('dt', {}, [label]), el('dd', {}, [value]));
    }

    // 1.1-C4.1: etapas em sequência, com a situação (cor + texto) e o "visto" de quem decide a etapa atual
    const steps = el(
      'ol',
      { class: 'pf-approval-steps' },
      data.etapas.map((step) =>
        el('li', {}, [
          el('strong', {}, [step.aprovador]),
          ': ',
          statusBadge(step.situacao, step.decisao),
          ...(step.por ? [` por ${step.por}`] : []),
          ...(step.quando ? [` em ${step.quando}`] : []),
          ...(step.vistaPor ? [` por ${step.vistaPor}`] : []),
          ...(step.vistaEm ? [` em ${step.vistaEm}`] : []),
        ]),
      ),
    );

    const children = [
      el('div', { class: 'pf-detail-actions' }, [back()]),
      summary,
      el('h2', {}, ['O que muda']),
      changesList(data.mudancas),
      el('h2', {}, ['Quem aprova']),
      steps,
    ];
    if (data.eventos.length > 0) {
      children.push(
        el('h2', {}, ['Decisões']),
        el(
          'ul',
          { class: 'pf-approval-events' },
          data.eventos.map((event) =>
            el('li', {}, [
              event.oQue,
              ...(event.por ? [` — ${event.por}`] : []),
              ` em ${event.quando}`,
              ...(event.motivo ? [`. Motivo: ${event.motivo}`] : []),
            ]),
          ),
        ),
      );
    }

    if (data.perguntas.length > 0 || data.podePerguntar) children.push(questions(data));
    // P-132: a etapa pede uma permissão que esta pessoa não tem (ex.: mudança de salário).
    if (data.aguarda) children.push(el('p', { class: 'pf-d10', role: 'note' }, [data.aguarda]));
    // 1.1-C4 parte 3: procuração (a etapa com salário vai ao RH; o gestor vê que quem decide é o procurador)
    for (const notice of data.avisos ?? []) children.push(el('p', { class: 'pf-note', role: 'note' }, [notice]));
    if (data.souSolicitante && data.situacao === 'pendente') {
      children.push(el('p', { class: 'pf-d10', role: 'note' }, ['Você gerou este pedido: outra pessoa precisa decidi-lo (D51).']));
    }

    const target = {
      collaborators: ['/colaboradores', 'Abrir o colaborador'],
      'access-profiles': ['/grupos', 'Abrir o grupo'],
      users: ['/usuarios', 'Abrir o usuário'],
      lgpd: ['/lgpd', 'Abrir o registro LGPD'],
      companies: ['/empresas', 'Abrir as empresas do grupo'],
      'manager-delegations': ['/procuracoes', 'Abrir a procuração'],
    }[data.modulo];
    if (target && data.registro && data.situacao === 'aprovada') {
      const href = data.modulo === 'companies' || data.modulo === 'lgpd' ? target[0] : `${target[0]}/${encodeURIComponent(data.registro)}`;
      children.push(el('p', {}, [el('a', { href, 'data-link': '' }, [target[1]])]));
    }

    // b4: a carga é conferida ANTES da aprovação (6.8 C5, C6): o caminho para a conferência aparece sempre.
    if (data.modulo === 'imports' && data.registro) {
      children.push(
        el('p', {}, [
          el('a', { href: `/importacoes/${encodeURIComponent(data.registro)}/conferencia`, 'data-link': '', class: 'pf-button' }, [
            'Abrir a conferência da carga',
          ]),
        ]),
      );
    }

    if (data.podeDecidir) children.push(decisionActions(data));
    body.replaceChildren(...children);
  }

  /** POST no pedido; 200 recarrega com o aviso, senão devolve o erro para o diálogo. */
  async function post(path, payload, notice) {
    status.clear();
    const { status: code, body: result } = await requestJson('POST', `/api/aprovacoes/${encodeURIComponent(id)}${path}`, payload);
    if (code === 200) {
      reload(notice(result));
      return { ok: true };
    }

    return { ok: false, code, field: result?.campo ?? null, error: result?.error ?? 'Não foi possível registrar agora. Tente novamente.' };
  }

  /** 1.1-C4.1 (9.1 "questionar"; Q-C4-3: só texto): perguntas e respostas; perguntar sem tirar o pedido da fila. */
  function questions(data) {
    const section = el('section', { class: 'pf-block', 'aria-labelledby': 'pf-perguntas-titulo' }, [
      el('h2', { id: 'pf-perguntas-titulo' }, ['Perguntas']),
    ]);
    if (data.perguntas.length === 0) section.append(el('p', { class: 'pf-muted' }, ['Nenhuma pergunta feita neste pedido.']));
    const list = el('ul', { class: 'pf-approval-questions' });
    for (const question of data.perguntas) {
      const item = el('li', {}, [
        el('p', {}, [el('strong', {}, [`${question.de ?? '—'} perguntou a ${question.para ?? '—'}`]), ` em ${question.quando}:`]),
        el('p', { class: 'pf-approval-text' }, [question.pergunta]),
        question.resposta === null
          ? el('p', { class: 'pf-muted' }, ['Sem resposta ainda.'])
          : el('p', { class: 'pf-approval-text' }, [el('strong', {}, [`Resposta em ${question.respondidaEm}: `]), question.resposta]),
      ]);
      if (question.possoResponder) {
        const button = el('button', { type: 'button', class: 'pf-button pf-button--confirm' }, ['Responder']);
        const answer = textDialog({
          id: `pf-resposta-${question.id}`,
          title: 'Responder a pergunta',
          text: question.pergunta,
          label: 'Sua resposta',
          maxlength: 1000,
          confirm: 'Enviar a resposta',
          confirmClass: 'pf-button--confirm',
          opener: button,
          onConfirm: (texto) =>
            post(`/perguntas/${encodeURIComponent(question.id)}/resposta`, { texto, versao: data.versao }, () => 'Resposta enviada.'),
        });
        button.addEventListener('click', answer.open);
        item.append(el('div', { class: 'pf-detail-actions' }, [button, answer.dialog]));
      }

      list.append(item);
    }

    if (data.perguntas.length > 0) section.append(list);
    if (data.podePerguntar) {
      const button = el('button', { type: 'button', class: 'pf-button' }, ['Perguntar']);
      const selectId = 'pf-pergunta-para';
      const select = el('select', { id: selectId, 'aria-describedby': `${selectId}-erro` }, [
        el('option', { value: '' }, ['Escolha a pessoa']),
        ...data.paraQuemPerguntar.map((user) => el('option', { value: user.usuario }, [user.login])),
      ]);
      const selectError = el('p', { id: `${selectId}-erro`, class: 'pf-field-error', hidden: '' });
      select.addEventListener('change', () => {
        selectError.hidden = true;
        select.removeAttribute('aria-invalid');
      });
      const ask = textDialog({
        id: 'pf-pergunta-texto',
        title: 'Perguntar sobre este pedido',
        text: 'O pedido continua na fila. A pessoa escolhida passa a ver o pedido e responde aqui.',
        label: 'Pergunta',
        maxlength: 1000,
        confirm: 'Enviar a pergunta',
        confirmClass: 'pf-button--confirm',
        extra: [el('div', { class: 'pf-field' }, [el('label', { for: selectId }, ['Para quem']), select, selectError])],
        opener: button,
        onConfirm: async (texto) => {
          const outcome = await post('/perguntas', { para: select.value, texto, versao: data.versao }, () => 'Pergunta enviada.');
          if (!outcome.ok && outcome.field === 'para') {
            selectError.textContent = outcome.error;
            selectError.hidden = false;
            select.setAttribute('aria-invalid', 'true');
            select.focus();
            return { ok: true }; // erro já mostrado no campo
          }

          return outcome;
        },
      });
      button.addEventListener('click', ask.open);
      section.append(el('div', { class: 'pf-detail-actions' }, [button, ask.dialog]));
    }

    return section;
  }

  /**
   * Aprovar (confirmação), Reprovar (motivo; encerra ou volta a uma etapa anterior já aprovada) e Revisar (devolve ao
   * solicitante, com motivo). Esc cancela e o foco volta ao botão. As regras são do servidor.
   */
  function decisionActions(data) {
    const approve = el('button', { type: 'button', class: 'pf-button pf-button--confirm' }, ['Aprovar']);
    const reject = el('button', { type: 'button', class: 'pf-button pf-button--danger' }, ['Reprovar']);
    const giveBack = el('button', { type: 'button', class: 'pf-button' }, ['Revisar']);
    const decided = (result) => {
      const notice =
        result.situacao === 'aprovada'
          ? 'Pedido aprovado. A alteração foi aplicada e registrada na auditoria.'
          : result.situacao === 'reprovada'
            ? 'Pedido reprovado. Nada foi alterado.'
            : result.situacao === 'devolvida'
              ? 'Pedido devolvido para revisão. Nada foi alterado; quem gerou pode corrigir e enviar de novo.'
              : result.etapaAtual !== null && result.etapaAtual < data.etapaAtual
                ? `Pedido reprovado e devolvido para a etapa: ${result.etapas[result.etapaAtual].aprovador}.`
                : 'Sua aprovação foi registrada. O pedido segue para a próxima etapa.';
      // QA da A7: aprovada a criação de um usuário, diz se o e-mail de acesso já saiu (só "enviado" com a entrega confirmada)
      return `${notice}${approvalAccessSuffix(result.emailAcesso)}`;
    };
    const send = (payload) => post('/decisao', { ...payload, versao: data.versao }, decided);

    // Aprovar: diálogo de confirmação.
    const confirmMessage = el('div', { class: 'pf-dialog-message' });
    const confirmYes = el('button', { type: 'button', class: 'pf-button pf-button--confirm' }, ['Aprovar']);
    const confirmNo = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Cancelar']);
    const confirmDialog = el('dialog', { class: 'pf-dialog', 'aria-labelledby': 'pf-aprovar-titulo' }, [
      el('h2', { id: 'pf-aprovar-titulo' }, ['Aprovar este pedido?']),
      el('p', {}, ['Se esta for a última aprovação, a alteração é aplicada agora e fica registrada na auditoria com o seu nome.']),
      confirmMessage,
      el('div', { class: 'pf-dialog-actions' }, [confirmNo, confirmYes]),
    ]);
    approve.addEventListener('click', () => {
      confirmMessage.replaceChildren();
      openInline(confirmDialog);
      confirmNo.focus();
    });
    confirmNo.addEventListener('click', () => confirmDialog.close());
    confirmDialog.addEventListener('close', () => approve.focus());
    confirmYes.addEventListener('click', async () => {
      confirmYes.disabled = true;
      const outcome = await send({ decisao: 'aprovar' });
      confirmYes.disabled = false;
      if (!outcome.ok) confirmMessage.replaceChildren(stateView('error', outcome.error));
    });

    // Reprovar: encerrar ou voltar para uma etapa anterior já aprovada (as aprovações dali em diante são desfeitas).
    const backName = 'pf-reprovar-destino';
    const earlier = data.voltarParaOpcoes; // o servidor diz para quais etapas dá para voltar
    const radio = (value, label, checked) => {
      const input = el('input', { type: 'radio', name: backName, id: `${backName}-${value}`, value, ...(checked ? { checked: '' } : {}) });
      return el('div', { class: 'pf-picker-option' }, [input, el('label', { for: input.id }, [label])]);
    };
    const destination =
      earlier.length > 0
        ? [
            el('fieldset', { class: 'pf-picker-results' }, [
              el('legend', {}, ['O que fazer com o pedido']),
              radio('encerrar', 'Encerrar (nada é alterado)', true),
              ...earlier.map(({ indice, aprovador }) =>
                radio(String(indice), `Voltar para: ${aprovador} (as aprovações dali em diante são desfeitas)`),
              ),
            ]),
          ]
        : [];
    const rejection = textDialog({
      id: 'pf-reprovar-motivo',
      title: 'Reprovar este pedido?',
      text: 'Quem gerou o pedido (e quem decide a etapa, se voltar) vê o motivo.',
      label: 'Motivo da reprovação',
      maxlength: 500,
      confirm: 'Reprovar',
      confirmClass: 'pf-button--danger',
      extra: destination,
      opener: reject,
      onConfirm: (motivo) => {
        const chosen = destination[0]?.querySelector(`input[name="${backName}"]:checked`)?.value ?? 'encerrar';
        return send({ decisao: 'reprovar', motivo, ...(chosen === 'encerrar' ? {} : { voltarPara: Number(chosen) }) });
      },
    });
    reject.addEventListener('click', rejection.open);

    // Revisar: devolve ao solicitante (encerra; o registro fica livre para corrigir e enviar de novo).
    const review = textDialog({
      id: 'pf-revisar-motivo',
      title: 'Devolver para revisão?',
      text: 'O pedido volta para quem gerou, com o motivo. Nada é alterado; a pessoa corrige e envia de novo (um pedido novo).',
      label: 'O que precisa ser revisto',
      maxlength: 500,
      confirm: 'Devolver para revisão',
      confirmClass: 'pf-button--confirm',
      opener: giveBack,
      onConfirm: (motivo) => send({ decisao: 'revisar', motivo }),
    });
    giveBack.addEventListener('click', review.open);

    return el('div', { class: 'pf-detail-actions pf-approval-actions' }, [
      approve,
      reject,
      giveBack,
      confirmDialog,
      rejection.dialog,
      review.dialog,
    ]);
  }

  load();
  return [title, status.node, body];
}
