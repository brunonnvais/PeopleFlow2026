// 1.1-C4 parte 4 (9.1) — Matriz de aprovadores: a lista (grid F38, cartões no celular) com o padrão do sistema de cada
// processo e as linhas da matriz; nova linha e o detalhe (trocar a sequência, voltar ao padrão). Toda mudança vira pedido
// (⚠️ 3: outra pessoa do RH aprova) e vale para pedidos novos (⚠️ 10). Sem regra aqui: processos, aprovadores, escopos e qual
// linha vale são do servidor.
import { openInline } from '../components/inline-dialog.js';
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { createGrid, lastListKey } from '../components/grid.js';
import { requestJson } from '../api.js';
import { APP_NAME } from '../routes.js';

const BASE = '/matriz-aprovadores';
const API = '/api/matriz-aprovadores';
const LABEL = 'linhas';
const MAX_STEPS = 5;
const SENT = 'Enviado para aprovação (outra pessoa do RH aprova). A matriz só muda depois de aprovada, e vale para pedidos novos.';
const can = (user, permission) => (user?.permissions ?? []).includes(permission);

function listHref() {
  try {
    return `${BASE}${window.sessionStorage.getItem(lastListKey(LABEL)) ?? ''}`;
  } catch {
    return BASE;
  }
}

const backToList = () => el('a', { href: listHref(), 'data-link': '', class: 'pf-back-link' }, ['‹ Voltar à lista']);

/** Lista: o padrão do sistema de cada processo (sem linha "todos" na matriz) e as linhas da matriz. */
export function approvalMatrixPage({ user, takeFlash }) {
  const title = el('h1', {}, ['Matriz de aprovadores']);
  if (!can(user, 'approval-matrix:view')) return [title, stateView('denied', 'Você não tem permissão para ver a matriz de aprovadores.')];
  const status = createStatusRegion({ notice: takeFlash() });
  const intro = el('p', { class: 'pf-muted' }, [
    'Quem aprova cada processo, em ordem. Vale a linha do centro de custo do colaborador; sem ela, a de "todos"; sem ela, o padrão do sistema. ',
    'O aprovador padrão é o gestor do centro de custo do colaborador (sem gestor, o DP ou o RH). Etapa vencida sobe um nível (escalonamento). ',
    'Faixas de valor ainda não existem (D29).',
  ]);
  const actions = can(user, 'approval-matrix:edit')
    ? [el('p', {}, [el('a', { href: `${BASE}/nova`, 'data-link': '', class: 'pf-button pf-button--confirm' }, ['Nova linha'])])]
    : [];
  const grid = createGrid({
    endpoint: API,
    exportEndpoint: `${API}.csv`,
    label: LABEL,
    singular: 'linha',
    gender: 'f',
    emptyText: 'Nenhuma linha.',
    rowAction: (item) =>
      el('a', { href: `${BASE}/${encodeURIComponent(item.id)}`, 'data-link': '', class: 'pf-button pf-button--view pf-button--small' }, [
        'Abrir',
        el('span', { class: 'pf-visually-hidden' }, [` a linha ${item.escopo}`]),
      ]),
  });
  return [title, intro, status.node, ...actions, grid];
}

/**
 * Formulário da sequência (nova linha ou troca). `fixed`: processo e escopo já escolhidos (troca de uma linha existente).
 * @returns {Promise<HTMLElement>}
 */
async function sequenceForm({ navigate, fixed = null, after }) {
  const { status: code, body: options } = await requestJson('GET', `${API}/opcoes`);
  if (code !== 200) {
    return stateView(code === 403 ? 'denied' : 'error', options?.error ?? 'Não foi possível carregar o formulário.', [backToList()]);
  }

  const region = createStatusRegion();
  const field = (id, label, control, hint = null) =>
    el('div', { class: 'pf-field' }, [
      el('label', { for: id }, [label]),
      ...(hint ? [el('p', { class: 'pf-muted', id: `${id}-dica` }, [hint])] : []),
      control,
      el('p', { id: `${id}-erro`, class: 'pf-field-error', hidden: '' }),
    ]);
  const select = (id, first, items) =>
    el('select', { id, 'aria-describedby': `${id}-erro` }, [
      el('option', { value: '' }, [first]),
      ...items.map(([value, label]) => el('option', { value }, [label])),
    ]);
  const process = select(
    'pf-matriz-processo',
    'Escolha o processo',
    options.processos.map((item) => [item.chave, item.rotulo]),
  );
  const costCenter = select(
    'pf-matriz-centro',
    'Todos os centros de custo',
    options.centrosCusto.map((item) => [item.codigo, item.rotulo]), // QA M5: código · filial · Local · Atividade
  );
  const location = select(
    'pf-matriz-local',
    'Todos os Locais',
    options.locais.map((item) => [item.codigo, item.nome]),
  );
  const activity = select(
    'pf-matriz-atividade',
    'Todas as Atividades',
    options.atividades.map((item) => [item.codigo, item.nome]),
  );
  const stepSelects = Array.from({ length: MAX_STEPS }, (_, index) =>
    el('select', { id: `pf-matriz-etapa-${index + 1}`, 'aria-describedby': 'pf-matriz-etapas-erro' }, []),
  );
  const defaultInfo = el('p', { class: 'pf-muted', 'aria-live': 'polite' });
  const costCenterField = field('pf-matriz-centro', 'Centro de custo', costCenter);
  const locationField = field('pf-matriz-local', 'Local', location);
  const activityField = field('pf-matriz-atividade', 'Atividade', activity);

  /** QA M4 a: o que vale hoje para o processo e o escopo escolhidos (linha da matriz ou padrão do sistema), do servidor. */
  let applyingRequest = 0;
  async function showApplying(chosen) {
    if (!chosen) {
      defaultInfo.textContent = '';
      return;
    }

    const id = (applyingRequest += 1);
    const params = new URLSearchParams({
      processo: chosen.chave,
      centroCusto: costCenter.value,
      local: location.value,
      atividade: activity.value,
    });
    const { status: code, body } = await requestJson('GET', `${API}/vale?${params}`);
    if (id !== applyingRequest) return; // resposta de uma escolha anterior
    defaultInfo.textContent = `Hoje vale: ${code === 200 ? body.valeHoje : `${chosen.padrao} (padrão do sistema)`}.`;
  }

  /** Ajusta escopo e aprovadores ao processo escolhido (o servidor confere de novo). */
  function refresh() {
    const chosen = options.processos.find((item) => item.chave === process.value) ?? null;
    const byLocation = chosen?.escopo === 'local-atividade';
    costCenterField.hidden = !chosen || byLocation;
    locationField.hidden = !chosen || !byLocation;
    activityField.hidden = !chosen || !byLocation;
    showApplying(chosen);
    for (const [index, stepSelect] of stepSelects.entries()) {
      const previous = stepSelect.value;
      stepSelect.replaceChildren(
        el('option', { value: '' }, [index === 0 ? 'Escolha o 1º aprovador' : '— (sem mais aprovadores)']),
        ...(chosen?.aprovadores ?? []).map((item) => el('option', { value: item.chave }, [item.rotulo])),
      );
      stepSelect.value = (chosen?.aprovadores ?? []).some((item) => item.chave === previous) ? previous : '';
    }
  }

  process.addEventListener('change', refresh);
  for (const scope of [costCenter, location, activity]) {
    scope.addEventListener('change', () => showApplying(options.processos.find((item) => item.chave === process.value) ?? null));
  }
  if (fixed) {
    process.value = fixed.processo;
    process.disabled = true;
    costCenter.value = fixed.centroCusto ?? '';
    location.value = fixed.local ?? '';
    activity.value = fixed.atividade ?? '';
    costCenter.disabled = true;
    location.disabled = true;
    activity.disabled = true;
  }

  refresh();
  if (fixed) for (const [index, step] of fixed.etapas.entries()) if (stepSelects[index]) stepSelects[index].value = step.chave;
  const steps = el('fieldset', { class: 'pf-field' }, [
    el('legend', {}, ['Sequência de aprovação (em ordem)']),
    defaultInfo,
    ...stepSelects.map((stepSelect, index) =>
      el('div', { class: 'pf-field' }, [el('label', { for: stepSelect.id }, [`${index + 1}º aprovador`]), stepSelect]),
    ),
    el('p', { id: 'pf-matriz-etapas-erro', class: 'pf-field-error', hidden: '' }),
  ]);
  const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Enviar para aprovação']);
  const form = el('form', { class: 'pf-form', novalidate: '' }, [
    el('p', { class: 'pf-d10', role: 'note' }, [
      'A mudança vale depois de aprovada por outra pessoa do RH, e só para pedidos novos. Quem gerou um pedido nunca o aprova.',
    ]),
    region.node,
    field('pf-matriz-processo', 'Processo', process),
    costCenterField,
    locationField,
    activityField,
    steps,
    el('div', { class: 'pf-form-actions' }, [
      save,
      el('a', { href: listHref(), 'data-link': '', class: 'pf-button pf-button--cancel' }, ['Cancelar']),
    ]),
  ]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    region.clear();
    save.disabled = true;
    const payload = {
      // revisão: a troca de uma linha da matriz vai com o id (o servidor usa o escopo dela)
      ...(fixed?.origem === 'matriz' ? { id: fixed.id } : {}),
      processo: process.value,
      centroCusto: costCenter.value,
      local: location.value,
      atividade: activity.value,
      etapas: stepSelects.map((stepSelect) => stepSelect.value).filter((value) => value !== ''),
      versao: fixed?.versao ?? 0,
    };
    const { status: result, body: data } = await requestJson('POST', API, payload);
    save.disabled = false;
    if (result === 202) return navigate(after(data), { notice: SENT });
    if (result === 400 && data?.erros?.length) {
      // QA M6: o foco vai ao aprovador repetido (ou ao 1º, nos outros erros da sequência)
      const values = stepSelects.map((stepSelect) => stepSelect.value);
      const repeated = values.findIndex((value, index) => value !== '' && values.indexOf(value) !== index);
      const inputs = {
        processo: process,
        centroCusto: costCenter,
        local: location,
        atividade: activity,
        etapas: stepSelects[repeated >= 0 ? repeated : 0],
      };
      const ids = { etapas: 'pf-matriz-etapas' };
      region.fieldErrors({ errors: data.erros, inputs, idOf: (campo) => ids[campo] ?? inputs[campo]?.id ?? campo, fallback: data.error });
      return undefined;
    }

    const link =
      result === 409 && data?.aprovacao
        ? [el('a', { href: `/aprovacoes/${encodeURIComponent(data.aprovacao)}`, 'data-link': '' }, ['Ver o pedido pendente'])]
        : [];
    region.error(
      result === 0 ? 'Não foi possível conectar ao servidor. Nada foi enviado.' : (data?.error ?? 'Não foi possível enviar agora.'),
      link,
    );
    return undefined;
  });
  return form;
}

/** Nova linha: processo, escopo e a sequência. */
export function approvalMatrixNewPage({ navigate }) {
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando…')]);
  sequenceForm({ navigate, after: () => BASE }).then((node) => body.replaceChildren(node));
  return [el('h1', {}, ['Nova linha da matriz']), body];
}

/** Detalhe: processo, escopo, sequência e padrão do sistema; trocar a sequência; voltar ao padrão (linha da matriz). */
export function approvalMatrixDetailPage(id, { navigate, takeFlash }) {
  const title = el('h1', {}, ['Linha da matriz']);
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando…')]);
  const self = `${BASE}/${encodeURIComponent(id)}`;

  function backToDefault(item, region) {
    const open = el('button', { type: 'button', class: 'pf-button pf-button--danger' }, ['Voltar ao padrão do sistema']);
    const confirm = el('button', { type: 'button', class: 'pf-button pf-button--danger' }, ['Voltar ao padrão']);
    const cancel = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Cancelar']);
    const dialog = el('dialog', { class: 'pf-dialog', 'aria-labelledby': 'pf-matriz-padrao-titulo' }, [
      el('h2', { id: 'pf-matriz-padrao-titulo' }, [`Voltar ao padrão: ${item.processoRotulo} — ${item.escopo}?`]),
      el('p', {}, [
        // QA M4 b: o que passa a valer vem do servidor (a linha de "todos" ou o padrão do sistema)
        `Vai para aprovação de outra pessoa do RH. Aprovado, passa a valer: ${item.depoisDoPadrao ?? `${item.padraoDoSistema} (padrão do sistema)`}.`,
      ]),
      el('div', { class: 'pf-dialog-actions' }, [cancel, confirm]),
    ]);
    open.addEventListener('click', () => {
      openInline(dialog);
      cancel.focus();
    });
    cancel.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => open.focus());
    confirm.addEventListener('click', async () => {
      dialog.close();
      region.clear();
      open.disabled = true;
      const { status: code, body: data } = await requestJson('POST', `${API}/${encodeURIComponent(id)}/padrao`, { versao: item.versao });
      open.disabled = false;
      if (code === 202) return navigate(listHref(), { notice: SENT });
      const link =
        code === 409 && data?.aprovacao
          ? [el('a', { href: `/aprovacoes/${encodeURIComponent(data.aprovacao)}`, 'data-link': '' }, ['Ver o pedido pendente'])]
          : [];
      region.error(data?.error ?? 'Não foi possível enviar agora.', link);
      return undefined;
    });
    return el('div', { class: 'pf-detail-actions' }, [open, dialog]);
  }

  async function load() {
    const { status: code, body: item } = await requestJson('GET', `${API}/${encodeURIComponent(id)}`);
    if (code !== 200) {
      const message =
        code === 403
          ? ['denied', 'Você não tem permissão para ver a matriz de aprovadores.']
          : code === 404
            ? ['notFound', 'Linha da matriz não encontrada.']
            : ['error', item?.error ?? 'Não foi possível carregar.'];
      body.replaceChildren(stateView(message[0], message[1], [backToList()]));
      return;
    }

    title.textContent = item.processoRotulo;
    document.title = `Matriz de aprovadores: ${item.processoRotulo} · ${APP_NAME}`;
    const region = createStatusRegion();
    const pending = item.pendente;
    const day = pending ? new Date(pending.pedidoEm).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '';
    body.replaceChildren(
      ...(pending
        ? [
            el('p', { class: 'pf-note', role: 'note' }, [
              `Aguardando aprovação (pedido de ${day} por ${pending.pedidoPor ?? '—'}). `,
              el('a', { href: `/aprovacoes/${encodeURIComponent(pending.aprovacao)}`, 'data-link': '' }, ['Ver o pedido']),
            ]),
          ]
        : []),
      region.node,
      el('dl', { class: 'pf-details' }, [
        el('dt', {}, ['Processo']),
        el('dd', {}, [item.processoRotulo]),
        el('dt', {}, ['Escopo']),
        el('dd', {}, [item.escopo]),
        el('dt', {}, ['Sequência de aprovação']),
        el('dd', {}, [
          el(
            'ol',
            {},
            item.etapas.map((step) => el('li', {}, [step.rotulo])),
          ),
        ]),
        el('dt', {}, ['Origem']),
        el('dd', {}, [item.origem === 'matriz' ? 'Matriz' : 'Padrão do sistema']),
        el('dt', {}, ['Padrão do sistema']),
        el('dd', {}, [item.padraoDoSistema]),
        el('dt', {}, ['Faixa de valor']),
        el('dd', {}, [item.faixaValor]),
      ]),
      ...(item.podeEditar
        ? [
            el('h2', {}, ['Trocar a sequência']),
            await sequenceForm({
              navigate,
              fixed: { ...item, versao: item.versao },
              after: () => self,
            }),
          ]
        : []),
      ...(item.podeEditar && item.origem === 'matriz' ? [backToDefault(item, region)] : []),
      backToList(),
    );
  }

  load();
  return [title, status.node, body];
}
