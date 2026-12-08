// Onda 2 / B3-B4 (04; 9.1) — Férias e ausências: o pedido (gestor pela equipe, RH por todos; P-158 para o próprio
// colaborador), a lista de pedidos e ausências, os saldos de férias e a carga da planilha do DP. Celular primeiro (P2).
// As duas listas seguem o grid padrão (F38: busca, filtros, ordem, página; cartões no celular). Como o estado do grid fica
// na URL, cada lista tem o próprio endereço (abas, como em Aprovações); o pedido novo tem a própria página.
// Sem regra aqui: quem pode, contagem, sobreposição, saldo, anexo e a fila são do servidor. A aprovação é na Central.
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { createGrid } from '../components/grid.js';
import { requestJson, uploadFile } from '../api.js';

const can = (user, permission) => (user?.permissions ?? []).includes(permission);
const canRequest = (user) => can(user, 'absences:create') || can(user, 'absences-team:create');
const TABS = Object.freeze({
  pedidos: {
    path: '/ferias-ausencias',
    label: 'Pedidos e ausências',
    allowed: (user) => can(user, 'absences:view') || can(user, 'absences-team:view'),
  },
  calendario: {
    path: '/ferias-ausencias/calendario',
    label: 'Calendário',
    allowed: (user) => can(user, 'absences:view') || can(user, 'absences-team:view'),
  },
  saldos: {
    path: '/ferias-ausencias/saldos',
    label: 'Saldos de férias',
    allowed: (user) => can(user, 'vacation-balances:view') || can(user, 'absences-team:view'),
  },
});

function tabs(current, user) {
  const links = Object.entries(TABS)
    .filter(([key, tab]) => key === current || tab.allowed(user))
    .map(([key, { path, label }]) =>
      el('a', { href: path, 'data-link': '', class: 'pf-tab', ...(key === current ? { 'aria-current': 'page' } : {}) }, [label]),
    );
  return el('nav', { class: 'pf-tabs', 'aria-label': 'Listas de férias e ausências' }, links);
}
const PENDING_RULES = 'Algumas regras de férias e ausências ainda estão em definição com o RH e o DP.'; // ON2-1 a ON2-11: só na documentação

function field(id, label, control, hint = null) {
  return el('div', { class: 'pf-field' }, [
    el('label', { for: id }, [label]),
    ...(hint ? [el('p', { class: 'pf-field-hint', id: `${id}-dica` }, [hint])] : []),
    control,
    el('p', { class: 'pf-field-error', id: `${id}-erro`, hidden: '' }),
  ]);
}

function select(id, options, placeholder) {
  return el('select', { id, name: id }, [
    el('option', { value: '' }, [placeholder]),
    ...options.map((option) => el('option', { value: option.value }, [option.label])),
  ]);
}

/** Tabela simples que vira cartões no celular (mesmas classes do grid, F38). */
function table(caption, columns, rows, emptyText) {
  if (rows.length === 0) return stateView('empty', emptyText);
  return el('section', { class: 'pf-grid' }, [
    el('div', { class: 'pf-grid-table-wrap' }, [
      el('table', { class: 'pf-grid-table' }, [
        el('caption', { class: 'pf-visually-hidden' }, [caption]),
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
      ]),
    ]),
  ]);
}

async function sendAttachment(file) {
  try {
    const response = await fetch('/api/ausencias/anexos', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { accept: 'application/json', 'content-type': file.type || 'application/octet-stream' },
      body: await file.arrayBuffer(),
    });
    return { status: response.status, body: await response.json().catch(() => ({})) };
  } catch {
    return { status: 0, body: {} };
  }
}

/** O formulário do pedido: conferir (prévia) e enviar para aprovação. */
function requestForm(options, status, onSent) {
  const collaborator = select(
    'pf-aus-colaborador',
    options.colaboradores.map((item) => ({ value: item.id, label: item.centroCusto ? `${item.nome} (${item.centroCusto})` : item.nome })),
    'Escolha o colaborador',
  );
  const type = select(
    'pf-aus-tipo',
    options.tipos.map((item) => ({ value: item.id, label: item.nome })),
    'Escolha o tipo',
  );
  const from = el('input', { id: 'pf-aus-inicio', type: 'date' });
  const to = el('input', { id: 'pf-aus-fim', type: 'date' });
  const file = el('input', { id: 'pf-aus-anexo', type: 'file', accept: 'application/pdf,image/jpeg,image/png' });
  const typeInfo = el('p', { class: 'pf-bloco-ajuda', 'aria-live': 'polite' });
  const result = el('div', { class: 'pf-aus-dias', 'aria-live': 'polite' });
  const inputs = { colaborador: collaborator, tipo: type, inicio: from, fim: to, anexo: file };
  type.addEventListener('change', () => {
    const chosen = options.tipos.find((item) => item.id === type.value);
    typeInfo.textContent = chosen
      ? `Contagem: ${chosen.contagem}. Anexo: ${chosen.exigeAnexo ? 'obrigatório' : 'opcional'}. Usa o saldo de férias: ${chosen.usaSaldoFerias ? 'sim' : 'não'}. Aprovação: ${chosen.primeiraAprovacao} → DP.`
      : '';
  });

  let attachmentId = null;
  let attachedFile = null;
  async function ensureAttachment() {
    const chosen = file.files?.[0] ?? null;
    if (!chosen) return { ok: true, id: null };
    if (chosen === attachedFile) return { ok: true, id: attachmentId };
    const { status: code, body } = await sendAttachment(chosen);
    if (code !== 201) return { ok: false, message: body?.error ?? 'Não foi possível enviar o anexo.' };
    attachedFile = chosen;
    attachmentId = body.id;
    return { ok: true, id: body.id };
  }

  async function payload() {
    const attached = await ensureAttachment();
    if (!attached.ok) {
      status.fieldErrors({
        errors: [{ campo: 'anexo', mensagem: attached.message }],
        inputs,
        idOf: (campo) => `pf-aus-${campo}`,
        fallback: attached.message,
      });
      return null;
    }

    return {
      colaborador: collaborator.value,
      tipo: type.value,
      inicio: from.value,
      fim: to.value,
      ...(attached.id ? { anexo: attached.id } : {}),
    };
  }

  function clearMarks() {
    status.clear();
    for (const [campo, input] of Object.entries(inputs)) {
      input.removeAttribute('aria-invalid');
      const error = document.getElementById(`pf-aus-${campo}-erro`);
      if (error) error.hidden = true;
    }
  }

  const check = el('button', { type: 'button', class: 'pf-button pf-button--view' }, ['Conferir os dias']);
  const send = el('button', { type: 'submit', class: 'pf-button' }, ['Enviar para aprovação']);
  check.addEventListener('click', async () => {
    clearMarks();
    const body = await payload();
    if (!body) return;
    const { status: code, body: data } = await requestJson('POST', '/api/ausencias/previa', body);
    if (code !== 200) {
      status.error(data?.error ?? 'Não foi possível conferir.');
      return;
    }

    const lines = [];
    if (data.dias !== null) lines.push(`Dias contados: ${data.dias}.`);
    if (data.contagem) {
      lines.push(
        `Corridos ${data.contagem.corridos}; fim de semana ${data.contagem.fimDeSemana}; feriados ${data.contagem.feriados}; emendados ${data.contagem.emendados}; úteis ${data.contagem.uteis}.`,
      );
    }

    if (data.saldo !== null && data.saldo !== undefined) lines.push(`Saldo de férias disponível: ${data.saldo} dias.`);
    result.replaceChildren(
      el('div', { class: data.ok ? 'pf-flash' : 'pf-form-summary' }, [
        el('p', {}, [data.ok ? 'Pode enviar.' : 'Há o que corrigir antes de enviar.']),
        ...lines.map((line) => el('p', {}, [line])),
        ...data.avisos.map((item) => el('p', {}, [`Aviso: ${item.mensagem}`])),
        ...data.erros.map((item) => el('p', {}, [item.mensagem])),
      ]),
    );
  });

  // Padrão de formulário em blocos da 1.2.10 (ficha do colaborador): cada assunto num bloco, rótulo sobre a borda da caixa,
  // ações no rodapé, à direita. Classes da 1.2.10 (por ora em padrao-1210-provisorio.css).
  const block = (id, title, children) =>
    el('section', { class: 'pf-bloco', 'aria-labelledby': `pf-aus-bloco-${id}` }, [
      el('h2', { id: `pf-aus-bloco-${id}`, class: 'pf-bloco-titulo' }, [title]),
      ...children,
    ]);
  const grid = (cells) => el('div', { class: 'pf-grade pf-grade--form' }, cells);
  const cell = (node, span) => {
    node.classList.add(`pf-col-${span}`);
    return node;
  };
  const back = el('a', { href: '/ferias-ausencias', 'data-link': '', class: 'pf-button pf-button--cancel' }, ['Voltar']);
  const form = el('form', { class: 'pf-form pf-ficha-form', novalidate: '' }, [
    el('div', { class: 'pf-ficha' }, [
      block('quem', 'Quem e o quê', [
        grid([cell(field('pf-aus-colaborador', 'Colaborador', collaborator), 6), cell(field('pf-aus-tipo', 'Tipo de ausência', type), 6)]),
        typeInfo,
      ]),
      block('periodo', 'Período', [
        grid([cell(field('pf-aus-inicio', 'Início', from), 6), cell(field('pf-aus-fim', 'Fim', to), 6)]),
        result,
      ]),
      block('anexo', 'Anexo', [
        grid([cell(field('pf-aus-anexo', 'Arquivo (PDF, JPG ou PNG, até 10 MB)', file, 'O nome do arquivo não é guardado.'), 12)]),
      ]),
    ]),
    el('div', { class: 'pf-form-actions' }, [back, check, send]),
  ]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearMarks();
    const body = await payload();
    if (!body) return;
    const { status: code, body: data } = await requestJson('POST', '/api/ausencias', body);
    if (code === 202) {
      form.reset();
      result.replaceChildren();
      attachmentId = null;
      attachedFile = null;
      onSent('Enviado para aprovação na Central. A ausência só vale depois de aprovada pelo DP.');
      return;
    }

    if (code === 400 && Array.isArray(data?.erros)) {
      status.fieldErrors({ errors: data.erros, inputs, idOf: (campo) => `pf-aus-${campo}`, fallback: data.error });
      return;
    }

    status.error(data?.error ?? 'Não foi possível enviar.');
  });
  return form;
}

/** Carga da planilha de saldos (DP): prévia e envio (o DP aprova; quem envia não aprova). */
function balanceLoad(status, reload) {
  const file = el('input', { id: 'pf-saldo-planilha', type: 'file', accept: '.csv,.xlsx' });
  const result = el('div', { 'aria-live': 'polite' });
  const previewButton = el('button', { type: 'button', class: 'pf-button pf-button--view' }, ['Ver a prévia']);
  const sendButton = el('button', { type: 'button', class: 'pf-button', disabled: '' }, ['Enviar para aprovação']);
  previewButton.addEventListener('click', async () => {
    status.clear();
    const chosen = file.files?.[0];
    if (!chosen) {
      status.error('Escolha a planilha.');
      return;
    }

    const { status: code, body } = await uploadFile('/api/saldos-ferias/planilha', chosen);
    if (code !== 200) {
      status.error(body?.error ?? 'Não foi possível ler a planilha.');
      return;
    }

    const t = body.totais;
    sendButton.disabled = t.erros > 0 || t.novas + t.alteradas === 0;
    result.replaceChildren(
      el('p', {}, [
        `${t.linhas} linhas: ${t.novas} novas, ${t.alteradas} alteradas, ${t.iguais} iguais, ${t.erros} com erro.${t.erros > 0 ? ' Com erro, nada é enviado.' : ''}`,
      ]),
      table(
        'Prévia dos saldos',
        [
          ['Linha', (row) => String(row.linha)],
          ['Colaborador', (row) => row.colaborador ?? '—'],
          ['CPF', (row) => row.cpf],
          ['Saldo', (row) => (row.dias === null ? '—' : `${row.dias} dias`)],
          ['Antes', (row) => row.anterior ?? '—'],
          ['Situação', (row) => (row.erro ? `Erro: ${row.erro}` : row.situacao)],
        ],
        body.linhas,
        'A planilha não tem linhas.',
      ),
    );
  });
  sendButton.addEventListener('click', async () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    const { status: code, body } = await uploadFile('/api/saldos-ferias/planilha?enviar=1', chosen);
    if (code === 202) {
      result.replaceChildren();
      sendButton.disabled = true;
      reload('Planilha de saldos enviada para aprovação do DP. Os saldos só mudam depois de aprovados.');
      return;
    }

    status.error(body?.error ?? 'Não foi possível enviar.');
  });
  return el('section', { class: 'pf-form' }, [
    el('h2', {}, ['Carregar saldos (planilha)']),
    el('p', { class: 'pf-field-hint' }, [
      'Colunas: CPF, Empresa, Saldo (dias) e Data de referência. O DP aprova a carga na Central. O layout ainda está em definição com o RH e o DP.',
    ]),
    field('pf-saldo-planilha', 'Planilha (CSV ou Excel)', file),
    el('div', { class: 'pf-form-actions' }, [previewButton, sendButton]),
    result,
  ]);
}

const WEEKDAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const KIND_LABEL = { ausencia: 'Ausência', fila: 'Na fila', emenda: 'Dia emendado' };
const monthOf = (date) => date.toISOString().slice(0, 7);
const shiftMonth = (month, delta) => monthOf(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + delta, 1)));
function monthTitle(month) {
  const name = MONTH_NAMES[Number(month.slice(5, 7)) - 1];
  return name.charAt(0).toUpperCase() + name.slice(1) + ' de ' + month.slice(0, 4);
}

const MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** C3 (43): calendário de ausências — quem não é esperado em cada dia do mês. Computador: grade; celular: lista por dia. */
function calendarView(data) {
  const days = [];
  for (let d = 1; d <= Number(data.ate.slice(8, 10)); d += 1) days.push(`${data.mes}-${String(d).padStart(2, '0')}`);
  const holidayOf = new Map(data.feriados.map((item) => [item.dia, item.nomes.join(', ')]));
  const weekday = (date) => new Date(`${date}T12:00:00Z`).getUTCDay();
  const entryOn = (person, date) => person.itens.find((item) => item.de <= date && date <= item.ate) ?? null;
  const legend = el('p', { class: 'pf-cal-legenda' }, [
    el('span', { class: 'pf-cal-marca pf-cal-marca--ausencia' }, ['Ausência aprovada']),
    el('span', { class: 'pf-cal-marca pf-cal-marca--fila' }, ['Pedido na fila']),
    el('span', { class: 'pf-cal-marca pf-cal-marca--emenda' }, ['Dia emendado']),
    el('span', { class: 'pf-cal-marca pf-cal-marca--feriado' }, ['Feriado']),
  ]);
  if (data.pessoas.length === 0) {
    return [legend, stateView('empty', `Ninguém ausente neste mês (${data.noEscopo} colaboradores no seu alcance).`)];
  }

  const table = el('div', { class: 'pf-cal-tabela-wrap' }, [
    el('table', { class: 'pf-cal-tabela' }, [
      el('caption', { class: 'pf-visually-hidden' }, ['Ausências do mês por colaborador']),
      el('thead', {}, [
        el('tr', {}, [
          el('th', { scope: 'col', class: 'pf-cal-nome' }, ['Colaborador']),
          ...days.map((date) =>
            el(
              'th',
              {
                scope: 'col',
                class: `pf-cal-dia${[0, 6].includes(weekday(date)) ? ' pf-cal-fds' : ''}${holidayOf.has(date) ? ' pf-cal-feriado' : ''}`,
                ...(holidayOf.has(date) ? { title: `Feriado: ${holidayOf.get(date)}` } : {}),
              },
              [el('span', {}, [date.slice(8, 10)]), el('span', { class: 'pf-cal-semana' }, [WEEKDAY_SHORT[weekday(date)]])],
            ),
          ),
        ]),
      ]),
      el(
        'tbody',
        {},
        data.pessoas.map((person) =>
          el('tr', {}, [
            el('th', { scope: 'row', class: 'pf-cal-nome' }, [person.nome]),
            ...days.map((date) => {
              const entry = entryOn(person, date);
              return el(
                'td',
                {
                  class: `pf-cal-celula${entry ? ` pf-cal-celula--${entry.tipo}` : ''}${[0, 6].includes(weekday(date)) ? ' pf-cal-fds' : ''}`,
                  ...(entry ? { title: `${KIND_LABEL[entry.tipo]}: ${entry.rotulo}` } : {}),
                },
                entry ? [el('span', { class: 'pf-visually-hidden' }, [`${KIND_LABEL[entry.tipo]}: ${entry.rotulo}`])] : [],
              );
            }),
          ]),
        ),
      ),
    ]),
  ]);
  const agenda = el(
    'ol',
    { class: 'pf-cal-agenda' },
    days
      .map((date) => ({
        date,
        out: data.pessoas.map((person) => [person, entryOn(person, date)]).filter(([, entry]) => entry),
      }))
      .filter(({ date, out }) => out.length > 0 || holidayOf.has(date))
      .map(({ date, out }) =>
        el('li', { class: 'pf-cal-agenda-dia' }, [
          el('h3', {}, [`${date.slice(8, 10)}/${date.slice(5, 7)} (${WEEKDAY_SHORT[weekday(date)]})`]),
          ...(holidayOf.has(date) ? [el('p', { class: 'pf-cal-marca pf-cal-marca--feriado' }, [`Feriado: ${holidayOf.get(date)}`])] : []),
          el(
            'ul',
            {},
            out.map(([person, entry]) =>
              el('li', {}, [
                el('span', { class: `pf-cal-marca pf-cal-marca--${entry.tipo}` }, [person.nome]),
                ` — ${KIND_LABEL[entry.tipo]}: ${entry.rotulo}`,
              ]),
            ),
          ),
        ]),
      ),
  );
  return [legend, table, agenda];
}

function calendarTab(parts, navigate) {
  const params = new URLSearchParams(window.location.search);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('mes') ?? '') ? params.get('mes') : monthOf(new Date());
  const holder = el('div', { class: 'pf-cal' }, [stateView('loading', 'Carregando…')]);
  const go = (delta) => navigate(`/ferias-ausencias/calendario?mes=${shiftMonth(month, delta)}`);
  const previous = el('button', { type: 'button', class: 'pf-button pf-button--view pf-button--small' }, ['‹ Mês anterior']);
  const next = el('button', { type: 'button', class: 'pf-button pf-button--view pf-button--small' }, ['Próximo mês ›']);
  previous.addEventListener('click', () => go(-1));
  next.addEventListener('click', () => go(1));
  parts.push(el('div', { class: 'pf-cal-navegacao' }, [previous, el('h2', { class: 'pf-cal-mes' }, [monthTitle(month)]), next]), holder);
  requestJson('GET', `/api/ausencias/calendario?mes=${month}`).then(({ status: code, body }) => {
    if (code !== 200) {
      holder.replaceChildren(stateView(code === 403 ? 'denied' : 'error', body?.error ?? 'Não foi possível carregar.'));
      return;
    }

    holder.replaceChildren(...calendarView(body));
  });
}

/** /ferias-ausencias (pedidos) e /ferias-ausencias/saldos. */
export function absencesPage(tab, { user, takeFlash, navigate }) {
  const status = createStatusRegion({ notice: takeFlash() });
  const parts = [el('h1', {}, ['Férias e ausências']), tabs(tab, user), status.node, el('p', { class: 'pf-field-hint' }, [PENDING_RULES])];
  if (tab === 'calendario') {
    calendarTab(parts, navigate);
    return parts;
  }

  if (tab === 'pedidos') {
    parts.push(
      createGrid({
        endpoint: '/api/ausencias',
        exportEndpoint: '',
        label: 'pedidos e ausências',
        singular: 'pedido ou ausência',
        emptyText: 'Nenhum pedido ou ausência.',
        primaryAction: canRequest(user)
          ? el('a', { href: '/ferias-ausencias/novo', 'data-link': '', class: 'pf-button pf-button--confirm' }, ['Novo pedido'])
          : null,
        rowAction: (item) =>
          el(
            'a',
            { href: `/aprovacoes/${encodeURIComponent(item.id)}`, 'data-link': '', class: 'pf-button pf-button--view pf-button--small' },
            ['Abrir pedido', el('span', { class: 'pf-visually-hidden' }, [` de ${item.colaborador}`])],
          ),
      }),
    );
    return parts;
  }

  const note = el('p', { class: 'pf-field-hint' });
  requestJson('GET', '/api/saldos-ferias?tamanho=5').then(({ status: code, body }) => {
    if (code === 200) note.textContent = body.limiteNota;
  });
  parts.push(
    note,
    createGrid({
      endpoint: '/api/saldos-ferias',
      exportEndpoint: '',
      label: 'saldos de férias',
      singular: 'saldo',
      emptyText: 'Nenhum colaborador.',
    }),
  );
  if (can(user, 'vacation-balances:create')) {
    parts.push(balanceLoad(status, (notice) => status.node.replaceChildren(el('div', { class: 'pf-flash', role: 'status' }, [notice]))));
  }

  return parts;
}

/** /ferias-ausencias/novo: o formulário do pedido; enviado, volta à lista com o aviso. */
export function absenceNewPage({ navigate }) {
  const status = createStatusRegion();
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando…')]);
  requestJson('GET', '/api/ausencias/opcoes').then(({ status: code, body: data }) => {
    if (code !== 200) {
      body.replaceChildren(stateView(code === 403 ? 'denied' : 'error', data?.error ?? 'Não foi possível carregar.'));
      return;
    }

    body.replaceChildren(
      el('p', { class: 'pf-field-hint' }, [PENDING_RULES]),
      requestForm(data, status, (notice) => navigate('/ferias-ausencias', { notice })),
    );
  });
  return [el('h1', {}, ['Novo pedido de ausência']), status.node, body];
}
