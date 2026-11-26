// 1.1-C4 parte 3 (47; 6.5 PC1; 6.9 A5) — Procurações de gestor: lista (grid F38, cartões no celular), nova procuração e o
// detalhe com "Encerrar antes". Tudo vira pedido de aprovação (o RH aprova, P3-Q3). Sem regra aqui: quem pede, quem vê, as
// datas e o efeito na Central são do servidor.
import { openInline } from '../components/inline-dialog.js';
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { createGrid, lastListKey } from '../components/grid.js';
import { requestJson } from '../api.js';
import { APP_NAME } from '../routes.js';

const BASE = '/procuracoes';
const API = '/api/procuracoes';
const LABEL = 'procurações';
const can = (user, permission) => (user?.permissions ?? []).includes(permission);
const statusBadge = (tone, text) => el('span', { class: `pf-status pf-status--${tone}` }, [text]);
const TONES = Object.freeze({ vigente: 'aprovada', futura: 'pendente', encerrada: 'nao-decidida', cancelada: 'reprovada' });

function listHref() {
  try {
    return `${BASE}${window.sessionStorage.getItem(lastListKey(LABEL)) ?? ''}`;
  } catch {
    return BASE;
  }
}

const backToList = () => el('a', { href: listHref(), 'data-link': '', class: 'pf-back-link' }, ['‹ Voltar à lista']);

/** Lista: o gestor e o procurador veem as suas; quem tem "ver" (RH, DP, ADMIN), todas. */
export function delegationsPage({ user, takeFlash }) {
  const status = createStatusRegion({ notice: takeFlash() });
  const intro = el('p', { class: 'pf-muted' }, [
    'Durante a procuração, quem decide a etapa do gestor na Central (também os pedidos já abertos) e preenche os formulários ',
    'da emenda é o procurador. O gestor pede para si; quando ele não puder, o RH pede. Vale depois de aprovada pelo RH.',
  ]);
  const actions =
    can(user, 'manager-delegations:create') || can(user, 'manager-delegations:edit')
      ? [el('p', {}, [el('a', { href: `${BASE}/nova`, 'data-link': '', class: 'pf-button pf-button--confirm' }, ['Nova procuração'])])]
      : [];
  const grid = createGrid({
    endpoint: API,
    exportEndpoint: `${API}.csv`,
    label: LABEL,
    singular: 'procuração',
    gender: 'f', // QA (F2): "procurações encontradas"
    emptyText: 'Nenhuma procuração para você.',
    rowAction: (item) =>
      el('a', { href: `${BASE}/${encodeURIComponent(item.id)}`, 'data-link': '', class: 'pf-button pf-button--view pf-button--small' }, [
        'Abrir',
        el('span', { class: 'pf-visually-hidden' }, [` a procuração de ${item.gestor}`]),
      ]),
  });
  return [el('h1', {}, ['Procurações']), intro, status.node, ...actions, grid];
}

/** Nova procuração: gestor (o próprio, ou qualquer um para o RH), procurador (usuário ativo, P3-Q4), início e fim. */
export function delegationNewPage({ navigate }) {
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando…')]);
  requestJson('GET', `${API}/opcoes`).then(({ status: code, body: options }) => {
    if (code !== 200) {
      body.replaceChildren(
        stateView(code === 403 ? 'denied' : 'error', options?.error ?? 'Não foi possível carregar o formulário.', [backToList()]),
      );
      return;
    }

    const region = createStatusRegion();
    const field = (id, label, control, hint = null) =>
      el('div', { class: 'pf-field' }, [
        el('label', { for: id }, [label]),
        ...(hint ? [el('p', { class: 'pf-muted', id: `${id}-dica` }, [hint])] : []),
        control,
        el('p', { id: `${id}-erro`, class: 'pf-field-error', hidden: '' }),
      ]);
    const select = (id, first, items) =>
      el('select', { id, 'aria-describedby': `${id}-erro` }, [
        el('option', { value: '' }, [first]),
        ...items.map((item) => el('option', { value: item.usuario }, [item.login])),
      ]);
    const controls = {
      gestor: select('pf-procuracao-gestor', 'Escolha o gestor', options.gestores),
      procurador: select('pf-procuracao-procurador', 'Escolha o procurador', options.procuradores),
      inicio: el('input', { id: 'pf-procuracao-inicio', type: 'date', min: options.hoje, 'aria-describedby': 'pf-procuracao-inicio-erro' }),
      fim: el('input', { id: 'pf-procuracao-fim', type: 'date', min: options.hoje, 'aria-describedby': 'pf-procuracao-fim-erro' }),
    };
    // o gestor que pede para si já vem escolhido
    if (options.gestores.length === 1) controls.gestor.value = options.gestores[0].usuario;
    // o próprio gestor não aparece como procurador (P3-Q4; o servidor também recusa). QA (F1): a lista é refeita sem ele —
    // "hidden" numa <option> não a esconde na lista nativa do Chrome no Windows
    const refreshDelegates = () => {
      const chosen = controls.procurador.value;
      const available = options.procuradores.filter((item) => item.usuario !== controls.gestor.value);
      controls.procurador.replaceChildren(
        el('option', { value: '' }, ['Escolha o procurador']),
        ...available.map((item) => el('option', { value: item.usuario }, [item.login])),
      );
      controls.procurador.value = available.some((item) => item.usuario === chosen) ? chosen : '';
    };
    controls.gestor.addEventListener('change', refreshDelegates);
    refreshDelegates();
    const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Enviar para aprovação']);
    const form = el('form', { class: 'pf-form', novalidate: '' }, [
      el('p', { class: 'pf-d10', role: 'note' }, [
        'A procuração vale depois de aprovada pelo RH. No período (datas inclusivas), só o procurador decide a etapa do gestor.',
      ]),
      region.node,
      field('pf-procuracao-gestor', 'Gestor', controls.gestor),
      field('pf-procuracao-procurador', 'Procurador', controls.procurador, 'Qualquer usuário ativo, menos o próprio gestor.'),
      field('pf-procuracao-inicio', 'Início', controls.inicio),
      field('pf-procuracao-fim', 'Fim', controls.fim),
      el('div', { class: 'pf-form-actions' }, [
        save,
        el('a', { href: BASE, 'data-link': '', class: 'pf-button pf-button--cancel' }, ['Cancelar']),
      ]),
    ]);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (save.disabled) return;
      region.clear();
      save.disabled = true;
      const values = Object.fromEntries(Object.entries(controls).map(([key, control]) => [key, control.value]));
      const { status: result, body: data } = await requestJson('POST', API, values);
      save.disabled = false;
      if (result === 202) return navigate(BASE, { notice: 'Procuração enviada para aprovação (RH). Ela só vale depois de aprovada.' });
      if (result === 400 && data?.erros?.length) {
        region.fieldErrors({ errors: data.erros, inputs: controls, idOf: (campo) => controls[campo]?.id ?? campo, fallback: data.error });
        return undefined;
      }

      const link =
        result === 409 && data?.aprovacao
          ? [el('a', { href: `/aprovacoes/${encodeURIComponent(data.aprovacao)}`, 'data-link': '' }, ['Ver o pedido pendente'])]
          : [];
      region.error(
        result === 0 ? 'Não foi possível conectar ao servidor. Nada foi enviado.' : (data?.error ?? 'Não foi possível enviar agora.'),
        link,
      );
      return undefined;
    });
    body.replaceChildren(form);
  });
  return [el('h1', {}, ['Nova procuração']), body];
}

/** Detalhe: período, situação, o pedido pendente e "Encerrar antes" (com confirmação). */
export function delegationDetailPage(id, { navigate, takeFlash }) {
  const title = el('h1', {}, ['Procuração']);
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando…')]);
  const self = `${BASE}/${encodeURIComponent(id)}`;

  function endAction(item, region) {
    const future = item.situacao === 'futura';
    const label = future ? 'Cancelar a procuração' : 'Encerrar antes';
    const open = el('button', { type: 'button', class: 'pf-button pf-button--danger' }, [label]);
    const confirm = el('button', { type: 'button', class: 'pf-button pf-button--danger' }, [future ? 'Cancelar a procuração' : 'Encerrar']);
    const cancel = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Voltar']);
    const dialog = el('dialog', { class: 'pf-dialog', 'aria-labelledby': 'pf-procuracao-encerrar-titulo' }, [
      el('h2', { id: 'pf-procuracao-encerrar-titulo' }, [`${label}: ${item.gestor} → ${item.procurador}?`]),
      el('p', {}, [
        future
          ? 'Vai para aprovação do RH. Aprovado, a procuração não começa.'
          : 'Vai para aprovação do RH. Aprovado, o fim passa a ser hoje e o gestor volta a decidir na hora.',
      ]),
      el('div', { class: 'pf-dialog-actions' }, [cancel, confirm]),
    ]);
    open.addEventListener('click', () => {
      openInline(dialog);
      cancel.focus();
    });
    cancel.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => open.focus());
    confirm.addEventListener('click', async () => {
      dialog.close();
      region.clear();
      open.disabled = true;
      const { status: code, body: data } = await requestJson('POST', `${API}/${encodeURIComponent(id)}/encerrar`, { versao: item.versao });
      open.disabled = false;
      if (code === 202) return navigate(self, { notice: 'Pedido enviado para aprovação (RH). A procuração só muda depois de aprovado.' });
      const link =
        code === 409 && data?.aprovacao
          ? [el('a', { href: `/aprovacoes/${encodeURIComponent(data.aprovacao)}`, 'data-link': '' }, ['Ver o pedido pendente'])]
          : [];
      region.error(data?.error ?? 'Não foi possível enviar agora.', link);
      return undefined;
    });
    return el('div', { class: 'pf-detail-actions' }, [open, dialog]);
  }

  async function load() {
    const { status: code, body: item } = await requestJson('GET', `${API}/${encodeURIComponent(id)}`);
    if (code !== 200) {
      body.replaceChildren(
        stateView(
          code === 404 ? 'notFound' : 'error',
          code === 404 ? 'Procuração não encontrada.' : (item?.error ?? 'Não foi possível carregar.'),
          [backToList()],
        ),
      );
      return;
    }

    title.textContent = `Procuração de ${item.gestor}`;
    document.title = `Procuração de ${item.gestor} · ${APP_NAME}`;
    const region = createStatusRegion();
    const pending = item.pendente;
    const day = pending ? new Date(pending.pedidoEm).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '';
    body.replaceChildren(
      ...(pending
        ? [
            el('p', { class: 'pf-note', role: 'note' }, [
              `Aguardando aprovação (pedido de ${day} por ${pending.pedidoPor ?? '—'}). `,
              el('a', { href: `/aprovacoes/${encodeURIComponent(pending.aprovacao)}`, 'data-link': '' }, ['Ver o pedido']),
            ]),
          ]
        : []),
      region.node,
      el('dl', { class: 'pf-details' }, [
        el('dt', {}, ['Gestor']),
        el('dd', {}, [item.gestor]),
        el('dt', {}, ['Procurador']),
        el('dd', {}, [item.procurador]),
        el('dt', {}, ['Período']),
        el('dd', {}, [`${item.inicio} a ${item.fim}${item.encerradaAntes ? ' (encerrada antes)' : ''}`]),
        el('dt', {}, ['Situação']),
        el('dd', {}, [statusBadge(TONES[item.situacao], item.situacaoRotulo)]),
        el('dt', {}, ['Pedida por']),
        el('dd', {}, [item.pedidaPor ?? '—']),
      ]),
      ...(item.aprovacao
        ? [
            el('p', {}, [
              el('a', { href: `/aprovacoes/${encodeURIComponent(item.aprovacao)}`, 'data-link': '' }, ['Ver o pedido aprovado']),
            ]),
          ]
        : []),
      ...(item.podeEncerrar ? [endAction(item, region)] : []),
      backToList(),
    );
  }

  load();
  return [title, status.node, body];
}
