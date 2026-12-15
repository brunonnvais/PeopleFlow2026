// F40 — Importar colaboradores: enviar a planilha (.xlsx, b3) ou o CSV, ver a PRÉVIA e (b4) enviar a carga para a
// conferência e a aprovação por outra pessoa (6.8 C3–C7). Sem regra de negócio: leitura, validação, repetições, amostra,
// conferência e permissões são do servidor. A tela confere tamanho e UTF-8 (CSV) só para avisar antes.
// Só arquivos FICTÍCIOS até o registro LGPD da carga (P-25/P-26).
import { openInline } from '../components/inline-dialog.js';
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { createGrid } from '../components/grid.js';
import { requestJson, uploadFile } from '../api.js';
import { realDataNotice } from '../components/real-data-notice.js';

const MAX_BYTES = 1024 * 1024;
const LINE_HINT = 'Linha 1 = cabeçalho; linha 2 = primeira linha de dados (como no Excel).';
const VIEW_ONLY = 'Enviar arquivos exige a permissão "Importador de planilhas — criar".';
const SENT = 'Carga enviada para conferência. Outra pessoa confere a amostra e aprova (6.8 C7); nada foi gravado ainda.';
const LOAD_STATUS = Object.freeze({
  'em-conferencia': 'Em conferência',
  gravando: 'Gravando',
  gravada: 'Gravada',
  reprovada: 'Reprovada (envie o arquivo corrigido)',
});
const formatDateTime = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const STATUS_LABELS = Object.freeze({ ativo: 'Ativo', afastado: 'Afastado', desligado: 'Desligado' });
const can = (user, permission) => (user?.permissions ?? []).includes(permission);
const formatDate = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
/** 1.1-A10 (DP-4): centro de custo convertido do Departamento pelo DE → PARA aparece como "Departamento X (Alterdata) → Y". */
const costCenterCell = (row) =>
  row.centroCustoPeloDePara ? `Departamento ${row.departamento} (Alterdata) → ${row.centroCusto}` : (row.centroCusto ?? '—');
const toUpload = () => el('a', { href: '/importacoes/colaboradores', 'data-link': '', class: 'pf-back-link' }, ['‹ Enviar outro arquivo']);

/** Aviso fixo: dado real aceito ou não (1.1-E, AA-Q2: pelo registro LGPD) e o formato aceito. */
function rulesNotice() {
  return realDataNotice('/api/importacoes/origens', [
    'Formato: planilha do Excel (.xlsx, a primeira aba) ou CSV UTF-8 com ponto e vírgula (;), até 1 MB e 10.000 linhas de dados. ',
    'Na planilha, vale o valor que o Excel mostra (fórmulas pelo resultado salvo); células mescladas na área de dados são erro. ',
    LINE_HINT,
  ]);
}

/** O arquivo é UTF-8? (aviso antecipado; quem decide é o servidor) */
async function isUtf8(file) {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- Enviar o arquivo
export function importUploadPage({ user, navigate }) {
  const title = el('h1', {}, ['Importar colaboradores']);
  if (!can(user, 'imports:create')) {
    return can(user, 'imports:view')
      ? [title, stateView('empty', VIEW_ONLY)]
      : [title, stateView('denied', 'Você não tem permissão para importar colaboradores.')];
  }

  const status = createStatusRegion();
  const input = el('input', {
    id: 'pf-importacao-arquivo',
    name: 'arquivo',
    type: 'file',
    accept: '.xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'aria-describedby': 'pf-importacao-arquivo-dica',
  });
  // b7: origem do arquivo. A origem com dado real só é aceita com o registro LGPD completo (o servidor confere).
  const origin = el('fieldset', { class: 'pf-picker-results', id: 'pf-importacao-origem' }, [
    el('legend', {}, ['Origem do arquivo']),
    ...[
      ['ficticio', 'Dados fictícios de teste'],
      ['planilha-rh', 'Planilha do RH (dados reais: exige o registro LGPD completo)'], // 1.1-E (AA-Q1)
      ['alterdata-ia', 'Relatório do Alterdata convertido por IA (dados reais: exige o registro LGPD completo)'],
    ].map(([value, label], index) => {
      const id = `pf-importacao-origem-${value}`;
      const radio = el('input', { type: 'radio', name: 'origem', id, value });
      radio.checked = index === 0;
      return el('div', { class: 'pf-picker-option' }, [radio, el('label', { for: id }, [label])]);
    }),
  ]);
  const send = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Ver prévia']);
  const form = el('form', { class: 'pf-form', novalidate: '' }, [
    el('div', { class: 'pf-field' }, [
      el('label', { for: input.id }, ['Planilha (.xlsx) ou arquivo CSV']),
      el('p', { id: 'pf-importacao-arquivo-dica', class: 'pf-field-hint' }, [
        'Gere os arquivos de exemplo com "npm run import:exemplos" (pasta exemplos-importacao; os nomes de coluna aceitos estão no LEIA-ME.txt).',
      ]),
      input,
    ]),
    origin,
    el('div', { class: 'pf-form-actions' }, [send]),
  ]);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (send.disabled) return;
    status.clear();
    const file = input.files?.[0];
    if (!file) {
      status.error('Escolha a planilha (.xlsx) ou o arquivo CSV.');
      input.focus();
      return;
    }

    if (file.size > MAX_BYTES) {
      status.error('O arquivo passa de 1 MB.');
      return;
    }

    // Só o CSV precisa ser UTF-8; planilhas (.xlsx, e o .xls antigo, recusado com mensagem própria) são conferidas pelo
    // servidor, que decide o formato pelos bytes, não pelo nome.
    if (!/\.xlsx?$/i.test(file.name) && !(await isUtf8(file))) {
      status.error('Salve o arquivo como CSV UTF-8.');
      return;
    }

    send.disabled = true;
    send.textContent = 'Lendo o arquivo…';
    const chosenOrigin = origin.querySelector('input:checked')?.value ?? 'ficticio';
    const { status: code, body } = await uploadFile('/api/importacoes/colaboradores/previa', file, { origin: chosenOrigin });
    send.disabled = false;
    send.textContent = 'Ver prévia';
    if (code === 200) {
      navigate(`/importacoes/${encodeURIComponent(body.id)}`);
      return;
    }

    if (code === 401) {
      window.location.reload(); // sessão expirou: o app leva ao login
      return;
    }

    // A mensagem do servidor já traz a lista de colunas quando falta alguma (QA de 13/10/2026: nada repetido).
    status.error(
      code === 0 ? 'Não foi possível conectar ao servidor. Nada foi enviado.' : (body.error ?? 'Não foi possível ler o arquivo.'),
    );
  });

  return [title, rulesNotice(), status.node, form];
}

// ---------------------------------------------------------------- Prévia
export function importPreviewPage(id, { user, navigate }) {
  const title = el('h1', {}, ['Prévia da importação']);
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando a prévia…')]);
  if (!can(user, 'imports:create')) {
    body.replaceChildren(
      can(user, 'imports:view') ? stateView('empty', VIEW_ONLY) : stateView('denied', 'Você não tem permissão para ver esta prévia.'),
    );
    return [title, body];
  }

  async function load() {
    const { status, body: data } = await requestJson('GET', `/api/importacoes/${encodeURIComponent(id)}`);
    if (status !== 200) {
      const message =
        status === 404
          ? 'Prévia não encontrada. Só quem enviou o arquivo vê a prévia dele.'
          : status === 403
            ? 'Você não tem permissão para ver esta prévia.'
            : (data?.error ?? 'Não foi possível carregar a prévia. Verifique a conexão e tente novamente.');
      body.replaceChildren(stateView(status === 404 ? 'notFound' : status === 403 ? 'denied' : 'error', message, [toUpload()]));
      return;
    }

    const totals = data.totais;
    const summary = el('dl', { class: 'pf-details' });
    for (const [label, value] of [
      ['Arquivo', data.arquivo],
      ['Origem do arquivo', data.origem ?? '—'],
      ['Linhas de dados', totals.linhas],
      ['Novas', totals.novas],
      ...(totals.salarioAPreencher ? [['Salário a preencher em já cadastrados (aviso)', totals.salarioAPreencher]] : []),
      ...(totals.centroCustoAPreencher ? [['Centro de custo a preencher em já cadastrados (aviso)', totals.centroCustoAPreencher]] : []),
      ['Já cadastradas, iguais (aviso)', totals.jaCadastradas],
      ['Com erro', totals.comErro],
      ['Linhas em branco', totals.linhasEmBranco],
      ['Colunas ignoradas', totals.colunasIgnoradas],
    ]) {
      summary.append(el('dt', {}, [label]), el('dd', {}, [String(value)])); // texto sempre como texto (nome do arquivo)
    }

    body.replaceChildren(
      el('div', { class: 'pf-detail-actions' }, [toUpload()]),
      summary,
      ...(data.embaralhado ? [scrambledNote()] : []),
      ...(data.salarioMascarado ? [salaryMaskedNote()] : []),
      ...(data.linhasApagadasEm
        ? [
            el('p', { class: 'pf-d10', role: 'note' }, [
              `As linhas lidas deste arquivo foram apagadas pela retenção (LGPD) em ${formatDateTime(data.linhasApagadasEm)}; ficou só o resumo.`,
            ]),
          ]
        : []),
      loadSection(data),
      el('h2', {}, ['Relatório: erros e avisos']),
      el('p', { class: 'pf-muted' }, [LINE_HINT, ' O relatório nunca mostra o valor das células.']),
      createGrid({
        endpoint: `/api/importacoes/${encodeURIComponent(id)}/relatorio`,
        exportEndpoint: `/api/importacoes/${encodeURIComponent(id)}/relatorio.csv`,
        label: 'erros e avisos',
        singular: 'item',
        emptyText: 'Nenhum erro ou aviso: todas as linhas estão certas.',
      }),
      sampleSection(data.previa),
    );
  }

  /**
   * b4: a carga segue para a conferência e a aprovação por outra pessoa (6.8 C5–C7) — só sem erro e com algo novo
   * (tudo ou nada, C3). Depois de enviada, a situação e os caminhos para a conferência e o pedido.
   */
  function loadSection(data) {
    const status = createStatusRegion();
    if (data.situacao !== 'previa') {
      return el('section', { class: 'pf-block', 'aria-labelledby': 'pf-carga-titulo' }, [
        el('h2', { id: 'pf-carga-titulo' }, ['Carga']),
        el('p', { role: 'note' }, [el('strong', {}, ['Situação: ']), LOAD_STATUS[data.situacao] ?? data.situacao]),
        el('div', { class: 'pf-detail-actions' }, [
          el('a', { href: `/importacoes/${encodeURIComponent(id)}/conferencia`, 'data-link': '', class: 'pf-button' }, [
            'Abrir a conferência',
          ]),
          ...(data.aprovacao
            ? [
                el('a', { href: `/aprovacoes/${encodeURIComponent(data.aprovacao)}`, 'data-link': '', class: 'pf-button' }, [
                  'Ver o pedido de aprovação',
                ]),
              ]
            : []),
        ]),
      ]);
    }

    if (!data.gravacao.disponivel) {
      return el('div', { class: 'pf-import-commit-off', role: 'note' }, [
        el('strong', {}, ['A carga não pode seguir: ']),
        data.gravacao.motivo,
      ]);
    }

    const send = el('button', { type: 'button', class: 'pf-button pf-button--confirm' }, ['Enviar a carga para conferência']);
    send.addEventListener('click', async () => {
      if (send.disabled) return;
      status.clear();
      send.disabled = true;
      const { status: code, body: result } = await requestJson('POST', `/api/importacoes/${encodeURIComponent(id)}/enviar`);
      send.disabled = false;
      if (code === 202) {
        navigate(`/importacoes/${encodeURIComponent(id)}/conferencia`, { notice: SENT });
        return;
      }

      const link =
        code === 409 && result?.aprovacao
          ? [
              el('a', { href: `/aprovacoes/${encodeURIComponent(result.aprovacao)}`, 'data-link': '' }, [
                'Ver o pedido pendente deste arquivo',
              ]),
            ]
          : [];
      status.error(
        code === 0 ? 'Não foi possível conectar ao servidor. Nada foi enviado.' : (result?.error ?? 'Não foi possível enviar a carga.'),
        link,
      );
    });
    return el('section', { class: 'pf-block', 'aria-labelledby': 'pf-carga-titulo' }, [
      el('h2', { id: 'pf-carga-titulo' }, ['Carga']),
      el('p', { class: 'pf-d10', role: 'note' }, [
        `Sem erros: ${data.totais.novas} colaboradores novos${toFillText(data.totais.salarioAPreencher)}${costCenterFillText(data.totais.centroCustoAPreencher)}. Ao enviar, o sistema sorteia 20% das linhas novas de cada empresa para a conferência contra o arquivo de origem. `,
        'Quem confere e aprova é outra pessoa com "Importador — aprovar" (o RH envia; o DP confere a amostra e aprova a carga). Só depois da aprovação a carga é gravada, inteira.',
      ]),
      status.node,
      send,
    ]);
  }

  /** Amostra (até 20 linhas válidas) para conferir a leitura; não é a lista completa. No celular vira cartões. */
  function sampleSection(rows) {
    const heading = el('h2', {}, ['Amostra: primeiras linhas válidas']);
    if (rows.length === 0) return el('section', {}, [heading, stateView('empty', 'Nenhuma linha válida no arquivo.')]);
    const columns = [
      ['Linha', (row) => String(row.linha)],
      ['Nome', (row) => row.nome ?? '—'],
      ['CPF', (row) => row.cpf ?? '—'],
      ['Empresa', (row) => row.empresa ?? '—'],
      ['Matrícula', (row) => row.matricula],
      ['Admissão', (row) => formatDate(row.admissao)],
      ['Função', (row) => row.funcao],
      ['Nível', (row) => row.nivel ?? '—'], // 1.1-C2
      ['Regime', (row) => row.vinculo], // 1.1-B (46): antes "Vínculo"
      ['Centro de custo', costCenterCell],
      ['Departamento', (row) => row.departamento ?? '—'],
      ['Turno', (row) => row.turno ?? '—'],
      ['Unidade', (row) => row.unidade ?? '—'],
      ['Situação', (row) => STATUS_LABELS[row.situacao] ?? '—'],
      ...(hasProvider(rows) ? [PROVIDER_COLUMN] : []),
      ...(hasSalary(rows) ? [SALARY_COLUMN] : []),
      ['Na importação', (row) => IMPORT_STATUS[row.situacaoNaImportacao] ?? 'Já cadastrada'],
    ];
    const table = el('table', { class: 'pf-grid-table' }, [
      el('caption', { class: 'pf-visually-hidden' }, [`Amostra de ${rows.length} linhas válidas do arquivo.`]),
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
        rows.map((row) =>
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
    return el('section', { class: 'pf-grid' }, [
      heading,
      el('p', { class: 'pf-muted' }, ['Para conferir a leitura do arquivo; não é a lista completa.']),
      el('div', { class: 'pf-grid-table-wrap' }, [table]),
    ]);
  }

  load();
  return [title, body];
}

/** QA da S1: "e 1 salário a preencher em já cadastrados" (só quando houver). */
const toFillText = (count) => (count ? ` e ${count} ${count === 1 ? 'salário' : 'salários'} a preencher em já cadastrados` : '');
/** 1.1-carga-cc: "e 3 centros de custo a preencher em já cadastrados" (só quando houver). */
const costCenterFillText = (count) =>
  count ? ` e ${count} ${count === 1 ? 'centro de custo' : 'centros de custo'} a preencher em já cadastrados` : '';

/** Situação da linha na importação (1.1-S1, P-139: o salário de quem já está cadastrado é preenchido). */
const IMPORT_STATUS = Object.freeze({
  nova: 'Nova',
  'ja-cadastrada': 'Já cadastrada',
  'salario-a-preencher': 'Salário a preencher',
  'centro-de-custo-a-preencher': 'Centro de custo a preencher', // 1.1-carga-cc
  'salario-e-centro-de-custo-a-preencher': 'Salário e centro de custo a preencher',
});

/** 1.1-A5 (P-112): carga com dado real fora de produção — CPF e salário embaralhados. */
const SCRAMBLED_NOTICE =
  'CPF e salário embaralhados (P-112): não são os valores do arquivo. Na conferência contra o arquivo de origem, confira os outros campos.';
const scrambledNote = () =>
  el('p', { class: 'pf-d10', role: 'note', 'data-embaralhado': '' }, [el('strong', {}, ['Embaralhamento: ']), SCRAMBLED_NOTICE]);
/** 1.1-mascara-salario (AA-17): na homologação, só o salário é mascarado na leitura; CPF e nome são os do arquivo. */
const SALARY_MASKED_NOTICE =
  'Salário mascarado (homologação, AA-17): não é o valor do arquivo. CPF e nome são os do arquivo; na conferência, confira os outros campos.';
const salaryMaskedNote = () =>
  el('p', { class: 'pf-d10', role: 'note', 'data-salario-mascarado': '' }, [
    el('strong', {}, ['Salário mascarado: ']),
    SALARY_MASKED_NOTICE,
  ]);
/** 1.1-A6: a coluna "Salário" só aparece quando o arquivo traz salário (o servidor manda o valor ou "valor restrito"). */
const hasSalary = (rows) => rows.some((row) => row.salario !== null && row.salario !== undefined);
const SALARY_COLUMN = ['Salário', (row) => row.salario ?? '—'];
/** 1.1-F2: a coluna "Prestadora" só aparece quando alguma linha a traz (PJ e Terceiro). */
const hasProvider = (rows) => rows.some((row) => row.prestadora);
const PROVIDER_COLUMN = ['Prestadora', (row) => row.prestadora ?? '—'];

// ---------------------------------------------------------------- Conferência da carga (b4; 6.8 C5–C8)
const REVIEW_COLUMNS = [
  ['Linha', (row) => String(row.linha)],
  ['Empresa', (row) => row.empresa ?? '—'],
  ['CPF', (row) => row.cpf ?? '—'],
  ['Nome', (row) => row.nome ?? '—'],
  ['Matrícula', (row) => row.matricula ?? '—'],
  ['Admissão', (row) => formatDate(row.admissao)],
  ['Função', (row) => row.funcao ?? '—'],
  ['Nível', (row) => row.nivel ?? '—'], // 1.1-C2
  ['Regime', (row) => row.vinculo ?? '—'], // 1.1-B (46): antes "Vínculo"
  ['Centro de custo', costCenterCell],
  ['Departamento', (row) => row.departamento ?? '—'],
  ['Turno', (row) => row.turno ?? '—'],
  ['Unidade', (row) => row.unidade ?? '—'],
  ['Situação', (row) => STATUS_LABELS[row.situacao] ?? '—'],
];

const checkText = (check) =>
  check ? `${check.correta ? 'Correta' : 'Errada'} · por ${check.por ?? '—'} em ${formatDateTime(check.em)}` : 'Não conferida';

/** @param {string} id @param {{ navigate: Function, takeFlash: () => string|null }} context */
export function importReviewPage(id, { navigate, takeFlash }) {
  const title = el('h1', {}, ['Conferência da carga']);
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando a conferência…')]);
  const reload = (notice) => navigate(`/importacoes/${encodeURIComponent(id)}/conferencia`, { notice });

  // Marcar como errada: confirmação (exige conferir todas e a carga terá de ser reprovada).
  const wrongMessage = el('div', { class: 'pf-dialog-message' });
  const wrongTitle = el('h2', { id: 'pf-errada-titulo' }, ['Marcar a linha como errada?']);
  const wrongYes = el('button', { type: 'button', class: 'pf-button pf-button--danger' }, ['Marcar como errada']);
  const wrongNo = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Cancelar']);
  const wrongDialog = el('dialog', { class: 'pf-dialog', 'aria-labelledby': 'pf-errada-titulo' }, [
    wrongTitle,
    el('p', {}, [
      'Com uma linha errada, a conferência passa a exigir TODAS as linhas novas e a carga não pode ser aprovada: reprove o pedido e peça o arquivo corrigido (tudo ou nada). Uma linha errada não volta a correta.',
    ]),
    wrongMessage,
    el('div', { class: 'pf-dialog-actions' }, [wrongNo, wrongYes]),
  ]);
  let pendingWrong = null;
  wrongNo.addEventListener('click', () => wrongDialog.close());
  wrongDialog.addEventListener('close', () => pendingWrong?.trigger.focus());
  wrongYes.addEventListener('click', async () => {
    const outcome = await mark(pendingWrong.line, false);
    if (outcome.ok) {
      wrongDialog.close();
      reload(`Linha ${pendingWrong.line} marcada como errada. Agora é preciso conferir todas as linhas novas.`);
    } else {
      wrongMessage.replaceChildren(stateView('error', outcome.error));
    }
  });

  async function mark(line, correct) {
    const { status: code, body: result } = await requestJson('PUT', `/api/importacoes/${encodeURIComponent(id)}/conferencia/${line}`, {
      correta: correct,
    });
    return code === 200 ? { ok: true } : { ok: false, error: result?.error ?? 'Não foi possível registrar a conferência agora.' };
  }

  async function load() {
    const { status: code, body: data } = await requestJson('GET', `/api/importacoes/${encodeURIComponent(id)}/conferencia`);
    if (code !== 200) {
      const message =
        code === 404
          ? 'Conferência não encontrada. Ela existe depois que a carga é enviada, e só quem gerou ou quem confere e aprova a vê.'
          : (data?.error ?? 'Não foi possível carregar a conferência.');
      body.replaceChildren(stateView(code === 404 ? 'notFound' : 'error', message, [toUpload()]));
      return;
    }

    const summary = el('dl', { class: 'pf-details' });
    for (const [label, value] of [
      ['Arquivo', data.arquivo],
      ['Origem do arquivo', data.origem ?? '—'],
      ['Situação', LOAD_STATUS[data.situacao] ?? data.situacao],
      ['Gerada por', data.geradaPor ?? '—'],
      ['Enviada em', formatDateTime(data.enviadaEm)],
      ['Linhas novas', String(data.totais.novas)],
      ...(data.totais.salarioAPreencher ? [['Salário a preencher (já cadastrados)', String(data.totais.salarioAPreencher)]] : []),
      ...(data.totais.centroCustoAPreencher
        ? [['Centro de custo a preencher (já cadastrados)', String(data.totais.centroCustoAPreencher)]]
        : []),
      ['Amostra por empresa', data.empresas.map((item) => `${item.empresa}: ${item.amostra} de ${item.linhasNovas}`).join(' · ')],
      [
        'Conferidas',
        `${data.totais.conferidas} de ${data.totais.exigidas}${data.conferirTodas ? ' (todas as linhas novas)' : ' (amostra)'}`,
      ],
      ['Erradas', String(data.totais.erradas)],
      ...(data.resultado
        ? [
            ['Gravados', String(data.resultado.gravados)],
            ['Aprovada por', data.resultado.aprovadaPor ?? '—'],
          ]
        : []),
    ]) {
      summary.append(el('dt', {}, [label]), el('dd', {}, [value]));
    }

    const notes = [...(data.embaralhado ? [scrambledNote()] : []), ...(data.salarioMascarado ? [salaryMaskedNote()] : [])];
    if (data.souQuemGerou) {
      notes.push(
        el('p', { class: 'pf-d10', role: 'note' }, [
          'Você gerou esta carga: quem confere e aprova é outra pessoa (6.8 C7). Aqui você acompanha.',
        ]),
      );
    }

    if (data.conferirTodas && data.situacao === 'em-conferencia') {
      notes.push(
        el('p', { class: 'pf-login-alert', role: 'alert' }, [
          'Há linha conferida como errada: a conferência exige todas as linhas novas e a carga não pode ser aprovada. Reprove o pedido e peça o arquivo corrigido.',
        ]),
      );
    } else if (data.situacao === 'em-conferencia') {
      notes.push(
        el('p', { class: 'pf-muted' }, [
          'Compare cada linha com o arquivo de origem. Todas as linhas da amostra precisam estar corretas; se alguma estiver errada, confere-se todas (6.8 C5). Depois, aprove em "Ver o pedido de aprovação".',
        ]),
      );
    }

    const actions = el('div', { class: 'pf-detail-actions' }, [
      toUpload(),
      ...(data.aprovacao
        ? [
            el('a', { href: `/aprovacoes/${encodeURIComponent(data.aprovacao)}`, 'data-link': '', class: 'pf-button' }, [
              'Ver o pedido de aprovação',
            ]),
          ]
        : []),
    ]);

    // QA do b3/b4: cada linha é um cartão — em tela larga, os campos em duas linhas e as ações sempre visíveis à direita
    // (sem rolagem lateral em 1366 px); no celular, empilhado. Rótulo e valor separados (nada de cabeçalhos colados).
    const reviewColumns = [
      ...REVIEW_COLUMNS.slice(1),
      ...(hasProvider(data.linhas) ? [PROVIDER_COLUMN] : []),
      ...(hasSalary(data.linhas) ? [SALARY_COLUMN] : []),
    ];
    const items = data.linhas.map((row) => {
      const fields = el('dl', { class: 'pf-review-fields' });
      for (const [label, value] of reviewColumns) {
        // QA do b8: CPF, matrícula e datas nunca quebram no meio.
        const nowrap = ['CPF', 'Matrícula', 'Admissão'].includes(label) ? 'pf-review-field pf-review-field--nowrap' : 'pf-review-field';
        fields.append(el('div', { class: nowrap }, [el('dt', {}, [label]), el('dd', {}, [value(row)])]));
      }

      const buttons = [];
      if (data.podeConferir) {
        if (row.conferencia?.correta !== false && row.conferencia?.correta !== true) {
          const ok = el('button', { type: 'button', class: 'pf-button pf-button--confirm pf-button--small' }, [
            'Correta',
            el('span', { class: 'pf-visually-hidden' }, [` (linha ${row.linha})`]),
          ]);
          ok.addEventListener('click', async () => {
            ok.disabled = true;
            const outcome = await mark(row.linha, true);
            if (outcome.ok) reload(`Linha ${row.linha} conferida: correta.`);
            else {
              ok.disabled = false;
              status.error(outcome.error);
            }
          });
          buttons.push(ok);
        }

        if (row.conferencia?.correta !== false) {
          const wrong = el('button', { type: 'button', class: 'pf-button pf-button--danger pf-button--small' }, [
            'Errada',
            el('span', { class: 'pf-visually-hidden' }, [` (linha ${row.linha})`]),
          ]);
          wrong.addEventListener('click', () => {
            pendingWrong = { line: row.linha, trigger: wrong };
            wrongTitle.textContent = `Marcar a linha ${row.linha} como errada?`;
            wrongMessage.replaceChildren();
            openInline(wrongDialog);
            wrongNo.focus();
          });
          buttons.push(wrong);
        }
      }

      const state = row.conferencia ? (row.conferencia.correta ? 'correta' : 'errada') : 'pendente';
      return el('li', { class: 'pf-review-item', id: `pf-conferencia-linha-${row.linha}`, 'data-state': state }, [
        el('div', { class: 'pf-review-head' }, [
          el('h3', { class: 'pf-review-title' }, [`Linha ${row.linha}`]),
          el('p', { class: 'pf-review-check' }, [checkText(row.conferencia)]),
        ]),
        fields,
        ...(buttons.length > 0 ? [el('div', { class: 'pf-review-actions' }, buttons)] : []),
      ]);
    });
    const list = el('ol', { class: 'pf-review-list', 'aria-label': `Linhas para conferir: ${data.linhas.length}` }, items);

    body.replaceChildren(
      actions,
      summary,
      ...notes,
      el('section', { class: 'pf-block', 'aria-labelledby': 'pf-conferencia-linhas' }, [
        el('h2', { id: 'pf-conferencia-linhas' }, [data.conferirTodas ? 'Todas as linhas novas' : 'Amostra sorteada']),
        el('p', { class: 'pf-muted' }, [LINE_HINT]),
        list,
      ]),
      wrongDialog,
    );
  }

  load();
  return [title, status.node, body];
}
