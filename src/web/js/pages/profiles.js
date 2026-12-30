// F35 fase A — Grupos de usuários: lista (grid F38), novo grupo e detalhe com a matriz módulo × ação (plano
// docs/planos/f35-perfis.md; b6: grupos). Sem regra de negócio: permissões, último administrador, grupos oficiais (P-63), D10 e
// auditoria são do servidor. A matriz vem do servidor (só as ações que o código usa) e é gravada de uma vez.
import { openInline } from '../components/inline-dialog.js';
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { createGrid, lastListKey } from '../components/grid.js';
import { d10Notice, writesBlocked } from '../components/d10.js';
import { historySection } from '../components/history.js';
import { requestJson } from '../api.js';

const SAVED = 'Alteração gravada e registrada na auditoria.';
const UNCHANGED = 'Nenhuma alteração para salvar.';
const SENT = 'Enviado para aprovação. A mudança só vale depois de aprovada (acompanhe em "Aprovações").';
const can = (user, permission) => (user?.permissions ?? []).includes(permission);

function listHref() {
  try {
    return `/grupos${window.sessionStorage.getItem(lastListKey('grupos')) ?? ''}`;
  } catch {
    return '/grupos';
  }
}

const backToList = () => el('a', { href: listHref(), 'data-link': '', class: 'pf-back-link' }, ['‹ Voltar à lista']);
const toHome = () => el('a', { href: '/', 'data-link': '', class: 'pf-back-link' }, ['Ir para o início']);
const wayBack = (user) => (can(user, 'access-profiles:view') ? backToList() : toHome());

function errorState(status, body, user) {
  if (status === 403) return stateView('denied', 'Você não tem permissão para administrar grupos de usuários.', [wayBack(user)]);
  if (status === 404) return stateView('notFound', 'Grupo não encontrado.', [wayBack(user)]);
  return stateView('error', body?.error ?? 'Não foi possível carregar o grupo. Verifique a conexão e tente novamente.', [wayBack(user)]);
}

// ---------------------------------------------------------------- Lista
export function profilesPage({ user }) {
  return [
    el('h1', {}, ['Grupos de usuários']),
    createGrid({
      endpoint: '/api/grupos',
      exportEndpoint: '/api/grupos/exportar.csv', // F-07: o botão só aparece com "grupos × exportar" (P-64: ADMIN)
      label: 'grupos',
      singular: 'grupo',
      emptyText: 'Nenhum grupo cadastrado.',
      primaryAction: can(user, 'access-profiles:create')
        ? el('a', { href: '/grupos/novo', 'data-link': '', class: 'pf-button pf-button--confirm' }, ['Novo grupo'])
        : null,
      rowAction: (item) =>
        el('a', { href: `/grupos/${encodeURIComponent(item.id)}`, 'data-link': '', class: 'pf-button pf-button--view pf-button--small' }, [
          'Visualizar',
          el('span', { class: 'pf-visually-hidden' }, [` ${item.codigo}`]),
        ]),
    }),
  ];
}

// ---------------------------------------------------------------- Novo grupo
export function profileFormPage({ user, navigate }) {
  const title = el('h1', {}, ['Novo grupo']);
  if (!can(user, 'access-profiles:create')) {
    return [title, stateView('denied', 'Você não tem permissão para criar grupos.', [wayBack(user)])];
  }

  const status = createStatusRegion();
  const form = el('form', { class: 'pf-form', novalidate: '' });
  const inputs = {};
  for (const [key, label, hint] of [
    ['codigo', 'Código', 'Letras maiúsculas, números e "_", começando por letra (ex.: AUDITORIA_INTERNA).'],
    ['nome', 'Nome', null],
  ]) {
    const id = `pf-grupo-${key}`;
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

  const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Criar grupo']);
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
    status.clear();
    save.disabled = true;
    const { status: code, body } = await requestJson('POST', '/api/grupos', { codigo: inputs.codigo.value, nome: inputs.nome.value });
    save.disabled = false;
    if (code === 202) {
      // b1: o grupo só existe depois de aprovado; abre o pedido.
      navigate(`/aprovacoes/${encodeURIComponent(body.aprovacao)}`, { notice: SENT });
      return;
    }

    if (code === 201) {
      navigate(`/grupos/${encodeURIComponent(body.id)}`, { notice: SAVED, refreshUser: true });
      return;
    }

    const fallback =
      code === 0 ? 'Não foi possível conectar ao servidor. Nada foi gravado.' : (body.error ?? 'Não foi possível criar o grupo.');
    status.fieldErrors({ errors: body.erros ?? [], inputs, idOf: (campo) => `pf-grupo-${campo}`, fallback });
  });
  return [title, status.node, form];
}

// ---------------------------------------------------------------- Detalhe (dados, situação, matriz, histórico)
export function profileDetailPage(id, { user, navigate, takeFlash }) {
  const title = el('h1', {}, ['Grupo de usuários']);
  // Um só lugar para o aviso de sucesso e para os erros da matriz: cada envio limpa o anterior (QA de 09/10/2026).
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando o grupo…')]);
  // Depois de gravar, recarrega também /api/usuarios/me: se o grupo é do próprio administrador, o menu já se ajusta.
  const reload = (notice) => navigate(`/grupos/${encodeURIComponent(id)}`, { notice, refreshUser: notice !== null });

  async function load() {
    const { status: code, body: data } = await requestJson('GET', `/api/grupos/${encodeURIComponent(id)}`);
    if (code !== 200) {
      body.replaceChildren(errorState(code, data, user));
      return;
    }

    title.textContent = `Grupo ${data.codigo}`;
    const details = el('dl', { class: 'pf-details' }, [
      el('dt', {}, ['Código']),
      el('dd', {}, [data.codigo]),
      el('dt', {}, ['Nome']),
      el('dd', {}, [data.nome]),
      el('dt', {}, ['Situação']),
      el('dd', {}, [data.ativo ? 'Ativo' : 'Inativo']),
      el('dt', {}, ['Tipo']),
      el('dd', {}, [data.tipo ?? (data.oficial ? 'Oficial (da especificação)' : 'Criado na aplicação')]),
    ]);
    const actions = el('div', { class: 'pf-detail-actions' }, [backToList()]);
    if (data.podeEditar) {
      if (data.ativo && !data.podeInativar) {
        actions.append(el('p', { class: 'pf-muted' }, ['O grupo Administrador oficial não pode ser inativado (decisão provisória P-63).']));
      } else {
        actions.append(statusButton(data));
      }
    }

    body.replaceChildren(details, actions, matrixForm(data), membersSection(data));
    if (can(user, 'audit:view')) {
      body.append(historySection(`/api/grupos/${encodeURIComponent(id)}/historico`));
    }
  }

  /**
   * b1: pessoas do grupo. Incluir e tirar viram pedidos de aprovação; nos grupos com salário e no Gestor de área, quem
   * aprova é "acesso sensível" (S5, S9; P-93). O cadastro de usuários (login, e-mail) é do b5.
   */
  function membersSection(data) {
    const list = el('ul', { class: 'pf-members' }, [el('li', {}, [stateView('loading', 'Carregando as pessoas…')])]);
    const section = el('section', { class: 'pf-members-section', 'aria-labelledby': 'pf-pessoas-titulo' }, [
      el('h2', { id: 'pf-pessoas-titulo' }, ['Pessoas no grupo']),
      list,
    ]);

    async function sendMember(usuario, incluir) {
      status.clear();
      const { status: code, body: result } = await requestJson('PUT', `/api/grupos/${encodeURIComponent(id)}/pessoas`, {
        usuario,
        incluir,
      });
      if (code === 200 || code === 202) {
        reload(code === 202 ? SENT : UNCHANGED);
        return;
      }

      status.error(result?.error ?? 'Não foi possível enviar agora. Nada foi alterado.');
    }

    requestJson('GET', `/api/grupos/${encodeURIComponent(id)}/pessoas`).then(({ status: code, body: people }) => {
      if (code !== 200) {
        list.replaceChildren(el('li', {}, [stateView('error', 'Não foi possível carregar as pessoas do grupo.')]));
        return;
      }

      list.replaceChildren(
        ...(people.pessoas.length === 0 ? [el('li', { class: 'pf-muted' }, ['Ninguém neste grupo.'])] : []),
        ...people.pessoas.map((person) => {
          const item = el('li', {}, [el('span', {}, [person.login ?? '—'])]);
          if (people.podeEditar && data.podeEditar) {
            const remove = el('button', { type: 'button', class: 'pf-button pf-button--danger pf-button--small' }, [
              'Tirar',
              el('span', { class: 'pf-visually-hidden' }, [` ${person.login} do grupo`]),
            ]);
            remove.addEventListener('click', () => sendMember(person.usuario, false));
            item.append(' ', remove);
          }

          return item;
        }),
      );
      if (!people.podeEditar || people.candidatos.length === 0) return;
      const selectId = 'pf-pessoa-incluir';
      const select = el('select', { id: selectId }, [
        el('option', { value: '' }, ['Escolha a pessoa']),
        ...people.candidatos.map((person) => el('option', { value: person.usuario }, [person.login ?? '—'])),
      ]);
      const add = el('button', { type: 'button', class: 'pf-button pf-button--confirm' }, ['Incluir (enviar para aprovação)']);
      add.addEventListener('click', () => {
        if (select.value === '') {
          status.error('Escolha a pessoa que vai entrar no grupo.');
          select.focus();
          return;
        }

        sendMember(select.value, true);
      });
      section.append(el('div', { class: 'pf-field' }, [el('label', { for: selectId }, ['Incluir pessoa']), select]), add);
    });
    return section;
  }

  /** Ativar/inativar com confirmação (Esc cancela; foco volta ao botão). */
  function statusButton(data) {
    const deactivate = data.ativo;
    const open = el('button', { type: 'button', class: `pf-button ${deactivate ? 'pf-button--danger' : 'pf-button--confirm'}` }, [
      deactivate ? 'Inativar grupo' : 'Ativar grupo',
    ]);
    const message = el('div', { class: 'pf-dialog-message' }); // o erro (stateView) é o único role="alert"
    const confirm = el('button', { type: 'button', class: `pf-button ${deactivate ? 'pf-button--danger' : 'pf-button--confirm'}` }, [
      deactivate ? 'Inativar' : 'Ativar',
    ]);
    const cancel = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Cancelar']);
    const dialog = el('dialog', { class: 'pf-dialog', 'aria-labelledby': 'pf-grupo-situacao-titulo' }, [
      el('h2', { id: 'pf-grupo-situacao-titulo' }, [deactivate ? `Inativar o grupo ${data.codigo}?` : `Ativar o grupo ${data.codigo}?`]),
      el('p', {}, [
        deactivate
          ? 'Quem está neste grupo perde, na próxima ação, as permissões que vêm só dele. Pelo menos um grupo ativo precisa administrar os grupos.'
          : 'Quem está neste grupo volta a ter, na próxima ação, as permissões dele.',
      ]),
      d10Notice(user?.d10),
      message,
      el('div', { class: 'pf-dialog-actions' }, [cancel, confirm]),
    ]);
    confirm.disabled = writesBlocked(user);
    open.addEventListener('click', () => {
      message.replaceChildren();
      openInline(dialog);
      cancel.focus();
    });
    cancel.addEventListener('click', () => dialog.close());
    confirm.addEventListener('click', async () => {
      status.clear();
      confirm.disabled = true;
      const { status: code, body: result } = await requestJson('PUT', `/api/grupos/${encodeURIComponent(id)}/situacao`, {
        ativo: !deactivate,
        versao: data.versao,
      });
      confirm.disabled = false;
      if (code === 200 || code === 202) {
        dialog.close();
        reload(code === 202 ? SENT : result.semMudanca ? UNCHANGED : SAVED);
        return;
      }

      message.replaceChildren(stateView('error', result?.error ?? 'Não foi possível alterar a situação agora.'));
    });
    return el('span', {}, [open, dialog]);
  }

  /** Matriz módulo × ação: um grupo por módulo, caixa com rótulo completo; grava tudo de uma vez ("Salvar alterações"). */
  function matrixForm(data) {
    const form = el('form', { class: 'pf-matrix', 'aria-labelledby': 'pf-matriz-titulo', novalidate: '' });
    const boxes = [];
    const sensitiveSyncs = [];
    for (const entry of data.matriz) {
      const group = el('fieldset', { class: 'pf-matrix-module' }, [
        el('legend', {}, [entry.rotulo, ...(entry.sensivel ? [el('span', { class: 'pf-matrix-sensitive' }, [' (sensível)'])] : [])]),
      ]);
      for (const item of entry.acoes) {
        const boxId = `pf-perm-${entry.modulo}-${item.acao}`;
        const box = el('input', { type: 'checkbox', id: boxId, 'data-modulo': entry.modulo, 'data-acao': item.acao });
        box.checked = item.concedida;
        box.defaultChecked = item.concedida;
        box.disabled = !data.podeEditar || item.bloqueada === true;
        boxes.push(box);
        group.append(
          el('label', { for: boxId, class: 'pf-matrix-option' }, [
            box,
            el('span', { class: 'pf-visually-hidden' }, [`${entry.rotulo} — `]),
            item.rotulo,
          ]),
        );
        if (item.bloqueada === true) {
          // NSI-360: a permissão não pode ser dada a este grupo (o texto vem do servidor; a barreira é o servidor e o banco).
          const blocked = el('p', { id: `${boxId}-bloqueio`, class: 'pf-matrix-warning' }, [item.motivoBloqueio]);
          box.setAttribute('aria-describedby', blocked.id);
          group.append(blocked);
        }
        if (entry.sensivel && item.bloqueada !== true) {
          // Só aviso (QA de 09/10/2026): não cria regra. O texto vem do catálogo, por permissão (P-48, P-83).
          const warning = el('p', { id: `${boxId}-aviso`, class: 'pf-matrix-warning' }, [entry.avisoSensivel ?? 'Permissão sensível.']);
          const sync = () => {
            warning.hidden = !box.checked;
          };
          box.setAttribute('aria-describedby', warning.id);
          box.addEventListener('change', sync);
          sensitiveSyncs.push(sync);
          sync();
          group.append(warning);
        }
      }

      form.append(group);
    }

    const children = [el('h2', { id: 'pf-matriz-titulo' }, ['O que este grupo pode fazer']), form];
    if (!data.podeEditar) {
      return el('section', { class: 'pf-matrix-section' }, children);
    }

    const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Salvar alterações']);
    const undo = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Desfazer marcações']);
    save.disabled = writesBlocked(user);
    undo.addEventListener('click', () => {
      for (const box of boxes) box.checked = box.defaultChecked;
      for (const sync of sensitiveSyncs) sync();
      status.clear();
    });
    form.append(d10Notice(user?.d10), el('div', { class: 'pf-form-actions' }, [undo, save]));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (save.disabled) return;
      status.clear();
      save.disabled = true;
      const permissoes = boxes.filter((box) => box.checked).map((box) => ({ modulo: box.dataset.modulo, acao: box.dataset.acao }));
      const { status: code, body: result } = await requestJson('PUT', `/api/grupos/${encodeURIComponent(id)}/permissoes`, {
        permissoes,
        versao: data.versao,
      });
      save.disabled = false;
      if (code === 200 || code === 202) {
        reload(code === 202 ? SENT : result.semMudanca ? UNCHANGED : SAVED);
        return;
      }

      if (code === 409 && result.codigo === 'conflito') {
        const again = el('button', { type: 'button', class: 'pf-button' }, ['Recarregar os dados']);
        again.addEventListener('click', () => reload(null));
        status.error(result.error, [again]);
      } else {
        status.error(result?.error ?? 'Não foi possível gravar agora. Nada foi alterado.');
      }
    });
    return el('section', { class: 'pf-matrix-section' }, children);
  }

  load();
  return [title, status.node, body];
}
