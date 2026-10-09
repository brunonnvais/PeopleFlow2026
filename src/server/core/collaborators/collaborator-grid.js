// F38 × F39 — Catálogo da lista de colaboradores (primeira lista do grid, P-50). Só os campos do cadastro mínimo
// (F39 [DEF]: matrícula, admissão, função, vínculo, unidade e situação); nome e CPF não existem no cadastro (P-17).
// Nenhuma coluna sigilosa: o cadastro F39 não tem campo de sigilo (P-41 não trava a M0).
// Filtro e busca por coluna: [PROPOSTA TÉCNICA] do plano (F38 "quando aplicável"), a confirmar com os pilotos.
import { defineGrid } from '../grid/grid.js';
import { COLLABORATOR_STATUS } from './collaborator.js';

const STATUS_LABELS = Object.freeze({ active: 'Ativo', 'on-leave': 'Afastado', terminated: 'Desligado' });

export const COLLABORATOR_GRID = defineGrid({
  id: 'colaboradores',
  columns: [
    { key: 'matricula', label: 'Matrícula', type: 'text', field: 'registration', filter: true, searchable: true, principal: true },
    { key: 'admissao', label: 'Admissão', type: 'date', field: 'admissionDate', filter: true },
    { key: 'funcao', label: 'Função', type: 'text', field: 'jobFunction', filter: true, searchable: true },
    { key: 'vinculo', label: 'Vínculo', type: 'text', field: 'employmentType', filter: true, searchable: true },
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
  defaultSort: { key: 'matricula', direction: 'asc' },
});
