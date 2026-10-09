// F39 — Detalhe, cadastro, edição e desligamento do colaborador (plano docs/planos/f39-cadastro.md). Sem regra de negócio:
// validação, permissões, portão D10 e auditoria são do servidor. A tela só mostra o que o servidor diz (inclusive o modo
// da D10) e nunca declara a D10 cumprida. Campos só os da v2.1 (F39): matrícula, admissão, função, vínculo, unidade e
// situação — nome e CPF não existem no cadastro (P-17, P-58).
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { lastListKey } from '../components/grid.js';
import { requestJson } from '../api.js';

const FIELDS = Object.freeze([
  { key: 'matricula', label: 'Matrícula', type: 'text', required: true },
  { key: 'admissao', label: 'Admissão', type: 'date', required: true },
  { key: 'funcao', label: 'Função', type: 'text', required: true },
  { key: 'vinculo', label: 'Vínculo', type: 'text', required: true },
  {
    key: 'unidade',
    label: 'Unidade',
    type: 'text',
    required: false,
    hint: 'Pode ficar em branco enquanto a regra da unidade não é definida (P-34).',
  },
]);
const STATUS_LABELS = Object.freeze({ ativo: 'Ativo', afastado: 'Afastado', desligado: 'Desligado' });
const SAVED = 'Alteração gravada e registrada na auditoria.';
const formatDate = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');

/** Endereço da lista com os últimos filtros usados (F38), ou a lista limpa. */
function listHref() {
  try {
    return `/colaboradores${window.sessionStorage.getItem(lastListKey('colaboradores')) ?? ''}`;
  } catch {
    return '/colaboradores';
  }
}

const backToList = () => el('a', { href: listHref(), 'data-link': '', class: 'pf-back-link' }, ['‹ Voltar à lista']);

/**
 * Aviso da D10 conforme o servidor (/api/usuarios/me). NUNCA diz que a alteração foi aprovada ou conferida.
 * @param {{ modo: string }|undefined} d10
 */
export function d10Notice(d10) {
  const text =
    d10?.modo === 'aplica-direto-desenvolvimento'
      ? 'Ambiente de desenvolvimento: a alteração é gravada direto. A dupla checagem e aprovação (D10) ainda não está implementada — o fluxo está em definição (P-23). Toda alteração fica registrada na auditoria.'
      : 'Esta alteração exige dupla checagem e aprovação antes de ser aplicada (D10). O fluxo de aprovação ainda não está disponível (P-23): nada será gravado.';
  return el('div', { class: 'pf-d10', role: 'note', 'data-mode': d10?.modo ?? 'recusa' }, [
    el('strong', {}, ['Dupla checagem (D10): ']),
    text,
  ]);
}

const writesBlocked = (user) => user?.d10?.modo !== 'aplica-direto-desenvolvimento';

const canViewList = (user) => (user?.permissions ?? []).includes('collaborators:view');
const toHome = () => el('a', { href: '/', 'data-link': '', class: 'pf-back-link' }, ['Ir para o início']);
/** Caminho de volta útil: "Voltar à lista" só para quem pode ver a lista; senão "Ir para o início" (QA de 09/10/2026). */
const wayBack = (user) => (canViewList(user) ? backToList() : toHome());

function errorState(status, body, user) {
  if (status === 403) return stateView('denied', 'Você não tem permissão para ver este colaborador.', [wayBack(user)]);
  if (status === 404) return stateView('notFound', 'Colaborador não encontrado.', [wayBack(user)]);
  return stateView('error', body?.error ?? 'Não foi possível carregar o colaborador. Verifique a conexão e tente novamente.', [
    wayBack(user),
  ]);
}

// ---------------------------------------------------------------- Detalhe
/** @param {string} id @param {{ user: object, navigate: Function, takeFlash: () => string|null }} context */
export function collaboratorDetailPage(id, { user, navigate, takeFlash }) {
  const title = el('h1', {}, ['Colaborador']);
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando colaborador…')]);
  const flash = takeFlash();
  const notice = flash ? el('div', { class: 'pf-flash', role: 'status' }, [flash]) : null;

  async function load() {
    const { status, body: data } = await requestJson('GET', `/api/colaboradores/${encodeURIComponent(id)}`);
    if (status !== 200) {
      body.replaceChildren(errorState(status, data, user));
      return;
    }

    title.textContent = `Colaborador ${data.matricula}`;
    const list = el('dl', { class: 'pf-details' });
    for (const field of FIELDS) {
      const value = field.type === 'date' ? formatDate(data[field.key]) : (data[field.key] ?? '—');
      list.append(el('dt', {}, [field.label]), el('dd', {}, [value === '' ? '—' : value]));
    }

    list.append(el('dt', {}, ['Situação']), el('dd', {}, [STATUS_LABELS[data.situacao] ?? '—']));
    const actions = el('div', { class: 'pf-detail-actions' }, [backToList()]);
    if (data.podeEditar) {
      actions.append(
        el('a', { href: `/colaboradores/${encodeURIComponent(id)}/editar`, 'data-link': '', class: 'pf-button pf-button--view' }, [
          'Editar',
        ]),
      );
      if (data.situacao !== 'desligado') {
        actions.append(terminateButton(data));
      }
    }

    body.replaceChildren(list, ...(data.podeEditar ? [d10Notice(user?.d10)] : []), actions);
    // F37: só para quem tem "auditoria × ver" (P-40 provisória: ADMIN e DP). A API confere de novo (403).
    if ((user?.permissions ?? []).includes('audit:view')) {
      body.append(historySection(id));
    }
  }

  /** Desligar: confirmação em diálogo (Esc cancela; o foco volta ao botão). Sem data nem motivo (P-38). */
  function terminateButton(data) {
    const open = el('button', { type: 'button', class: 'pf-button pf-button--danger' }, ['Desligar']);
    const message = el('div', { class: 'pf-dialog-message', role: 'alert' });
    const confirm = el('button', { type: 'button', class: 'pf-button pf-button--danger' }, ['Desligar']);
    const cancel = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Cancelar']);
    const dialog = el('dialog', { class: 'pf-dialog', 'aria-labelledby': 'pf-desligar-titulo' }, [
      el('h2', { id: 'pf-desligar-titulo' }, [`Desligar o colaborador ${data.matricula}?`]),
      el('p', {}, ['A situação passa a "Desligado". Nesta fase não há data nem motivo do desligamento (P-38).']),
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
      confirm.textContent = 'Desligando…';
      const { status, body: result } = await requestJson('POST', `/api/colaboradores/${encodeURIComponent(id)}/desligar`, {
        versao: data.versao,
      });
      if (status === 200) {
        dialog.close();
        navigate(`/colaboradores/${encodeURIComponent(id)}`, { notice: `Colaborador desligado. ${SAVED}` });
        return;
      }

      confirm.disabled = false;
      confirm.textContent = 'Desligar';
      message.replaceChildren(stateView('error', result?.error ?? 'Não foi possível desligar agora. Tente novamente.'));
    });
    return el('span', {}, [open, dialog]);
  }

  load();
  return [title, ...(notice ? [notice] : []), body];
}

// ---------------------------------------------------------------- Cadastro e edição
/** @param {string|null} id null = novo @param {{ user: object, navigate: Function }} context */
export function collaboratorFormPage(id, { user, navigate }) {
  const isNew = id === null;
  const title = el('h1', {}, [isNew ? 'Novo colaborador' : 'Editar colaborador']);
  const container = el('div', { class: 'pf-form-page' }, [stateView('loading', 'Carregando…')]);

  if (isNew && !(user?.permissions ?? []).includes('collaborators:create')) {
    container.replaceChildren(stateView('denied', 'Você não tem permissão para cadastrar colaboradores.', [wayBack(user)]));
    return [title, container];
  }

  async function start() {
    if (isNew) {
      render({ situacao: 'ativo' }, null);
      return;
    }

    const { status, body } = await requestJson('GET', `/api/colaboradores/${encodeURIComponent(id)}`);
    if (status !== 200) {
      container.replaceChildren(errorState(status, body, user));
      return;
    }

    if (!body.podeEditar) {
      container.replaceChildren(stateView('denied', 'Você não tem permissão para editar colaboradores.', [wayBack(user)]));
      return;
    }

    title.textContent = `Editar colaborador ${body.matricula}`;
    render(body, body.versao);
  }

  function render(values, version) {
    const summary = el('div', { class: 'pf-form-summary', role: 'alert' });
    const form = el('form', { class: 'pf-form', novalidate: '' }); // validação é do servidor (lição B7)
    const inputs = {};
    for (const field of FIELDS) {
      const inputId = `pf-campo-${field.key}`;
      const errorId = `${inputId}-erro`;
      const hintId = `${inputId}-dica`;
      const input = el('input', {
        id: inputId,
        name: field.key,
        type: field.type,
        maxlength: field.type === 'text' ? '200' : '10',
        value: values[field.key] ?? '',
        'aria-describedby': [field.hint ? hintId : null, errorId].filter(Boolean).join(' '),
        ...(field.required ? { 'aria-required': 'true' } : {}),
      });
      inputs[field.key] = input;
      form.append(
        el('div', { class: 'pf-field' }, [
          el('label', { for: inputId }, [field.label, field.required ? '' : ' (opcional)']),
          ...(field.hint ? [el('p', { id: hintId, class: 'pf-field-hint' }, [field.hint])] : []),
          input,
          el('p', { id: errorId, class: 'pf-field-error', hidden: '' }),
        ]),
      );
    }

    // Situação: ativo ou afastado (desligar é ação própria). Um desligado mantém a situação (readmissão: P-37).
    const statusId = 'pf-campo-situacao';
    let statusControl;
    if (values.situacao === 'desligado') {
      statusControl = el('p', { id: statusId, class: 'pf-field-static' }, ['Desligado (a readmissão depende de decisão — P-37)']);
    } else {
      statusControl = el('select', { id: statusId, name: 'situacao', 'aria-describedby': `${statusId}-erro` }, [
        el('option', { value: 'ativo' }, ['Ativo']),
        el('option', { value: 'afastado' }, ['Afastado']),
      ]);
      statusControl.value = values.situacao ?? 'ativo';
      inputs.situacao = statusControl;
    }

    form.append(
      el('div', { class: 'pf-field' }, [
        el(
          values.situacao === 'desligado' ? 'span' : 'label',
          values.situacao === 'desligado' ? { class: 'pf-field-label' } : { for: statusId },
          ['Situação'],
        ),
        statusControl,
        el('p', { id: `${statusId}-erro`, class: 'pf-field-error', hidden: '' }),
      ]),
    );

    const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, [isNew ? 'Cadastrar' : 'Salvar alterações']);
    save.disabled = writesBlocked(user);
    const cancelHref = isNew ? listHref() : `/colaboradores/${encodeURIComponent(id)}`;
    form.append(
      d10Notice(user?.d10),
      el('div', { class: 'pf-form-actions' }, [
        el('a', { href: cancelHref, 'data-link': '', class: 'pf-button pf-button--cancel' }, ['Cancelar']),
        save,
      ]),
    );

    // A mensagem do campo some ao corrigir (lição B7).
    for (const [key, input] of Object.entries(inputs)) {
      input.addEventListener('input', () => clearError(key));
    }

    function clearError(key) {
      const input = inputs[key];
      const error = form.querySelector(`#pf-campo-${key}-erro`);
      input?.removeAttribute('aria-invalid');
      if (error) {
        error.hidden = true;
        error.textContent = '';
      }
    }

    /** Mensagem geral (sem campo): no resumo do topo. */
    function showError(message) {
      summary.replaceChildren(stateView('error', message));
      summary.focus();
    }

    /**
     * Todos os erros de uma vez (QA de 09/10/2026): cada campo marcado com a sua mensagem, um resumo no topo com links
     * para os campos e o foco no primeiro campo com erro.
     */
    function showFieldErrors(errors, fallback) {
      const marked = errors.filter((item) => inputs[item.campo]);
      for (const item of marked) {
        const error = form.querySelector(`#pf-campo-${item.campo}-erro`);
        inputs[item.campo].setAttribute('aria-invalid', 'true');
        error.textContent = item.mensagem;
        error.hidden = false;
      }

      if (marked.length === 0) {
        showError(fallback);
        return;
      }

      const links = marked.map((item) => {
        const link = el('a', { href: `#pf-campo-${item.campo}` }, [item.mensagem]);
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

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (save.disabled) return;
      for (const key of Object.keys(inputs)) clearError(key);
      summary.replaceChildren();
      const payload = {};
      for (const field of FIELDS) payload[field.key] = inputs[field.key].value;
      payload.situacao = inputs.situacao ? inputs.situacao.value : 'desligado';
      if (!isNew) payload.versao = version;

      save.disabled = true;
      const label = save.textContent;
      save.textContent = 'Salvando…';
      const { status, body } = isNew
        ? await requestJson('POST', '/api/colaboradores', payload)
        : await requestJson('PUT', `/api/colaboradores/${encodeURIComponent(id)}`, payload);
      save.textContent = label;
      save.disabled = false;

      if (status === 200 || status === 201) {
        // Salvar sem mudança não grava nada nem cria item no histórico (F37).
        navigate(`/colaboradores/${encodeURIComponent(body.id)}`, { notice: body.semMudanca ? 'Nenhuma alteração para salvar.' : SAVED });
        return;
      }

      if (status === 409 && body.codigo === 'conflito') {
        const reload = el('button', { type: 'button', class: 'pf-button' }, ['Recarregar os dados']);
        reload.addEventListener('click', () => start());
        summary.replaceChildren(stateView('error', body.error, [reload]));
        return;
      }

      if (status === 0) {
        showError('Não foi possível conectar ao servidor. Nada foi gravado; tente novamente.');
        return;
      }

      const fallback = body.error ?? 'Não foi possível gravar. Tente novamente.';
      showFieldErrors(body.erros ?? (body.campo ? [{ campo: body.campo, mensagem: fallback }] : []), fallback);
    });

    summary.setAttribute('tabindex', '-1');
    container.replaceChildren(summary, form);
  }

  start();
  return [title, container];
}

// ---------------------------------------------------------------- Histórico (F37)
/**
 * "Histórico de alterações" do colaborador: lista semântica, a mais recente primeiro, 20 por vez ("Carregar mais").
 * Só apresentação do que o servidor devolve (rótulos, datas e login já formatados; nunca id nem chave interna).
 * @param {string} id
 */
function historySection(id) {
  const list = el('ol', { class: 'pf-history-list' });
  const status = el('div', { class: 'pf-history-status', 'aria-live': 'polite' });
  const more = el('button', { type: 'button', class: 'pf-button pf-button--cancel', hidden: '' }, ['Carregar mais']);
  const section = el('section', { class: 'pf-history', 'aria-labelledby': 'pf-historico-titulo' }, [
    el('h2', { id: 'pf-historico-titulo' }, ['Histórico de alterações']),
    status,
    list,
    more,
  ]);
  let page = 0;

  async function load() {
    more.disabled = true;
    status.replaceChildren(stateView('loading', 'Carregando o histórico…'));
    const { status: code, body } = await requestJson('GET', `/api/colaboradores/${encodeURIComponent(id)}/historico?pagina=${page + 1}`);
    more.disabled = false;
    if (code !== 200) {
      const retry = el('button', { type: 'button', class: 'pf-button' }, ['Tentar novamente']);
      retry.addEventListener('click', () => load());
      status.replaceChildren(stateView('error', body?.error ?? 'Não foi possível carregar o histórico.', [retry]));
      return;
    }

    page = body.pagina;
    status.replaceChildren();
    if (body.total === 0) {
      status.replaceChildren(el('p', { class: 'pf-muted' }, ['Nenhuma alteração registrada.']));
    }

    const items = body.itens.map(historyItem);
    list.append(...items);
    more.hidden = !body.temMais;
    if (page > 1 && items[0]) {
      items[0].focus(); // "Carregar mais": o foco vai para o primeiro item novo
    }
  }

  more.addEventListener('click', () => load());
  load();
  return section;
}

/** Um item do histórico: o quê, quando, quem, aviso da D10 e as mudanças (de → para; no cadastro, valores iniciais). */
function historyItem(item) {
  const isCreation = item.mudancas.length > 0 && item.mudancas.every((change) => change.antes === null);
  const head = el('p', { class: 'pf-history-head' }, [
    el('strong', {}, [item.operacao]),
    ' · ',
    el('time', { datetime: item.quandoIso }, [item.quando]),
    ' · por ',
    item.quem,
  ]);
  const changes = el('dl', { class: 'pf-history-changes' });
  for (const change of item.mudancas) {
    const value = isCreation
      ? el('dd', {}, [change.depois])
      : el('dd', { class: 'pf-history-change' }, [
          el('span', { class: 'pf-history-from' }, [el('span', { class: 'pf-history-label' }, ['de ']), change.antes]),
          el('span', { class: 'pf-history-arrow', 'aria-hidden': 'true' }, [' → ']),
          el('span', { class: 'pf-history-to' }, [el('span', { class: 'pf-history-label' }, ['para ']), change.depois]),
        ]);
    changes.append(el('dt', {}, [change.campo]), value);
  }

  return el('li', { class: 'pf-history-item', tabindex: '-1' }, [
    head,
    ...(item.aplicadaDireto ? [el('p', { class: 'pf-history-d10' }, ['Aplicada direto (dupla checagem ainda não implementada)'])] : []),
    ...(isCreation ? [el('p', { class: 'pf-history-note' }, ['Valores iniciais:'])] : []),
    item.mudancas.length > 0 ? changes : el('p', { class: 'pf-muted' }, ['Sem mudança nos campos da tela.']),
  ]);
}
