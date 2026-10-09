// F35 × F38 — Lista de perfis de acesso no grid padrão. A lista é pequena (poucas dezenas de perfis): ordenação, filtro,
// busca e paginação acontecem no servidor, em memória, com a mesma consulta de grid validada (core/grid). Sem CSV:
// nenhum perfil tem "perfis × exportar" (a ação nem está no catálogo do módulo).
import { defineGrid, parseGridQuery, projectRow, visibleColumns } from '../grid/grid.js';
import { countMatching, pageOf } from '../grid/in-memory.js';

export const PROFILE_GRID = defineGrid({
  id: 'perfis',
  columns: [
    { key: 'codigo', label: 'Código', type: 'text', field: 'code', filter: true, searchable: true, principal: true },
    { key: 'nome', label: 'Nome', type: 'text', field: 'name', filter: true, searchable: true },
    {
      key: 'situacao',
      label: 'Situação',
      type: 'list',
      field: 'status',
      filter: true,
      options: [
        { value: 'ativo', stored: 'active', label: 'Ativo' },
        { value: 'inativo', stored: 'inactive', label: 'Inativo' },
      ],
    },
    {
      key: 'tipo',
      label: 'Tipo',
      type: 'list',
      field: 'kind',
      filter: true,
      options: [
        { value: 'oficial', stored: 'official', label: 'Oficial (da especificação)' },
        { value: 'criado', stored: 'custom', label: 'Criado na aplicação' },
      ],
    },
  ],
  defaultSort: { key: 'codigo', direction: 'asc' },
});

/** @param {{ store: { listProfiles(): Promise<object[]> }, authorizer: object }} deps */
export function createProfileListService({ store, authorizer }) {
  return Object.freeze({
    async list(identity, entries) {
      await authorizer.ensure(identity, 'access-profiles', 'view');
      const columns = await visibleColumns(PROFILE_GRID, (module, action) => authorizer.can(identity, module, action));
      const query = parseGridQuery(entries, columns, { defaultSort: PROFILE_GRID.defaultSort });
      const records = (await store.listProfiles()).map((profile) => ({
        id: profile.id,
        code: profile.code,
        name: profile.name,
        status: profile.active ? 'active' : 'inactive',
        kind: profile.systemKey ? 'official' : 'custom',
      }));
      const fields = columns.map((column) => column.field);
      return {
        columns,
        rows: pageOf(records, { ...query, fields }).map((row) => projectRow(row, columns)),
        page: query.page,
        pageSize: query.pageSize,
        total: countMatching(records, query),
        sort: { key: query.sort.key, direction: query.sort.direction },
        canExport: false,
        canCreate: await authorizer.can(identity, 'access-profiles', 'create'),
      };
    },
  });
}
