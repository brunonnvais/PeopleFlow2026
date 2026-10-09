// F38 × F39 — Lista de colaboradores (primeira lista do grid padrão, P-50). ADMIN, RH e DP veem (P-51, provisória); só o
// DP exporta CSV (P-56, provisória) e cadastra (F39). A proteção é do servidor: sem permissão, a API responde 403.
import { el } from '../dom.js';
import { createGrid } from '../components/grid.js';

/** @param {{ user: { permissions?: string[] } }} context */
export function collaboratorsPage({ user }) {
  const canCreate = (user?.permissions ?? []).includes('collaborators:create');
  return [
    el('h1', {}, ['Colaboradores']),
    createGrid({
      endpoint: '/api/colaboradores',
      exportEndpoint: '/api/colaboradores/exportar.csv',
      label: 'colaboradores',
      singular: 'colaborador',
      emptyText: 'Nenhum colaborador cadastrado.',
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
