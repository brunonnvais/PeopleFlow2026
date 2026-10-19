// 1.1-F8 (02) — Cargos e salários: lista (F38), formulário (novo e alteração) e detalhe com histórico. O salário praticado
// só aparece (e só se digita) com "Salário × ver"; quem decide é sempre o servidor — aqui só se esconde o campo de quem não
// tem a permissão. Toda alteração vira pedido; outra pessoa do RH aprova (P-131). Sem regra aqui.
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { createGrid, lastListKey } from '../components/grid.js';
import { d10Notice } from '../components/d10.js';
import { historySection } from '../components/history.js';
import { requestJson } from '../api.js';
import { APP_NAME } from '../routes.js';

const BASE = '/cargos';
const API = '/api/cargos';
const LABEL = 'cargos';
const LEVELS = ['Júnior', 'Pleno', 'Sênior'];
const SENT = 'Enviado para aprovação (outra pessoa do RH). A lista só muda depois de aprovada.';
/** P-132: mudança de salário só é decidida por quem tem "Salário × ver". */
const SENT_SALARY = 'Enviado para aprovação (outra pessoa do RH com permissão "Salário × ver"). A lista só muda depois de aprovada.';
const WHO = 'Quem aprova: outra pessoa do RH (P-131).';
const WHO_SALARY = 'Quem aprova: outra pessoa do RH com permissão "Salário × ver" (P-132), porque o salário praticado muda.';
/** O mesmo valor que o servidor lê ("4.500,00", "4500.5", "R$ 4.500"); vazio = sem salário; texto inválido = muda (o servidor recusa). */
function moneyOf(text) {
  let value = String(text ?? '')
    .replace(/R\$/i, '')
    .replace(/\s/g, '');
  if (value === '') return null;
  if (value.includes(',')) value = value.replaceAll('.', '').replace(',', '.');
  return /^\d+(\.\d{1,2})?$/.test(value) ? Number(value) : Number.NaN;
}
const UNCHANGED = 'Nenhuma alteração para enviar.';
const SALARY_NOTE = 'O salário praticado só aparece para quem tem a permissão "Salário × ver"; cada visualização fica registrada.';
const can = (user, permission) => (user?.permissions ?? []).includes(permission);
const money = (value) =>
  value === null || value === undefined ? '—' : Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
/** Valor para o campo do formulário: 4500 → "4.500,00". */
const moneyInput = (value) =>
  value === null || value === undefined
    ? ''
    : Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const setTitle = (text) => {
  document.title = `${text} · ${APP_NAME}`;
};
const nameOf = (item) => [item.cargo, item.nivel].filter(Boolean).join(' ');

function listHref() {
  try {
    return `${BASE}${window.sessionStorage.getItem(lastListKey(LABEL)) ?? ''}`;
  } catch {
    return BASE;
  }
}

const backToList = () => el('a', { href: listHref(), 'data-link': '', class: 'pf-back-link' }, ['‹ Voltar à lista']);

function errorState(status, body) {
  if (status === 403) return stateView('denied', 'Você não tem permissão para ver os cargos e salários.', [backToList()]);
  if (status === 404) return stateView('notFound', 'Cargo não encontrado.', [backToList()]);
  return stateView('error', body?.error ?? 'Não foi possível carregar. Verifique a conexão e tente novamente.', [backToList()]);
}

// ---------------------------------------------------------------- Lista
/** @param {{ user: object, takeFlash: () => string|null }} context */
export function jobTitlesPage({ user, takeFlash }) {
  const title = el('h1', {}, ['Cargos e salários']);
  if (!can(user, 'job-titles:view')) return [title, stateView('denied', 'Você não tem permissão para ver os cargos e salários.')];
  const status = createStatusRegion({ notice: takeFlash() });
  const grid = createGrid({
    endpoint: API,
    exportEndpoint: `${API}.csv`,
    label: LABEL,
    singular: 'cargo',
    emptyText: 'Nenhum cargo cadastrado ainda.',
    primaryAction: can(user, 'job-titles:edit')
      ? el('a', { href: `${BASE}/novo`, 'data-link': '', class: 'pf-button pf-button--confirm' }, ['Novo cargo'])
      : null,
    rowAction: (item) =>
      el('a', { href: `${BASE}/${encodeURIComponent(item.id)}`, 'data-link': '', class: 'pf-button pf-button--view pf-button--small' }, [
        'Visualizar',
        el('span', { class: 'pf-visually-hidden' }, [` ${item.cargo}`]),
      ]),
  });
  return [
    title,
    el('p', { class: 'pf-muted' }, [
      'Todos os cargos, com ou sem pessoas. O nível (Júnior, Pleno, Sênior) é opcional. A média de mercado é digitada até a fonte ser decidida (D3). ',
      SALARY_NOTE,
    ]),
    status.node,
    grid,
  ];
}

// ---------------------------------------------------------------- Formulário (novo e alteração)
function field(id, label, control, hint = null) {
  return el('div', { class: 'pf-field' }, [
    el('label', { for: id }, [label]),
    ...(hint ? [el('p', { class: 'pf-field-hint', id: `${id}-dica` }, [hint])] : []),
    control,
    el('p', { id: `${id}-erro`, class: 'pf-field-error', hidden: '' }),
  ]);
}

const textInput = (id, value, attrs = {}) =>
  el('input', { id, type: 'text', maxlength: '200', value: value ?? '', 'aria-describedby': `${id}-erro`, ...attrs });

export function jobTitleFormPage(id, { user, navigate }) {
  const title = el('h1', {}, [id ? 'Alterar cargo' : 'Novo cargo']);
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando o formulário…')]);
  setTitle(title.textContent);

  async function load() {
    const detail = id ? await requestJson('GET', `${API}/${encodeURIComponent(id)}`) : { status: 200, body: null };
    if (detail.status !== 200) {
      body.replaceChildren(errorState(detail.status, detail.body));
      return;
    }

    const item = detail.body ?? {};
    if (id) {
      title.textContent = `Alterar cargo: ${nameOf(item)}`;
      setTitle(title.textContent);
    }

    const editable = id ? item.podeEditar : can(user, 'job-titles:edit');
    if (!editable) {
      body.replaceChildren(stateView('denied', 'Só quem mantém os cargos e salários pode incluir ou alterar.', [backToList()]));
      return;
    }

    // O salário só para quem tem "Salário × ver" (o servidor confere de novo e recusa sem a permissão).
    const seesSalary = id ? item.podeVerSalario === true : can(user, 'salary:view');
    const region = createStatusRegion();
    const controls = {
      departamento: textInput('pf-cargo-departamento', item.departamento),
      cargo: textInput('pf-cargo-nome', item.cargo),
      nivel: el('select', { id: 'pf-cargo-nivel', 'aria-describedby': 'pf-cargo-nivel-erro' }, [
        el('option', { value: '' }, ['Sem nível']),
        ...LEVELS.map((level) => el('option', { value: level }, [level])),
      ]),
      ...(seesSalary
        ? { salario: textInput('pf-cargo-salario', moneyInput(item.salario), { inputmode: 'decimal', maxlength: '20' }) }
        : {}),
      mediaMercado: textInput('pf-cargo-media', moneyInput(item.mediaMercado), { inputmode: 'decimal', maxlength: '20' }),
    };
    controls.nivel.value = item.nivel ?? '';
    const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Enviar para aprovação']);
    // O aviso diz quem aprova de verdade: se o salário muda, só quem tem "Salário × ver" decide (P-132).
    const salaryChanges = () => seesSalary && moneyOf(controls.salario.value) !== (item.salario ?? null);
    let notice = d10Notice(user?.d10, salaryChanges() ? WHO_SALARY : WHO);
    if (seesSalary) {
      controls.salario.addEventListener('input', () => {
        const next = d10Notice(user?.d10, salaryChanges() ? WHO_SALARY : WHO);
        notice.replaceWith(next);
        notice = next;
      });
    }

    const form = el('form', { class: 'pf-form', novalidate: '' }, [
      notice,
      region.node,
      field('pf-cargo-departamento', 'Departamento', controls.departamento),
      field('pf-cargo-nome', 'Cargo', controls.cargo),
      field(
        'pf-cargo-nivel',
        'Nível (opcional)',
        controls.nivel,
        'Júnior, Pleno ou Sênior. Cargos como coordenador e gerente ficam sem nível.',
      ),
      ...(seesSalary
        ? [field('pf-cargo-salario', 'Salário praticado (opcional)', controls.salario, 'Em reais, da política salarial. Ex.: 4.500,00.')]
        : [
            el('p', { class: 'pf-note', role: 'note' }, [
              item.temSalario
                ? 'O salário praticado deste cargo fica como está: para ver ou alterar, é preciso a permissão "Salário × ver".'
                : 'Para informar o salário praticado, é preciso a permissão "Salário × ver".',
            ]),
          ]),
      field('pf-cargo-media', 'Média de mercado (opcional)', controls.mediaMercado, 'Em reais, digitada até a fonte ser decidida (D3).'),
      el('div', { class: 'pf-form-actions' }, [save, backToList()]),
    ]);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (save.disabled) return;
      region.clear();
      save.disabled = true;
      const values = Object.fromEntries(Object.entries(controls).map(([key, control]) => [key, control.value]));
      const sentMessage = salaryChanges() ? SENT_SALARY : SENT;
      const { status: code, body: result } = id
        ? await requestJson('PUT', `${API}/${encodeURIComponent(id)}`, { ...values, versao: item.versao })
        : await requestJson('POST', API, values);
      save.disabled = false;
      if (code === 202) return navigate(BASE, { notice: sentMessage });
      if (code === 200) return navigate(id ? `${BASE}/${encodeURIComponent(id)}` : BASE, { notice: UNCHANGED });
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
      region.error(
        code === 0 ? 'Não foi possível conectar ao servidor. Nada foi enviado.' : (result?.error ?? 'Não foi possível enviar agora.'),
        link,
      );
      return undefined;
    });
    body.replaceChildren(form);
  }

  load();
  return [title, body];
}

// ---------------------------------------------------------------- Detalhe
export function jobTitleDetailPage(id, { navigate, takeFlash }) {
  const title = el('h1', {}, ['Cargo']);
  const status = createStatusRegion({ notice: takeFlash() });
  const body = el('div', { class: 'pf-detail' }, [stateView('loading', 'Carregando…')]);

  async function load() {
    const { status: code, body: item } = await requestJson('GET', `${API}/${encodeURIComponent(id)}`);
    if (code !== 200) {
      body.replaceChildren(errorState(code, item));
      return;
    }

    title.textContent = nameOf(item);
    setTitle(`Cargo: ${nameOf(item)}`);
    const region = createStatusRegion();
    const salaryText = item.podeVerSalario ? money(item.salario) : item.temSalario ? 'valor restrito' : '—';

    // Inativar/reativar com confirmação (como nos cadastros do RH; foco em Cancelar, Esc cancela).
    const verb = item.ativo ? 'Inativar' : 'Reativar';
    const toggle = el('button', { type: 'button', class: item.ativo ? 'pf-button pf-button--danger' : 'pf-button' }, [verb]);
    const confirm = el('button', { type: 'button', class: item.ativo ? 'pf-button pf-button--danger' : 'pf-button pf-button--confirm' }, [
      verb,
    ]);
    const cancel = el('button', { type: 'button', class: 'pf-button pf-button--cancel' }, ['Cancelar']);
    const dialog = el('dialog', { class: 'pf-dialog', 'aria-labelledby': 'pf-cargo-situacao-titulo' }, [
      el('h2', { id: 'pf-cargo-situacao-titulo' }, [`${verb} o cargo "${nameOf(item)}"?`]),
      el('p', {}, ['Vai para aprovação de outra pessoa do RH. Nada é excluído e o histórico fica.']),
      el('div', { class: 'pf-dialog-actions' }, [cancel, confirm]),
    ]);
    toggle.addEventListener('click', () => {
      dialog.showModal();
      cancel.focus();
    });
    cancel.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => toggle.focus());
    confirm.addEventListener('click', async () => {
      region.clear();
      confirm.disabled = true;
      dialog.close();
      const { status: result, body: data } = await requestJson('PUT', `${API}/${encodeURIComponent(id)}/situacao`, {
        ativo: !item.ativo,
        versao: item.versao,
      });
      confirm.disabled = false;
      if (result === 202) return navigate(BASE, { notice: SENT });
      const link =
        result === 409 && data?.aprovacao
          ? [el('a', { href: `/aprovacoes/${encodeURIComponent(data.aprovacao)}`, 'data-link': '' }, ['Ver o pedido pendente'])]
          : [];
      region.error(data?.error ?? 'Não foi possível enviar agora.', link);
      return undefined;
    });

    body.replaceChildren(
      region.node,
      el('dl', { class: 'pf-details' }, [
        ...[
          ['Departamento', item.departamento],
          ['Cargo', item.cargo],
          ['Nível', item.nivel ?? 'Sem nível'],
          ['Salário praticado', salaryText],
          ['Média de mercado', money(item.mediaMercado)],
          ['Situação', item.ativo ? 'Ativo' : 'Inativo'],
        ].flatMap(([label, value]) => [el('dt', {}, [label]), el('dd', {}, [value])]),
      ]),
      ...(!item.podeVerSalario && item.temSalario ? [el('p', { class: 'pf-muted' }, [SALARY_NOTE])] : []),
      ...(item.podeEditar
        ? [
            el('div', { class: 'pf-detail-actions' }, [
              el('a', { href: `${BASE}/${encodeURIComponent(id)}/editar`, 'data-link': '', class: 'pf-button pf-button--confirm' }, [
                'Alterar',
              ]),
              toggle,
              dialog,
            ]),
          ]
        : []),
      ...(item.podeVerHistorico ? [historySection(`${API}/${encodeURIComponent(id)}/historico`)] : []),
      backToList(),
    );
  }

  load();
  return [title, status.node, body];
}
