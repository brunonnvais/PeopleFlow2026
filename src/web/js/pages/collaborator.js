// F39 — Detalhe, cadastro, edição e desligamento do colaborador (plano docs/planos/f39-cadastro.md). Sem regra de negócio:
// validação, permissões, portão D10 e auditoria são do servidor. A tela só mostra o que o servidor diz (inclusive o modo
// da D10) e nunca declara a D10 cumprida. Campos só os da v2.1 (F39): matrícula, admissão, função, vínculo, unidade e
// situação — e, desde a v2.4 (b2), nome, CPF (restrito: mascarado sem a permissão), empresa, centro de custo, departamento e turno.
import { openInline } from '../components/inline-dialog.js';
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { lastListKey } from '../components/grid.js';
import { requestJson } from '../api.js';
import { d10Notice, writesBlocked } from '../components/d10.js';
import { historySection } from '../components/history.js';
import { chip, readField, recordBlock, SPAN } from '../components/record-blocks.js';

// Mesma ordem das mensagens do servidor (o resumo de erros e o foco seguem a ordem dos campos): a chave CPF + empresa primeiro.
const FIELDS = Object.freeze([
  { key: 'cpf', label: 'CPF', type: 'text', required: true, hint: '11 dígitos, com ou sem pontuação.', max: '14' },
  { key: 'empresa', label: 'Código da empresa', type: 'text', required: true, max: '20' },
  { key: 'nome', label: 'Nome', type: 'text', required: true },
  { key: 'matricula', label: 'Matrícula', type: 'text', required: true },
  { key: 'admissao', label: 'Admissão', type: 'date', required: true },
  // 1.1-ajustes-rh (Ivonilda, 10/11): na edição, função e turno são escolhidos da lista (o que já está no cadastro); o
  // servidor confere. No cadastro novo, continuam digitados.
  {
    key: 'funcao',
    label: 'Função',
    type: 'text',
    required: true,
    closedOnEdit: 'funcoes',
    closedHint: 'Escolha da lista: as funções que já estão no cadastro.',
  },
  // 1.1-C2 (Q-T5): nível separado da função (P-115); alterar vai ao gestor do centro de custo, como a função (C2-a).
  { key: 'nivel', label: 'Nível', type: 'level', required: false, hint: 'Júnior, Pleno ou Sênior. Em branco = sem nível.' },
  // 1.1-B (46): escolhido da lista (CLT e as etiquetas ativas do RH) — sem segunda fonte.
  {
    key: 'vinculo',
    label: 'Regime de contratação',
    type: 'regime',
    required: true,
    hint: 'CLT é o padrão. As outras opções são as etiquetas de regime do RH.',
  },
  // QA da C: escolhido dos centros de custo ativos da cópia (digitar busca na lista); o servidor confere.
  {
    key: 'centroCusto',
    label: 'Centro de custo',
    type: 'costCenter',
    required: true,
    hint: 'Escolha da lista: digite o código ou o nome para buscar. Só centros de custo ativos da cópia.',
  },
  { key: 'departamento', label: 'Departamento', type: 'text', required: true },
  {
    key: 'turno',
    label: 'Turno',
    type: 'text',
    required: true,
    closedOnEdit: 'turnos',
    closedHint: 'Escolha da lista: os turnos que já estão no cadastro.',
  },
  {
    key: 'unidade',
    label: 'Unidade',
    type: 'text',
    required: false,
    hint: 'Pode ficar em branco enquanto a regra da unidade não é definida (P-34).',
  },
  // 1.1-F2 (AA-15): só para PJ e Terceiro (o servidor confere); a tela mostra o campo quando o regime é um dos dois
  {
    key: 'prestadora',
    label: 'Prestadora',
    type: 'text',
    required: false,
    providerOnly: true,
    hint: 'A empresa prestadora (só PJ e Terceiro).',
  },
]);
/** 1.1-F2: regimes com prestadora, como o servidor reconhece (nome da etiqueta, sem maiúsculas e acentos) — só para mostrar o campo. */
const plain = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
const hasProvider = (regime) => ['pj', 'terceiro'].includes(plain(regime));
/** Editar e novo em blocos (1.2.10, AL-3): mesmos assuntos e larguras do visualizar. [campo, largura na grade de 12]. */
const FORM_BLOCKS = Object.freeze([
  {
    id: 'identificacao',
    title: 'Identificação',
    fields: [
      ['nome', SPAN.full],
      ['cpf', SPAN.medium],
      ['matricula', SPAN.medium],
      ['empresa', SPAN.medium],
    ],
  },
  {
    id: 'contrato',
    title: 'Contrato',
    fields: [
      ['funcao', SPAN.half],
      ['nivel', SPAN.short],
      ['admissao', SPAN.short],
      ['vinculo', SPAN.medium],
      ['prestadora', SPAN.long],
    ],
  },
  {
    id: 'lotacao',
    title: 'Lotação',
    fields: [
      ['centroCusto', SPAN.half],
      ['departamento', SPAN.half],
      ['unidade', SPAN.half],
      ['turno', SPAN.half],
    ],
  },
  { id: 'situacao', title: 'Situação', fields: [['situacao', SPAN.medium]] },
]);
const STATUS_LABELS = Object.freeze({ ativo: 'Ativo', afastado: 'Afastado', desligado: 'Desligado' });
const SAVED = 'Alteração gravada e registrada na auditoria.';
/** b1 (A2; A3 e P-89 a P-91 provisórios): quem aprova as alterações do cadastro. */
// 1.1-A1 (T-11, Q-T1; P-134): o RH cadastra e altera; o DP aprova o resto. O DP desliga; o gestor e o RH aprovam.
const APPROVAL_RULE = 'Cargo (função) e centro de custo: o gestor do centro de custo (sem gestor, o DP). Os demais dados: o DP.';
const TERMINATION_RULE = 'Desligamento: o gestor do centro de custo e o RH aprovam (sem gestor, só o RH).';
// ponto (Bruno, 11/12)
const EXEMPTION_RULE = 'Dispensa de registro de ponto: o DP aprova (quem pediu não aprova).';
const SENT = 'Enviado para aprovação. O cadastro só muda depois de aprovado.';
const formatDate = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
const STATUS_TONES = Object.freeze({ ativo: 'positive', afastado: 'warning', desligado: 'danger' });

/**
 * Ficha em blocos, modo visualizar (pedido do Tadeu, 26/11). Os mesmos campos de antes, agrupados por assunto. A máscara do
 * CPF e do salário e a permissão de ver o salário continuam do servidor: o campo "Salário" só vem para quem tem a permissão.
 */
function viewBlocks(data) {
  const text = (key) => data[key] ?? null;
  const withProvider = Boolean(data.prestadora) || hasProvider(data.vinculo); // 1.1-F2: só PJ e Terceiro
  const blocks = [
    recordBlock({
      id: 'identificacao',
      title: 'Identificação',
      help: 'A chave do cadastro é o CPF com a empresa. O CPF aparece inteiro só para quem tem a permissão.',
      fields: [
        readField('Nome', text('nome'), SPAN.full),
        readField('CPF', text('cpf'), SPAN.medium),
        readField('Matrícula', text('matricula'), SPAN.medium),
        readField('Código da empresa', text('empresa'), SPAN.medium),
      ],
    }),
    recordBlock({
      id: 'contrato',
      title: 'Contrato',
      help: 'Função e nível mudam com a aprovação do gestor do centro de custo; os demais dados, com a do DP.',
      fields: [
        readField('Função', text('funcao'), SPAN.half),
        readField('Nível', data.nivel ?? 'Sem nível', SPAN.short),
        readField('Admissão', formatDate(data.admissao), SPAN.short),
        readField('Regime de contratação', data.vinculo ? chip(data.vinculo) : null, SPAN.medium),
        ...(withProvider ? [readField('Prestadora', text('prestadora'), SPAN.long)] : []),
      ],
    }),
    recordBlock({
      id: 'lotacao',
      title: 'Lotação',
      help: 'O centro de custo define o gestor da pessoa no organograma.',
      fields: [
        readField('Centro de custo', text('centroCusto'), SPAN.half),
        readField('Departamento', text('departamento'), SPAN.half),
        readField('Unidade', text('unidade'), SPAN.half),
        readField('Turno', text('turno'), SPAN.half),
      ],
    }),
  ];
  // 1.1-A6: o salário (vindo da carga) só chega para quem tem "Salário × ver"; o servidor registra a visualização.
  // AA-17: na homologação, o salário carregado é mascarado (não é o valor do arquivo); a ficha diz.
  // 1.2.10 (prévia de 26/11): Remuneração e Situação lado a lado; sem a permissão de salário, só a Situação.
  const pair = [];
  if ('salario' in data) {
    pair.push(
      recordBlock({
        id: 'remuneracao',
        title: 'Remuneração',
        help: 'Só aparece para quem tem a permissão de ver o salário. Cada visualização fica registrada.',
        fields: [
          readField('Salário', [data.salario ?? null, ...(data.salarioMascarado ? [' (mascarado na homologação)'] : [])], SPAN.half),
        ],
      }),
    );
  }

  pair.push(
    recordBlock({
      id: 'situacao',
      title: 'Situação',
      help: 'Desligar é do DP e passa pela aprovação do gestor do centro de custo e do RH.',
      fields: [
        readField(
          'Situação',
          STATUS_LABELS[data.situacao] ? chip(STATUS_LABELS[data.situacao], STATUS_TONES[data.situacao]) : null,
          SPAN.half,
        ),
        // ponto (Bruno, 11/12): dispensado nunca gera falta nem "sem marcação"
        readField('Dispensado de registro de ponto', data.dispensadoPonto ? 'Sim' : 'Não', SPAN.half),
      ],
    }),
  );
  blocks.push(el('div', { class: 'pf-ficha-par' }, pair));
  return el('div', { class: 'pf-ficha' }, blocks);
}

/** Endereço da lista com os últimos filtros usados (F38), ou a lista limpa. */
function listHref() {
  try {
    return `/colaboradores${window.sessionStorage.getItem(lastListKey('colaboradores')) ?? ''}`;
  } catch {
    return '/colaboradores';
  }
}

const backToList = () => el('a', { href: listHref(), 'data-link': '', class: 'pf-back-link' }, ['‹ Voltar à lista']);

// 1.1-A1 (Q-T2): o Gestor também tem a lista (só a sua equipe; o servidor filtra).
const canViewList = (user) =>
  ['collaborators:view', 'collaborators-team:view'].some((permission) => (user?.permissions ?? []).includes(permission));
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
  const status = createStatusRegion({ notice: takeFlash() });

  async function load() {
    const { status: code, body: data } = await requestJson('GET', `/api/colaboradores/${encodeURIComponent(id)}`);
    if (code !== 200) {
      body.replaceChildren(errorState(code, data, user));
      return;
    }

    title.textContent = `Colaborador ${data.nome ?? data.matricula}`;
    const sheet = viewBlocks(data);
    // 1.2.10 (prévia de 26/11, "Editar de volta"): as ações ficam no topo, visíveis sem rolar a ficha.
    const actions = el('div', { class: 'pf-detail-actions pf-ficha-acoes' }, [backToList()]);
    // b1 (P-92): com uma alteração esperando aprovação, outra só depois da decisão — a tela avisa e não oferece editar.
    const pending = data.aprovacaoPendente
      ? el('div', { class: 'pf-d10', role: 'note' }, [
          el('strong', {}, ['Alteração esperando aprovação. ']),
          'Este cadastro só aceita outra alteração depois da decisão. ',
          el('a', { href: `/aprovacoes/${encodeURIComponent(data.aprovacaoPendente)}`, 'data-link': '' }, ['Ver o pedido']),
        ])
      : null;
    if (data.podeEditar && !pending) {
      actions.append(
        el('a', { href: `/colaboradores/${encodeURIComponent(id)}/editar`, 'data-link': '', class: 'pf-button pf-button--view' }, [
          'Editar',
        ]),
      );
    }

    // 1.1-A1 (Q-T1): desligar é do DP (permissão própria), separado de editar (RH).
    if (data.podeDesligar && !pending && data.situacao !== 'desligado') {
      actions.append(terminateButton(data));
    }

    const canExempt = data.podeEditarDispensaPonto && !pending && data.situacao !== 'desligado';
    if (canExempt) actions.append(exemptionButton(data));

    body.replaceChildren(
      ...(pending ? [pending] : []),
      actions,
      sheet,
      ...(data.podeEditar && !pending ? [d10Notice(user?.d10, APPROVAL_RULE)] : []),
      ...(data.podeDesligar && !pending && data.situacao !== 'desligado' ? [d10Notice(user?.d10, TERMINATION_RULE)] : []),
      ...(canExempt ? [d10Notice(user?.d10, EXEMPTION_RULE)] : []),
    );
    // F37: só para quem tem "auditoria × ver" (P-40 provisória: ADMIN e DP). A API confere de novo (403).
    if ((user?.permissions ?? []).includes('audit:view')) {
      const history = historySection(`/api/colaboradores/${encodeURIComponent(id)}/historico`);
      history.classList.add('pf-bloco');
      sheet.append(history);
    }
  }

  /** Desligar: confirmação em diálogo (Esc cancela; o foco volta ao botão). Sem data nem motivo (P-38). */
  function terminateButton(data) {
    const open = el('button', { type: 'button', class: 'pf-button pf-button--danger' }, ['Desligar']);
    const message = el('div', { class: 'pf-dialog-message' }); // o erro (stateView) é o único role="alert"
    const confirm = el('button', { type: 'button', class: 'pf-button pf-button--danger' }, ['Desligar']);
    const cancel = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Cancelar']);
    const dialog = el('dialog', { class: 'pf-dialog', 'aria-labelledby': 'pf-desligar-titulo' }, [
      el('h2', { id: 'pf-desligar-titulo' }, [`Desligar ${data.nome ?? 'o colaborador'} (matrícula ${data.matricula})?`]),
      el('p', {}, ['A situação passa a "Desligado". Nesta fase não há data nem motivo do desligamento (P-38).']),
      d10Notice(user?.d10, TERMINATION_RULE),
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
      confirm.textContent = 'Desligando…';
      const { status: code, body: result } = await requestJson('POST', `/api/colaboradores/${encodeURIComponent(id)}/desligar`, {
        versao: data.versao,
      });
      if (code === 200 || code === 202) {
        dialog.close();
        navigate(`/colaboradores/${encodeURIComponent(id)}`, {
          notice:
            code === 202
              ? 'Desligamento enviado para aprovação. O cadastro só muda depois de aprovado.'
              : `Colaborador desligado. ${SAVED}`,
        });
        return;
      }

      confirm.disabled = false;
      confirm.textContent = 'Desligar';
      message.replaceChildren(stateView('error', result?.error ?? 'Não foi possível desligar agora. Tente novamente.'));
    });
    return el('span', {}, [open, dialog]);
  }

  /** Ponto (Bruno, 11/12): pedir a mudança da dispensa de registro de ponto (confirmação em diálogo; o DP aprova). */
  function exemptionButton(data) {
    const next = !data.dispensadoPonto;
    const label = next ? 'Dispensar de registro de ponto' : 'Tirar a dispensa de registro de ponto';
    const open = el('button', { type: 'button', class: 'pf-button pf-button--view' }, [label]);
    const message = el('div', { class: 'pf-dialog-message' });
    const confirm = el('button', { type: 'button', class: 'pf-button' }, ['Enviar']);
    const cancel = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Cancelar']);
    const dialog = el('dialog', { class: 'pf-dialog', 'aria-labelledby': 'pf-dispensa-titulo' }, [
      el('h2', { id: 'pf-dispensa-titulo' }, [`${label}: ${data.nome ?? 'colaborador'} (matrícula ${data.matricula})?`]),
      el('p', {}, [
        next
          ? 'Dispensado não gera falta nem "sem marcação"; no painel e nos relatórios aparece como "Dispensado".'
          : 'Sem a dispensa, as faltas e o "sem marcação" voltam a ser apontados.',
      ]),
      d10Notice(user?.d10, EXEMPTION_RULE),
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
      status.clear();
      confirm.disabled = true;
      const { status: code, body: result } = await requestJson('POST', `/api/colaboradores/${encodeURIComponent(id)}/dispensa-ponto`, {
        dispensado: next,
        versao: data.versao,
      });
      if (code === 200 || code === 202) {
        dialog.close();
        navigate(`/colaboradores/${encodeURIComponent(id)}`, {
          notice: code === 202 ? 'Pedido enviado para aprovação. O cadastro só muda depois de aprovado.' : SAVED,
        });
        return;
      }

      confirm.disabled = false;
      message.replaceChildren(stateView('error', result?.error ?? 'Não foi possível enviar agora. Tente novamente.'));
    });
    return el('span', {}, [open, dialog]);
  }

  load();
  return [title, status.node, body];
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

  let regimeOptions = ['CLT'];
  let costCenterOptions = [];
  let choiceOptions = { funcoes: [], turnos: [] };

  async function start() {
    const options = await requestJson('GET', '/api/colaboradores/regimes');
    if (options.status === 200) regimeOptions = options.body.regimes;
    const costCenters = await requestJson('GET', '/api/colaboradores/centros-de-custo');
    if (costCenters.status === 200) costCenterOptions = costCenters.body.centrosDeCusto;
    if (!isNew) {
      const choices = await requestJson('GET', '/api/colaboradores/funcoes-e-turnos');
      if (choices.status === 200) choiceOptions = choices.body;
    }

    if (isNew) {
      render({ situacao: 'ativo', vinculo: 'CLT' }, null);
      return;
    }

    const { status, body } = await requestJson('GET', `/api/colaboradores/${encodeURIComponent(id)}`);
    if (status !== 200) {
      container.replaceChildren(errorState(status, body, user));
      return;
    }

    // QA da A1 (d): desligado não é alterado (o servidor recusa com 409; reativação: P-138).
    if (body.situacao === 'desligado') {
      container.replaceChildren(stateView('denied', 'Colaborador desligado não pode ser alterado.', [wayBack(user)]));
      return;
    }

    if (!body.podeEditar) {
      container.replaceChildren(stateView('denied', 'Você não tem permissão para editar colaboradores.', [wayBack(user)]));
      return;
    }

    title.textContent = `Editar colaborador ${body.nome ?? body.matricula}`;
    render(body, body.versao);
  }

  function render(values, version) {
    const summary = createStatusRegion();
    const form = el('form', { class: 'pf-form pf-ficha-form', novalidate: '' }); // validação é do servidor (lição B7)
    const inputs = {};
    const nodes = {}; // campo → nó, montados depois nos blocos (1.2.10: editar/novo em blocos, como o visualizar)
    const put = (key, node) => {
      nodes[key] = node;
    };
    for (const field of FIELDS) {
      const inputId = `pf-campo-${field.key}`;
      const errorId = `${inputId}-erro`;
      const hintId = `${inputId}-dica`;
      // CPF na edição sem "CPF do colaborador × ver" (P-83): mostrado mascarado, só leitura, e não reenviado.
      if (field.key === 'cpf' && !isNew && values.podeVerCpf !== true) {
        put(
          field.key,
          el('div', { class: 'pf-field' }, [
            el('span', { class: 'pf-field-label' }, [field.label]),
            el('p', { id: inputId, class: 'pf-field-static' }, [values.cpf ?? '—']),
          ]),
        );
        continue;
      }

      if (field.closedOnEdit && !isNew) {
        // O valor atual entra sempre (continua valendo para quem já tem, mesmo que a lista não carregue).
        const current = values[field.key] ?? '';
        const list = choiceOptions[field.closedOnEdit] ?? [];
        const choices = current === '' || list.includes(current) ? list : [current, ...list];
        const select = el(
          'select',
          { id: inputId, name: field.key, 'aria-describedby': [hintId, errorId].join(' '), 'aria-required': 'true' },
          [el('option', { value: '' }, ['Escolha da lista']), ...choices.map((name) => el('option', { value: name }, [name]))],
        );
        select.value = current;
        inputs[field.key] = select;
        put(
          field.key,
          el('div', { class: 'pf-field' }, [
            el('label', { for: inputId }, [field.label]),
            el('p', { id: hintId, class: 'pf-field-hint' }, [field.closedHint]),
            select,
            el('p', { id: errorId, class: 'pf-field-error', hidden: '' }),
          ]),
        );
        continue;
      }

      if (field.type === 'regime') {
        // O regime atual entra mesmo se a etiqueta foi inativada depois (continua valendo para quem já tem).
        const current = values[field.key] ?? 'CLT';
        const choices = regimeOptions.includes(current) ? regimeOptions : [...regimeOptions, current];
        const select = el(
          'select',
          { id: inputId, name: field.key, 'aria-describedby': [hintId, errorId].join(' '), 'aria-required': 'true' },
          choices.map((name) => el('option', { value: name }, [name])),
        );
        select.value = current;
        inputs[field.key] = select;
        put(
          field.key,
          el('div', { class: 'pf-field' }, [
            el('label', { for: inputId }, [field.label]),
            el('p', { id: hintId, class: 'pf-field-hint' }, [field.hint]),
            select,
            el('p', { id: errorId, class: 'pf-field-error', hidden: '' }),
          ]),
        );
        continue;
      }

      if (field.type === 'level') {
        const select = el(
          'select',
          { id: inputId, name: field.key, 'aria-describedby': [hintId, errorId].join(' ') },
          [['', 'Sem nível'], ['Júnior'], ['Pleno'], ['Sênior']].map(([value, label]) => el('option', { value }, [label ?? value])),
        );
        select.value = values[field.key] ?? '';
        inputs[field.key] = select;
        put(
          field.key,
          el('div', { class: 'pf-field' }, [
            el('label', { for: inputId }, [field.label, ' (opcional)']),
            el('p', { id: hintId, class: 'pf-field-hint' }, [field.hint]),
            select,
            el('p', { id: errorId, class: 'pf-field-error', hidden: '' }),
          ]),
        );
        continue;
      }

      if (field.type === 'costCenter') {
        const listId = `${inputId}-opcoes`;
        const input = el('input', {
          id: inputId,
          name: field.key,
          type: 'text',
          list: listId,
          autocomplete: 'off',
          maxlength: '200',
          value: values[field.key] ?? '',
          'aria-describedby': [hintId, errorId].join(' '),
          'aria-required': 'true',
        });
        inputs[field.key] = input;
        put(
          field.key,
          el('div', { class: 'pf-field' }, [
            el('label', { for: inputId }, [field.label]),
            el('p', { id: hintId, class: 'pf-field-hint' }, [field.hint]),
            input,
            el(
              'datalist',
              { id: listId },
              costCenterOptions.map((option) => el('option', { value: option.codigo, label: `${option.codigo} — ${option.descricao}` })),
            ),
            el('p', { id: errorId, class: 'pf-field-error', hidden: '' }),
          ]),
        );
        continue;
      }

      const input = el('input', {
        id: inputId,
        name: field.key,
        type: field.type,
        maxlength: field.max ?? (field.type === 'text' ? '200' : '10'),
        value: values[field.key] ?? '',
        'aria-describedby': [field.hint ? hintId : null, errorId].filter(Boolean).join(' '),
        ...(field.required ? { 'aria-required': 'true' } : {}),
      });
      inputs[field.key] = input;
      put(
        field.key,
        el('div', { class: 'pf-field' }, [
          el('label', { for: inputId }, [field.label, field.required ? '' : ' (opcional)']),
          ...(field.hint ? [el('p', { id: hintId, class: 'pf-field-hint' }, [field.hint])] : []),
          input,
          el('p', { id: errorId, class: 'pf-field-error', hidden: '' }),
        ]),
      );
    }

    // 1.1-F2: o campo Prestadora aparece só com o regime PJ ou Terceiro
    // revisão: com prestadora já gravada, o campo continua visível enquanto o regime não muda (etiqueta renomeada)
    const providerField = inputs.prestadora?.closest('.pf-field') ?? null;
    const initialRegime = inputs.vinculo?.value;
    const regimeChanged = () => inputs.vinculo?.value !== initialRegime;
    const syncProvider = () => {
      if (providerField) providerField.hidden = !hasProvider(inputs.vinculo?.value) && !(values.prestadora && !regimeChanged());
    };
    inputs.vinculo?.addEventListener('change', syncProvider);
    syncProvider();

    // Situação: ativo ou afastado (desligar é ação própria; desligado não chega aqui — QA da A1, d).
    const statusId = 'pf-campo-situacao';
    const statusControl = el('select', { id: statusId, name: 'situacao', 'aria-describedby': `${statusId}-erro` }, [
      el('option', { value: 'ativo' }, ['Ativo']),
      el('option', { value: 'afastado' }, ['Afastado']),
    ]);
    statusControl.value = values.situacao ?? 'ativo';
    inputs.situacao = statusControl;

    put(
      'situacao',
      el('div', { class: 'pf-field' }, [
        el('label', { for: statusId }, ['Situação']),
        statusControl,
        el('p', { id: `${statusId}-erro`, class: 'pf-field-error', hidden: '' }),
      ]),
    );

    // Os mesmos blocos do visualizar; dentro de cada um, os campos na grade de 12 colunas (padrao-visual.md, seção 2).
    for (const { id: blockId, title: blockTitle, fields } of FORM_BLOCKS) {
      const present = fields.filter(([key]) => nodes[key]);
      if (present.length === 0) continue;
      for (const [key, span] of present) nodes[key].classList.add(`pf-col-${span}`);
      form.append(
        el('section', { class: 'pf-bloco', 'data-bloco': blockId }, [
          el('h2', { id: `pf-bloco-${blockId}`, class: 'pf-bloco-titulo' }, [blockTitle]),
          el(
            'div',
            { class: 'pf-grade pf-grade--form' },
            present.map(([key]) => nodes[key]),
          ),
        ]),
      );
    }

    const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, [isNew ? 'Cadastrar' : 'Salvar alterações']);
    save.disabled = writesBlocked(user);
    const cancelHref = isNew ? listHref() : `/colaboradores/${encodeURIComponent(id)}`;
    form.append(
      d10Notice(user?.d10, APPROVAL_RULE),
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

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (save.disabled) return;
      for (const key of Object.keys(inputs)) clearError(key);
      summary.clear();
      const payload = {};
      for (const field of FIELDS) if (inputs[field.key]) payload[field.key] = inputs[field.key].value;
      // 1.1-F2: campo escondido — vazio só quando o regime mudou (ou no cadastro novo); senão nem vai (não apaga sem querer)
      if (providerField?.hidden) {
        if (isNew || regimeChanged()) payload.prestadora = '';
        else delete payload.prestadora;
      }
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

      if (status === 202) {
        // b1: virou pedido. Cadastro novo ainda não existe: abre o pedido; edição volta ao detalhe (que mostra a pendência).
        navigate(isNew ? `/aprovacoes/${encodeURIComponent(body.aprovacao)}` : `/colaboradores/${encodeURIComponent(id)}`, {
          notice: SENT,
        });
        return;
      }

      if (status === 409 && body.codigo === 'pendente') {
        const link = el('a', { href: `/aprovacoes/${encodeURIComponent(body.aprovacao ?? '')}`, 'data-link': '' }, [
          'Ver o pedido pendente',
        ]);
        summary.error(body.error, body.aprovacao ? [link] : []);
        return;
      }

      if (status === 200 || status === 201) {
        // Salvar sem mudança não grava nada nem cria item no histórico (F37).
        navigate(`/colaboradores/${encodeURIComponent(body.id)}`, { notice: body.semMudanca ? 'Nenhuma alteração para salvar.' : SAVED });
        return;
      }

      if (status === 409 && body.codigo === 'conflito') {
        const reload = el('button', { type: 'button', class: 'pf-button' }, ['Recarregar os dados']);
        reload.addEventListener('click', () => start());
        summary.error(body.error, [reload]);
        return;
      }

      if (status === 0) {
        summary.error('Não foi possível conectar ao servidor. Nada foi gravado; tente novamente.');
        return;
      }

      const fallback = body.error ?? 'Não foi possível gravar. Tente novamente.';
      // Todos os erros de uma vez (QA de 09/10/2026): campos marcados, resumo com links, foco no primeiro.
      summary.fieldErrors({
        errors: body.erros ?? (body.campo ? [{ campo: body.campo, mensagem: fallback }] : []),
        inputs,
        idOf: (campo) => `pf-campo-${campo}`,
        fallback,
      });
    });

    container.replaceChildren(summary.node, form);
  }

  start();
  return [title, container];
}
