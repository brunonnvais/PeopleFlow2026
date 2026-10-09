// F38 × F39 — Lista de colaboradores (primeira lista do grid padrão, P-50). Só leitura; ADMIN, RH e DP veem (P-51,
// provisória); só o DP exporta CSV (P-56, provisória). A proteção é do servidor: sem permissão, a API responde 403.
import { el } from '../dom.js';
import { createGrid } from '../components/grid.js';

export function collaboratorsPage() {
  return [
    el('h1', {}, ['Colaboradores']),
    createGrid({
      endpoint: '/api/colaboradores',
      exportEndpoint: '/api/colaboradores/exportar.csv',
      label: 'colaboradores',
      singular: 'colaborador',
      emptyText: 'Nenhum colaborador cadastrado.',
    }),
  ];
}
