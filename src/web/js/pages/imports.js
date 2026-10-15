// F40 fase A — Importar colaboradores: enviar o arquivo e ver a PRÉVIA (plano docs/planos/f40-importador.md). A gravação
// da carga está DESLIGADA (item 9 da pauta / P-36; P-23/P-35). Sem regra de negócio: leitura, validação, repetições e
// permissões são do servidor. A tela confere tamanho e UTF-8 só para avisar antes; o servidor confere de novo.
// Só arquivos FICTÍCIOS até o registro LGPD da carga (P-25/P-26).
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { createGrid } from '../components/grid.js';
import { requestJson, uploadFile } from '../api.js';

const MAX_BYTES = 1024 * 1024;
const LINE_HINT = 'Linha 1 = cabeçalho; linha 2 = primeira linha de dados (como no Excel).';
const VIEW_ONLY = 'Nesta fase só existe a prévia, que exige a permissão "Importador de planilhas — criar".';
const STATUS_LABELS = Object.freeze({ ativo: 'Ativo', afastado: 'Afastado', desligado: 'Desligado' });
const can = (user, permission) => (user?.permissions ?? []).includes(permission);
const formatDate = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
const toUpload = () => el('a', { href: '/importacoes/colaboradores', 'data-link': '', class: 'pf-back-link' }, ['‹ Enviar outro arquivo']);

/** Aviso fixo: só dados fictícios e o formato aceito. */
function rulesNotice() {
  return el('div', { class: 'pf-d10', role: 'note' }, [
    el('strong', {}, ['Somente arquivos fictícios: ']),
    'até o registro LGPD da carga (P-25/P-26), nenhum arquivo com dados reais pode ser enviado. ',
    'Formato: CSV UTF-8 com ponto e vírgula (;), até 1 MB e 10.000 linhas de dados. ',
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
    accept: '.csv,text/csv',
    'aria-describedby': 'pf-importacao-arquivo-dica',
  });
  const send = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Ver prévia']);
  const form = el('form', { class: 'pf-form', novalidate: '' }, [
    el('div', { class: 'pf-field' }, [
      el('label', { for: input.id }, ['Arquivo CSV']),
      el('p', { id: 'pf-importacao-arquivo-dica', class: 'pf-field-hint' }, [
        'Gere os arquivos de exemplo com "npm run import:exemplos" (pasta exemplos-importacao; os nomes de coluna aceitos estão no LEIA-ME.txt).',
      ]),
      input,
    ]),
    el('div', { class: 'pf-form-actions' }, [send]),
  ]);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (send.disabled) return;
    status.clear();
    const file = input.files?.[0];
    if (!file) {
      status.error('Escolha o arquivo CSV.');
      input.focus();
      return;
    }

    if (file.size > MAX_BYTES) {
      status.error('O arquivo passa de 1 MB.');
      return;
    }

    if (!(await isUtf8(file))) {
      status.error('Salve o arquivo como CSV UTF-8.');
      return;
    }

    send.disabled = true;
    send.textContent = 'Lendo o arquivo…';
    const { status: code, body } = await uploadFile('/api/importacoes/colaboradores/previa', file);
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
export function importPreviewPage(id, { user }) {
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
      ['Linhas de dados', totals.linhas],
      ['Novas', totals.novas],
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
      el('div', { class: 'pf-import-commit-off', role: 'note' }, [el('strong', {}, ['Gravação desligada: ']), data.gravacao.motivo]),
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
      ['Vínculo', (row) => row.vinculo],
      ['Centro de custo', (row) => row.centroCusto ?? '—'],
      ['Departamento', (row) => row.departamento ?? '—'],
      ['Turno', (row) => row.turno ?? '—'],
      ['Unidade', (row) => row.unidade ?? '—'],
      ['Situação', (row) => STATUS_LABELS[row.situacao] ?? '—'],
      ['Na importação', (row) => (row.situacaoNaImportacao === 'nova' ? 'Nova' : 'Já cadastrada')],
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
