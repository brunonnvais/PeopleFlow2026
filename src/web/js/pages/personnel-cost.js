// 1.2.1-tela-custo — Custo de pessoal · eSocial, no layout do protótipo APROVADO pela Diretoria (Tadeu, 12/11): cabeçalho com a
// competência e o selo de situação; etapas em abas (Importar · Rubricas · Conferência e aprovação · Tabela por funcionário ·
// Histórico). Sem regra de negócio aqui: permissões, bloqueios da aprovação, filtros, máscara e trilha são do servidor; a tela
// só mostra o que ele decide. O papel vem do login (nada de "Testar como").
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { requestJson, uploadZips } from '../api.js';

const can = (user, permission) => (user?.permissions ?? []).includes(permission);
const brl = (value) =>
  value === null || value === undefined ? '—' : value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const competenceLabel = (month) => (month ? `${month.slice(5, 7)}/${month.slice(0, 4)}` : '—');
const TZ = 'America/Sao_Paulo';
const when = (iso) =>
  iso
    ? new Date(iso).toLocaleString('pt-BR', {
        timeZone: TZ,
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';
const shortWhen = (iso) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
const megabytes = (bytes) => `${(bytes / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
const sum = (bag) => Object.values(bag ?? {}).reduce((total, value) => total + value, 0);
const count = (value) => Number(value ?? 0).toLocaleString('pt-BR');
const round2 = (value) => Math.round(value * 100) / 100;

export const COST_TABS = Object.freeze([
  ['importar', 'Importar'],
  ['rubricas', 'Rubricas'],
  ['conferencia', 'Conferência e aprovação'],
  ['tabela', 'Tabela por funcionário'],
  ['historico', 'Histórico'],
]);
/** Colunas de valor, na ordem do protótipo; Descontos, Base INSS e Base FGTS (exigidos na 1.2) nos lugares deles. */
const VALUE_COLUMNS = Object.freeze([
  ['base', 'Salário base'],
  ['overtime', 'Horas extras'],
  ['night', 'Adic. noturno'],
  ['unhealthy', 'Insalubridade'],
  ['hazard', 'Periculosidade'],
  ['dsr', 'DSR'],
  ['otherEarnings', 'Outros proventos'],
  ['rescission', 'Verbas rescisórias'],
  ['earnings', 'Total proventos'],
  ['deductions', 'Descontos'],
  ['inssBase', 'Base INSS'],
  ['inss', 'INSS (segurado)'],
  ['fgtsBase', 'Base FGTS'],
  ['fgts', 'FGTS'],
  ['totalEsocial', 'Total eSocial'],
]);
/** Campos da linha (API) das colunas de texto, na ordem de TEXT_COLUMNS. */
const TEXT_KEYS = Object.freeze(['matricula', 'matriculaEsocial', 'nome', 'cpf', 'empresa', 'departamento', 'centroCusto', 'cargo']);
const TEXT_COLUMNS = Object.freeze([
  'Matrícula',
  'Matrícula eSocial',
  'Nome',
  'CPF',
  'Empresa',
  'Departamento',
  'Centro de custo',
  'Cargo',
]);
const MODE_HELP = Object.freeze({
  substituir: 'Substituir: apaga a importação anterior desta competência e usa só os arquivos enviados agora.',
  complementar:
    'Complementar: junta com o que já foi importado. Envie de novo os pacotes anteriores junto com o novo; o sistema confere e não conta nada duas vezes.',
});
const EMPTY_FILTERS = () => ({ busca: '', empresa: '', departamento: '', centroCusto: '', cargo: '', foraDoCadastro: false });

const card = (children) => el('section', { class: 'pf-cost-card' }, children);
const note = (kind, text, attributes = {}) => el('p', { class: `pf-cost-note pf-cost-note--${kind}`, ...attributes }, [text]);
const muted = (text) => el('p', { class: 'pf-muted pf-cost-muted' }, [text]);
const pill = (kind, text) => el('span', { class: `pf-cost-pill pf-cost-pill--${kind}` }, [text]);
const tile = (value, label) => el('div', { class: 'pf-cost-tile' }, [el('b', {}, [value]), el('span', {}, [label])]);
/** Tabela com rolagem própria, rolável pelo teclado. */
const scroller = (label, table) => el('div', { class: 'pf-cost-scroll', role: 'region', 'aria-label': label, tabindex: '0' }, [table]);
const button = (text, attributes = {}, kind = '') =>
  el('button', { type: 'button', class: `pf-button${kind ? ` pf-button--${kind}` : ''}`, ...attributes }, [text]);
const headRow = (labels) =>
  el('thead', {}, [
    el(
      'tr',
      {},
      labels.map(([label, numeric]) => el('th', { scope: 'col', ...(numeric ? { class: 'pf-cost-num' } : {}) }, [label])),
    ),
  ]);

/**
 * @param {{ user: object }} context
 * @param {{ tab?: string, importId?: string|null }} [initial]
 */
export function costWorkspace(context, { tab = 'importar', importId = null } = {}) {
  const user = context.user;
  const query = new URLSearchParams(window.location.search);
  const askedTab = query.get('aba') ?? tab;
  const state = {
    tab: COST_TABS.some(([key]) => key === askedTab) ? askedTab : 'importar',
    imports: [],
    current: null,
    conference: null,
    rubrics: null,
    history: null,
    files: [],
    mode: 'substituir',
    rescission: true,
    filters: EMPTY_FILTERS(),
    sort: { key: null, dir: 1 }, // F38: toda coluna ordenável (no navegador; as linhas da competência já vieram filtradas)
    allRows: null,
    waiting: null, // tarefa do envio que espera a escolha da competência ({ job, previous })
  };

  const competenceBox = el('p', { class: 'pf-muted pf-cost-sub' }, ['Carregando…']);
  const status = el('span', { class: 'pf-cost-pill pf-cost-pill--neutral', 'data-situacao': '' }, ['Sem importação']);
  const head = el('div', { class: 'pf-cost-head' }, [
    el('div', { class: 'pf-cost-head-text' }, [el('h1', {}, ['Custo de pessoal · eSocial']), competenceBox]),
    status,
  ]);
  const notice = el('p', { class: 'pf-cost-note pf-cost-note--info', role: 'status', hidden: '' }, ['']);
  const tabButtons = new Map();
  const panels = new Map();
  const tablist = el('div', { class: 'pf-tabs pf-cost-tabs', role: 'tablist', 'aria-label': 'Etapas' }, []);
  for (const [key, label] of COST_TABS) {
    const tabButton = el(
      'button',
      { type: 'button', class: 'pf-tab', role: 'tab', id: `pf-custo-aba-${key}`, 'aria-controls': `pf-custo-painel-${key}` },
      [label],
    );
    tabButton.addEventListener('click', () => selectTab(key));
    tabButton.addEventListener('keydown', (event) => {
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const index = COST_TABS.findIndex(([name]) => name === key);
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const next =
        event.key === 'Home' ? 0 : event.key === 'End' ? COST_TABS.length - 1 : (index + step + COST_TABS.length) % COST_TABS.length;
      selectTab(COST_TABS[next][0]);
      tabButtons.get(COST_TABS[next][0]).focus();
    });
    tabButtons.set(key, tabButton);
    tablist.append(tabButton);
    panels.set(
      key,
      el('div', { class: 'pf-cost-panel', role: 'tabpanel', id: `pf-custo-painel-${key}`, 'aria-labelledby': `pf-custo-aba-${key}` }, []),
    );
  }

  function say(text, kind = 'info') {
    notice.hidden = !text;
    if (!text) return;
    notice.className = `pf-cost-note pf-cost-note--${kind}`;
    notice.textContent = text;
  }

  function selectTab(key) {
    state.tab = key;
    const url = new URL(window.location.href);
    url.searchParams.set('aba', key);
    window.history.replaceState(window.history.state, '', url);
    renderTabs();
    if (key === 'tabela') loadTable(true);
    else if (key === 'historico') loadHistory();
    else renderPanel(key);
  }

  /** O histórico muda com consultas e exportações: lido de novo a cada abertura da aba. */
  async function loadHistory() {
    if (state.current) {
      const history = await requestJson('GET', `/api/custo-pessoal/importacoes/${encodeURIComponent(state.current.id)}/historico`);
      state.history = history.status === 200 ? history.body.itens : state.history;
    }

    renderHistory();
  }

  function renderTabs() {
    for (const [key, tabButton] of tabButtons) {
      const selected = key === state.tab;
      tabButton.setAttribute('aria-selected', String(selected));
      tabButton.tabIndex = selected ? 0 : -1;
      panels.get(key).hidden = !selected;
    }

    const pending = state.conference?.aprovacao?.semClassificacao ?? 0;
    tabButtons
      .get('rubricas')
      .replaceChildren(
        'Rubricas',
        ...(pending ? [el('span', { class: 'pf-cost-tab-count' }, [`(${pending} pendente${pending > 1 ? 's' : ''})`])] : []),
      );
  }

  function renderHeader() {
    if (state.imports.length === 0) {
      competenceBox.replaceChildren('Nenhuma competência importada ainda.');
    } else {
      const select = el(
        'select',
        { id: 'pf-custo-competencia', class: 'pf-cost-competence' },
        state.imports.map((item) =>
          el('option', { value: item.id, ...(item.id === state.current?.id ? { selected: '' } : {}) }, [competenceLabel(item.competence)]),
        ),
      );
      select.addEventListener('change', () => loadImport(select.value));
      competenceBox.replaceChildren(el('label', { for: 'pf-custo-competencia' }, ['Competência ']), select);
    }

    const conference = state.conference;
    const [kind, text, code] = !conference
      ? ['neutral', 'Sem importação', 'none']
      : conference.codigoSituacao === 'approved'
        ? ['ok', `Aprovado por ${conference.aprovadoPor ?? '—'} em ${when(conference.aprovadoEm)}`, 'approved']
        : ['warn', 'Importado · aguardando aprovação', 'pending'];
    status.className = `pf-cost-pill pf-cost-pill--${kind}`;
    status.textContent = text;
    status.dataset.situacao = code;
  }

  // ------------------------------------------------------------------ Importar

  function renderImport() {
    const panel = panels.get('importar');
    if (!can(user, 'personnel-cost:create')) {
      panel.replaceChildren(
        card([el('h2', {}, ['Importar']), note('info', 'A Diretoria só consulta. A importação é feita pela T.I. ou pelo DP.')]),
        summaryCard(),
      );
      return;
    }

    const input = el('input', {
      id: 'pf-custo-arquivos',
      type: 'file',
      accept: '.zip,.xml,application/zip,text/xml',
      multiple: '',
      class: 'pf-visually-hidden',
    });
    input.addEventListener('change', () => {
      state.files = [...input.files];
      renderImport();
    });
    const clear = button('Limpar seleção');
    clear.addEventListener('click', () => {
      state.files = [];
      renderImport();
    });
    const list = el(
      'div',
      { class: 'pf-cost-files', 'aria-live': 'polite' },
      state.files.length
        ? state.files.map((file) => el('div', {}, [el('span', {}, [file.name]), el('span', { class: 'pf-muted' }, [megabytes(file.size)])]))
        : [muted('Nenhum arquivo selecionado.')],
    );
    const modeButtons = ['substituir', 'complementar'].map((mode) => {
      const modeButton = el('button', { type: 'button', class: 'pf-cost-seg', 'aria-pressed': String(state.mode === mode) }, [
        mode === 'substituir' ? 'Substituir' : 'Complementar',
      ]);
      modeButton.addEventListener('click', () => {
        state.mode = mode;
        renderImport();
      });
      return modeButton;
    });
    const rescission = el('input', { id: 'pf-custo-rescisao', type: 'checkbox', ...(state.rescission ? { checked: '' } : {}) });
    rescission.addEventListener('change', () => {
      state.rescission = rescission.checked;
    });
    const go = button('Importar', state.files.length ? {} : { disabled: '' }, 'confirm');
    const progressText = el('span', { class: 'pf-muted' }, ['']);
    const bar = el('i', {}, []);
    const track = el(
      'div',
      { class: 'pf-cost-bar', role: 'progressbar', 'aria-label': 'Progresso da importação', 'aria-valuemin': '0', 'aria-valuemax': '100' },
      [bar],
    );
    const progress = el('div', { class: 'pf-cost-progress', hidden: '' }, [progressText, track]);
    const confirmBox = el('div', {}, []);
    const setProgress = (ratio, text) => {
      progress.hidden = false;
      const percent = Math.max(0, Math.min(100, Math.round(ratio * 100)));
      bar.style.width = `${percent}%`;
      track.setAttribute('aria-valuenow', String(percent));
      progressText.textContent = text;
    };

    async function follow(job, previous) {
      for (;;) {
        if (job.situacao === 'confirmar') {
          askCompetence(job, previous);
          return;
        }

        if (job.situacao === 'concluida') {
          progress.hidden = true;
          state.files = [];
          await loadImports(job.importacao);
          const cancelled = previous.has(state.current?.competence);
          say(
            cancelled
              ? 'Importação concluída. A aprovação anterior foi cancelada e ficou registrada no histórico.'
              : 'Importação concluída. Veja o resumo abaixo.',
            cancelled ? 'warn' : 'ok',
          );
          return;
        }

        if (job.situacao === 'falhou') {
          progress.hidden = true;
          go.disabled = false;
          say(job.erro ?? 'Não foi possível processar o pacote.', 'warn');
          return;
        }

        const { done = 0, total = 0, phase } = job.progresso ?? {};
        if (job.situacao === 'gravando') setProgress(1, 'Aplicando retificações e exclusões e calculando a tabela…');
        else if (phase === 'esquema') setProgress(total ? done / total : 0, 'Validando pelo padrão oficial do eSocial (XSD)…');
        else setProgress(total ? done / total : 0, `Lendo arquivos: ${count(done)} de ${count(total)}`);
        await new Promise((resolve) => setTimeout(resolve, 800));
        const next = await requestJson('GET', `/api/custo-pessoal/tarefas/${job.id}`);
        if (next.status !== 200) {
          progress.hidden = true;
          say('A tarefa de importação não foi encontrada. Envie de novo.', 'warn');
          return;
        }

        job = next.body;
      }
    }

    function askCompetence(job, previous) {
      // a pergunta sobrevive a um novo desenho do painel (ex.: um carregamento que termina depois do envio)
      state.waiting = { job, previous };
      if (!confirmBox.isConnected) {
        renderImport(); // o painel foi redesenhado durante o envio: o novo desenho repõe a pergunta
        return;
      }

      go.disabled = true;
      progress.hidden = true;
      const options = job.competencias.map(({ period, count: total }, index) =>
        el('label', { class: 'pf-cost-check' }, [
          el('input', {
            type: 'radio',
            name: 'pf-custo-escolha',
            value: period,
            ...(period === job.sugerida || (!job.sugerida && index === 0) ? { checked: '' } : {}),
          }),
          ` ${competenceLabel(period)} (${count(total)} S-1200)`,
        ]),
      );
      const confirm = button('Confirmar competência', {}, 'confirm');
      confirm.addEventListener('click', async () => {
        const chosen = confirmBox.querySelector('input[name="pf-custo-escolha"]:checked')?.value;
        confirm.disabled = true;
        const result = await requestJson('POST', `/api/custo-pessoal/tarefas/${job.id}/competencia`, { competencia: chosen });
        state.waiting = null;
        confirmBox.replaceChildren();
        if (result.status !== 202) {
          go.disabled = false; // ex.: a escolha expirou (30 min) — envie de novo
          say(result.body.error ?? 'Não foi possível confirmar.', 'warn');
          return;
        }

        await follow(result.body, previous);
      });
      // revisão do Thiago (18/11, N3): desistir libera a importação para os demais (nada é gravado)
      const cancel = button('Cancelar importação');
      cancel.addEventListener('click', async () => {
        cancel.disabled = true;
        confirm.disabled = true;
        const result = await requestJson('POST', `/api/custo-pessoal/tarefas/${job.id}/cancelar`);
        state.waiting = null;
        confirmBox.replaceChildren();
        go.disabled = false;
        say(
          result.status === 200 ? 'Importação cancelada. Nada foi gravado.' : (result.body.error ?? 'Não foi possível cancelar.'),
          'warn',
        );
      });
      confirmBox.replaceChildren(
        el('fieldset', { class: 'pf-cost-fieldset' }, [
          el('legend', {}, ['O pacote mistura competências. Escolha qual importar:']),
          ...options,
          el('div', { class: 'pf-cost-row' }, [confirm, cancel]),
          el('p', { class: 'pf-muted' }, ['Sem escolha em 30 minutos, a importação expira e nada é gravado.']),
        ]),
      );
    }

    go.addEventListener('click', async () => {
      if (state.files.length === 0) return;
      go.disabled = true;
      say('');
      const previous = new Set(state.imports.map((item) => item.competence));
      setProgress(0, 'Enviando arquivos…');
      const sent = await uploadZips('/api/custo-pessoal/importacoes', state.files, {
        onProgress: (ratio) => setProgress(ratio, `Enviando arquivos… ${Math.round(ratio * 100)}%`),
        headers: { 'x-modo': state.mode, 'x-verbas-rescisorias': state.rescission ? 'sim' : 'nao' },
      });
      if (sent.status !== 202) {
        progress.hidden = true;
        go.disabled = false;
        say(sent.body.error ?? (sent.status === 0 ? 'A conexão caiu durante o envio. Envie de novo.' : 'Não foi possível enviar.'), 'warn');
        return;
      }

      await follow(sent.body, previous);
    });

    panel.replaceChildren(
      card([
        el('h2', {}, ['Pacote do eSocial']),
        muted(
          'Envie o .zip como vem do portal do eSocial (pode ser mais de um). O sistema usa os eventos de remuneração (S-1200), rescisão (S-2299), rubricas (S-1010) e os retornos de INSS e FGTS (S-5001, S-5011, S-5003). Os demais são contados e ignorados. O XML não fica guardado.',
        ),
        el('div', { class: 'pf-cost-row' }, [
          el('label', { for: 'pf-custo-arquivos', class: 'pf-button' }, ['Escolher arquivos…']),
          input,
          clear,
        ]),
        list,
      ]),
      card([
        el('h2', {}, ['Como tratar a competência']),
        el('div', { class: 'pf-cost-segs', role: 'group', 'aria-label': 'Modo' }, modeButtons),
        muted(MODE_HELP[state.mode]),
        el('label', { class: 'pf-cost-check', for: 'pf-custo-rescisao' }, [rescission, ' Incluir verbas rescisórias (S-2299)']),
        muted('Rescisões pagas no mês entram numa coluna própria. Em decisão com o DP.'),
        el('div', { class: 'pf-cost-row' }, [go, el('span', { class: 'pf-muted' }, ['Importar de novo cancela a aprovação já dada.'])]),
        progress,
        confirmBox,
      ]),
      summaryCard(),
    );
    if (state.waiting) askCompetence(state.waiting.job, state.waiting.previous);
  }

  function summaryCard() {
    const conference = state.conference;
    if (!conference) return el('div', {}, []);
    const summary = conference.resumo;
    return card([
      el('h2', {}, ['Resumo da leitura']),
      el('div', { class: 'pf-cost-tiles' }, [
        tile(count(summary.arquivos), 'Arquivos lidos'),
        tile(count(sum(summary.usadosPorEvento)), 'Usados'),
        tile(count(sum(summary.ignoradosPorTipo)), 'Ignorados (outros eventos)'),
        tile(count(summary.totalRejeitados), 'Rejeitados'),
        tile(count(summary.trabalhadores), 'Trabalhadores'),
        tile(count(summary.foraDoCadastro), 'Fora do cadastro'),
        tile(count(conference.aprovacao?.semClassificacao ?? 0), 'Rubricas sem classificação'),
      ]),
      muted(
        `Importado por ${conference.importadoPor ?? '—'} às ${shortWhen(conference.importadoEm)} (${summary.modo === 'complement' ? 'complemento' : 'substituição'}${summary.verbasRescisorias ? ', com rescisões' : ', sem rescisões'}). ${nextStepOf(conference)}`,
      ),
      ...(summary.leiauteS12 ? [note('warn', summary.leiauteS12)] : []),
    ]);
  }

  /** Revisão da Priscila (04/12, item 15): o "próximo passo" segue a situação real da importação. */
  function nextStepOf(conference) {
    switch (conference.codigoSituacao) {
      case 'approved':
        return `Aprovada por ${conference.aprovadoPor ?? '—'} em ${when(conference.aprovadoEm)}.`;
      case 'rejected':
        return 'Reprovada: importe o pacote de novo para uma nova conferência.';
      case 'replaced':
        return 'Substituída por uma importação mais nova desta competência.';
      default:
        return 'Próximo passo: o DP confere e aprova.';
    }
  }

  // ------------------------------------------------------------------ Rubricas

  function renderRubrics() {
    const panel = panels.get('rubricas');
    const intro = card([
      el('h2', {}, ['Classificação das rubricas (de/para)']),
      muted(
        'A coluna de cada verba vem da natureza da rubrica no eSocial. Quando a natureza não basta, o DP escolhe a coluna aqui. Rubrica sem classificação bloqueia a aprovação.',
      ),
    ]);
    if (!state.conference || !state.rubrics) {
      panel.replaceChildren(intro, card([muted('Nenhum pacote importado nesta competência. Comece pela etapa Importar.')]));
      return;
    }

    const data = state.rubrics;
    const canEdit = data.canEdit === true;
    intro.append(
      note(
        'info',
        canEdit
          ? 'Você pode classificar. A mudança passa pela fila de aprovação (outra pessoa do DP aprova) e fica no histórico.'
          : 'Só o DP classifica rubricas. Aqui é só para consulta.',
      ),
    );
    const classes = Object.entries(data.classes);
    const rows = data.rubrics.map((rubric) => {
      const pending = !rubric.override && !rubric.automatic;
      const current = rubric.override ?? rubric.automatic;
      let classCell;
      if (canEdit) {
        const select = el('select', { 'aria-label': `Coluna da rubrica ${rubric.code}` }, [
          el('option', { value: '' }, ['Sem classificação']),
          ...classes.map(([value, label]) => el('option', { value, ...(current === value ? { selected: '' } : {}) }, [label])),
        ]);
        const send = button('Enviar', { 'aria-label': `Enviar a classificação da rubrica ${rubric.code}` }, 'small');
        if (rubric.pendingRequestId) {
          select.disabled = true;
          send.disabled = true;
        }

        send.addEventListener('click', async () => {
          if (!select.value) return;
          send.disabled = true;
          const result = await requestJson('PUT', '/api/custo-pessoal/rubricas', {
            chave: rubric.key,
            classe: select.value,
            versao: rubric.version,
          });
          if (result.status === 202) {
            await loadSelected(state.current.id);
            say(`Rubrica ${rubric.code}: classificação enviada para aprovação de outra pessoa do DP. Vale depois de aprovada.`, 'ok');
          } else {
            send.disabled = false;
            say(result.body.error ?? 'Não foi possível enviar a classificação.', 'warn');
          }
        });
        classCell = el('div', { class: 'pf-cost-row' }, [
          select,
          send,
          ...(rubric.pendingRequestId
            ? [el('a', { href: `/aprovacoes/${rubric.pendingRequestId}`, 'data-link': '' }, ['pedido pendente'])]
            : []),
        ]);
      } else {
        classCell = current ? data.classes[current] : pill('bad', 'Sem classificação');
      }

      return el('tr', pending ? { class: 'pf-cost-pending' } : {}, [
        el('td', {}, [rubric.code]),
        el('td', {}, [rubric.description ?? '—', ...(pending ? [el('span', { class: 'pf-cost-badge' }, ['pendente'])] : [])]),
        el('td', {}, [rubric.nature ?? '—']),
        el('td', {}, [`INSS ${rubric.cpIncidence ?? '—'} · FGTS ${rubric.fgtsIncidence ?? '—'}`]),
        el('td', {}, [classCell]),
      ]);
    });
    panel.replaceChildren(
      intro,
      scroller(
        'Rubricas',
        el('table', { class: 'pf-cost-table' }, [
          headRow([['Código'], ['Descrição'], ['Natureza eSocial'], ['Incidências'], ['Coluna na tabela']]),
          el('tbody', {}, rows),
        ]),
      ),
    );
  }

  // ------------------------------------------------------------------ Conferência e aprovação

  function differenceCell(value) {
    if (value === null || value === undefined || Number.isNaN(value)) return el('td', { class: 'pf-cost-num' }, ['—']);
    return el('td', { class: 'pf-cost-num' }, [Math.abs(value) > 0.01 ? pill('bad', brl(value)) : pill('ok', 'R$ 0,00')]);
  }

  function approvalReason(approval, conference) {
    switch (approval.bloqueio) {
      case 'approved':
        return {
          kind: 'ok',
          text: `Competência aprovada e liberada por ${conference.aprovadoPor ?? '—'} em ${when(conference.aprovadoEm)}. Uma nova importação cancela esta aprovação.`,
        };
      case 'not-allowed':
        return {
          kind: 'warn',
          text: can(user, 'personnel-cost-individual:view') ? 'A Diretoria consulta a conferência; quem aprova é o DP.' : 'Só o DP aprova.',
        };
      case 'self-imported':
        return {
          kind: 'warn',
          text: 'Quem importou não pode aprovar o próprio pacote (dupla checagem). Peça para a T.I. importar, ou outra pessoa do DP.',
        };
      case 'unclassified':
        return {
          kind: 'warn',
          text: `Há ${approval.semClassificacao} rubrica${approval.semClassificacao > 1 ? 's' : ''} sem classificação. Classifique na etapa Rubricas para liberar a aprovação.`,
        };
      case 'reimport': // revisão do Thiago (18/11, N1)
        return {
          kind: 'warn',
          text: `O de/para de ${approval.desatualizadas} rubrica${approval.desatualizadas > 1 ? 's' : ''} desta importação mudou depois dela: os valores da tabela ainda não o incluem. Importe de novo (com todos os pacotes da competência) para aplicar e liberar a aprovação.`,
        };
      case 'not-pending':
        return { kind: 'warn', text: 'Esta importação foi substituída ou reprovada: não há o que aprovar.' };
      default:
        return null;
    }
  }

  function renderConference() {
    const panel = panels.get('conferencia');
    const conference = state.conference;
    if (!conference) {
      panel.replaceChildren(card([muted('Nenhum pacote importado nesta competência. Comece pela etapa Importar.')]));
      return;
    }

    const workerRows = [];
    const employerRows = [];
    for (const company of conference.empresas) {
      for (const line of company.linhas) {
        const isFgts = /FGTS/.test(line.rotulo);
        const label = line.rotulo.replace(' (descontado)', '').replace(' (8%; aprendiz 2%)', '');
        const returned = isFgts ? line.valores.s5003 : line.valores.s5001;
        const ok = line.valores.rubricas !== null && returned !== null && returned !== undefined;
        workerRows.push(
          el('tr', {}, [
            el('td', {}, [company.empresa]),
            el('td', {}, [label]),
            el('td', { class: 'pf-cost-num' }, [brl(line.valores.rubricas)]),
            el('td', { class: 'pf-cost-num' }, [brl(returned)]),
            differenceCell(ok ? round2(line.valores.rubricas - returned) : null),
          ]),
        );
        if (!isFgts && line.valores.s5011 !== null && line.valores.s5011 !== undefined) {
          employerRows.push(
            el('tr', {}, [
              el('td', {}, [company.empresa]),
              el('td', {}, [label]),
              el('td', { class: 'pf-cost-num' }, [brl(line.valores.s5001)]),
              el('td', { class: 'pf-cost-num' }, [brl(line.valores.s5011)]),
              differenceCell(round2(line.valores.s5001 - line.valores.s5011)),
            ]),
          );
        }
      }
    }

    const summary = conference.resumo;
    const approval = conference.aprovacao ?? {};
    const reason = approvalReason(approval, conference);
    const approve = button('Aprovar e liberar', approval.bloqueio ? { disabled: '' } : {}, 'confirm');
    approve.addEventListener('click', async () => {
      approve.disabled = true;
      const view = await requestJson('GET', `/api/aprovacoes/${approval.pedido}`);
      const decided =
        view.status === 200
          ? await requestJson('POST', `/api/aprovacoes/${approval.pedido}/decisao`, { decisao: 'aprovar', versao: view.body.versao })
          : view;
      if (decided.status === 200) {
        await loadSelected(state.current.id);
        say(
          `Competência ${competenceLabel(conference.competencia)} aprovada e liberada. Registrado: quem, quando, totais e arquivos.`,
          'ok',
        );
      } else {
        approve.disabled = false;
        say(decided.body.error ?? 'Não foi possível aprovar.', 'warn');
      }
    });

    const details = [];
    const detail = (titleText, items) =>
      el('details', { class: 'pf-cost-details' }, [
        el('summary', {}, [titleText]),
        el(
          'ul',
          {},
          items.map((text) => el('li', {}, [text])),
        ),
      ]);
    if (conference.semClassificacao?.length) {
      details.push(
        detail(
          `Rubricas sem classificação (${conference.semClassificacao.length})`,
          conference.semClassificacao.map((item) => `${item.code}${item.description ? ` · ${item.description}` : ''}`),
        ),
      );
    }

    if (conference.listaForaDoCadastro?.length) {
      details.push(
        detail(
          `Fora do cadastro (${conference.listaForaDoCadastro.length})`,
          conference.listaForaDoCadastro.map((item) => `Matrícula eSocial ${item.registration ?? '—'} · CPF ${item.cpf}`),
        ),
      );
    }

    if (summary.totalRejeitados) {
      details.push(
        detail(
          `Arquivos rejeitados (${summary.totalRejeitados})`,
          summary.rejeitados.map((item) => `${item.file}: ${item.reason}`),
        ),
      );
    }

    panel.replaceChildren(
      scroller(
        'Totais por empresa',
        el('table', { class: 'pf-cost-table pf-cost-table--min' }, [
          el('caption', {}, ['Totais por empresa: rubricas × retornos do eSocial']),
          headRow([['Empresa'], ['Item'], ['Pelas rubricas', true], ['Retorno do eSocial', true], ['Diferença', true]]),
          el('tbody', {}, workerRows),
        ]),
      ),
      ...(employerRows.length
        ? [
            scroller(
              'Retornos por trabalhador e total da empresa',
              el('table', { class: 'pf-cost-table pf-cost-table--min' }, [
                el('caption', {}, ['Retornos por trabalhador (S-5001) × total da empresa (S-5011)']),
                headRow([['Empresa'], ['Item'], ['Soma dos S-5001', true], ['S-5011 da empresa', true], ['Diferença', true]]),
                el('tbody', {}, employerRows),
              ]),
            ),
          ]
        : []),
      el('div', { class: 'pf-cost-tiles' }, [
        tile(count(approval.semClassificacao ?? 0), 'Rubricas sem classificação'),
        tile(count(summary.foraDoCadastro), 'Fora do cadastro (desligados ou admitidos depois da carga). Entram no custo, marcados.'),
        tile(count(summary.totalRejeitados), 'Arquivos rejeitados'),
      ]),
      ...details,
      card([
        el('h2', {}, ['Notas para a conferência']),
        conference.notas?.length
          ? el(
              'ul',
              { class: 'pf-cost-list' },
              conference.notas.map((text) => el('li', {}, [text])),
            )
          : muted('Sem notas.'),
      ]),
      card([
        el('h2', {}, ['Aprovar e liberar']),
        muted(
          'Depois de aprovada, a competência fica liberada para uso. O sistema registra quem aprovou, quando, os totais e a identificação dos arquivos.',
        ),
        ...(reason ? [note(reason.kind, reason.text, { 'data-motivo': approval.bloqueio ?? '' })] : []),
        el('div', { class: 'pf-cost-row' }, [approve]),
      ]),
    );
  }

  // ------------------------------------------------------------------ Tabela por funcionário

  function tableQuery() {
    const params = new URLSearchParams({ de: state.current.competence, ate: state.current.competence });
    const filters = state.filters;
    if (filters.busca.trim()) params.set('busca', filters.busca.trim());
    for (const name of ['empresa', 'departamento', 'centroCusto', 'cargo']) if (filters[name]) params.set(name, filters[name]);
    if (filters.foraDoCadastro) params.set('foraDoCadastro', 'sim');
    return params.toString();
  }

  /** Quem vê a tabela desta competência: com a visão individual e, antes da aprovação, só quem importa ou aprova. */
  function tableAllowed() {
    return (
      can(user, 'personnel-cost-individual:view') &&
      Boolean(state.conference) &&
      (state.conference.codigoSituacao === 'approved' || can(user, 'personnel-cost:create') || can(user, 'personnel-cost:approve'))
    );
  }

  // Só a resposta do pedido mais recente é desenhada (uma resposta antiga que chega depois não sobrescreve a nova).
  let tableRequest = 0;
  // Um só contador da busca (atraso de 350 ms) para a página: um redesenho da tabela não o perde, e "Limpar filtros" sempre o
  // cancela (antes, a busca atrasada voltava depois de limpar).
  let searchTimer = null;

  async function loadTable(first = false) {
    const panel = panels.get('tabela');
    const request = ++tableRequest;
    if (!tableAllowed()) {
      renderTable(null);
      return;
    }

    if (first) panel.replaceChildren(stateView('loading', 'Carregando a tabela…'));
    const { status: code, body } = await requestJson('GET', `/api/custo-pessoal/linhas?${tableQuery()}`);
    if (request !== tableRequest) return;
    if (code !== 200) {
      panel.replaceChildren(card([note('bad', body.error ?? 'Não foi possível carregar a tabela.')]));
      return;
    }

    if (!Object.values(state.filters).some(Boolean)) state.allRows = body.itens;
    renderTable(body);
  }

  function renderTable(data) {
    const panel = panels.get('tabela');
    if (!can(user, 'personnel-cost-individual:view')) {
      panel.replaceChildren(
        card([
          note('bad', 'Você não tem permissão para ver valores por funcionário. A T.I. vê só os totais da conferência.'),
          muted('Pela decisão da Diretoria, a tabela por funcionário é vista pelo DP e pela Diretoria.'),
        ]),
      );
      return;
    }

    // quem só consulta (Diretoria) nem enxerga a competência antes da aprovação: a regra é dita, e não "sem importação"
    const consultsOnly = !can(user, 'personnel-cost:create') && !can(user, 'personnel-cost:approve');
    if (!state.conference && consultsOnly) {
      panel.replaceChildren(
        card([note('warn', 'A Diretoria só vê competências aprovadas. Ainda não há competência aprovada para consultar.')]),
      );
      return;
    }

    if (!state.conference) {
      panel.replaceChildren(card([muted('Nenhum pacote importado nesta competência.')]));
      return;
    }

    if (!tableAllowed()) {
      panel.replaceChildren(card([note('warn', 'A Diretoria só vê competências aprovadas. Esta ainda aguarda a aprovação do DP.')]));
      return;
    }

    if (!data) return;
    const filters = state.filters;
    const options = (field) =>
      [...new Set((state.allRows ?? data.itens).map((row) => row[field]).filter((value) => value && value !== '—'))].sort((a, b) =>
        String(a).localeCompare(String(b), 'pt-BR'),
      );
    const select = (id, label, field) => {
      const control = el('select', { id }, [
        el('option', { value: '' }, ['Todos']),
        ...options(field).map((value) => el('option', { value, ...(value === filters[field] ? { selected: '' } : {}) }, [value])),
      ]);
      control.addEventListener('change', () => {
        state.filters[field] = control.value;
        loadTable();
      });
      return el('label', { class: 'pf-cost-field', for: id }, [label, control]);
    };
    const search = el('input', { id: 'pf-custo-busca', type: 'search', value: filters.busca, placeholder: 'Ex.: Ana' });
    search.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(async () => {
        searchTimer = null;
        if (!search.isConnected) return; // o campo já foi redesenhado (ex.: limparam os filtros)
        state.filters.busca = search.value;
        await loadTable();
        const again = panel.querySelector('#pf-custo-busca');
        again?.focus();
        again?.setSelectionRange(again.value.length, again.value.length);
      }, 350);
    });
    const outside = el('input', { id: 'pf-custo-fora', type: 'checkbox', ...(filters.foraDoCadastro ? { checked: '' } : {}) });
    outside.addEventListener('change', () => {
      state.filters.foraDoCadastro = outside.checked;
      loadTable();
    });
    const clear = button('Limpar filtros');
    clear.addEventListener('click', () => {
      clearTimeout(searchTimer); // a busca que ainda ia sair não volta depois de limpar
      searchTimer = null;
      state.filters = EMPTY_FILTERS();
      loadTable();
    });
    const canExport = can(user, 'personnel-cost-individual:export');
    const approved = state.conference.codigoSituacao === 'approved';
    const exportLink = el(
      'a',
      { class: 'pf-button pf-button--view', href: `/api/custo-pessoal/linhas.xlsx?${tableQuery()}`, download: '' },
      ['Baixar Excel'],
    );
    const valueCell = (value, key) =>
      el('td', { class: `pf-cost-num${key === 'totalEsocial' ? ' pf-cost-strong' : ''}` }, [value ? brl(value) : '—']);
    const { key: sortKey, dir } = state.sort;
    const valueOf = (row) => (TEXT_KEYS.includes(sortKey) ? (row[sortKey] ?? '') : (row.valores[sortKey] ?? 0));
    const ordered = sortKey
      ? [...data.itens].sort((a, b) => {
          const [left, right] = [valueOf(a), valueOf(b)];
          return (typeof left === 'number' ? left - right : String(left).localeCompare(String(right), 'pt-BR', { numeric: true })) * dir;
        })
      : data.itens;
    const sortHeader = (key, label, numeric) => {
      const active = sortKey === key;
      const sortButton = el('button', { type: 'button', class: 'pf-cost-sort' }, [`${label}${active ? (dir > 0 ? ' ▲' : ' ▼') : ''}`]);
      sortButton.addEventListener('click', () => {
        state.sort = { key, dir: active ? -dir : 1 };
        renderTable(data);
        panels.get('tabela').querySelector(`[data-ordem="${key}"] button`)?.focus();
      });
      return el(
        'th',
        {
          scope: 'col',
          'data-ordem': key,
          'aria-sort': active ? (dir > 0 ? 'ascending' : 'descending') : 'none',
          ...(numeric ? { class: 'pf-cost-num' } : {}),
        },
        [sortButton],
      );
    };
    const rows = ordered.length
      ? ordered.map((row) =>
          el('tr', {}, [
            el('td', {}, [row.matricula ?? '—']),
            el('td', {}, [row.matriculaEsocial ?? '—']),
            el('td', {}, [row.nome ?? '—', ...(row.foraDoCadastro ? [el('span', { class: 'pf-cost-badge' }, ['Fora do cadastro'])] : [])]),
            el('td', {}, [row.cpf || '—']),
            el('td', {}, [row.empresa ?? '—']),
            el('td', {}, [row.departamento ?? '—']),
            el('td', {}, [row.centroCusto ?? '—']),
            el('td', {}, [row.cargo ?? '—']),
            ...VALUE_COLUMNS.map(([key]) => valueCell(row.valores[key], key)),
          ]),
        )
      : [
          el('tr', {}, [
            el('td', { colspan: String(TEXT_COLUMNS.length + VALUE_COLUMNS.length), class: 'pf-muted' }, [
              'Nenhum funcionário com esses filtros.',
            ]),
          ]),
        ];
    const footRow = (label, values) =>
      el('tr', { class: 'pf-cost-total' }, [
        el('td', { colspan: String(TEXT_COLUMNS.length) }, [label]),
        ...VALUE_COLUMNS.map(([key]) => el('td', { class: 'pf-cost-num' }, [brl(values[key])])),
      ]);

    panel.replaceChildren(
      ...(data.mascarado
        ? [
            note(
              'warn',
              'Valores individuais SINTÉTICOS (dado real embaralhado, P-112): não são os do eSocial. Os totais reais estão na conferência.',
            ),
          ]
        : []),
      card([
        el('div', { class: 'pf-cost-filters' }, [
          el('label', { class: 'pf-cost-field', for: 'pf-custo-busca' }, ['Buscar nome ou matrícula', search]),
          select('pf-custo-empresa', 'Empresa', 'empresa'),
          select('pf-custo-departamento', 'Departamento', 'departamento'),
          select('pf-custo-cc', 'Centro de custo', 'centroCusto'),
          select('pf-custo-cargo', 'Cargo', 'cargo'),
        ]),
        el('div', { class: 'pf-cost-row pf-cost-row--between' }, [
          el('label', { class: 'pf-cost-check', for: 'pf-custo-fora' }, [outside, ' Só fora do cadastro']),
          el('div', { class: 'pf-cost-row' }, [clear, ...(canExport ? [exportLink] : [])]),
        ]),
        el('p', { class: 'pf-muted pf-cost-muted', role: 'status' }, [
          !canExport
            ? 'A Diretoria consulta a tabela; a exportação fica com o DP.'
            : approved
              ? `O Excel sai com o rodapé "Aprovado por ${state.conference.aprovadoPor ?? '—'}".`
              : 'O Excel sai com o rodapé "NÃO APROVADO" até o DP aprovar.',
        ]),
      ]),
      scroller(
        'Tabela por funcionário',
        el('table', { class: 'pf-cost-table pf-cost-table--wide' }, [
          el('thead', {}, [
            el('tr', {}, [
              ...TEXT_COLUMNS.map((label, index) => sortHeader(TEXT_KEYS[index], label, false)),
              ...VALUE_COLUMNS.map(([key, label]) => sortHeader(key, label, true)),
            ]),
          ]),
          el('tbody', {}, [
            ...rows,
            footRow(`Total (${count(data.rodape.linhas)} pessoas)`, data.rodape.totais),
            footRow('Média por pessoa', data.rodape.media),
          ]),
        ]),
      ),
      muted(
        'Total eSocial = proventos + FGTS. INSS patronal, VR, convênio e provisões entram na próxima etapa, por uma segunda importação.',
      ),
    );
  }

  // ------------------------------------------------------------------ Histórico

  function renderHistory() {
    const items = state.history ?? [];
    panels.get('historico').replaceChildren(
      card([
        el('h2', {}, ['Histórico desta competência']),
        muted('Da trilha de auditoria: importações, mudanças de rubrica, aprovações, cancelamentos e exportações. Só leitura.'),
        !state.conference
          ? muted('Nenhum pacote importado nesta competência.')
          : items.length
            ? el(
                'ol',
                { class: 'pf-cost-log' },
                items.map((item) =>
                  el('li', {}, [
                    el('span', { class: 'pf-muted' }, [shortWhen(item.quando)]),
                    el('span', {}, [item.quem ?? '—']),
                    el('span', {}, [item.acao]),
                  ]),
                ),
              )
            : muted('Nada registrado ainda.'),
      ]),
    );
  }

  // ------------------------------------------------------------------ carga

  function renderPanel(key) {
    if (key === 'importar') renderImport();
    if (key === 'rubricas') renderRubrics();
    if (key === 'conferencia') renderConference();
    if (key === 'tabela') renderTable(null);
    if (key === 'historico') renderHistory();
  }

  function renderAll() {
    renderHeader();
    renderTabs();
    for (const [key] of COST_TABS) if (key !== 'tabela') renderPanel(key);
    if (state.tab === 'tabela') loadTable(true);
    else renderTable(null);
  }

  async function loadSelected(id) {
    const [conference, rubrics, history] = await Promise.all([
      requestJson('GET', `/api/custo-pessoal/importacoes/${encodeURIComponent(id)}`),
      requestJson('GET', `/api/custo-pessoal/importacoes/${encodeURIComponent(id)}/rubricas`),
      requestJson('GET', `/api/custo-pessoal/importacoes/${encodeURIComponent(id)}/historico`),
    ]);
    state.conference = conference.status === 200 ? conference.body : null;
    state.rubrics = rubrics.status === 200 ? rubrics.body : null;
    state.history = history.status === 200 ? history.body.itens : [];
    state.allRows = null;
    renderAll();
  }

  async function loadImport(id) {
    state.current = state.imports.find((item) => item.id === id) ?? null;
    state.filters = EMPTY_FILTERS();
    if (state.current) {
      await loadSelected(state.current.id);
      return;
    }

    state.conference = null;
    state.rubrics = null;
    state.history = [];
    renderAll();
  }

  async function loadImports(preferredId = importId) {
    const { status: code, body } = await requestJson('GET', '/api/custo-pessoal/importacoes');
    if (code !== 200) {
      panels.get(state.tab).replaceChildren(stateView('error', body.error ?? 'Não foi possível carregar o custo de pessoal.'));
      return;
    }

    // uma importação vigente por competência (aguardando ou aprovada), da mais recente para a mais antiga
    const seen = new Set();
    state.imports = body.itens
      .filter((item) => item.status === 'pending' || item.status === 'approved')
      .filter((item) => !seen.has(item.competence) && seen.add(item.competence));
    const wanted = query.get('competencia');
    const chosen =
      state.imports.find((item) => item.id === preferredId) ??
      body.itens.find((item) => item.id === preferredId) ??
      state.imports.find((item) => item.competence === wanted) ??
      state.imports[0] ??
      null;
    if (chosen && !state.imports.includes(chosen)) state.imports.unshift(chosen);
    await loadImport(chosen?.id ?? null);
  }

  renderTabs();
  loadImports();
  return [head, tablist, notice, ...COST_TABS.map(([key]) => panels.get(key))];
}
