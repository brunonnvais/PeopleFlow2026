// 1.1-A7 (A7-6) e NSI-364 — tabela da situação dos e-mails (sem o texto do e-mail): usada no quadro da tela Usuários e na
// tela "E-mails enviados". Vira cartões no celular pelo data-label (convenção F38).
import { el } from '../dom.js';
import { stateView } from './state.js';

const formatDateTime = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

const COLUMNS = Object.freeze([
  ['Quando', (row) => formatDateTime(row.quando)],
  ['Para', (row) => row.para],
  ['Tipo', (row) => row.tipo],
  ['Situação', (row) => (row.naoSaiu && row.situacao !== 'Falhou' ? `${row.situacao} (não saiu)` : row.situacao)],
  ['Tentativas', (row) => String(row.tentativas)],
  ['Motivo da falha', (row) => row.motivo ?? '—'],
]);

/** @param {object[]} itens linhas da API (/api/usuarios/emails ou /api/emails) */
export function emailStatusTable(itens) {
  if (itens.length === 0) return stateView('empty', 'Nenhum e-mail enviado ainda.');
  const table = el('table', { class: 'pf-grid-table' }, [
    el('caption', { class: 'pf-visually-hidden' }, ['Últimos e-mails enviados pelo PeopleFlow.']),
    el('thead', {}, [
      el(
        'tr',
        {},
        COLUMNS.map(([label]) => el('th', { scope: 'col' }, [label])),
      ),
    ]),
    el(
      'tbody',
      {},
      itens.map((row) =>
        el(
          'tr',
          row.naoSaiu ? { class: 'pf-row-warning' } : {},
          COLUMNS.map(([label, value], index) =>
            el('td', { 'data-label': label, class: index === 0 ? 'pf-grid-principal' : '' }, [value(row)]),
          ),
        ),
      ),
    ),
  ]);
  return el('section', { class: 'pf-grid' }, [el('div', { class: 'pf-grid-table-wrap' }, [table])]);
}
