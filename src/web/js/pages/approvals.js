// b1 — "Aprovações" (D10, D51; v2.4 6.9): "Para eu decidir" e "Minhas solicitações" no grid padrão, e o detalhe do pedido
// com Aprovar/Reprovar. Sem regra de negócio: quem pode decidir, quem gerou não aprova e o motivo obrigatório são do
// servidor (a tela só não mostra o que ele diz que a pessoa não pode fazer). Desenhada para virar a Central (32) na 1.1.
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { createGrid } from '../components/grid.js';
import { requestJson } from '../api.js';

const LISTS = Object.freeze({
  decidir: { path: '/aprovacoes', label: 'Para eu decidir', empty: 'Nenhum pedido esperando a sua decisão.' },
  minhas: { path: '/aprovacoes/minhas', label: 'Minhas solicitações', empty: 'Você ainda não enviou nenhuma alteração para aprovação.' },
});
/** 1.1-A9 (P-118, T-08): a aba "Pendências" da Central provisória, só para quem tem "Pendências × ver". */
const PENDING_TAB = Object.freeze({ path: '/aprovacoes/pendencias', label: 'Pendências' });
const can = (user, permission) => (user?.permissions ?? []).includes(permission);

/** Abas das listas (links: cada lista tem o próprio endereço). A de pendências mostra o número, lido do servidor. */
function tabs(current, user) {
  const link = (key, { path, label }) =>
    el('a', { href: path, 'data-link': '', class: 'pf-tab', ...(key === current ? { 'aria-current': 'page' } : {}) }, [label]);
  const links = Object.entries(LISTS).map(([key, list]) => link(key, list));
  if (can(user, 'pending-items:view')) {
    const pending = link('pendencias', PENDING_TAB);
    links.push(pending);
    requestJson('GET', '/api/pendencias?tamanho=5').then(({ status, body }) => {
      if (status === 200) pending.textContent = `${PENDING_TAB.label} (${body.total})`;
    });
  }

  return el('nav', { class: 'pf-tabs', 'aria-label': 'Listas de aprovação' }, links);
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
      label: list === 'decidir' ? 'pedidos para decidir' : 'minhas solicitações',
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
    for (const [label, value] of [
      ['Operação', data.operacao],
      ['Situação', data.situacaoRotulo],
      ['Pedido por', data.pedidoPor ?? '—'],
      ['Pedido em', data.pedidoEm],
      ...(data.decididoEm ? [['Decidido em', data.decididoEm]] : []),
      ...(data.motivo ? [['Motivo da reprovação', data.motivo]] : []),
    ]) {
      summary.append(el('dt', {}, [label]), el('dd', {}, [value]));
    }

    const steps = el(
      'ul',
      { class: 'pf-approval-steps' },
      data.etapas.map((step) =>
        el('li', {}, [
          el('strong', {}, [step.aprovador]),
          ': ',
          step.decisao,
          ...(step.por ? [` por ${step.por}`] : []),
          ...(step.quando ? [` em ${step.quando}`] : []),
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
    // P-132: a etapa pede uma permissão que esta pessoa não tem (ex.: mudança de salário).
    if (data.aguarda) children.push(el('p', { class: 'pf-d10', role: 'note' }, [data.aguarda]));
    if (data.souSolicitante && data.situacao === 'pendente') {
      children.push(el('p', { class: 'pf-d10', role: 'note' }, ['Você gerou este pedido: outra pessoa precisa decidi-lo (D51).']));
    }

    const target = {
      collaborators: ['/colaboradores', 'Abrir o colaborador'],
      'access-profiles': ['/grupos', 'Abrir o grupo'],
      users: ['/usuarios', 'Abrir o usuário'],
      lgpd: ['/lgpd', 'Abrir o registro LGPD'],
      companies: ['/empresas', 'Abrir as empresas do grupo'],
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

  /** Aprovar (confirmação) e Reprovar (motivo obrigatório). Esc cancela e o foco volta ao botão. */
  function decisionActions(data) {
    const approve = el('button', { type: 'button', class: 'pf-button pf-button--confirm' }, ['Aprovar']);
    const reject = el('button', { type: 'button', class: 'pf-button pf-button--danger' }, ['Reprovar']);

    async function send(decisao, motivo, button) {
      status.clear();
      button.disabled = true;
      const { status: code, body: result } = await requestJson('POST', `/api/aprovacoes/${encodeURIComponent(id)}/decisao`, {
        decisao,
        ...(motivo === undefined ? {} : { motivo }),
        versao: data.versao,
      });
      button.disabled = false;
      if (code === 200) {
        const notice =
          result.situacao === 'aprovada'
            ? 'Pedido aprovado. A alteração foi aplicada e registrada na auditoria.'
            : result.situacao === 'reprovada'
              ? 'Pedido reprovado. Nada foi alterado.'
              : 'Sua aprovação foi registrada. O pedido ainda espera outra aprovação.';
        // QA da A7: aprovada a criação de um usuário, diz se o e-mail de acesso já saiu (só "enviado" com a entrega confirmada)
        const access = {
          enviado: ' E-mail de acesso enviado.',
          fila: ' E-mail de acesso na fila de envio. Acompanhe em Usuários › E-mails de acesso.',
          'caixa-de-saida': ' E-mail de acesso gravado na caixa de saída de teste (Ferramentas de teste).',
        }[result.emailAcesso];
        reload(access ? `${notice}${access}` : notice);
        return { ok: true };
      }

      return { ok: false, code, error: result?.error ?? 'Não foi possível registrar a decisão. Tente novamente.' };
    }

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
      confirmDialog.showModal();
      confirmNo.focus();
    });
    confirmNo.addEventListener('click', () => confirmDialog.close());
    confirmDialog.addEventListener('close', () => approve.focus());
    confirmYes.addEventListener('click', async () => {
      const outcome = await send('aprovar', undefined, confirmYes);
      if (!outcome.ok) confirmMessage.replaceChildren(stateView('error', outcome.error));
    });

    // Reprovar: motivo obrigatório (o servidor confere).
    const reasonId = 'pf-reprovar-motivo';
    const reason = el('textarea', { id: reasonId, name: 'motivo', rows: '3', maxlength: '500', 'aria-describedby': `${reasonId}-erro` });
    const reasonError = el('p', { id: `${reasonId}-erro`, class: 'pf-field-error', hidden: '' });
    const rejectYes = el('button', { type: 'button', class: 'pf-button pf-button--danger' }, ['Reprovar']);
    const rejectNo = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Cancelar']);
    const rejectMessage = el('div', { class: 'pf-dialog-message' });
    const rejectDialog = el('dialog', { class: 'pf-dialog', 'aria-labelledby': 'pf-reprovar-titulo' }, [
      el('h2', { id: 'pf-reprovar-titulo' }, ['Reprovar este pedido?']),
      el('p', {}, ['Nada será alterado. Quem gerou o pedido vê o motivo.']),
      el('div', { class: 'pf-field' }, [el('label', { for: reasonId }, ['Motivo da reprovação']), reason, reasonError]),
      rejectMessage,
      el('div', { class: 'pf-dialog-actions' }, [rejectNo, rejectYes]),
    ]);
    reject.addEventListener('click', () => {
      rejectMessage.replaceChildren();
      reasonError.hidden = true;
      reason.removeAttribute('aria-invalid');
      rejectDialog.showModal();
      reason.focus();
    });
    rejectNo.addEventListener('click', () => rejectDialog.close());
    rejectDialog.addEventListener('close', () => reject.focus());
    reason.addEventListener('input', () => {
      reasonError.hidden = true;
      reason.removeAttribute('aria-invalid');
    });
    rejectYes.addEventListener('click', async () => {
      rejectMessage.replaceChildren();
      const outcome = await send('reprovar', reason.value, rejectYes);
      if (outcome.ok) return;
      if (outcome.code === 400) {
        reasonError.textContent = outcome.error;
        reasonError.hidden = false;
        reason.setAttribute('aria-invalid', 'true');
        reason.focus();
      } else {
        rejectMessage.replaceChildren(stateView('error', outcome.error));
      }
    });

    return el('div', { class: 'pf-detail-actions pf-approval-actions' }, [approve, reject, confirmDialog, rejectDialog]);
  }

  load();
  return [title, status.node, body];
}
