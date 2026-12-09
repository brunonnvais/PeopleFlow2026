// Onda 2 / B7 (08, D41) — Relatório de VA, refeição e VT × presença: por colaborador e mês, os dias contados da linha do
// tempo do ponto. A coluna de cada benefício só aparece quando a regra estiver nos Parâmetros (ainda em definição). Sem regra
// aqui: contagem, permissão e regra são do servidor. Grid padrão (F38), cartões no celular (P2).
import { el } from '../dom.js';
import { createGrid } from '../components/grid.js';
import { requestJson } from '../api.js';

const MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];
const br = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

function monthTitle(month) {
  const name = MONTH_NAMES[Number(month.slice(5, 7)) - 1];
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${month.slice(0, 4)}`;
}

function shiftMonth(month, delta) {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** /beneficios/presenca[?mes=aaaa-mm] */
export function benefitPresencePage({ navigate }) {
  const title = el('h2', { class: 'pf-cal-mes' }, ['']);
  const previous = el('button', { type: 'button', class: 'pf-button pf-button--view' }, ['‹ Mês anterior']);
  const next = el('button', { type: 'button', class: 'pf-button pf-button--view' }, ['Próximo mês ›']);
  const period = el('p', { class: 'pf-field-hint' });
  const note = el('div');
  const go = (month) => navigate(`/beneficios/presenca?mes=${month}`);
  const query = new URLSearchParams(window.location.search);
  query.set('tamanho', '5');
  requestJson('GET', `/api/beneficios/presenca?${query}`).then(({ status, body }) => {
    if (status !== 200) return;
    title.textContent = monthTitle(body.mes);
    period.textContent = `Período: ${br(body.de)} a ${br(body.ate)}. Os dias vêm do ponto importado, das ausências aprovadas, dos feriados e dos dias emendados.`;
    previous.addEventListener('click', () => go(shiftMonth(body.mes, -1)));
    next.addEventListener('click', () => go(shiftMonth(body.mes, 1)));
    note.replaceChildren(
      ...(body.regras?.nota
        ? [el('p', { class: 'pf-field-hint pf-ponto-regras' }, [`${body.regras.nota} As regras ficam em Configurações › Parâmetros.`])]
        : []),
    );
  });
  return [
    el('h1', {}, ['VA, refeição e VT × presença']),
    el('p', { class: 'pf-field-hint' }, ['Algumas regras de benefícios ainda estão em definição com o RH e o DP.']),
    el('div', { class: 'pf-cal-navegacao' }, [previous, title, next]),
    period,
    note,
    createGrid({
      endpoint: '/api/beneficios/presenca',
      exportEndpoint: '/api/beneficios/presenca.csv',
      label: 'relatório de benefícios × presença',
      singular: 'colaborador',
      emptyText: 'Nenhum colaborador no mês.',
    }),
  ];
}
