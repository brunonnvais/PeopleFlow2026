// F35 fase A — Perfis de acesso: lista (grid F38), novo perfil e detalhe com a matriz módulo × ação (plano
// docs/planos/f35-perfis.md). Sem regra de negócio: permissões, último administrador, perfis oficiais (P-63), D10 e
// auditoria são do servidor. A matriz vem do servidor (só as ações que o código usa) e é gravada de uma vez.
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createGrid, lastListKey } from '../components/grid.js';
import { d10Notice, writesBlocked } from '../components/d10.js';
import { historySection } from '../components/history.js';
import { requestJson } from '../api.js';

const SAVED = 'Alteração gravada e registrada na auditoria.';
const UNCHANGED = 'Nenhuma alteração para salvar.';
const can = (user, permission) => (user?.permissions ?? []).includes(permission);

function listHref() {
  try {
    return `/perfis${window.sessionStorage.getItem(lastListKey('perfis')) ?? ''}`;
  } catch {
    return '/perfis';
  }
}

const backToList = () => el('a', { href: listHref(), 'data-link': '', class: 'pf-back-link' }, ['‹ Voltar à lista']);
const toHome = () => el('a', { href: '/', 'data-link': '', class: 'pf-back-link' }, ['Ir para o início']);
const wayBack = (user) => (can(user, 'access-profiles:view') ? backToList() : toHome());

function errorState(status, body, user) {
  if (status === 403) return stateView('denied', 'Você não tem permissão para administrar perfis de acesso.', [wayBack(user)]);
  if (status === 404) return stateView('notFound', 'Perfil não encontrado.', [wayBack(user)]);
  return stateView('error', body?.error ?? 'Não foi possível carregar o perfil. Verifique a conexão e tente novamente.', [wayBack(user)]);
}

/** Resumo de erros no topo, ligado aos campos; cada campo marcado; foco no primeiro (mesmo padrão do F39). */
function showFieldErrors({ summary, inputs, form }, errors, fallback) {
  const marked = errors.filter((item) => inputs[item.campo]);
  for (const item of marked) {
    inputs[item.campo].setAttribute('aria-invalid', 'true');
    const error = form.querySelector(`#pf-perfil-${item.campo}-erro`);
    error.textContent = item.mensagem;
    error.hidden = false;
  }

  if (marked.length === 0) {
    summary.replaceChildren(stateView('error', fallback));
    summary.focus();
    return;
  }

  const links = marked.map((item) => {
    const link = el('a', { href: `#pf-perfil-${item.campo}` }, [item.mensagem]);
    link.addEventListener('click', (event) => {
      event.preventDefault();
      inputs[item.campo].focus();
    });
    return el('li', {}, [link]);
  });
  const title = marked.length === 1 ? 'Corrija o campo indicado:' : `Corrija os ${marked.length} campos indicados:`;
  summary.replaceChildren(
    el('div', { class: 'pf-state pf-form-errors', 'data-kind': 'error' }, [el('p', {}, [title]), el('ul', {}, links)]),
  );
  inputs[marked[0].campo].focus();
}

// ---------------------------------------------------------------- Lista
export function profilesPage({ user }) {
  return [
    el('h1', {}, ['Perfis de acesso']),
    createGrid({
      endpoint: '/api/perfis',
      exportEndpoint: null, // sem CSV: ninguém tem "perfis × exportar"
      label: 'perfis',
      singular: 'perfil',
      emptyText: 'Nenhum perfil cadastrado.',
      primaryAction: can(user, 'access-profiles:create')
        ? el('a', { href: '/perfis/novo', 'data-link': '', class: 'pf-button pf-button--confirm' }, ['Novo perfil'])
        : null,
      rowAction: (item) =>
        el('a', { href: `/perfis/${encodeURIComponent(item.id)}`, 'data-link': '', class: 'pf-button pf-button--view pf-button--small' }, [
          'Visualizar',
          el('span', { class: 'pf-visually-hidden' }, [` ${item.codigo}`]),
        ]),
    }),
  ];
}

// ---------------------------------------------------------------- Novo perfil
export function profileFormPage({ user, navigate }) {
  const title = el('h1', {}, ['Novo perfil']);
  if (!can(user, 'access-profiles:create')) {
    return [title, stateView('denied', 'Você não tem permissão para criar perfis.', [wayBack(user)])];
  }

  const summary = el('div', { class: 'pf-form-summary', role: 'alert', tabindex: '-1' });
  const form = el('form', { class: 'pf-form', novalidate: '' });
  const inputs = {};
  for (const [key, label, hint] of [
    ['codigo', 'Código', 'Letras maiúsculas, números e "_", começando por letra (ex.: AUDITORIA_INTERNA).'],
    ['nome', 'Nome', null],
  ]) {
    const id = `pf-perfil-${key}`;
    const input = el('input', {
      id,
      name: key,
      type: 'text',
      maxlength: key === 'codigo' ? '30' : '200',
      'aria-required': 'true',
      'aria-describedby': [hint ? `${id}-dica` : null, `${id}-erro`].filter(Boolean).join(' '),
    });
    input.addEventListener('input', () => {
      input.removeAttribute('aria-invalid');
      const error = form.querySelector(`#${id}-erro`);
      error.hidden = true;
      error.textContent = '';
    });
    inputs[key] = input;
    form.append(
      el('div', { class: 'pf-field' }, [
        el('label', { for: id }, [label]),
        ...(hint ? [el('p', { id: `${id}-dica`, class: 'pf-field-hint' }, [hint])] : []),
        input,
        el('p', { id: `${id}-erro`, class: 'pf-field-error', hidden: '' }),
      ]),
    );
  }

  const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Criar perfil']);
  save.disabled = writesBlocked(user);
  form.append(
    d10Notice(user?.d10),
    el('div', { class: 'pf-form-actions' }, [
      el('a', { href: listHref(), 'data-link': '', class: 'pf-button pf-button--cancel' }, ['Cancelar']),
      save,
    ]),
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    summary.replaceChildren();
    save.disabled = true;
    const { status, body } = await requestJson('POST', '/api/perfis', { codigo: inputs.codigo.value, nome: inputs.nome.value });
    save.disabled = false;
    if (status === 201) {
      navigate(`/perfis/${encodeURIComponent(body.id)}`, { notice: SAVED });
      return;
    }

    const fallback =
      status === 0 ? 'Não foi possível conectar ao servidor. Nada foi gravado.' : (body.error ?? 'Não foi possível criar o perfil.');
    showFieldErrors({ summary, inputs, form }, body.erros ?? [], fallback);
  });
  return [title, summary, form];
}

// ---------------------------------------------------------------- Detalhe (dados, situação, matriz, histórico)
export function profileDetailPage(id, { user, navigate, takeFlash }) {
  const title = el('h1', {}, ['Perfil de acesso']);
  const flash = takeFlash();
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando o perfil…')]);
  const reload = (notice) => navigate(`/perfis/${encodeURIComponent(id)}`, { notice });

  async function load() {
    const { status, body: data } = await requestJson('GET', `/api/perfis/${encodeURIComponent(id)}`);
    if (status !== 200) {
      body.replaceChildren(errorState(status, data, user));
      return;
    }

    title.textContent = `Perfil ${data.codigo}`;
    const details = el('dl', { class: 'pf-details' }, [
      el('dt', {}, ['Código']),
      el('dd', {}, [data.codigo]),
      el('dt', {}, ['Nome']),
      el('dd', {}, [data.nome]),
      el('dt', {}, ['Situação']),
      el('dd', {}, [data.ativo ? 'Ativo' : 'Inativo']),
      el('dt', {}, ['Tipo']),
      el('dd', {}, [data.oficial ? 'Oficial (da especificação)' : 'Criado na aplicação']),
    ]);
    const actions = el('div', { class: 'pf-detail-actions' }, [backToList()]);
    if (data.podeEditar) {
      if (data.ativo && !data.podeInativar) {
        actions.append(
          el('p', { class: 'pf-muted' }, ['O perfil Administrador oficial não pode ser inativado (decisão provisória P-63).']),
        );
      } else {
        actions.append(statusButton(data));
      }
    }

    body.replaceChildren(details, actions, matrixForm(data));
    if (can(user, 'audit:view')) {
      body.append(historySection(`/api/perfis/${encodeURIComponent(id)}/historico`));
    }
  }

  /** Ativar/inativar com confirmação (Esc cancela; foco volta ao botão). */
  function statusButton(data) {
    const deactivate = data.ativo;
    const open = el('button', { type: 'button', class: `pf-button ${deactivate ? 'pf-button--danger' : 'pf-button--confirm'}` }, [
      deactivate ? 'Inativar perfil' : 'Ativar perfil',
    ]);
    const message = el('div', { class: 'pf-dialog-message', role: 'alert' });
    const confirm = el('button', { type: 'button', class: `pf-button ${deactivate ? 'pf-button--danger' : 'pf-button--confirm'}` }, [
      deactivate ? 'Inativar' : 'Ativar',
    ]);
    const cancel = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Cancelar']);
    const dialog = el('dialog', { class: 'pf-dialog', 'aria-labelledby': 'pf-perfil-situacao-titulo' }, [
      el('h2', { id: 'pf-perfil-situacao-titulo' }, [deactivate ? `Inativar o perfil ${data.codigo}?` : `Ativar o perfil ${data.codigo}?`]),
      el('p', {}, [
        deactivate
          ? 'Quem tem só este perfil perde os acessos dele na próxima ação. Pelo menos um perfil ativo precisa administrar perfis.'
          : 'Quem tem este perfil volta a ter os acessos dele na próxima ação.',
      ]),
      d10Notice(user?.d10),
      message,
      el('div', { class: 'pf-dialog-actions' }, [cancel, confirm]),
    ]);
    confirm.disabled = writesBlocked(user);
    open.addEventListener('click', () => {
      message.replaceChildren();
      dialog.showModal();
      cancel.focus();
    });
    cancel.addEventListener('click', () => dialog.close());
    confirm.addEventListener('click', async () => {
      confirm.disabled = true;
      const { status, body: result } = await requestJson('PUT', `/api/perfis/${encodeURIComponent(id)}/situacao`, {
        ativo: !deactivate,
        versao: data.versao,
      });
      confirm.disabled = false;
      if (status === 200) {
        dialog.close();
        reload(result.semMudanca ? UNCHANGED : SAVED);
        return;
      }

      message.replaceChildren(stateView('error', result?.error ?? 'Não foi possível alterar a situação agora.'));
    });
    return el('span', {}, [open, dialog]);
  }

  /** Matriz módulo × ação: um grupo por módulo, caixa com rótulo completo; grava tudo de uma vez ("Salvar alterações"). */
  function matrixForm(data) {
    const summary = el('div', { class: 'pf-form-summary', role: 'alert', tabindex: '-1' });
    const form = el('form', { class: 'pf-matrix', 'aria-labelledby': 'pf-matriz-titulo', novalidate: '' });
    const boxes = [];
    for (const entry of data.matriz) {
      const group = el('fieldset', { class: 'pf-matrix-module' }, [
        el('legend', {}, [entry.rotulo, ...(entry.sensivel ? [el('span', { class: 'pf-matrix-sensitive' }, [' (sensível)'])] : [])]),
      ]);
      for (const item of entry.acoes) {
        const boxId = `pf-perm-${entry.modulo}-${item.acao}`;
        const box = el('input', { type: 'checkbox', id: boxId, 'data-modulo': entry.modulo, 'data-acao': item.acao });
        box.checked = item.concedida;
        box.defaultChecked = item.concedida;
        box.disabled = !data.podeEditar;
        boxes.push(box);
        group.append(
          el('label', { for: boxId, class: 'pf-matrix-option' }, [
            box,
            el('span', { class: 'pf-visually-hidden' }, [`${entry.rotulo} — `]),
            item.rotulo,
          ]),
        );
      }

      form.append(group);
    }

    const children = [el('h2', { id: 'pf-matriz-titulo' }, ['O que este perfil pode fazer']), summary, form];
    if (!data.podeEditar) {
      return el('section', { class: 'pf-matrix-section' }, children);
    }

    const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Salvar alterações']);
    const undo = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Desfazer marcações']);
    save.disabled = writesBlocked(user);
    undo.addEventListener('click', () => {
      for (const box of boxes) box.checked = box.defaultChecked;
      summary.replaceChildren();
    });
    form.append(d10Notice(user?.d10), el('div', { class: 'pf-form-actions' }, [undo, save]));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (save.disabled) return;
      summary.replaceChildren();
      save.disabled = true;
      const permissoes = boxes.filter((box) => box.checked).map((box) => ({ modulo: box.dataset.modulo, acao: box.dataset.acao }));
      const { status, body: result } = await requestJson('PUT', `/api/perfis/${encodeURIComponent(id)}/permissoes`, {
        permissoes,
        versao: data.versao,
      });
      save.disabled = false;
      if (status === 200) {
        reload(result.semMudanca ? UNCHANGED : SAVED);
        return;
      }

      if (status === 409 && result.codigo === 'conflito') {
        const again = el('button', { type: 'button', class: 'pf-button' }, ['Recarregar os dados']);
        again.addEventListener('click', () => reload(null));
        summary.replaceChildren(stateView('error', result.error, [again]));
      } else {
        summary.replaceChildren(stateView('error', result?.error ?? 'Não foi possível gravar agora. Nada foi alterado.'));
      }

      summary.focus();
    });
    return el('section', { class: 'pf-matrix-section' }, children);
  }

  load();
  return [title, ...(flash ? [el('div', { class: 'pf-flash', role: 'status' }, [flash])] : []), body];
}
