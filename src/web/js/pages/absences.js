// Onda 2 / B3-B4 (04; 9.1) — Férias e ausências: o pedido (gestor pela equipe, RH por todos; P-158 para o próprio
// colaborador), a lista de pedidos e ausências, os saldos de férias e a carga da planilha do DP. Celular primeiro (P2).
// Sem regra aqui: quem pode, contagem, sobreposição, saldo, anexo e a fila são do servidor. A aprovação é na Central.
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { requestJson, uploadFile } from '../api.js';

const can = (user, permission) => (user?.permissions ?? []).includes(permission);
const PENDING_RULES =
  'As regras de férias e ausências ainda dependem das respostas da Meire e da Ivonilda (ON2-1 a ON2-8): contagem, anexo, saldo, sobreposição e quem aprova primeiro. Por enquanto, só dados fictícios.';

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
function requestForm(options, status, reload) {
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
  const typeInfo = el('p', { class: 'pf-field-hint', 'aria-live': 'polite' });
  const result = el('div', { 'aria-live': 'polite' });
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

  const form = el('form', { class: 'pf-form', novalidate: '' }, [
    el('h2', {}, ['Novo pedido']),
    field('pf-aus-colaborador', 'Colaborador', collaborator),
    field('pf-aus-tipo', 'Tipo de ausência', type),
    typeInfo,
    field('pf-aus-inicio', 'Início', from),
    field('pf-aus-fim', 'Fim', to),
    field('pf-aus-anexo', 'Anexo (PDF, JPG ou PNG, até 10 MB)', file, 'O nome do arquivo não é guardado.'),
    el('div', { class: 'pf-form-actions' }, [check, send]),
    result,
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
      reload('Enviado para aprovação na Central. A ausência só vale depois de aprovada pelo DP.');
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
    el('h2', {}, ['Carregar saldos (planilha do DP)']),
    el('p', { class: 'pf-field-hint' }, [
      'Colunas: CPF, Empresa, Saldo (dias) e Data de referência. O layout ainda será conferido com a planilha da Meire (ON2-10).',
    ]),
    field('pf-saldo-planilha', 'Planilha (CSV ou Excel)', file),
    el('div', { class: 'pf-form-actions' }, [previewButton, sendButton]),
    result,
  ]);
}

export function absencesPage({ user, takeFlash }) {
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando…')]);
  const canRequest = can(user, 'absences:create') || can(user, 'absences-team:create');
  const canSeeBalances = can(user, 'vacation-balances:view') || can(user, 'absences-team:view');

  async function load(notice = null) {
    if (notice) status.node.replaceChildren(el('div', { class: 'pf-flash', role: 'status' }, [notice]));
    const [list, options, balances] = await Promise.all([
      requestJson('GET', '/api/ausencias'),
      canRequest ? requestJson('GET', '/api/ausencias/opcoes') : Promise.resolve(null),
      canSeeBalances ? requestJson('GET', '/api/saldos-ferias') : Promise.resolve(null),
    ]);
    if (list.status !== 200) {
      body.replaceChildren(stateView(list.status === 403 ? 'denied' : 'error', list.body?.error ?? 'Não foi possível carregar.'));
      return;
    }

    const parts = [el('p', { class: 'pf-field-hint' }, [PENDING_RULES])];
    if (options?.status === 200) parts.push(requestForm(options.body, status, load));
    parts.push(
      el('h2', {}, ['Pedidos e ausências']),
      table(
        'Pedidos e ausências',
        [
          ['Colaborador', (row) => row.colaborador],
          ['Tipo', (row) => row.tipo],
          ['Período', (row) => row.periodo],
          ['Dias', (row) => (row.dias === null ? '—' : String(row.dias))],
          [
            'Situação',
            (row) =>
              row.aprovacao && row.situacao !== 'Aprovada'
                ? el('a', { href: `/aprovacoes/${row.aprovacao}`, 'data-link': '' }, [row.situacao])
                : row.situacao,
          ],
        ],
        list.body.itens,
        'Nenhum pedido ou ausência.',
      ),
    );
    if (balances?.status === 200) {
      parts.push(
        el('h2', {}, ['Saldos de férias']),
        el('p', { class: 'pf-field-hint' }, [balances.body.limiteNota]),
        table(
          'Saldos de férias',
          [
            ['Colaborador', (row) => row.colaborador],
            ['Saldo de referência', (row) => (row.saldoReferencia === null ? 'Sem saldo carregado' : `${row.saldoReferencia} dias`)],
            ['Disponível', (row) => (row.disponivel === null ? '—' : `${row.disponivel} dias`)],
            ['Alerta', (row) => row.alerta ?? '—'],
          ],
          balances.body.itens,
          'Nenhum colaborador.',
        ),
      );
    }

    if (can(user, 'vacation-balances:create')) parts.push(balanceLoad(status, load));
    body.replaceChildren(...parts);
  }

  load();
  return [el('h1', {}, ['Férias e ausências']), status.node, body];
}
