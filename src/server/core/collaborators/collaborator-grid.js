// F38 × F39 — Catálogo da lista de colaboradores (primeira lista do grid, P-50), com os campos da folha da v2.4 (b2).
// CPF: visível a todos, mas MASCARADO para quem não tem "CPF do colaborador × ver" (P-83); para esses ele não ordena, não
// filtra e não pesquisa (collaborator-list-service.js). Fora da busca geral também para quem pode vê-lo: filtra-se pela coluna.
// Filtro e busca por coluna: [PROPOSTA TÉCNICA] do plano (F38 "quando aplicável"), a confirmar com os pilotos.
import { defineGrid } from '../grid/grid.js';
import { COLLABORATOR_STATUS } from './collaborator.js';

const STATUS_LABELS = Object.freeze({ active: 'Ativo', 'on-leave': 'Afastado', terminated: 'Desligado' });

/** Módulo da permissão de ver o CPF sem máscara (F35; v2.4: "acesso restrito"). */
export const CPF_PERMISSION = Object.freeze({ module: 'collaborator-cpf', action: 'view' });

export const COLLABORATOR_GRID = defineGrid({
  id: 'colaboradores',
  columns: [
    { key: 'nome', label: 'Nome', type: 'text', field: 'name', filter: true, searchable: true, principal: true },
    { key: 'matricula', label: 'Matrícula', type: 'text', field: 'registration', filter: true, searchable: true },
    { key: 'empresa', label: 'Empresa', type: 'text', field: 'companyCode', filter: true, searchable: true },
    { key: 'cpf', label: 'CPF', type: 'text', field: 'cpf', filter: true, digitsOnly: true, nowrap: true },
    { key: 'admissao', label: 'Admissão', type: 'date', field: 'admissionDate', filter: true },
    { key: 'funcao', label: 'Função', type: 'text', field: 'jobFunction', filter: true, searchable: true },
    // W-6 (Bruno, 21/10): nível do colaborador (1.1-C2) — texto da tela, "Sem nível" quando vazio (busca, filtro e CSV)
    { key: 'nivel', label: 'Nível', type: 'text', field: 'levelLabel', filter: true, searchable: true, nowrap: true },
    { key: 'centrocusto', label: 'Centro de custo', type: 'text', field: 'costCenter', filter: true, searchable: true },
    { key: 'departamento', label: 'Departamento', type: 'text', field: 'department', filter: true, searchable: true },
    { key: 'turno', label: 'Turno', type: 'text', field: 'shift', filter: true, searchable: true },
    // 1.1-B (46; QA da B): regime em LISTA — CLT e as etiquetas do RH (ativas e inativas), preenchidas a cada pedido pelo
    // serviço da lista (regimeNames). Aqui só a opção que sempre existe.
    {
      key: 'regime',
      label: 'Regime',
      type: 'list',
      field: 'employmentType',
      filter: true,
      options: [{ value: 'CLT', stored: 'CLT', label: 'CLT' }],
    },
    { key: 'unidade', label: 'Unidade', type: 'text', field: 'unit', filter: true, searchable: true },
    {
      key: 'situacao',
      label: 'Situação',
      type: 'list',
      field: 'status',
      filter: true,
      options: Object.entries(COLLABORATOR_STATUS).map(([stored, value]) => ({ value, stored, label: STATUS_LABELS[stored] })),
    },
  ],
  defaultSort: { key: 'nome', direction: 'asc' },
});
