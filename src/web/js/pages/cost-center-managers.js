// Gestor por centro de custo (42; 1.1-C): quem aprova o que é da gestão (A2). A lista mostra todos os centros de custo ativos
// da cópia (entrega A), com o gestor ou "sem gestor", e os registros antigos fora da cópia ("revise"). Cada linha abre a tela
// do centro de custo: definir ou trocar o gestor, retirar (com confirmação) e o histórico. Tudo vira pedido de aprovação
// (outra pessoa do RH aprova, P-94). Sem regra aqui: o servidor decide quem vê, quem pede e o que é aceito.
import { openInline } from '../components/inline-dialog.js';
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { createGrid, lastListKey } from '../components/grid.js';
import { historySection } from '../components/history.js';
import { requestJson } from '../api.js';
import { APP_NAME } from '../routes.js';

const BASE = '/gestores-centro-custo';
const API = '/api/gestores-centro-custo';
const LABEL = 'centros de custo';
const SENT = 'Enviado para aprovação (outra pessoa do RH aprova). O gestor só muda depois de aprovado.';
const can = (user, permission) => (user?.permissions ?? []).includes(permission);

function listHref() {
  try {
    return `${BASE}${window.sessionStorage.getItem(lastListKey(LABEL)) ?? ''}`;
  } catch {
    return BASE;
  }
}

const backToList = () => el('a', { href: listHref(), 'data-link': '', class: 'pf-back-link' }, ['‹ Voltar à lista']);

/** @param {{ user: object, takeFlash: () => string|null }} context */
export function costCenterManagersPage({ user, takeFlash }) {
  const title = el('h1', {}, ['Gestores de centro de custo']);
  if (!can(user, 'cost-center-managers:view')) {
    return [title, stateView('denied', 'Você não tem permissão para ver os gestores de centro de custo.')];
  }

  const status = createStatusRegion({ notice: takeFlash() });
  const intro = el('p', { class: 'pf-muted' }, [
    'O gestor do centro de custo aprova cargo, centro de custo e desligamento dos colaboradores desse centro de custo (o ',
    'desligamento também passa pelo RH). Sem gestor, cargo e centro de custo vão ao DP, e o desligamento, só ao RH. A lista mostra todos os centros de custo ativos da cópia dos centros de custo. Abra a linha para definir, ',
    'trocar ou retirar o gestor e ver o histórico.',
  ]);
  const grid = createGrid({
    endpoint: API,
    exportEndpoint: `${API}/exportar.csv`,
    label: LABEL,
    singular: 'centro de custo',
    emptyText: 'A cópia dos centros de custo está vazia: sincronize em "Centros de custo".',
    rowAction: (item) =>
      el('a', { href: `${BASE}/${encodeURIComponent(item.id)}`, 'data-link': '', class: 'pf-button pf-button--view pf-button--small' }, [
        'Abrir',
        el('span', { class: 'pf-visually-hidden' }, [` o centro de custo ${item.centrocusto}`]),
      ]),
  });
  return [title, intro, status.node, grid];
}

/** Tela de um centro de custo: gestor atual, definir/trocar, retirar e histórico. */
export function costCenterManagerDetailPage(rawKey, { navigate, takeFlash }) {
  // O trecho da URL vem codificado (registro antigo do b1 pode ter espaço); inválido cai no "não encontrado" do servidor.
  let key = rawKey;
  try {
    key = decodeURIComponent(rawKey);
  } catch {
    key = rawKey;
  }

  const title = el('h1', {}, ['Gestor do centro de custo']);
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando…')]);
  const self = `${BASE}/${encodeURIComponent(key)}`;

  /** Envia e trata a resposta (202 = pedido criado; 409 com pedido pendente mostra o link). */
  async function send(region, button, method, path, payload) {
    region.clear();
    button.disabled = true;
    const { status: code, body: data } = await requestJson(method, path, payload);
    button.disabled = false;
    if (code === 202) return navigate(self, { notice: SENT });
    if (code === 200) return navigate(self, { notice: 'Nenhuma alteração para enviar.' });
    const link =
      code === 409 && data?.aprovacao
        ? [el('a', { href: `/aprovacoes/${encodeURIComponent(data.aprovacao)}`, 'data-link': '' }, ['Ver o pedido pendente'])]
        : [];
    region.error(
      code === 0 ? 'Não foi possível conectar ao servidor. Nada foi enviado.' : (data?.error ?? 'Não foi possível enviar.'),
      link,
    );
    return undefined;
  }

  /** Definir ou trocar: só usuário ativo (o servidor confere). */
  function managerForm(item, region) {
    const select = el('select', { id: 'pf-gestor-usuario', name: 'usuario', required: '' }, [
      el('option', { value: '' }, ['Escolha o usuário']),
    ]);
    const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Enviar para aprovação']);
    const form = el('form', { class: 'pf-form', novalidate: '' }, [
      el('h2', {}, [item.usuario ? 'Trocar o gestor' : 'Definir o gestor']),
      el('div', { class: 'pf-field' }, [el('label', { for: select.id }, ['Gestor']), select]),
      el('div', { class: 'pf-form-actions' }, [save]),
    ]);
    requestJson('GET', `${API}/candidatos`).then(({ status: code, body: data }) => {
      if (code !== 200) return;
      // QA da C: o gestor atual não aparece na troca (o servidor também recusa).
      for (const candidate of data.itens.filter((entry) => entry.usuario !== item.usuario)) {
        select.append(el('option', { value: candidate.usuario }, [candidate.login]));
      }
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (select.value === '') {
        region.error('Escolha o usuário que será o gestor.');
        select.focus();
        return;
      }

      send(region, save, 'PUT', API, { centroCusto: item.centroCusto, usuario: select.value, versao: item.versao });
    });
    return form;
  }

  /** Retirar: confirmação antes de enviar (como "Inativar usuário"; foco em Cancelar, Esc cancela). */
  function removeAction(item, region) {
    const open = el('button', { type: 'button', class: 'pf-button pf-button--danger' }, ['Retirar o gestor']);
    const confirm = el('button', { type: 'button', class: 'pf-button pf-button--danger' }, ['Retirar']);
    const cancel = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Cancelar']);
    const dialog = el('dialog', { class: 'pf-dialog', 'aria-labelledby': 'pf-gestor-retirar-titulo' }, [
      el('h2', { id: 'pf-gestor-retirar-titulo' }, [`Retirar ${item.gestor} do centro de custo ${item.centroCusto}?`]),
      el('p', {}, [
        'Vai para aprovação de outra pessoa do RH. Aprovado, as aprovações de gestão deste centro de custo passam a ir para o RH.',
      ]),
      el('div', { class: 'pf-dialog-actions' }, [cancel, confirm]),
    ]);
    open.addEventListener('click', () => {
      openInline(dialog);
      cancel.focus();
    });
    cancel.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => open.focus());
    confirm.addEventListener('click', () => {
      dialog.close();
      send(region, confirm, 'POST', `${API}/retirar`, { centroCusto: item.centroCusto, versao: item.versao });
    });
    return el('div', { class: 'pf-detail-actions' }, [open, dialog]);
  }

  async function load() {
    const { status: code, body: item } = await requestJson('GET', `${API}/${encodeURIComponent(key)}`);
    if (code !== 200) {
      const message =
        code === 403
          ? ['denied', 'Você não tem permissão para ver os gestores de centro de custo.']
          : code === 404
            ? ['notFound', 'Centro de custo não encontrado na cópia nem no registro de gestores.']
            : ['error', item?.error ?? 'Não foi possível carregar. Verifique a conexão e tente novamente.'];
      body.replaceChildren(stateView(message[0], message[1], [backToList()]));
      return;
    }

    title.textContent = `Centro de custo ${item.centroCusto}`;
    document.title = `Gestor do centro de custo: ${item.centroCusto} · ${APP_NAME}`;
    const region = createStatusRegion();
    // QA da C: com pedido pendente, mostra quem pediu e quando e esconde o formulário e o "Retirar" (como na LGPD).
    const pending = item.pendente;
    const day = pending ? new Date(pending.pedidoEm).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '';
    const editable = item.podeEditar && !pending;
    body.replaceChildren(
      ...(pending
        ? [
            el('p', { class: 'pf-note', role: 'note' }, [
              `Aguardando aprovação (pedido de ${day} por ${pending.pedidoPor ?? '—'}). `,
              el('a', { href: `/aprovacoes/${encodeURIComponent(pending.aprovacao)}`, 'data-link': '' }, ['Ver o pedido']),
            ]),
          ]
        : []),
      ...(item.foraDaCopia
        ? [
            el('p', { class: 'pf-note', role: 'note' }, [
              el('strong', {}, ['Fora da cópia — revise: ']),
              'este centro de custo não está ativo na cópia dos centros de custo. O gestor pode ser retirado, mas não trocado.',
            ]),
          ]
        : []),
      region.node,
      el('dl', { class: 'pf-details' }, [
        el('dt', {}, ['Centro de custo']),
        el('dd', {}, [item.centroCusto]),
        el('dt', {}, ['Descrição']),
        el('dd', {}, [item.descricao]),
        el('dt', {}, ['Gestor']),
        el('dd', {}, [item.gestor]),
      ]),
      ...(editable && !item.foraDaCopia ? [managerForm(item, region)] : []),
      ...(editable && item.usuario ? [removeAction(item, region)] : []),
      ...(item.podeVerHistorico ? [historySection(`${API}/${encodeURIComponent(item.id)}/historico`)] : []),
      backToList(),
    );
  }

  load();
  return [title, status.node, body];
}
