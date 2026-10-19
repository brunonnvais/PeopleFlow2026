// F38 × F39 — Lista de colaboradores (primeira lista do grid padrão, P-50). Quem tem "ver" vê todos; o Gestor vê só a sua
// equipe (1.1-A1, Q-T2). RH e DP exportam (T-13); o RH cadastra (T-11). A proteção é do servidor (403 sem permissão).
import { el } from '../dom.js';
import { createGrid } from '../components/grid.js';

/** @param {{ user: { permissions?: string[] } }} context */
export function collaboratorsPage({ user }) {
  const canCreate = (user?.permissions ?? []).includes('collaborators:create');
  // 1.1-A1 (Q-T2): o Gestor vê só a sua equipe — a lista vazia diz isso (o filtro é do servidor).
  const teamOnly =
    !(user?.permissions ?? []).includes('collaborators:view') && (user?.permissions ?? []).includes('collaborators-team:view');
  return [
    el('h1', {}, ['Colaboradores']),
    createGrid({
      endpoint: '/api/colaboradores',
      exportEndpoint: '/api/colaboradores/exportar.csv',
      label: 'colaboradores',
      singular: 'colaborador',
      emptyText: teamOnly ? 'Nenhum colaborador nos centros de custo de que você é gestor.' : 'Nenhum colaborador cadastrado.',
      primaryAction: canCreate
        ? el('a', { href: '/colaboradores/novo', 'data-link': '', class: 'pf-button pf-button--confirm' }, ['Novo colaborador'])
        : null,
      rowAction: (item) =>
        el(
          'a',
          { href: `/colaboradores/${encodeURIComponent(item.id)}`, 'data-link': '', class: 'pf-button pf-button--view pf-button--small' },
          ['Visualizar', el('span', { class: 'pf-visually-hidden' }, [` ${item.matricula}`])],
        ),
    }),
  ];
}
