// 1.2-esocial-custo (AA-18) — Custo de pessoal · eSocial. O DP envia o pacote do portal; o servidor lê, classifica, confere e
// pede a aprovação. Sem regra de negócio aqui: leitura, classificação, máscara, permissões e totais são do servidor.
// Telas: /custo-pessoal (importar e importações), /custo-pessoal/importacoes/:id (conferência e de/para), /custo-pessoal/tabela.
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { requestJson, uploadZips } from '../api.js';

const can = (user, permission) => (user?.permissions ?? []).includes(permission);
const brl = (value) =>
  value === null || value === undefined ? '—' : value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const competence = (month) => (month ? `${month.slice(5, 7)}/${month.slice(0, 4)}` : '—');
const when = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—');
const link = (href, text) => el('a', { href, 'data-link': '' }, [text]);
const cell = (label, content, attributes = {}) => el('td', { 'data-rotulo': label, ...attributes }, [content ?? '—']);
/** Tabela que vira cartões no celular (F38 / P2): cada célula leva o rótulo. */
const table = (headers, rows, className = '') =>
  el('table', { class: `pf-table pf-cost-table ${className}` }, [
    el('thead', {}, [
      el(
        'tr',
        {},
        headers.map((label) => el('th', { scope: 'col' }, [label])),
      ),
    ]),
    el('tbody', {}, rows),
  ]);
/** Aviso de sucesso na região de estado (a região só tem erro e limpar). */
const ok = (status, message) => status.node.replaceChildren(el('p', { class: 'pf-cost-ok', role: 'status' }, [message]));
const nav = () =>
  el('nav', { class: 'pf-cost-nav', 'aria-label': 'Custo de pessoal' }, [
    link('/custo-pessoal', 'Importações'),
    ' · ',
    link('/custo-pessoal/tabela', 'Tabela por funcionário'),
  ]);

// ---------------------------------------------------------------- importar e importações

function importForm(context, refresh) {
  const status = createStatusRegion();
  const input = el('input', { type: 'file', id: 'pf-custo-arquivos', multiple: '', accept: '.zip,.xml,application/zip,text/xml' });
  const upload = el('progress', { max: '100', value: '0', class: 'pf-cost-progress', 'aria-label': 'Envio' });
  const processing = el('progress', { max: '100', value: '0', class: 'pf-cost-progress', 'aria-label': 'Processamento' });
  const phase = el('p', { class: 'pf-muted', 'aria-live': 'polite' }, ['']);
  const choice = el('div', { class: 'pf-cost-choice' }, []);
  const button = el('button', { type: 'submit', class: 'pf-button' }, ['Importar']);
  // Substituir (padrão) ou Complementar a competência já importada (o servidor confere os pacotes pelo SHA-256)
  const rescission = el('input', { type: 'checkbox', id: 'pf-custo-rescisao', checked: '' });
  const modes = el('fieldset', { class: 'pf-cost-modes' }, [
    el('legend', {}, ['Se a competência já foi importada']),
    el('label', { class: 'pf-radio' }, [
      el('input', { type: 'radio', name: 'pf-custo-modo', value: 'substituir', checked: '' }),
      ' Substituir (a nova importação toma o lugar da anterior)',
    ]),
    el('label', { class: 'pf-radio' }, [
      el('input', { type: 'radio', name: 'pf-custo-modo', value: 'complementar' }),
      ' Complementar (soma pacotes novos ao que já foi importado; selecione também os .zip já importados — o XML não é guardado)',
    ]),
  ]);

  async function follow(job) {
    for (;;) {
      if (job.situacao === 'confirmar') return askCompetence(job);
      if (job.situacao === 'concluida') {
        phase.textContent = 'Importação concluída e enviada para aprovação.';
        refresh();
        context.navigate(`/custo-pessoal/importacoes/${job.importacao}`, {
          notice: 'Competência importada e enviada para aprovação. Confira os totais.',
        });
        return null;
      }

      if (job.situacao === 'falhou') {
        status.error(job.erro ?? 'Não foi possível processar o pacote.');
        phase.textContent = '';
        return null;
      }

      const { done = 0, total = 0, phase: step } = job.progresso ?? {};
      processing.value = total ? Math.round((done / total) * 100) : 0;
      phase.textContent =
        step === 'esquema'
          ? 'Validando pelos XSD oficiais…'
          : job.situacao === 'gravando'
            ? 'Gravando…'
            : `Lendo arquivos: ${done.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')}`;
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const next = await requestJson('GET', `/api/custo-pessoal/tarefas/${job.id}`);
      if (next.status !== 200) {
        status.error('A tarefa de importação não foi encontrada. Envie de novo.');
        return null;
      }

      job = next.body;
    }
  }

  function askCompetence(job) {
    phase.textContent = 'O pacote mistura competências. Escolha qual importar:';
    const options = job.competencias.map(({ period, count }, index) =>
      el('label', { class: 'pf-radio' }, [
        el('input', {
          type: 'radio',
          name: 'pf-custo-competencia',
          value: period,
          ...(period === job.sugerida || index === 0 ? { checked: '' } : {}),
        }),
        ` ${competence(period)} (${count} S-1200)`,
      ]),
    );
    const confirm = el('button', { type: 'button', class: 'pf-button' }, ['Confirmar competência']);
    confirm.addEventListener('click', async () => {
      const chosen = choice.querySelector('input[name="pf-custo-competencia"]:checked')?.value;
      confirm.disabled = true;
      const result = await requestJson('POST', `/api/custo-pessoal/tarefas/${job.id}/competencia`, { competencia: chosen });
      choice.replaceChildren();
      if (result.status !== 202) {
        status.error(result.body.error ?? 'Não foi possível confirmar.');
        return;
      }

      await follow(result.body);
    });
    choice.replaceChildren(el('fieldset', {}, [el('legend', {}, ['Competência']), ...options, confirm]));
    return null;
  }

  const form = el('form', { class: 'pf-form pf-cost-import' }, [
    el('h2', {}, ['Importar pacote do eSocial']),
    el('p', { class: 'pf-muted' }, [
      'Os .zip do download do portal (como vêm) ou XML soltos. Usados: S-1200, S-1010, S-5001, S-5003, S-5011 e S-3000; os demais são contados e ignorados. O XML não é guardado. Reimportar a mesma competência substitui a anterior e cancela a aprovação.',
    ]),
    el('label', { for: 'pf-custo-arquivos' }, ['Arquivos']),
    input,
    modes,
    el('label', { for: 'pf-custo-rescisao', class: 'pf-checkbox' }, [
      rescission,
      ' Incluir verbas rescisórias (S-2299 e S-2399 da competência; a Meire ainda confirma se a rescisão entra no custo)',
    ]),
    button,
    el('label', {}, ['Envio']),
    upload,
    el('label', {}, ['Processamento']),
    processing,
    phase,
    choice,
    status.node,
  ]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const files = [...input.files];
    if (files.length === 0) {
      status.error('Escolha os .zip ou XML do portal.');
      return;
    }

    button.disabled = true;
    status.clear();
    try {
      const mode = form.querySelector('input[name="pf-custo-modo"]:checked')?.value ?? 'substituir';
      const sent = await uploadZips('/api/custo-pessoal/importacoes', files, {
        onProgress: (ratio) => (upload.value = Math.round(ratio * 100)),
        headers: { 'x-modo': mode, 'x-verbas-rescisorias': rescission.checked ? 'sim' : 'nao' },
      });
      if (sent.status !== 202) {
        status.error(
          sent.body.error ?? (sent.status === 0 ? 'A conexão caiu durante o envio. Envie de novo.' : 'Não foi possível enviar.'),
        );
        return;
      }

      await follow(sent.body);
    } finally {
      button.disabled = false;
    }
  });
  return form;
}

export function costPage(context) {
  const user = context.user;
  const list = el('section', { class: 'pf-cost-list', 'aria-labelledby': 'pf-custo-importacoes' }, [
    el('p', { class: 'pf-muted' }, ['Carregando…']),
  ]);
  async function refresh() {
    const { status, body } = await requestJson('GET', '/api/custo-pessoal/importacoes');
    if (status !== 200) {
      list.replaceChildren(stateView('error', body.error ?? 'Não foi possível carregar as importações.'));
      return;
    }

    if (body.itens.length === 0) {
      list.replaceChildren(
        el('h2', { id: 'pf-custo-importacoes' }, ['Importações']),
        el('p', { class: 'pf-muted' }, ['Nenhuma competência importada.']),
      );
      return;
    }

    list.replaceChildren(
      el('h2', { id: 'pf-custo-importacoes' }, ['Importações']),
      table(
        ['Competência', 'Situação', 'Trabalhadores', 'Fora do cadastro', 'Rejeitados', 'Sem classificação', 'Importado', 'Aprovado', ''],
        body.itens.map((item) =>
          el('tr', { class: item.status === 'replaced' ? 'pf-muted' : '' }, [
            cell('Competência', competence(item.competence)),
            cell('Situação', `${item.situacao}${item.masked ? ' · valores sintéticos (AA-17)' : ''}`),
            cell('Trabalhadores', String(item.workers)),
            cell('Fora do cadastro', String(item.outsideRegistry)),
            cell('Rejeitados', String(item.rejected)),
            cell('Sem classificação', String(item.unclassified), item.unclassified > 0 ? { class: 'pf-cost-alert' } : {}),
            cell('Importado', `${item.importedByLogin ?? '—'} em ${when(item.importedAt)}`),
            cell('Aprovado', item.approvedAt ? `${item.approvedByLogin} em ${when(item.approvedAt)}` : '—'),
            cell('', link(`/custo-pessoal/importacoes/${item.id}`, 'Conferência')),
          ]),
        ),
      ),
    );
  }

  refresh();
  return [
    el('h1', {}, ['Custo de pessoal · eSocial']),
    nav(),
    ...(can(user, 'personnel-cost:create') ? [importForm(context, refresh)] : []),
    list,
  ];
}

// ---------------------------------------------------------------- conferência e de/para

function rubricEditor(id, data, status) {
  const options = Object.entries(data.classes);
  const rows = data.rubrics.map((rubric) => {
    const select = el('select', { 'aria-label': `Classe da rubrica ${rubric.code}` }, [
      el('option', { value: '' }, ['—']),
      ...options.map(([value, label]) =>
        el('option', { value, ...((rubric.override ?? rubric.automatic) === value ? { selected: '' } : {}) }, [label]),
      ),
    ]);
    const send = el('button', { type: 'button', class: 'pf-button pf-button-small' }, ['Enviar']);
    send.disabled = !data.canEdit || Boolean(rubric.pendingRequestId);
    select.disabled = send.disabled;
    send.addEventListener('click', async () => {
      if (!select.value) return;
      send.disabled = true;
      const result = await requestJson('PUT', '/api/custo-pessoal/rubricas', {
        chave: rubric.key,
        classe: select.value,
        versao: rubric.version,
      });
      if (result.status === 202) ok(status, 'De/para enviado para aprovação (vale depois de aprovado).');
      else status.error(result.body.error ?? 'Não foi possível enviar o de/para.');
    });
    const missing = !rubric.override && !rubric.automatic;
    return el('tr', missing ? { class: 'pf-cost-alert' } : {}, [
      cell('Rubrica', `${rubric.code}${rubric.table ? ` (tabela ${rubric.table})` : ''}`),
      cell('Descrição', rubric.description ?? '—'),
      cell('Natureza', rubric.nature ?? '—'),
      cell('Tipo', rubric.type ?? '—'),
      cell('Automática', rubric.automatic ? data.classes[rubric.automatic] : 'Sem classificação'),
      cell(
        'De/para',
        rubric.pendingRequestId
          ? link(`/aprovacoes/${rubric.pendingRequestId}`, 'Pedido pendente')
          : rubric.override
            ? data.classes[rubric.override]
            : '—',
      ),
      el('td', { 'data-rotulo': 'Classificar' }, [select, send]),
    ]);
  });
  return el('section', { 'aria-labelledby': `pf-custo-rubricas-${id}` }, [
    el('h2', { id: `pf-custo-rubricas-${id}` }, ['De/para de rubricas']),
    el('p', { class: 'pf-muted' }, [
      'A classe vem da natureza (natRubr) e do tipo da rubrica. O de/para sobrescreve e vale depois de aprovado. Rubrica sem classificação bloqueia a aprovação.',
    ]),
    table(['Rubrica', 'Descrição', 'Natureza', 'Tipo', 'Automática', 'De/para', 'Classificar'], rows),
  ]);
}

export function costConferencePage(id) {
  const box = el('div', {}, [el('p', { class: 'pf-muted' }, ['Carregando…'])]);
  const status = createStatusRegion();
  (async () => {
    const [{ status: code, body }, rubrics] = await Promise.all([
      requestJson('GET', `/api/custo-pessoal/importacoes/${encodeURIComponent(id)}`),
      requestJson('GET', `/api/custo-pessoal/importacoes/${encodeURIComponent(id)}/rubricas`),
    ]);
    if (code !== 200) {
      box.replaceChildren(stateView(code === 404 ? 'empty' : 'error', body.error ?? 'Importação não encontrada.'));
      return;
    }

    const summary = body.resumo;
    const count = (bag) =>
      Object.entries(bag ?? {})
        .map(([type, total]) => `${type}: ${total.toLocaleString('pt-BR')}`)
        .join(' · ') || '—';
    const companies = body.empresas.map((company) =>
      el('section', { class: 'pf-cost-company' }, [
        el('h3', {}, [`Empresa ${company.empresa} — ${company.trabalhadores} trabalhadores · proventos ${brl(company.proventos)}`]),
        table(
          ['Conferência', 'Rubricas', 'S-5001', 'S-5011', 'S-5003', 'Diferença'],
          company.linhas.map((line) =>
            el('tr', line.destaque ? { class: 'pf-cost-alert' } : {}, [
              cell('Conferência', line.rotulo),
              cell('Rubricas', brl(line.valores.rubricas)),
              cell('S-5001', brl(line.valores.s5001)),
              cell('S-5011', brl(line.valores.s5011)),
              cell('S-5003', brl(line.valores.s5003)),
              cell('Diferença', `${brl(line.diferenca)}${line.destaque ? ' ⚠' : ''}`),
            ]),
          ),
        ),
      ]),
    );
    const orphans = summary.s1200?.orphanReturns ?? { s5001: 0, s5003: 0 };
    box.replaceChildren(
      el('p', {}, [
        el('strong', {}, [`Competência ${competence(body.competencia)} — ${body.situacao}`]),
        body.aprovadoEm ? ` · aprovada por ${body.aprovadoPor} em ${when(body.aprovadoEm)}` : '',
        ` · importada por ${body.importadoPor ?? '—'} em ${when(body.importadoEm)}`,
      ]),
      ...(body.mascarado
        ? [
            el('div', { class: 'pf-note', role: 'note' }, [
              'Valores individuais SINTÉTICOS (homologação, AA-17). Os totais desta conferência são os reais do pacote.',
            ]),
          ]
        : []),
      ...(body.pedido && body.codigoSituacao === 'pending'
        ? [el('p', {}, [link(`/aprovacoes/${body.pedido}`, 'Abrir o pedido "Aprovar e liberar"')])]
        : []),
      ...(orphans.s5001 + orphans.s5003 > 0
        ? [
            el('div', { class: 'pf-note pf-cost-alert', role: 'note' }, [
              `Pacote possivelmente INCOMPLETO: ${orphans.s5001} retorno(s) S-5001 e ${orphans.s5003} S-5003 da competência sem o S-1200 correspondente no pacote. Baixe também os eventos que faltam no portal.`,
            ]),
          ]
        : []),
      el('h2', {}, ['Pacote']),
      el('ul', {}, [
        el('li', {}, [`Arquivos: ${summary.arquivos.toLocaleString('pt-BR')} (${body.pacotes.map((item) => item.name).join(' + ')})`]),
        el('li', {}, [`Usados: ${count(summary.usadosPorEvento)}`]),
        el('li', {}, [`Ignorados: ${count(summary.ignoradosPorTipo)}`]),
        el('li', {}, [
          summary.verbasRescisorias
            ? `Verbas rescisórias incluídas: ${summary.s1200.terminations?.vigentes ?? 0} S-2299/S-2399 vigentes da competência`
            : 'Verbas rescisórias NÃO incluídas (opção desligada nesta importação)',
        ]),
        el('li', {}, [
          `S-1200: ${summary.s1200.vigentes} vigentes · ${summary.s1200.excluded} excluídos (S-3000) · ${summary.s1200.rectified} retificados · ${summary.s1200.otherPeriod} de outra competência`,
        ]),
        el('li', {}, [
          `Trabalhadores: ${summary.trabalhadores} · fora do cadastro (CPF + empresa): ${summary.foraDoCadastro}, dos quais ${summary.foraDesligadosNoPacote} com desligamento (S-2299) no pacote${summary.vinculosAmbiguos ? ` · vínculos ambíguos: ${summary.vinculosAmbiguos}` : ''}`,
        ]),
        ...(summary.modo === 'complement'
          ? [el('li', {}, ['Importação complementar: união dos pacotes já importados com os novos.'])]
          : []),
        ...(summary.leiauteS12 ? [el('li', { class: 'pf-cost-alert' }, [summary.leiauteS12])] : []),
      ]),
      el('h2', {}, ['Conferência por empresa']),
      ...(body.notas?.length
        ? [
            el(
              'ul',
              { class: 'pf-muted pf-cost-notes' },
              body.notas.map((note) => el('li', {}, [note])),
            ),
          ]
        : []),
      ...companies,
      el('h2', {}, [`Rejeitados (${summary.totalRejeitados})`]),
      summary.totalRejeitados === 0
        ? el('p', { class: 'pf-muted' }, ['Nenhum.'])
        : table(
            ['Arquivo', 'Motivo'],
            summary.rejeitados.map((item) => el('tr', {}, [cell('Arquivo', item.file), cell('Motivo', item.reason)])),
          ),
      el('h2', {}, [`Fora do cadastro (${summary.foraDoCadastro})`]),
      body.listaForaDoCadastro === null
        ? el('p', { class: 'pf-muted' }, ['A lista exige a visão individual.'])
        : body.listaForaDoCadastro.length === 0
          ? el('p', { class: 'pf-muted' }, ['Nenhum.'])
          : table(
              ['Matrícula', 'CPF'],
              body.listaForaDoCadastro.map((item) => el('tr', {}, [cell('Matrícula', item.registration), cell('CPF', item.cpf)])),
            ),
      ...(rubrics.status === 200 ? [rubricEditor(id, rubrics.body, status)] : []),
      status.node,
    );
  })();
  return [el('h1', {}, ['Conferência do custo de pessoal']), nav(), box];
}

// ---------------------------------------------------------------- tabela por funcionário

export function costTablePage(context) {
  const fields = [
    ['de', 'De (competência)', 'month'],
    ['ate', 'Até (competência)', 'month'],
    ['empresa', 'Empresa', 'text'],
    ['departamento', 'Departamento', 'text'],
    ['centroCusto', 'Centro de custo', 'text'],
    ['cargo', 'Cargo/função', 'text'],
  ];
  const inputs = Object.fromEntries(fields.map(([name, , type]) => [name, el('input', { id: `pf-custo-${name}`, name, type })]));
  const result = el('div', {}, []);
  const exportLink = el('a', { class: 'pf-button', href: '/api/custo-pessoal/linhas.xlsx', download: '' }, ['Exportar Excel']);
  let sortKey = null;
  let sortDir = 1;
  let data = null;
  const query = () => {
    const params = new URLSearchParams();
    for (const [name, input] of Object.entries(inputs)) if (input.value) params.set(name, input.value);
    return params.toString();
  };

  function render() {
    const labels = data.colunas;
    const textColumns = [
      ['competencia', 'Competência', (row) => competence(row.competencia)],
      ['empresa', 'Empresa', (row) => row.empresa],
      ['matricula', 'Matrícula', (row) => row.matricula],
      ['matriculaEsocial', 'Matrícula no eSocial', (row) => row.matriculaEsocial],
      ['nome', 'Nome', (row) => row.nome ?? (row.foraDoCadastro ? 'Fora do cadastro' : '—')],
      ['cpf', 'CPF', (row) => row.cpf],
      ['departamento', 'Departamento', (row) => row.departamento],
      ['centroCusto', 'Centro de custo', (row) => row.centroCusto],
      ['cargo', 'Cargo/função', (row) => row.cargo],
    ];
    const rows = [...data.itens];
    if (sortKey) {
      rows.sort((a, b) => {
        const left = sortKey in labels ? a.valores[sortKey] : (a[sortKey] ?? '');
        const right = sortKey in labels ? b.valores[sortKey] : (b[sortKey] ?? '');
        return (left > right ? 1 : left < right ? -1 : 0) * sortDir;
      });
    }

    const header = (key, label) => {
      const button = el('button', { type: 'button', class: 'pf-sort' }, [`${label}${sortKey === key ? (sortDir > 0 ? ' ▲' : ' ▼') : ''}`]);
      button.addEventListener('click', () => {
        sortDir = sortKey === key ? -sortDir : 1;
        sortKey = key;
        render();
      });
      return el('th', { scope: 'col' }, [button]);
    };
    const footRow = (title, values) =>
      el('tr', { class: 'pf-cost-foot' }, [
        el('td', { 'data-rotulo': '', colspan: String(textColumns.length) }, [title]),
        ...Object.keys(labels).map((name) => cell(labels[name], brl(values[name]))),
      ]);
    result.replaceChildren(
      ...(data.mascarado
        ? [el('div', { class: 'pf-note', role: 'note' }, ['Valores individuais SINTÉTICOS (homologação, AA-17): não são os do eSocial.'])]
        : []),
      ...data.aprovacao.map((line) => el('p', { class: line.includes('NÃO APROVADO') ? 'pf-cost-alert' : 'pf-muted' }, [line])),
      el('table', { class: 'pf-table pf-cost-table pf-cost-wide' }, [
        el('thead', {}, [
          el('tr', {}, [
            ...textColumns.map(([key, label]) => header(key, label)),
            ...Object.entries(labels).map(([key, label]) => header(key, label)),
          ]),
        ]),
        el(
          'tbody',
          {},
          rows.map((row) =>
            el('tr', row.foraDoCadastro ? { class: 'pf-cost-outside' } : {}, [
              ...textColumns.map(([, label, read]) => cell(label, read(row))),
              ...Object.keys(labels).map((name) => cell(labels[name], brl(row.valores[name]))),
            ]),
          ),
        ),
        el('tfoot', {}, [
          footRow(`Total (${data.rodape.linhas} linhas)`, data.rodape.totais),
          footRow('Média por linha', data.rodape.media),
        ]),
      ]),
    );
  }

  async function load() {
    result.replaceChildren(el('p', { class: 'pf-muted' }, ['Carregando…']));
    const q = query();
    exportLink.setAttribute('href', `/api/custo-pessoal/linhas.xlsx${q ? `?${q}` : ''}`);
    const { status, body } = await requestJson('GET', `/api/custo-pessoal/linhas${q ? `?${q}` : ''}`);
    if (status !== 200) {
      result.replaceChildren(stateView(status === 403 ? 'denied' : 'error', body.error ?? 'Não foi possível carregar a tabela.'));
      return;
    }

    data = body;
    render();
  }

  const form = el('form', { class: 'pf-form pf-cost-filters' }, [
    ...fields.flatMap(([name, label]) => [el('label', { for: `pf-custo-${name}` }, [label]), inputs[name]]),
    el('button', { type: 'submit', class: 'pf-button' }, ['Filtrar']),
    ...(can(context.user, 'personnel-cost-individual:export') ? [exportLink] : []),
  ]);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    load();
  });
  load();
  return [el('h1', {}, ['Custo de pessoal · tabela por funcionário']), nav(), form, result];
}
