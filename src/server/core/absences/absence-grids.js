// Onda 2 / B3-B4 — as listas de "Férias e ausências" no grid padrão (F38): colunas, ordem, busca, filtros e página
// no servidor (CSV: sem a ação "exportar" nestes módulos), sobre as linhas que o serviço já filtrou pelo escopo de quem pede (F35). Celular: cartões (o grid da tela).
import { defineGrid, parseGridQuery, projectRow } from '../grid/grid.js';
import { countMatching, pageOf } from '../grid/in-memory.js';

export const ABSENCE_SITUATION = Object.freeze({ pending: 'Na fila de aprovação', approved: 'Aprovada' });

export const ABSENCE_GRID = defineGrid({
  id: 'ferias-e-ausencias',
  columns: [
    { key: 'colaborador', label: 'Colaborador', type: 'text', field: 'collaborator', principal: true, searchable: true, filter: true },
    { key: 'centrocusto', label: 'Centro de custo', type: 'text', field: 'costCenter', filter: true, secondary: true },
    { key: 'tipo', label: 'Tipo', type: 'text', field: 'type', searchable: true, filter: true },
    { key: 'inicio', label: 'Início', type: 'date', field: 'from', filter: true },
    { key: 'fim', label: 'Fim', type: 'date', field: 'to', filter: true },
    { key: 'dias', label: 'Dias', type: 'number', field: 'days' },
    {
      key: 'situacao',
      label: 'Situação',
      type: 'list',
      field: 'status',
      filter: true,
      options: [
        { value: 'fila', stored: ABSENCE_SITUATION.pending, label: ABSENCE_SITUATION.pending, tone: 'pendente' },
        { value: 'aprovada', stored: ABSENCE_SITUATION.approved, label: ABSENCE_SITUATION.approved, tone: 'aprovada' },
      ],
    },
  ],
  defaultSort: { key: 'inicio', direction: 'desc' },
});

export const BALANCE_STATUS = Object.freeze({ loaded: 'Carregado', missing: 'Sem saldo carregado' });

export const BALANCE_GRID = defineGrid({
  id: 'saldos-de-ferias',
  columns: [
    { key: 'colaborador', label: 'Colaborador', type: 'text', field: 'collaborator', principal: true, searchable: true, filter: true },
    { key: 'centrocusto', label: 'Centro de custo', type: 'text', field: 'costCenter', filter: true, secondary: true },
    {
      key: 'saldo',
      label: 'Saldo',
      type: 'list',
      field: 'balanceStatus',
      filter: true,
      options: [
        { value: 'carregado', stored: BALANCE_STATUS.loaded, label: BALANCE_STATUS.loaded, tone: 'aprovada' },
        { value: 'sem', stored: BALANCE_STATUS.missing, label: BALANCE_STATUS.missing, tone: 'aguardando' },
      ],
    },
    { key: 'saldoreferencia', label: 'Saldo de referência (dias)', type: 'number', field: 'referenceDays' },
    { key: 'datareferencia', label: 'Data de referência', type: 'date', field: 'referenceDate', filter: true },
    { key: 'disponivel', label: 'Disponível (dias)', type: 'number', field: 'available' },
    { key: 'alerta', label: 'Alerta', type: 'text', field: 'alert', filter: true },
  ],
  defaultSort: { key: 'colaborador', direction: 'asc' },
});

/** Uma página da lista (linhas já no escopo) no contrato do grid. */
export function gridPage(grid, rows, entries) {
  const columns = grid.columns;
  const query = parseGridQuery(entries, columns, { defaultSort: grid.defaultSort });
  return {
    columns,
    rows: pageOf(rows, { ...query, fields: columns.map((column) => column.field) }).map((row) => projectRow(row, columns)),
    page: query.page,
    pageSize: query.pageSize,
    total: countMatching(rows, query),
    sort: { key: query.sort.key, direction: query.sort.direction },
  };
}
