// b1 — Gestores de centro de custo (P-89, provisório até o organograma da 1.1): quem aprova o que é da gestão (A2).
// Lista no grid padrão (F38); definir, trocar e retirar viram pedidos de aprovação (RH aprova, P-94). Sem regra aqui.
import { el } from '../dom.js';
import { stateView } from '../components/state.js';
import { createStatusRegion } from '../components/form-status.js';
import { createGrid } from '../components/grid.js';
import { requestJson } from '../api.js';

const SENT = 'Enviado para aprovação (o RH aprova). O registro só muda depois de aprovado.';
const can = (user, permission) => (user?.permissions ?? []).includes(permission);

/** @param {{ user: object, navigate: Function, takeFlash: () => string|null }} context */
export function costCenterManagersPage({ user, navigate, takeFlash }) {
  const title = el('h1', {}, ['Gestores de centro de custo']);
  if (!can(user, 'cost-center-managers:view')) {
    return [title, stateView('denied', 'Você não tem permissão para ver os gestores de centro de custo.')];
  }

  const status = createStatusRegion({ notice: takeFlash() });
  const editable = can(user, 'cost-center-managers:edit');
  const intro = el('p', { class: 'pf-muted' }, [
    'O gestor do centro de custo aprova desligamento, cargo e centro de custo dos colaboradores desse centro de custo. ',
    'Sem gestor, o RH aprova. Registro provisório até o organograma (P-89).',
  ]);

  async function send(method, path, payload) {
    status.clear();
    const { status: code, body } = await requestJson(method, path, payload);
    if (code === 202 || code === 200) {
      navigate('/gestores-centro-custo', { notice: code === 202 ? SENT : 'Nenhuma alteração para enviar.' });
      return;
    }

    status.error(code === 0 ? 'Não foi possível conectar ao servidor. Nada foi enviado.' : (body?.error ?? 'Não foi possível enviar.'));
  }

  const grid = createGrid({
    endpoint: '/api/gestores-centro-custo',
    exportEndpoint: '/api/gestores-centro-custo/exportar.csv',
    label: 'gestores de centro de custo',
    singular: 'centro de custo',
    emptyText: 'Nenhum gestor atribuído: todas as aprovações de gestão vão para o RH.',
    rowAction: editable
      ? (item) => {
          const remove = el('button', { type: 'button', class: 'pf-button pf-button--danger pf-button--small' }, [
            'Retirar',
            el('span', { class: 'pf-visually-hidden' }, [` o gestor de ${item.centrocusto}`]),
          ]);
          remove.addEventListener('click', () =>
            send('POST', '/api/gestores-centro-custo/retirar', { centroCusto: item.centrocusto, versao: item.versao }),
          );
          return remove;
        }
      : null,
  });

  if (!editable) return [title, intro, status.node, grid];

  // Definir ou trocar: centro de custo (texto, como no cadastro) e o usuário gestor.
  const costCenter = el('input', { id: 'pf-gestor-centro', name: 'centroCusto', type: 'text', maxlength: '200' });
  const userSelect = el('select', { id: 'pf-gestor-usuario', name: 'usuario' }, [el('option', { value: '' }, ['Escolha o usuário'])]);
  const save = el('button', { type: 'submit', class: 'pf-button pf-button--confirm' }, ['Enviar para aprovação']);
  const form = el('form', { class: 'pf-form', novalidate: '' }, [
    el('h2', {}, ['Definir ou trocar o gestor']),
    el('div', { class: 'pf-field' }, [el('label', { for: costCenter.id }, ['Centro de custo']), costCenter]),
    el('div', { class: 'pf-field' }, [el('label', { for: userSelect.id }, ['Gestor']), userSelect]),
    el('div', { class: 'pf-form-actions' }, [save]),
  ]);
  requestJson('GET', '/api/gestores-centro-custo/candidatos').then(({ status: code, body }) => {
    if (code !== 200) return;
    for (const item of body.itens) userSelect.append(el('option', { value: item.usuario }, [item.login]));
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    // Versão atual do centro de custo (0 = ainda sem gestor), lida do servidor na hora de enviar.
    const typed = costCenter.value.trim();
    const { body: current } = await requestJson(
      'GET',
      `/api/gestores-centro-custo?filtro.centrocusto=${encodeURIComponent(typed)}&tamanho=25`,
    );
    const match = (current?.itens ?? []).find((item) => item.centrocusto.toLowerCase() === typed.toLowerCase());
    save.disabled = true;
    await send('PUT', '/api/gestores-centro-custo', {
      centroCusto: costCenter.value,
      usuario: userSelect.value,
      versao: match?.versao ?? 0,
    });
    save.disabled = false;
  });

  // Formulário e lista em blocos separados (QA de 15/10/2026: o botão não fica colado na busca da lista).
  return [
    title,
    intro,
    status.node,
    el('section', { class: 'pf-block', 'aria-label': 'Definir ou trocar o gestor' }, [form]),
    el('section', { class: 'pf-block', 'aria-labelledby': 'pf-gestores-titulo' }, [
      el('h2', { id: 'pf-gestores-titulo' }, ['Gestores atribuídos']),
      grid,
    ]),
  ];
}
