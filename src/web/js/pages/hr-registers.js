// 1.1-B (36) — Cadastros do RH em lista: índice, lista (grid F38), novo, detalhe (com histórico) e alteração. Toda alteração
// vira pedido na fila e outra pessoa do RH aprova (P-125). Sem regra aqui: o servidor confere, decide e registra.
import { openInline } from '../components/inline-dialog.js';
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { createGrid, lastListKey } from '../components/grid.js';
import { d10Notice } from '../components/d10.js';
import { historySection } from '../components/history.js';
import { requestJson, uploadFile } from '../api.js';
import { APP_NAME } from '../routes.js';

/** QA da B: o título da aba é o nome da tela ("Nova etiqueta", "Feriado: Natal (teste)", "Feriados"). */
const setTitle = (text) => {
  document.title = `${text} · ${APP_NAME}`;
};
const capitalize = (text) => text.charAt(0).toLocaleUpperCase('pt-BR') + text.slice(1);

/** QA da F1 (T1): quem aprova depende do cadastro — a lista "Aguardando" é aprovada pela Diretoria, não pelo RH. */
const APPROVER = (register) =>
  register === 'aguardando' ? 'outra pessoa com "Lista Aguardando × aprovar" (no início, a Diretoria)' : 'outra pessoa do RH';
const SENT = (register) => `Enviado para aprovação (${APPROVER(register)}). A lista só muda depois de aprovada.`;
const UNCHANGED = 'Nenhuma alteração para enviar.';
const base = (register) => `/cadastros-rh/${register}`;
/** Plural de cada cadastro pelo endereço (a lista guarda o último filtro com esse nome). */
const PLURALS = Object.freeze({
  'etiquetas-regime': 'etiquetas',
  'tipos-feriado': 'tipos de feriado',
  feriados: 'feriados',
  'tipos-efeito': 'tipos de efeito',
  'tipos-ausencia': 'tipos de ausência', // Onda 2 / B3
  'motivos-justificativa': 'motivos de justificativa', // Onda 2 / B5
  'pontos-acesso': 'pontos de acesso', // Onda 3 / O3-1
  'de-para-centros-custo': 'correspondências',
  aguardando: 'itens', // 1.1-F1
});
const api = (register) => `/api/cadastros-rh/${register}`;
const MAPPING_SLUG = 'de-para-centros-custo';
// 1.1-F1 (AA-15): a lista "Aguardando" e o catálogo de telas (o mesmo do servidor)
const AWAITING_SLUG = 'aguardando';
const AWAITING_SCREENS = Object.freeze([
  ['colaboradores', 'Colaboradores'],
  ['importacao', 'Importar colaboradores'],
  ['centros-custo', 'Centros de custo'],
  ['organograma', 'Organograma'],
  ['gestores-centro-custo', 'Gestores de centro de custo'],
  ['de-para', 'DE → PARA'],
  ['empresas', 'Empresas do grupo'],
  ['cargos', 'Cargos e salários'],
  ['pendencias', 'Pendências'],
]);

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
        'Cadastros mantidos pelo RH (parametrização, 36). Toda inclusão, alteração ou inativação vai para aprovação de outra pessoa do RH e fica no histórico. Nada é excluído: inativa-se. A lista "Aguardando" é mantida pelo ADMIN e aprovada pela Diretoria.',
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
          ? el('span', { class: 'pf-grid-actions' }, [
              el('a', { href: `${base(register)}/novo`, 'data-link': '', class: 'pf-button pf-button--confirm' }, [
                `Nov${genero === 'f' ? 'a' : 'o'} ${singular}`,
              ]),
              // 1.1-A10 (DP-3): o DE → PARA também entra por planilha (um pedido para o lote)
              ...(register === MAPPING_SLUG
                ? [el('a', { href: `${base(register)}/planilha`, 'data-link': '', class: 'pf-button' }, ['Carregar planilha'])]
                : []),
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
  const awaiting = register === AWAITING_SLUG;
  const controls = { nome: input('pf-cad-nome', { maxlength: '100', value: values.nome ?? '' }) };
  // 1.1-A10: no DE → PARA, o "nome" é o Departamento do Alterdata, como vem na folha. 1.1-F1: na lista "Aguardando", o que falta.
  const nameLabel =
    register === 'de-para-centros-custo' ? 'Departamento do Alterdata (como vem na folha)' : awaiting ? 'O que falta' : 'Nome';
  const nodes = [field('pf-cad-nome', nameLabel, controls.nome, awaiting ? 'Ex.: CPF dos colaboradores — 762 prontos para carga.' : null)];
  if (awaiting) buildAwaitingControls(controls, nodes, values);
  if (register === 'de-para-centros-custo') {
    controls.centroCusto = select(
      'pf-cad-centro-custo',
      [
        { value: '', label: 'Escolha o centro de custo' },
        ...options.centrosCusto.map((center) => ({ value: center.codigo, label: center.rotulo })),
      ],
      values.centroCusto,
    );
    nodes.push(field('pf-cad-centro-custo', 'Centro de custo do Vértice (ativo na cópia)', controls.centroCusto));
  }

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
    // 1.1-C4.2 (P-123): os campos do efeito. Os dias só aparecem com o Sim.
    const yesNoControl = (key, label) => {
      controls[key] = select(
        `pf-cad-${key}`,
        [
          { value: 'nao', label: 'Não' },
          { value: 'sim', label: 'Sim' },
        ],
        values[key] ?? 'nao',
      );
      nodes.push(field(`pf-cad-${key}`, label, controls[key]));
    };
    const daysControl = (key, label, toggle, max) => {
      controls[key] = input(`pf-cad-${key}`, { inputmode: 'numeric', maxlength: '3', value: values[key] ?? '' });
      const node = field(`pf-cad-${key}`, `${label} (1 a ${max})`, controls[key]);
      const show = () => {
        node.hidden = controls[toggle].value !== 'sim';
      };
      controls[toggle].addEventListener('change', show);
      show();
      nodes.push(node);
    };
    yesNoControl('geraFalta', 'Gera falta no ponto');
    yesNoControl('descontaBeneficios', 'Desconta VA, VT e refeição');
    yesNoControl('debitaFerias', 'Debita do saldo de férias');
    daysControl('diasFerias', 'Quantos dias debita das férias', 'debitaFerias', 30);
    yesNoControl('exigeCompensacao', 'Exige compensação');
    daysControl('prazoCompensacao', 'Prazo para compensar, em dias', 'exigeCompensacao', 365);
  }

  // Onda 2 / B3 (04): tipos de ausência. Nenhuma escolha vem marcada: o RH decide em cada tipo (ON2-1, ON2-2, ON2-3, ON2-8).
  if (register === 'tipos-ausencia') {
    controls.descricao = el(
      'textarea',
      { id: 'pf-cad-descricao', maxlength: '500', rows: '3', 'aria-describedby': 'pf-cad-descricao-erro' },
      [values.descricao ?? ''],
    );
    nodes.push(field('pf-cad-descricao', 'Descrição (opcional)', controls.descricao));
    const choice = (key, label, options) => {
      controls[key] = select(`pf-cad-${key}`, [{ value: '', label: 'Escolha' }, ...options], values[key] ?? '');
      nodes.push(field(`pf-cad-${key}`, label, controls[key]));
    };
    const yesNo = [
      { value: 'sim', label: 'Sim' },
      { value: 'nao', label: 'Não' },
    ];
    choice('exigeAnexo', 'Exige anexo', yesNo);
    choice('usaSaldoFerias', 'Usa o saldo de férias', yesNo);
    choice('contagem', 'Contagem dos dias', [
      { value: 'corridos', label: 'Dias corridos' },
      { value: 'uteis', label: 'Dias úteis (sem fim de semana, feriado e dia emendado)' },
    ]);
    choice('primeiraAprovacao', 'Quem aprova primeiro (depois, o DP)', [
      { value: 'gestor', label: 'Gestor do centro de custo' },
      { value: 'rh', label: 'RH' },
    ]);
  }

  // Onda 3 / O3-1 (07): pontos de acesso. Nenhuma escolha vem marcada; tipos e unidades ainda dependem de confirmação.
  if (register === 'pontos-acesso') {
    const choice = (key, label, options) => {
      controls[key] = select(`pf-cad-${key}`, [{ value: '', label: 'Escolha' }, ...options], values[key] ?? '');
      nodes.push(field(`pf-cad-${key}`, label, controls[key]));
    };
    choice('tipo', 'Tipo da barreira', [
      { value: 'portico', label: 'Pórtico' },
      { value: 'portaria-interna', label: 'Portaria interna (P2)' },
      { value: 'recepcao', label: 'Recepção' },
      { value: 'sala-adm', label: 'Sala ADM' },
    ]);
    choice('unidade', 'Unidade', [
      { value: 'anhanguera', label: 'Anhanguera' },
      { value: 'ceagesp', label: 'Ceagesp' },
    ]);
    choice('indica', 'A passagem mostra que a pessoa está', [
      { value: 'site', label: 'No site (chegou à unidade)' },
      { value: 'posto', label: 'No posto (no local de trabalho)' },
    ]);
    controls.codigoP2p = input('pf-cad-codigoP2p', { maxlength: '64', value: values.codigoP2p ?? '' });
    nodes.push(
      field(
        'pf-cad-codigoP2p',
        'Código no P2P (opcional)',
        controls.codigoP2p,
        'O identificador da barreira no P2P. Fica em branco até a integração com o P2P existir.',
      ),
    );
  }

  return { controls, nodes };
}

/** 1.1-F1 (AA-15): de quem, de onde, desde quando, situação e as telas em que o aviso aparece. */
function buildAwaitingControls(controls, nodes, values) {
  controls.deQuem = input('pf-cad-deQuem', { maxlength: '100', value: values.deQuem ?? '' });
  nodes.push(field('pf-cad-deQuem', 'De quem', controls.deQuem, 'Ex.: Meire.'));
  controls.deOnde = input('pf-cad-deOnde', { maxlength: '200', value: values.deOnde ?? '' });
  nodes.push(field('pf-cad-deOnde', 'De onde', controls.deOnde, 'Ex.: relatório do Alterdata.'));
  // revisão: a data de hoje no horário local (toISOString daria o dia seguinte depois das 21h em Brasília)
  const today = new Date();
  const localToday = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  controls.desde = input('pf-cad-desde', { type: 'date', value: values.desde ?? localToday });
  nodes.push(field('pf-cad-desde', 'Desde', controls.desde));
  controls.situacao = select(
    'pf-cad-situacao',
    [
      { value: 'aguardando', label: 'Aguardando (o aviso aparece nas telas)' },
      { value: 'resolvido', label: 'Resolvido (o aviso some)' },
    ],
    values.situacao ?? 'aguardando',
  );
  nodes.push(field('pf-cad-situacao', 'Situação', controls.situacao));
  const chosen = new Set(values.telas ?? []);
  const boxes = AWAITING_SCREENS.map(([value, label]) => {
    const box = el('input', { type: 'checkbox', id: `pf-cad-tela-${value}`, value });
    box.checked = chosen.has(value);
    return el('div', { class: 'pf-picker-option' }, [box, el('label', { for: box.id }, [label])]);
  });
  // revisão: tabindex -1 para o resumo de erros conseguir levar o foco ao grupo
  const group = el(
    'fieldset',
    { class: 'pf-picker-results', id: 'pf-cad-telas', tabindex: '-1', 'aria-describedby': 'pf-cad-telas-erro' },
    [
      el('legend', {}, ['Telas em que o aviso aparece']),
      ...boxes,
      el('p', { id: 'pf-cad-telas-erro', class: 'pf-field-error', hidden: '' }),
    ],
  );
  Object.defineProperty(group, 'value', { get: () => [...group.querySelectorAll('input:checked')].map((box) => box.value) });
  controls.telas = group;
  nodes.push(group);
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
      d10Notice(user?.d10, register === AWAITING_SLUG ? `Quem aprova: ${APPROVER(register)}.` : 'Quem aprova: outra pessoa do RH (P-125).'),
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
      if (code === 202) return navigate(base(register), { notice: SENT(register) });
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
    const awaiting = register === AWAITING_SLUG;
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
          ? `Vai para aprovação de ${APPROVER(register)}. Aprovado, o item deixa de ser oferecido nas escolhas; nada é excluído e o histórico fica.`
          : `Vai para aprovação de ${APPROVER(register)}. Aprovado, o item volta a ser oferecido nas escolhas.`,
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
      region.clear();
      confirm.disabled = true;
      dialog.close();
      const { status: result, body: data } = await requestJson('PUT', `${api(register)}/${encodeURIComponent(id)}/situacao`, {
        ativo: !item.ativo,
        versao: item.versao,
      });
      confirm.disabled = false;
      if (result === 202) return navigate(base(register), { notice: SENT(register) });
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
        // QA da F1 (T2): na lista "Aguardando" a situação é Aguardando/Resolvido (acima); Ativo/Inativo só se o registro
        // tiver sido inativado antes, com outro nome
        ...(!awaiting
          ? [el('dt', {}, ['Situação']), el('dd', {}, [item.ativo ? 'Ativo' : 'Inativo'])]
          : item.ativo
            ? []
            : [el('dt', {}, ['Registro']), el('dd', {}, ['Inativo'])]),
      ]),
      ...(item.podeEditar
        ? [
            el('div', { class: 'pf-detail-actions' }, [
              el(
                'a',
                { href: `${base(register)}/${encodeURIComponent(id)}/editar`, 'data-link': '', class: 'pf-button pf-button--confirm' },
                ['Alterar'],
              ),
              // QA da F1 (T2): na lista "Aguardando" encerra-se por "Resolvido" (Alterar), não por Inativar
              ...(awaiting && item.ativo ? [] : [toggle, dialog]),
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

// ---------------------------------------------------------------- 1.1-A10 (DP-3): planilha do DE → PARA
const MAPPING_STATUS = Object.freeze({ nova: 'Nova', alterada: 'Alterada', igual: 'Igual (nada muda)', erro: 'Erro' });
const MAX_BYTES = 1024 * 1024;

/** Prévia da planilha (nada gravado) e, sem erro, o envio de UM pedido para o lote (o RH aprova). */
export function hrMappingSpreadsheetPage({ navigate, takeFlash }) {
  const register = MAPPING_SLUG;
  setTitle('Carregar planilha do DE → PARA');
  const status = createStatusRegion({ notice: takeFlash() });
  const input = el('input', {
    id: 'pf-de-para-arquivo',
    type: 'file',
    accept: '.xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'aria-describedby': 'pf-de-para-arquivo-dica',
  });
  const check = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Conferir planilha']);
  const result = el('div', { class: 'pf-detail' });
  const form = el('form', { class: 'pf-form', novalidate: '' }, [
    el('div', { class: 'pf-field' }, [
      el('label', { for: input.id }, ['Planilha (.xlsx) ou arquivo CSV']),
      el('p', { id: 'pf-de-para-arquivo-dica', class: 'pf-field-hint' }, [
        'Colunas (pelo nome, em qualquer ordem): "Departamento" (como vem na folha do Alterdata) e "Centro de custo" (código do Vértice, ativo na cópia). Acento, maiúsculas e espaços não criam outro Departamento. Até 1 MB.',
      ]),
      input,
    ]),
    el('div', { class: 'pf-form-actions' }, [check]),
  ]);

  const chosen = () => {
    const file = input.files?.[0];
    if (!file) {
      status.error('Escolha a planilha (.xlsx) ou o arquivo CSV.');
      input.focus();
      return null;
    }

    if (file.size > MAX_BYTES) {
      status.error('O arquivo passa de 1 MB.');
      return null;
    }

    return file;
  };

  const failed = (code, body) => {
    if (code === 401) {
      window.location.reload();
      return;
    }

    status.error(
      code === 0 ? 'Não foi possível enviar. Verifique a conexão e tente novamente.' : (body?.error ?? 'Não foi possível ler a planilha.'),
    );
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (check.disabled) return;
    status.clear();
    result.replaceChildren();
    const file = chosen();
    if (!file) return;
    check.disabled = true;
    check.textContent = 'Lendo a planilha…';
    const { status: code, body } = await uploadFile(`${api(register)}/planilha`, file);
    check.disabled = false;
    check.textContent = 'Conferir planilha';
    if (code !== 200) {
      failed(code, body);
      return;
    }

    result.replaceChildren(previewOf(body, file));
  });

  function previewOf(body, file) {
    const { totais } = body;
    const changes = totais.novas + totais.alteradas;
    const summary = el('p', { class: 'pf-muted', role: 'status' }, [
      `${totais.linhas} ${totais.linhas === 1 ? 'linha' : 'linhas'}: ${totais.novas} ${totais.novas === 1 ? 'nova' : 'novas'}, ${totais.alteradas} ${totais.alteradas === 1 ? 'alterada' : 'alteradas'}, ${totais.iguais} ${totais.iguais === 1 ? 'igual' : 'iguais'}, ${totais.erros} com erro.`,
    ]);
    const columns = [
      ['Linha', (row) => String(row.linha)],
      ['Departamento (Alterdata)', (row) => row.departamento || '—'],
      ['Centro de custo (Vértice)', (row) => row.centroCusto || '—'],
      ['Antes', (row) => row.anterior ?? '—'],
      ['Situação', (row) => MAPPING_STATUS[row.situacao] ?? row.situacao],
      ['Erro', (row) => row.erro ?? '—'],
    ];
    const table = el('table', { class: 'pf-grid-table' }, [
      el('caption', { class: 'pf-visually-hidden' }, ['Linhas da planilha do DE → PARA.']),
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
        body.linhas.map((row) =>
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
    const nodes = [
      el('h2', {}, ['Prévia (nada foi gravado)']),
      summary,
      el('section', { class: 'pf-grid' }, [el('div', { class: 'pf-grid-table-wrap' }, [table])]),
    ];
    if (totais.erros > 0) {
      nodes.push(
        el('p', { class: 'pf-field-error' }, ['A planilha tem linhas com erro: corrija e confira de novo. Com erro, nada é enviado.']),
      );
      return el('div', {}, nodes);
    }

    if (changes === 0) {
      nodes.push(el('p', { class: 'pf-muted' }, ['Nada novo: todas as linhas já estão no DE → PARA, iguais.']));
      return el('div', {}, nodes);
    }

    const send = el('button', { type: 'button', class: 'pf-button pf-button--confirm' }, [
      `Enviar para aprovação (${changes} ${changes === 1 ? 'correspondência' : 'correspondências'})`,
    ]);
    send.addEventListener('click', async () => {
      if (send.disabled) return;
      status.clear();
      send.disabled = true;
      const { status: code, body: sent } = await uploadFile(`${api(register)}/planilha?enviar=1`, file);
      if (code === 202) {
        navigate(base(register), {
          notice: 'Planilha enviada para aprovação: um pedido para o lote; outra pessoa (RH) aprova. A lista só muda depois de aprovada.',
        });
        return;
      }

      send.disabled = false;
      if (code === 409 && sent?.codigo === 'pendente') {
        status.error('Já existe um pedido de planilha do DE → PARA aguardando aprovação. Espere a decisão e envie de novo.');
        return;
      }

      failed(code, sent);
    });
    nodes.push(
      el('p', { class: 'pf-d10', role: 'note' }, [
        'Um único pedido para o lote; outra pessoa do RH aprova (quem envia não aprova). Nada muda antes da aprovação.',
      ]),
      el('div', { class: 'pf-form-actions' }, [send]),
    );
    return el('div', {}, nodes);
  }

  return [el('h1', {}, ['Carregar planilha do DE → PARA']), status.node, form, result, backToList(register)];
}
