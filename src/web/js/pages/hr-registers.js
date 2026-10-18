// 1.1-B (36) — Cadastros do RH em lista: índice, lista (grid F38), novo, detalhe (com histórico) e alteração. Toda alteração
// vira pedido na fila e outra pessoa do RH aprova (P-125). Sem regra aqui: o servidor confere, decide e registra.
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { createGrid, lastListKey } from '../components/grid.js';
import { d10Notice } from '../components/d10.js';
import { historySection } from '../components/history.js';
import { requestJson } from '../api.js';
import { APP_NAME } from '../routes.js';

/** QA da B: o título da aba é o nome da tela ("Nova etiqueta", "Feriado: Natal (teste)", "Feriados"). */
const setTitle = (text) => {
  document.title = `${text} · ${APP_NAME}`;
};
const capitalize = (text) => text.charAt(0).toLocaleUpperCase('pt-BR') + text.slice(1);

const SENT = 'Enviado para aprovação (outra pessoa do RH). A lista só muda depois de aprovada.';
const UNCHANGED = 'Nenhuma alteração para enviar.';
const base = (register) => `/cadastros-rh/${register}`;
/** Plural de cada cadastro pelo endereço (a lista guarda o último filtro com esse nome). */
const PLURALS = Object.freeze({
  'etiquetas-regime': 'etiquetas',
  'tipos-feriado': 'tipos de feriado',
  feriados: 'feriados',
  'tipos-efeito': 'tipos de efeito',
});
const api = (register) => `/api/cadastros-rh/${register}`;

function listHref(register) {
  try {
    return `${base(register)}${window.sessionStorage.getItem(lastListKey(PLURALS[register] ?? register)) ?? ''}`;
  } catch {
    return base(register);
  }
}

const backToList = (register) => el('a', { href: listHref(register), 'data-link': '', class: 'pf-back-link' }, ['‹ Voltar à lista']);
const backToIndex = () => el('a', { href: '/cadastros-rh', 'data-link': '', class: 'pf-back-link' }, ['‹ Cadastros do RH']);

function errorState(status, body, register) {
  const back = register ? [backToList(register)] : [backToIndex()];
  if (status === 403) return stateView('denied', 'Você não tem permissão para este cadastro.', back);
  if (status === 404) return stateView('notFound', 'Item não encontrado.', back);
  return stateView('error', body?.error ?? 'Não foi possível carregar. Verifique a conexão e tente novamente.', back);
}

/** Rótulo, aviso e permissões do cadastro (a primeira página da lista, pequena). */
const loadMeta = (register) => requestJson('GET', `${api(register)}?tamanho=5`);

// ---------------------------------------------------------------- Índice
export function hrRegistersPage() {
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando os cadastros…')]);
  requestJson('GET', '/api/cadastros-rh').then(({ status, body: data }) => {
    if (status !== 200) {
      body.replaceChildren(errorState(status, data));
      return;
    }

    body.replaceChildren(
      el('p', { class: 'pf-d10', role: 'note' }, [
        'Cadastros mantidos pelo RH (parametrização, 36). Toda inclusão, alteração ou inativação vai para aprovação de outra pessoa do RH e fica no histórico. Nada é excluído: inativa-se.',
      ]),
      el(
        'ul',
        { class: 'pf-register-list' },
        data.cadastros.map((item) =>
          el('li', { class: 'pf-block' }, [
            el('h2', {}, [el('a', { href: base(item.chave), 'data-link': '' }, [item.rotulo])]),
            el('p', { class: 'pf-muted' }, [`${item.total} ${item.total === 1 ? 'item' : 'itens'}. ${item.aviso}`]),
          ]),
        ),
      ),
    );
  });
  return [el('h1', {}, ['Cadastros do RH']), body];
}

// ---------------------------------------------------------------- Lista
export function hrRegisterListPage(register, { takeFlash }) {
  const title = el('h1', {}, ['Cadastro do RH']);
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando…')]);
  loadMeta(register).then(({ status: code, body: data }) => {
    if (code !== 200) {
      body.replaceChildren(errorState(code, data));
      return;
    }

    const { rotulo, plural, singular, genero, aviso } = data.cadastro;
    title.textContent = rotulo;
    setTitle(rotulo);
    body.replaceChildren(
      el('p', { class: 'pf-muted' }, [aviso]),
      createGrid({
        endpoint: api(register),
        exportEndpoint: `${api(register)}.csv`,
        label: plural,
        singular,
        gender: genero,
        emptyText: `Nenhum${genero === 'f' ? 'a' : ''} ${singular} cadastrad${genero === 'f' ? 'a' : 'o'} ainda.`,
        primaryAction: data.podeEditar
          ? el('a', { href: `${base(register)}/novo`, 'data-link': '', class: 'pf-button pf-button--confirm' }, [
              `Nov${genero === 'f' ? 'a' : 'o'} ${singular}`,
            ])
          : null,
        rowAction: (item) =>
          el(
            'a',
            {
              href: `${base(register)}/${encodeURIComponent(item.id)}`,
              'data-link': '',
              class: 'pf-button pf-button--view pf-button--small',
            },
            ['Visualizar', el('span', { class: 'pf-visually-hidden' }, [` ${item.nome}`])],
          ),
      }),
      backToIndex(),
    );
  });
  return [title, status.node, body];
}

// ---------------------------------------------------------------- Formulário (novo e alteração)
function field(id, label, control, hint = null) {
  return el('div', { class: 'pf-field' }, [
    el('label', { for: id }, [label]),
    ...(hint ? [el('p', { class: 'pf-muted', id: `${id}-dica` }, [hint])] : []),
    control,
    el('p', { id: `${id}-erro`, class: 'pf-field-error', hidden: '' }),
  ]);
}

const input = (id, attrs = {}) => el('input', { id, type: 'text', 'aria-describedby': `${id}-erro`, ...attrs });
const select = (id, options, value) => {
  const node = el(
    'select',
    { id, 'aria-describedby': `${id}-erro` },
    options.map((option) => el('option', { value: option.value }, [option.label])),
  );
  node.value = value ?? '';
  return node;
};

/** Controles do formulário de cada cadastro. */
function buildControls(register, values, options) {
  const controls = { nome: input('pf-cad-nome', { maxlength: '100', value: values.nome ?? '' }) };
  const nodes = [field('pf-cad-nome', 'Nome', controls.nome)];
  if (register === 'feriados') {
    controls.data = input('pf-cad-data', { type: 'date', value: values.data ?? '' });
    const weekday = el('p', { class: 'pf-muted', 'aria-live': 'polite' }, ['']);
    const showWeekday = () => {
      const value = controls.data.value;
      weekday.hidden = !value; // sem data, a linha some (não deixa um vão no formulário)
      weekday.textContent = value
        ? `Dia da semana: ${new Date(`${value}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'long', timeZone: 'UTC' })}`
        : '';
    };
    controls.data.addEventListener('input', showWeekday);
    showWeekday();
    controls.tipo = select(
      'pf-cad-tipo',
      [{ value: '', label: 'Escolha o tipo' }, ...options.tipos.map((tipo) => ({ value: tipo.id, label: tipo.nome }))],
      values.tipo,
    );
    controls.abrangencia = select(
      'pf-cad-abrangencia',
      [
        { value: '', label: 'Escolha a abrangência' },
        { value: 'empresa', label: 'Empresa' },
        { value: 'filial', label: 'Filial' },
        { value: 'local', label: 'Local' },
      ],
      values.abrangencia,
    );
    controls.abrangenciaCodigo = select('pf-cad-abrangencia-codigo', [], '');
    const fillScope = (selected) => {
      const level = controls.abrangencia.value;
      const list = level ? options.abrangencias[level] : [];
      controls.abrangenciaCodigo.replaceChildren(
        el('option', { value: '' }, [level ? 'Escolha' : 'Escolha antes a abrangência']),
        ...list.map((option) => el('option', { value: option.codigo }, [option.rotulo])),
      );
      controls.abrangenciaCodigo.value = selected ?? '';
    };
    controls.abrangencia.addEventListener('change', () => fillScope(''));
    fillScope(values.abrangenciaCodigo);
    nodes.push(
      field('pf-cad-data', 'Data', controls.data),
      weekday,
      field(
        'pf-cad-tipo',
        'Tipo',
        controls.tipo,
        options.tipos.length === 0 ? 'Nenhum tipo de feriado ativo: cadastre antes em "Tipos de feriado".' : null,
      ),
      field(
        'pf-cad-abrangencia',
        'Abrangência',
        controls.abrangencia,
        'Empresa, filial ou Local, da cópia dos centros de custo. Feriado municipal vale só para o Local do município.',
      ),
      field('pf-cad-abrangencia-codigo', 'Qual', controls.abrangenciaCodigo),
    );
  }

  if (register === 'tipos-efeito') {
    controls.descricao = el(
      'textarea',
      { id: 'pf-cad-descricao', maxlength: '500', rows: '4', 'aria-describedby': 'pf-cad-descricao-erro' },
      [values.descricao ?? ''],
    );
    nodes.push(field('pf-cad-descricao', 'Descrição (opcional)', controls.descricao));
  }

  return { controls, nodes };
}

export function hrRecordFormPage(register, id, { user, navigate }) {
  const title = el('h1', {}, [id ? 'Alterar item' : 'Novo item']);
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando o formulário…')]);

  async function load() {
    const [meta, opts, detail] = await Promise.all([
      loadMeta(register),
      requestJson('GET', `${api(register)}/opcoes`),
      id ? requestJson('GET', `${api(register)}/${encodeURIComponent(id)}`) : Promise.resolve({ status: 200, body: null }),
    ]);
    const failed = [meta, opts, detail].find((result) => result.status !== 200);
    if (failed) {
      body.replaceChildren(errorState(failed.status, failed.body, register));
      return;
    }

    const { rotulo, singular, genero } = meta.body.cadastro;
    title.textContent = id ? `Alterar ${singular}` : `Nov${genero === 'f' ? 'a' : 'o'} ${singular}`;
    setTitle(id ? `Alterar ${singular}: ${detail.body.campos.nome}` : title.textContent);
    if (!meta.body.podeEditar) {
      body.replaceChildren(stateView('denied', `Só quem mantém "${rotulo}" pode incluir ou alterar.`, [backToList(register)]));
      return;
    }

    const region = createStatusRegion();
    const { controls, nodes } = buildControls(register, detail.body?.campos ?? {}, opts.body);
    const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Enviar para aprovação']);
    const form = el('form', { class: 'pf-form', novalidate: '' }, [
      d10Notice(user?.d10, 'Quem aprova: outra pessoa do RH (P-125).'),
      region.node,
      ...nodes,
      el('div', { class: 'pf-form-actions' }, [save, backToList(register)]),
    ]);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (save.disabled) return;
      region.clear();
      save.disabled = true;
      const values = Object.fromEntries(Object.entries(controls).map(([key, control]) => [key, control.value]));
      const { status: code, body: result } = id
        ? await requestJson('PUT', `${api(register)}/${encodeURIComponent(id)}`, { ...values, versao: detail.body.versao })
        : await requestJson('POST', api(register), values);
      save.disabled = false;
      if (code === 202) return navigate(base(register), { notice: SENT });
      if (code === 200) return navigate(id ? `${base(register)}/${encodeURIComponent(id)}` : base(register), { notice: UNCHANGED });
      if (code === 400 && result?.erros?.length) {
        region.fieldErrors({
          errors: result.erros,
          inputs: controls,
          idOf: (campo) => controls[campo]?.id ?? campo,
          fallback: result.error,
        });
        return undefined;
      }

      const link =
        code === 409 && result?.aprovacao
          ? [el('a', { href: `/aprovacoes/${encodeURIComponent(result.aprovacao)}`, 'data-link': '' }, ['Ver o pedido pendente'])]
          : [];
      region.error(result?.error ?? 'Não foi possível enviar agora.', link);
      return undefined;
    });
    body.replaceChildren(form);
  }

  load();
  return [title, body];
}

// ---------------------------------------------------------------- Detalhe
export function hrRecordDetailPage(register, id, { navigate, takeFlash }) {
  const title = el('h1', {}, ['Item do cadastro']);
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando…')]);

  async function load() {
    const [{ status: code, body: item }, meta] = await Promise.all([
      requestJson('GET', `${api(register)}/${encodeURIComponent(id)}`),
      loadMeta(register),
    ]);
    if (code !== 200 || meta.status !== 200) {
      body.replaceChildren(errorState(code !== 200 ? code : meta.status, code !== 200 ? item : meta.body, register));
      return;
    }

    title.textContent = item.campos.nome;
    setTitle(`${capitalize(meta.body.cadastro.singular)}: ${item.campos.nome}`);
    const region = createStatusRegion();
    const toggle = el('button', { type: 'button', class: item.ativo ? 'pf-button pf-button--danger' : 'pf-button' }, [
      item.ativo ? 'Inativar' : 'Reativar',
    ]);
    // QA da B: confirmação antes de enviar, no mesmo diálogo de "Inativar usuário" (foco em Cancelar; Esc cancela).
    const singular = meta.body.cadastro.singular;
    const confirm = el('button', { type: 'button', class: item.ativo ? 'pf-button pf-button--danger' : 'pf-button pf-button--confirm' }, [
      item.ativo ? 'Inativar' : 'Reativar',
    ]);
    const cancel = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Cancelar']);
    const dialog = el('dialog', { class: 'pf-dialog', 'aria-labelledby': 'pf-cad-situacao-titulo' }, [
      el('h2', { id: 'pf-cad-situacao-titulo' }, [`${item.ativo ? 'Inativar' : 'Reativar'} ${singular} "${item.campos.nome}"?`]),
      el('p', {}, [
        item.ativo
          ? 'Vai para aprovação de outra pessoa do RH. Aprovado, o item deixa de ser oferecido nas escolhas; nada é excluído e o histórico fica.'
          : 'Vai para aprovação de outra pessoa do RH. Aprovado, o item volta a ser oferecido nas escolhas.',
      ]),
      el('div', { class: 'pf-dialog-actions' }, [cancel, confirm]),
    ]);
    toggle.addEventListener('click', () => {
      dialog.showModal();
      cancel.focus();
    });
    cancel.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => toggle.focus());
    confirm.addEventListener('click', async () => {
      region.clear();
      confirm.disabled = true;
      dialog.close();
      const { status: result, body: data } = await requestJson('PUT', `${api(register)}/${encodeURIComponent(id)}/situacao`, {
        ativo: !item.ativo,
        versao: item.versao,
      });
      confirm.disabled = false;
      if (result === 202) return navigate(base(register), { notice: SENT });
      const link =
        result === 409 && data?.aprovacao
          ? [el('a', { href: `/aprovacoes/${encodeURIComponent(data.aprovacao)}`, 'data-link': '' }, ['Ver o pedido pendente'])]
          : [];
      region.error(data?.error ?? 'Não foi possível enviar agora.', link);
      return undefined;
    });
    body.replaceChildren(
      el('p', { class: 'pf-muted' }, [meta.body.cadastro.rotulo]),
      region.node,
      el('dl', { class: 'pf-details' }, [
        ...item.exibicao.flatMap((entry) => [el('dt', {}, [entry.rotulo]), el('dd', {}, [entry.valor])]),
        el('dt', {}, ['Situação']),
        el('dd', {}, [item.ativo ? 'Ativo' : 'Inativo']),
      ]),
      ...(item.podeEditar
        ? [
            el('div', { class: 'pf-detail-actions' }, [
              el(
                'a',
                { href: `${base(register)}/${encodeURIComponent(id)}/editar`, 'data-link': '', class: 'pf-button pf-button--confirm' },
                ['Alterar'],
              ),
              toggle,
              dialog,
            ]),
          ]
        : []),
      ...(item.podeVerHistorico ? [historySection(`${api(register)}/${encodeURIComponent(id)}/historico`)] : []),
      backToList(register),
    );
  }

  load();
  return [title, status.node, body];
}
