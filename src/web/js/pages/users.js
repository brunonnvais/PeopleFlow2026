// b5 — Usuários (L1: o TI cria o login; ADMIN). Lista (grid F38), novo usuário e detalhe. Criar, inativar/reativar e
// trocar o vínculo viram pedidos de aprovação (P-97): a tela leva ao pedido. O colaborador é escolhido pela busca da
// lista (nome, matrícula), nunca pelo CPF digitado (P-98); o CPF aparece como o servidor manda (mascarado para o ADMIN).
import { openInline } from '../components/inline-dialog.js';
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { createGrid } from '../components/grid.js';
import { requestJson } from '../api.js';
import { resendNotice } from '../access-email-notice.js';

const SENT = 'Enviado para aprovação. O usuário só muda depois de aprovado (acompanhe em "Aprovações").';
const can = (user, permission) => (user?.permissions ?? []).includes(permission);
const back = () => el('a', { href: '/usuarios', 'data-link': '', class: 'pf-back-link' }, ['‹ Voltar aos usuários']);

export function usersPage({ user }) {
  return [
    el('h1', {}, ['Usuários']),
    el('p', { class: 'pf-muted' }, [
      'O TI cria o acesso de cada pessoa pelo e-mail corporativo. A criação passa por aprovação e a pessoa recebe a senha provisória por e-mail.',
    ]),
    createGrid({
      endpoint: '/api/usuarios',
      label: 'usuários',
      singular: 'usuário',
      emptyText: 'Nenhum usuário cadastrado.',
      primaryAction: can(user, 'users:create')
        ? el('a', { href: '/usuarios/novo', 'data-link': '', class: 'pf-button pf-button--confirm' }, ['Novo usuário'])
        : null,
      rowAction: (item) =>
        el(
          'a',
          { href: `/usuarios/${encodeURIComponent(item.id)}`, 'data-link': '', class: 'pf-button pf-button--view pf-button--small' },
          ['Visualizar', el('span', { class: 'pf-visually-hidden' }, [` ${item.email}`])],
        ),
    }),
    ...(can(user, 'users:edit') ? [emailStatusSection()] : []),
  ];
}

const formatDateTime = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

/**
 * 1.1-A7 (A7-6): situação dos últimos e-mails de acesso (aguardando, entregue, falhou), sem o texto. Sem o SMTP configurado a
 * API responde 404 e o quadro não aparece. Quem não recebeu: "Reenviar e-mail de acesso" no usuário (A8).
 */
function emailStatusSection() {
  const section = el('section', { class: 'pf-block', 'aria-labelledby': 'pf-emails-titulo', hidden: '' });
  requestJson('GET', '/api/usuarios/emails').then(({ status, body }) => {
    if (status !== 200 || body.disponivel !== true) return; // sem SMTP configurado ou sem permissão: nada a mostrar
    const columns = [
      ['Quando', (row) => formatDateTime(row.quando)],
      ['Para', (row) => row.para],
      ['Tipo', (row) => row.tipo],
      ['Situação', (row) => row.situacao],
      ['Tentativas', (row) => String(row.tentativas)],
      ['Motivo da falha', (row) => row.motivo ?? '—'],
    ];
    const table = el('table', { class: 'pf-grid-table' }, [
      el('caption', { class: 'pf-visually-hidden' }, ['Últimos e-mails enviados pelo PeopleFlow.']),
      el('thead', {}, [
        el(
          'tr',
          {},
          columns.map(([label]) => el('th', { scope: 'col' }, [label])),
        ),
      ]),
      el(
        'tbody',
        {},
        body.itens.map((row) =>
          el(
            'tr',
            {},
            columns.map(([label, value], index) =>
              el('td', { 'data-label': label, class: index === 0 ? 'pf-grid-principal' : '' }, [value(row)]),
            ),
          ),
        ),
      ),
    ]);
    section.replaceChildren(
      el('h2', { id: 'pf-emails-titulo' }, ['E-mails de acesso']),
      el('p', { class: 'pf-muted' }, [
        'Os últimos envios (sem o texto do e-mail). "Falhou" depois de 5 tentativas: confira o endereço e use "Reenviar e-mail de acesso" no usuário.',
      ]),
      body.itens.length === 0
        ? stateView('empty', 'Nenhum e-mail enviado ainda.')
        : el('section', { class: 'pf-grid' }, [el('div', { class: 'pf-grid-table-wrap' }, [table])]),
    );
    section.hidden = false;
  });
  return section;
}

/**
 * Escolha do colaborador pela busca da lista (nome ou matrícula). Devolve { node, selected() }.
 * selected() = id escolhido ou null ("sem vínculo").
 */
function collaboratorPicker(idBase) {
  const search = el('input', { id: `${idBase}-busca`, type: 'search', maxlength: '100' });
  const go = el('button', { type: 'button', class: 'pf-button' }, ['Buscar']);
  const results = el('fieldset', { class: 'pf-picker-results' }, [el('legend', {}, ['Colaborador vinculado'])]);
  let chosen = null;
  const option = (value, label) => {
    const id = `${idBase}-${value ?? 'nenhum'}`;
    const radio = el('input', { type: 'radio', name: `${idBase}-escolha`, id, value: value ?? '' });
    if ((value ?? null) === chosen) radio.checked = true;
    radio.addEventListener('change', () => {
      chosen = value;
    });
    return el('div', { class: 'pf-picker-option' }, [radio, el('label', { for: id }, [label])]);
  };
  results.append(option(null, 'Sem vínculo'));
  go.addEventListener('click', async () => {
    const term = search.value.trim();
    const query = term ? `busca=${encodeURIComponent(term)}&tamanho=10` : 'tamanho=10';
    const { status, body } = await requestJson('GET', `/api/colaboradores?${query}`);
    results.replaceChildren(el('legend', {}, ['Colaborador vinculado']), option(null, 'Sem vínculo'));
    if (status !== 200) {
      results.append(el('p', { class: 'pf-field-error' }, [body?.error ?? 'Não foi possível buscar os colaboradores.']));
      return;
    }

    if (body.itens.length === 0) results.append(el('p', { class: 'pf-muted' }, ['Nenhum colaborador encontrado.']));
    for (const item of body.itens) {
      results.append(
        option(item.id, `${item.nome ?? '—'} · matrícula ${item.matricula} · ${item.empresa ?? '—'} · CPF ${item.cpf ?? '—'}`),
      );
    }
  });
  search.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      go.click();
    }
  });
  const node = el('div', { class: 'pf-field' }, [
    el('label', { for: search.id }, ['Buscar colaborador (nome ou matrícula)']),
    el('div', { class: 'pf-picker-search' }, [search, go]),
    results,
  ]);
  return { node, selected: () => chosen };
}

/** @param {{ user: object, navigate: Function }} context */
export function userNewPage({ user, navigate }) {
  const title = el('h1', {}, ['Novo usuário']);
  if (!can(user, 'users:create')) return [title, stateView('denied', 'Você não tem permissão para criar usuários.', [back()])];

  const status = createStatusRegion();
  const email = el('input', {
    id: 'pf-usuario-email',
    name: 'email',
    type: 'email',
    maxlength: '100',
    'aria-describedby': 'pf-usuario-email-erro',
  });
  const groups = el('fieldset', { id: 'pf-usuario-grupos', class: 'pf-picker-results' }, [el('legend', {}, ['Grupos'])]);
  const picker = collaboratorPicker('pf-usuario-colaborador');
  const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Enviar para aprovação']);
  const form = el('form', { class: 'pf-form', novalidate: '' }, [
    el('div', { class: 'pf-field' }, [
      el('label', { for: email.id }, ['E-mail corporativo']),
      email,
      el('p', { id: 'pf-usuario-email-erro', class: 'pf-field-error', hidden: '' }),
    ]),
    groups,
    picker.node,
    el('p', { class: 'pf-d10', role: 'note' }, [
      'A criação vai para aprovação (grupo com salário ou Gestor de área: aprovação de acesso sensível; os demais: RH). Quem cria não aprova. Aprovada, a pessoa recebe por e-mail o link e a senha provisória, que vale 24 horas.',
    ]),
    el('div', { class: 'pf-form-actions' }, [
      el('a', { href: '/usuarios', 'data-link': '', class: 'pf-button pf-button--cancel' }, ['Cancelar']),
      save,
    ]),
  ]);
  requestJson('GET', '/api/usuarios/grupos').then(({ status: code, body }) => {
    if (code !== 200) return;
    // QA da A11 (Bruno, 22/10): sem o envio de e-mail ligado, o aviso vem logo no topo e o botão fica desabilitado
    if (body.envioDisponivel === false) {
      form.prepend(el('p', { class: 'pf-d10', role: 'alert' }, ['Criar usuário está indisponível até o TI ligar o envio de e-mail.']));
      save.disabled = true;
    }

    for (const group of body.itens) {
      const id = `pf-grupo-${group.id}`;
      groups.append(
        el('div', { class: 'pf-picker-option' }, [
          el('input', { type: 'checkbox', id, value: group.id, name: 'grupos' }),
          el('label', { for: id }, [`${group.nome} (${group.codigo})`]),
        ]),
      );
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    status.clear();
    save.disabled = true;
    const chosenGroups = [...groups.querySelectorAll('input:checked')].map((box) => box.value);
    const { status: code, body } = await requestJson('POST', '/api/usuarios', {
      email: email.value,
      grupos: chosenGroups,
      colaborador: picker.selected(),
    });
    save.disabled = false;
    if (code === 202) {
      navigate(`/aprovacoes/${encodeURIComponent(body.aprovacao)}`, { notice: SENT });
      return;
    }

    const firstGroup = groups.querySelector('input');
    status.fieldErrors({
      errors: body?.erros ?? [],
      inputs: { email, ...(firstGroup ? { grupos: firstGroup } : {}) },
      idOf: (campo) => (campo === 'email' ? email.id : campo === 'grupos' && firstGroup ? firstGroup.id : campo),
      fallback: code === 0 ? 'Não foi possível conectar ao servidor.' : (body?.error ?? 'Não foi possível enviar.'),
    });
  });

  return [title, status.node, form];
}

/** @param {string} id @param {{ user: object, navigate: Function, takeFlash: () => string|null }} context */
export function userDetailPage(id, { navigate, takeFlash }) {
  const title = el('h1', {}, ['Usuário']);
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando o usuário…')]);
  const reload = (notice) => navigate(`/usuarios/${encodeURIComponent(id)}`, { notice });

  /** Botão, confirmação e envio do reenvio do e-mail de acesso (1.1-A8). A senha nunca passa pela tela. */
  function resendAccessControls(data) {
    const open = el('button', { type: 'button', class: 'pf-button' }, ['Reenviar e-mail de acesso']);
    const confirm = el('button', { type: 'button', class: 'pf-button pf-button--confirm' }, ['Reenviar']);
    const cancel = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Cancelar']);
    const dialog = el('dialog', { class: 'pf-dialog', 'aria-labelledby': 'pf-usuario-reenvio-titulo' }, [
      el('h2', { id: 'pf-usuario-reenvio-titulo' }, [`Reenviar o e-mail de acesso para ${data.email}?`]),
      el('p', {}, [
        'Vai uma senha provisória nova, válida por 24 horas; a anterior deixa de valer. O reenvio fica registrado na trilha (sem a senha).',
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
      if (confirm.disabled) return;
      confirm.disabled = true;
      dialog.close();
      status.clear();
      const { status: code, body: result } = await requestJson('POST', `/api/usuarios/${encodeURIComponent(id)}/reenviar-acesso`);
      confirm.disabled = false;
      if (code === 200) {
        // QA da A7: "enviado" só com a entrega confirmada pelo servidor
        reload(resendNotice(result?.email, data.email));
        return;
      }

      status.error(
        code === 0 ? 'Não foi possível conectar ao servidor. Nada foi enviado.' : (result?.error ?? 'Não foi possível reenviar agora.'),
      );
    });
    return [open, dialog];
  }

  async function send(method, path, payload) {
    status.clear();
    const { status: code, body: result } = await requestJson(method, path, payload);
    if (code === 202) return reload(SENT);
    if (code === 200) return reload('Nenhuma alteração para enviar.');
    const link =
      code === 409 && result?.aprovacao
        ? [el('a', { href: `/aprovacoes/${encodeURIComponent(result.aprovacao)}`, 'data-link': '' }, ['Ver o pedido pendente'])]
        : [];
    status.error(result?.error ?? 'Não foi possível enviar agora.', link);
    return undefined;
  }

  async function load() {
    const { status: code, body: data } = await requestJson('GET', `/api/usuarios/${encodeURIComponent(id)}`);
    if (code !== 200) {
      body.replaceChildren(
        stateView(code === 404 ? 'notFound' : code === 403 ? 'denied' : 'error', data?.error ?? 'Não foi possível carregar o usuário.', [
          back(),
        ]),
      );
      return;
    }

    title.textContent = data.email;
    const collaborator = data.colaborador
      ? `${data.colaborador.nome ?? '—'} · matrícula ${data.colaborador.matricula} · ${data.colaborador.empresa ?? '—'} · CPF ${data.colaborador.cpf ?? '—'}`
      : 'Sem vínculo';
    const details = el('dl', { class: 'pf-details' });
    for (const [label, value] of [
      ['E-mail', data.email],
      ['Situação', data.ativo ? 'Ativo' : 'Inativo'],
      ['Senha', data.senhaProvisoria ? 'Provisória (1º acesso pendente)' : 'Definitiva'],
      ['Grupos', data.grupos.map((group) => group.codigo).join(', ') || '—'],
      ['Colaborador vinculado', collaborator],
    ]) {
      details.append(el('dt', {}, [label]), el('dd', {}, [value]));
    }

    const actions = el('div', { class: 'pf-detail-actions' }, [back()]);
    const children = [actions, details];
    if (data.podeEditar) {
      const toggle = el('button', { type: 'button', class: `pf-button ${data.ativo ? 'pf-button--danger' : 'pf-button--confirm'}` }, [
        data.ativo ? 'Inativar usuário' : 'Reativar usuário',
      ]);
      // Confirmação no mesmo diálogo das outras inativações (QA do b5): foco em Cancelar; Esc cancela; o foco volta ao botão.
      const confirm = el('button', { type: 'button', class: `pf-button ${data.ativo ? 'pf-button--danger' : 'pf-button--confirm'}` }, [
        data.ativo ? 'Inativar' : 'Reativar',
      ]);
      const cancel = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Cancelar']);
      const dialog = el('dialog', { class: 'pf-dialog', 'aria-labelledby': 'pf-usuario-situacao-titulo' }, [
        el('h2', { id: 'pf-usuario-situacao-titulo' }, [
          data.ativo ? `Inativar o usuário ${data.email}?` : `Reativar o usuário ${data.email}?`,
        ]),
        el('p', {}, [
          data.ativo
            ? 'Vai para aprovação. Aprovado, a pessoa não entra mais e a sessão dela cai na próxima ação.'
            : 'Vai para aprovação. Aprovado, a pessoa volta a entrar com a senha dela.',
        ]),
        el('div', { class: 'pf-dialog-actions' }, [cancel, confirm]),
      ]);
      toggle.addEventListener('click', () => {
        openInline(dialog);
        cancel.focus();
      });
      cancel.addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', () => toggle.focus());
      confirm.addEventListener('click', async () => {
        confirm.disabled = true;
        dialog.close();
        await send('PUT', `/api/usuarios/${encodeURIComponent(id)}/situacao`, { ativo: !data.ativo });
        confirm.disabled = false;
      });
      actions.append(toggle, dialog);
      // 1.1-A8 (Q-T7): reenviar o e-mail de acesso (só com o 1º acesso pendente; quem decide é o servidor).
      if (data.podeReenviarAcesso) actions.append(...resendAccessControls(data));
      const picker = collaboratorPicker('pf-vinculo');
      const saveLink = el('button', { type: 'button', class: 'pf-button' }, ['Enviar o vínculo para aprovação']);
      saveLink.addEventListener('click', () =>
        send('PUT', `/api/usuarios/${encodeURIComponent(id)}/colaborador`, { colaborador: picker.selected() }),
      );
      children.push(
        el('section', { class: 'pf-block', 'aria-labelledby': 'pf-vinculo-titulo' }, [
          el('h2', { id: 'pf-vinculo-titulo' }, ['Trocar o colaborador vinculado']),
          picker.node,
          saveLink,
        ]),
      );
      children.push(
        el('p', { class: 'pf-muted' }, [
          'Grupos: para incluir ou tirar a pessoa de um grupo, use "Pessoas no grupo" na tela do grupo. Inativar derruba a sessão da pessoa na próxima ação.',
        ]),
      );
    }

    body.replaceChildren(...children);
  }

  load();
  return [title, status.node, body];
}
