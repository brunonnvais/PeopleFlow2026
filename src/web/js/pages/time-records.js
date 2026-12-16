// Onda 2 / B5 (05) — Ponto e ocorrências: faltas (D+1), atrasos e marcações ímpares do escopo de quem vê (RH/DP: todos;
// gestor: a equipe), a linha do tempo de um colaborador (marcações + ausências + feriados) com a justificativa, e a
// importação do arquivo de ponto (só fictício até o registro LGPD do ponto). Celular primeiro (P2). Sem regra aqui: escopo,
// ocorrências, jornada e fila são do servidor; a aprovação é na Central.
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { createGrid } from '../components/grid.js';
import { requestJson } from '../api.js';

const can = (user, permission) => (user?.permissions ?? []).includes(permission);
const canView = (user) => can(user, 'time-records:view') || can(user, 'time-records-team:view');
const canJustify = (user) => can(user, 'time-records:create') || can(user, 'time-records-team:create');
const TABS = Object.freeze({
  ocorrencias: { path: '/ponto', label: 'Ocorrências', allowed: canView },
  linha: { path: '/ponto/linha-do-tempo', label: 'Linha do tempo', allowed: canView },
  importar: { path: '/ponto/importar', label: 'Importar arquivo', allowed: (user) => can(user, 'time-punches:create') },
  leitura: { path: '/ponto/leitura-rhid', label: 'Leitura do RHiD', allowed: (user) => can(user, 'rhid-reading:view') }, // NSI-12
});
const PENDING_RULES = 'Algumas regras do ponto ainda estão em definição com o RH e o DP.';
const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const br = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

function tabs(current, user) {
  const links = Object.entries(TABS)
    .filter(([key, tab]) => key === current || tab.allowed(user))
    .map(([key, { path, label }]) =>
      el('a', { href: path, 'data-link': '', class: 'pf-tab', ...(key === current ? { 'aria-current': 'page' } : {}) }, [label]),
    );
  return el('nav', { class: 'pf-tabs', 'aria-label': 'Ponto' }, links);
}

function field(id, label, control, hint = null) {
  return el('div', { class: 'pf-field' }, [
    el('label', { for: id }, [label]),
    ...(hint ? [el('p', { class: 'pf-field-hint', id: `${id}-dica` }, [hint])] : []),
    control,
    el('p', { class: 'pf-field-error', id: `${id}-erro`, hidden: '' }),
  ]);
}

/** Faltas e atrasos só com a jornada nos Parâmetros: avisa o que ainda não é apontado. */
function rulesNote(regras) {
  if (!regras?.nota) return null;
  return el('p', { class: 'pf-field-hint pf-ponto-regras' }, [
    `Ainda não são apontados: ${regras.nota}. Os valores ficam em Configurações › Parâmetros.`,
  ]);
}

/** De/Até no endereço da página (o grid manda os mesmos parâmetros para a API). */
export function periodForm(navigate, path, extra = {}) {
  const params = new URLSearchParams(window.location.search);
  const from = el('input', { id: 'pf-ponto-de', type: 'date', value: params.get('de') ?? '' });
  const to = el('input', { id: 'pf-ponto-ate', type: 'date', value: params.get('ate') ?? '' });
  const form = el('form', { class: 'pf-form pf-ficha-form pf-ponto-periodo', novalidate: '' }, [
    el('div', { class: 'pf-grade pf-grade--form' }, [
      ...Object.values(extra).map((node) => node),
      (() => {
        const node = field('pf-ponto-de', 'De', from);
        node.classList.add('pf-col-3');
        return node;
      })(),
      (() => {
        const node = field('pf-ponto-ate', 'Até', to);
        node.classList.add('pf-col-3');
        return node;
      })(),
    ]),
    el('div', { class: 'pf-form-actions' }, [el('button', { type: 'submit', class: 'pf-button pf-button--view' }, ['Ver o período'])]),
  ]);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const next = new URLSearchParams();
    for (const [key, node] of Object.entries(extra)) {
      const value = node.querySelector('select, input')?.value ?? '';
      if (value) next.set(key, value);
    }

    if (from.value) next.set('de', from.value);
    if (to.value) next.set('ate', to.value);
    const query = next.toString();
    navigate(`${path}${query ? `?${query}` : ''}`);
  });
  return form;
}

/** /ponto: as ocorrências do escopo (grid padrão; cartões no celular). */
function occurrencesTab(parts, navigate) {
  const note = el('div');
  const period = el('p', { class: 'pf-field-hint' });
  const params = new URLSearchParams(window.location.search);
  const query = new URLSearchParams([...params].filter(([key]) => key === 'de' || key === 'ate'));
  query.set('tamanho', '5');
  requestJson('GET', `/api/ponto/ocorrencias?${query}`).then(({ status, body }) => {
    if (status !== 200) return;
    period.textContent = `Período: ${br(body.de)} a ${br(body.ate)} (falta só aparece no dia seguinte).`;
    note.replaceChildren(...[rulesNote(body.regras)].filter(Boolean));
  });
  parts.push(
    periodForm(navigate, '/ponto'),
    period,
    note,
    createGrid({
      endpoint: '/api/ponto/ocorrencias',
      exportEndpoint: '',
      label: 'ocorrências do ponto',
      singular: 'ocorrência',
      emptyText: 'Nenhuma ocorrência no período.',
      rowAction: (item) => {
        const [collaboratorId, date] = item.id.split('|');
        return el(
          'a',
          {
            href: `/ponto/linha-do-tempo?colaborador=${encodeURIComponent(collaboratorId)}&de=${date}&ate=${date}`,
            'data-link': '',
            class: 'pf-button pf-button--view pf-button--small',
          },
          ['Ver o dia', el('span', { class: 'pf-visually-hidden' }, [` de ${item.colaborador}`])],
        );
      },
    }),
  );
}

/** Justificar uma ocorrência: motivo do cadastro do RH → Central (DP; RH com a AM-12 ligada no servidor). */
function justifyForm(collaboratorId, day, occurrence, reasons, status, onSent, validator = 'DP') {
  const id = `pf-just-${day.dia}-${occurrence.tipo}`;
  const reason = el('select', { id, name: 'motivo' }, [
    el('option', { value: '' }, ['Escolha o motivo']),
    ...reasons.map((item) => el('option', { value: item.id }, [item.nome])),
  ]);
  const send = el('button', { type: 'submit', class: 'pf-button pf-button--small' }, ['Enviar justificativa']);
  const form = el('form', { class: 'pf-ponto-justificar', novalidate: '' }, [field(id, 'Motivo', reason), send]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    status.clear();
    const { status: code, body } = await requestJson('POST', '/api/ponto/justificativas', {
      colaborador: collaboratorId,
      dia: day.dia,
      ocorrencia: occurrence.tipo,
      motivo: reason.value,
    });
    if (code === 202) {
      onSent(`Justificativa enviada para aprovação do ${validator} na Central.`);
      return;
    }

    status.error(body?.error ?? 'Não foi possível enviar.');
  });
  return form;
}

function dayCard(collaboratorId, day, reasons, user, status, reload, validator) {
  const tags = [];
  if (day.ausencia) tags.push(el('span', { class: 'pf-ponto-tag' }, [`Ausência: ${day.ausencia}`]));
  for (const name of day.feriados) tags.push(el('span', { class: 'pf-ponto-tag' }, [`Feriado: ${name}`]));
  if (day.emenda)
    tags.push(el('span', { class: 'pf-ponto-tag' }, [`Dia emendado${day.emenda.tipoEfeito ? `: ${day.emenda.tipoEfeito}` : ''}`]));
  // P-150: o horário e o que o AEJ apontou (DSR, falta, banco de horas, folga de feriado) vêm do arquivo do ponto
  if (day.horario) tags.push(el('span', { class: 'pf-ponto-tag' }, [`Horário: ${day.horario.join(', ')}`]));
  for (const label of day.apontadoNoAej ?? []) tags.push(el('span', { class: 'pf-ponto-tag' }, [`AEJ: ${label}`]));
  if (day.diaDeTrabalho === false && (day.apontadoNoAej ?? []).length === 0)
    tags.push(el('span', { class: 'pf-ponto-tag' }, ['Sem jornada no AEJ']));
  if (!day.coberto) tags.push(el('span', { class: 'pf-ponto-tag' }, ['Sem arquivo importado']));
  const occurrences = day.ocorrencias.map((item) =>
    el('li', { class: 'pf-ponto-ocorrencia' }, [
      el(
        'span',
        {
          class: `pf-status pf-status--${item.situacao === 'Justificada' ? 'aprovada' : item.situacao === 'Sem justificativa' ? 'pendente' : 'aguardando'}`,
        },
        [`${item.rotulo}: ${item.situacao.toLowerCase()}`],
      ),
      ...(item.situacao === 'Sem justificativa' && canJustify(user) && reasons.length > 0
        ? [justifyForm(collaboratorId, day, item, reasons, status, reload, validator)]
        : []),
    ]),
  );
  return el('li', { class: 'pf-ponto-dia' }, [
    el('h3', { class: 'pf-ponto-dia-titulo' }, [`${br(day.dia)} (${WEEKDAYS[day.diaDaSemana]})`]),
    el('p', { class: 'pf-ponto-marcacoes' }, [day.marcacoes.length > 0 ? `Marcações: ${day.marcacoes.join(' · ')}` : 'Sem marcações']),
    ...(tags.length > 0 ? [el('p', { class: 'pf-ponto-tags' }, tags)] : []),
    ...(occurrences.length > 0 ? [el('ul', { class: 'pf-ponto-ocorrencias' }, occurrences)] : []),
  ]);
}

/** /ponto/linha-do-tempo?colaborador&de&ate */
function timelineTab(parts, user, status, navigate) {
  const params = new URLSearchParams(window.location.search);
  const chosen = params.get('colaborador') ?? '';
  const holder = el('div', { class: 'pf-ponto-linha' }, [stateView('loading', 'Carregando…')]);
  const pickerCell = el('div', { class: 'pf-col-6' });
  parts.push(periodForm(navigate, '/ponto/linha-do-tempo', { colaborador: pickerCell }), holder);
  requestJson('GET', '/api/ponto/colaboradores').then(async ({ status: code, body }) => {
    if (code !== 200) {
      holder.replaceChildren(stateView(code === 403 ? 'denied' : 'error', body?.error ?? 'Não foi possível carregar.'));
      return;
    }

    const picker = el('select', { id: 'pf-ponto-colaborador', name: 'colaborador' }, [
      el('option', { value: '' }, ['Escolha o colaborador']),
      ...body.colaboradores.map((item) =>
        el('option', { value: item.id, ...(item.id === chosen ? { selected: '' } : {}) }, [
          item.centroCusto ? `${item.nome} (${item.centroCusto})` : item.nome,
        ]),
      ),
    ]);
    pickerCell.replaceChildren(...field('pf-ponto-colaborador', 'Colaborador', picker).childNodes);
    pickerCell.classList.add('pf-field');
    if (!chosen) {
      holder.replaceChildren(stateView('empty', 'Escolha o colaborador e o período (até 62 dias).'));
      return;
    }

    const query = new URLSearchParams();
    query.set('de', params.get('de') || new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10));
    query.set('ate', params.get('ate') || new Date(Date.now() - 86_400_000).toISOString().slice(0, 10));
    const [timeline, reasons] = await Promise.all([
      requestJson('GET', `/api/ponto/colaboradores/${encodeURIComponent(chosen)}?${query}`),
      canJustify(user) ? requestJson('GET', '/api/ponto/motivos') : Promise.resolve({ status: 200, body: { motivos: [] } }),
    ]);
    if (timeline.status !== 200) {
      holder.replaceChildren(stateView(timeline.status === 404 ? 'empty' : 'error', timeline.body?.error ?? 'Não foi possível carregar.'));
      return;
    }

    const reload = (notice) => navigate(`${window.location.pathname}${window.location.search}`, { notice });
    const data = timeline.body;
    holder.replaceChildren(
      ...[rulesNote(data.regras)].filter(Boolean),
      el('h2', {}, [`${data.colaborador.nome}${data.colaborador.centroCusto ? ` · ${data.colaborador.centroCusto}` : ''}`]),
      ...(data.colaborador.dispensado
        ? [el('p', { class: 'pf-field-hint' }, ['Dispensado de registro de ponto: não gera falta nem "sem marcação".'])]
        : []),
      el(
        'ol',
        { class: 'pf-ponto-dias' },
        data.dias.map((day) =>
          dayCard(data.colaborador.id, day, reasons.body?.motivos ?? [], user, status, reload, reasons.body?.validador ?? 'DP'),
        ),
      ),
    );
  });
}

/**
 * /ponto/importar: o arquivo AFD/AEJ ou o CSV da ponte do FLIT (só fictício até o registro LGPD do ponto). O CSV não traz o
 * empregador: a empresa é escolhida aqui (o AFD/AEJ ignora a escolha e usa o CNPJ do cabeçalho).
 */
function importTab(parts, status) {
  const file = el('input', { id: 'pf-ponto-arquivo', type: 'file', accept: '.txt,.csv,text/plain,text/csv' });
  const company = el('select', { id: 'pf-ponto-empresa', 'aria-describedby': 'pf-ponto-empresa-dica' }, [
    el('option', { value: '' }, ['(pelo arquivo — AFD ou AEJ)']),
  ]);
  requestJson('GET', '/api/ponto/empresas').then(({ status: code, body }) => {
    if (code !== 200) return;
    company.append(...body.empresas.map((item) => el('option', { value: item.codigo }, [`${item.codigo} — ${item.nome}`])));
  });
  const result = el('div', { 'aria-live': 'polite' });
  const previewButton = el('button', { type: 'button', class: 'pf-button pf-button--view' }, ['Ver a prévia']);
  const sendButton = el('button', { type: 'button', class: 'pf-button', disabled: '' }, ['Enviar para aprovação']);
  const post = async (send) => {
    const chosen = file.files?.[0];
    if (!chosen) return { status: 0, body: { error: 'Escolha o arquivo.' } };
    try {
      const query = new URLSearchParams({ origem: 'ficticio' });
      if (company.value) query.set('empresa', company.value);
      if (send) query.set('enviar', '1');
      const response = await fetch(`/api/ponto/arquivos?${query}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { accept: 'application/json', 'content-type': chosen.name.toLowerCase().endsWith('.csv') ? 'text/csv' : 'text/plain' },
        body: await chosen.arrayBuffer(),
      });
      return { status: response.status, body: await response.json().catch(() => ({})) };
    } catch {
      return { status: 0, body: { error: 'Não foi possível enviar o arquivo.' } };
    }
  };
  previewButton.addEventListener('click', async () => {
    status.clear();
    const { status: code, body } = await post(false);
    if (code !== 200) {
      status.error(body?.error ?? 'Não foi possível ler o arquivo.');
      return;
    }

    const t = body.totais;
    sendButton.disabled = !body.ok || !t || t.new === 0;
    result.replaceChildren(
      body.ok
        ? el('div', { class: 'pf-flash' }, [
            el('p', {}, [
              `Arquivo ${body.tipo} da empresa ${body.empresa}. Marcações no arquivo: ${t.punches}. Novas: ${t.new}. Já importadas: ${t.alreadyImported}.`,
            ]),
            el('p', {}, [
              `Ligadas a um colaborador: ${t.linked}. Sem colaborador na empresa: ${t.notFound} (pessoas: ${t.peopleNotFound}).`,
            ]),
            ...(t.fromAej
              ? [el('p', {}, [`Já vieram pelo AEJ: ${t.fromAej} (não entram de novo). REP completado nelas: ${t.repCompleted}.`])]
              : []),
            ...(t.scheduleDays !== undefined
              ? [
                  el('p', {}, [
                    `Do AEJ: dias com horário contratual: ${t.scheduleDays}. Faltas apontadas: ${t.missedDays}. Registros de ausência e banco de horas: ${t.absences}.`,
                  ]),
                  el('p', {}, [
                    `Vínculos no arquivo: ${t.bonds}; sem marcação no período: ${t.bondsWithoutPunches} (não é falta). Marcações que já vieram por AFD: ${t.repFromAfd}.`,
                  ]),
                ]
              : []),
            ...(body.jaImportadoEm ? [el('p', {}, ['Este mesmo arquivo já foi importado antes.'])] : []),
          ])
        : el('div', { class: 'pf-form-summary' }, [
            el('p', {}, ['O arquivo tem erros: nada é enviado.']),
            ...body.erros.slice(0, 20).map((item) => el('p', {}, [`${item.linha ? `Linha ${item.linha}: ` : ''}${item.mensagem}`])),
          ]),
    );
  });
  sendButton.addEventListener('click', async () => {
    const { status: code, body } = await post(true);
    if (code === 202) {
      result.replaceChildren(
        el('div', { class: 'pf-flash', role: 'status' }, [
          'Arquivo enviado para aprovação do DP. As marcações só entram depois de aprovadas.',
        ]),
      );
      sendButton.disabled = true;
      return;
    }

    status.error(body?.error ?? 'Não foi possível enviar.');
  });
  parts.push(
    el('section', { class: 'pf-form' }, [
      el('h2', {}, ['Arquivo de ponto (AFD, AEJ ou CSV do FLIT)']),
      el('p', { class: 'pf-field-hint' }, [
        'Por enquanto, só arquivo fictício de teste: arquivo real de ponto só depois do registro LGPD do ponto. O DP aprova a importação na Central.',
      ]),
      field('pf-ponto-arquivo', 'Arquivo (texto da Portaria 671 ou CSV "cpf;data;hora" do FLIT)', file),
      field(
        'pf-ponto-empresa',
        'Empresa do grupo',
        company,
        'Só para o CSV do FLIT, que não traz a empresa. No AFD e no AEJ, a empresa vem do próprio arquivo.',
      ),
      el('div', { class: 'pf-form-actions' }, [previewButton, sendButton]),
      result,
    ]),
  );
}

const RHID_STATUS = { ok: 'concluída', partial: 'concluída com falhas', failed: 'com falha' };
const RHID_SOURCES = { simulador: 'simulador (dados fictícios)', api: 'API do RHiD (Control iD)' };
const brDateTime = (iso) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—';

/** NSI-12: leitura do RHiD (Control iD) — origem, registro LGPD do ponto (P-151), "Ler agora" e as últimas leituras. */
function rhidTab(parts, navigate) {
  const body = el('div', {}, [stateView('loading', 'Carregando a leitura do RHiD…')]);
  parts.push(body);

  function runItem(run) {
    const q = run.quantidades ?? {};
    const counts =
      run.situacao === 'failed'
        ? ''
        : ` ${q.punchesRead ?? 0} marcações lidas, ${q.punchesInserted ?? 0} novas, ${q.notLinked ?? 0} sem colaborador no cadastro; ${q.justificationsRead ?? 0} justificativas lidas, ${q.justificationsSaved ?? 0} novas ou alteradas.`;
    return el('li', {}, [
      `${brDateTime(run.inicio)} · ${br(run.de)} a ${br(run.ate)} · ${RHID_STATUS[run.situacao] ?? run.situacao}.${counts}${run.mensagem ? ` ${run.mensagem}` : ''}`,
    ]);
  }

  requestJson('GET', '/api/ponto/leitura-rhid').then(({ status: code, body: data }) => {
    if (code !== 200) {
      body.replaceChildren(stateView(code === 403 ? 'denied' : 'error', data?.error ?? 'Não foi possível carregar.'));
      return;
    }

    const region = createStatusRegion();
    const button = el('button', { type: 'button', class: 'pf-button' }, ['Ler agora']);
    button.addEventListener('click', async () => {
      region.clear();
      button.disabled = true;
      const { status: result, body: run } = await requestJson('POST', '/api/ponto/leitura-rhid');
      button.disabled = false;
      if (result === 201) {
        navigate('/ponto/leitura-rhid', {
          notice: run.situacao === 'ok' ? 'Leitura concluída.' : `Leitura ${RHID_STATUS[run.situacao] ?? ''}. ${run.mensagem ?? ''}`.trim(),
        });
        return;
      }

      region.error(run?.error ?? 'Não foi possível ler agora.');
    });

    const state = !data.configurada
      ? 'A leitura está desligada neste ambiente: nenhuma origem do RHiD foi configurada.'
      : data.lgpd.exigido && !data.lgpd.pronto
        ? 'A leitura de marcações reais espera a aprovação do tratamento "Registro de ponto (RHiD)" pelo encarregado, em Segurança › LGPD. Até lá, nada é lido.'
        : `Origem: ${RHID_SOURCES[data.origem] ?? data.origem}. A leitura roda sozinha de tempos em tempos.`;
    body.replaceChildren(
      el('p', { class: 'pf-d10', role: 'note' }, [
        'Do RHiD vêm só as marcações (CPF, empresa, data e hora, equipamento) e as justificativas. Nunca foto, digital ou outro dado biométrico. O RHiD é o dono do ponto: aqui é uma cópia só para leitura.',
      ]),
      el('p', {}, [state]),
      ...(data.podeLer ? [region.node, el('div', { class: 'pf-form-actions' }, [button])] : []),
      el('section', { class: 'pf-painel-cartao' }, [
        el('h2', {}, ['Últimas leituras']),
        data.leituras.length > 0
          ? el('ul', { class: 'pf-painel-lista' }, data.leituras.map(runItem))
          : el('p', { class: 'pf-field-hint' }, ['Nenhuma leitura registrada ainda.']),
      ]),
    );
  });
}

/** /ponto, /ponto/linha-do-tempo, /ponto/importar e /ponto/leitura-rhid. */
export function timeRecordsPage(tab, { user, takeFlash, navigate }) {
  const status = createStatusRegion({ notice: takeFlash() });
  const parts = [el('h1', {}, ['Ponto e ocorrências']), tabs(tab, user), status.node, el('p', { class: 'pf-field-hint' }, [PENDING_RULES])];
  if (tab === 'ocorrencias') occurrencesTab(parts, navigate);
  else if (tab === 'linha') timelineTab(parts, user, status, navigate);
  else if (tab === 'leitura') rhidTab(parts, navigate);
  else importTab(parts, status);
  return parts;
}
