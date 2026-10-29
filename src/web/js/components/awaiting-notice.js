// 1.1-F1 (AA-15) — Avisos "Aguardando" de uma tela: o que falta, de quem e de onde, vindos da lista mantida pelo ADMIN
// (GET /api/aguardando/avisos?tela=<chave>). Sem item "Aguardando" para a tela (ou se a leitura falhar), não aparece nada.
import { el } from '../dom.js';
import { requestJson } from '../api.js';

const formatDate = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

/** Um aviso por item: "Aguardando: <o que falta> — <de onde> (<de quem>). Desde dd/mm/aaaa." */
const noticeOf = (item) =>
  el('div', { class: 'pf-note pf-awaiting', role: 'note' }, [
    el('strong', {}, ['Aguardando: ']),
    `${item.oQueFalta} — ${item.deOnde} (${item.deQuem}).`,
    item.desde ? ` Desde ${formatDate(item.desde)}.` : '',
  ]);

/**
 * @param {string} screen chave do catálogo (ex.: 'colaboradores')
 * @returns {HTMLElement} contêiner que recebe os avisos quando a leitura termina
 */
export function awaitingNotice(screen) {
  const box = el('div', { class: 'pf-awaiting-list', 'data-tela': screen }, []);
  requestJson('GET', `/api/aguardando/avisos?tela=${encodeURIComponent(screen)}`).then(({ status, body }) => {
    if (status !== 200 || !Array.isArray(body?.avisos)) return;
    box.replaceChildren(...body.avisos.map(noticeOf));
  });
  return box;
}

/** A lista inteira para a Situação do projeto (aguardando e resolvidos). */
export function awaitingTable() {
  const box = el('section', { class: 'pf-awaiting-status', 'aria-labelledby': 'pf-aguardando-titulo' }, [
    el('h2', { id: 'pf-aguardando-titulo' }, ['Aguardando']),
    el('p', { class: 'pf-muted' }, ['Carregando…']),
  ]);
  requestJson('GET', '/api/aguardando').then(({ status, body }) => {
    const title = box.firstChild;
    if (status !== 200 || !Array.isArray(body?.itens)) {
      box.replaceChildren(title, el('p', { class: 'pf-muted' }, ['Não foi possível carregar a lista "Aguardando".']));
      return;
    }

    if (body.itens.length === 0) {
      box.replaceChildren(title, el('p', { class: 'pf-muted' }, ['Nada aguardando no momento.']));
      return;
    }

    const rows = body.itens.map((item) =>
      el('tr', {}, [
        el('td', { 'data-rotulo': 'O que falta' }, [item.oQueFalta]),
        el('td', { 'data-rotulo': 'De quem' }, [item.deQuem]),
        el('td', { 'data-rotulo': 'De onde' }, [item.deOnde]),
        el('td', { 'data-rotulo': 'Desde' }, [formatDate(item.desde)]),
        el('td', { 'data-rotulo': 'Situação' }, [item.situacao === 'resolvido' ? 'Resolvido' : 'Aguardando']),
      ]),
    );
    box.replaceChildren(
      title,
      el('table', { class: 'pf-table pf-awaiting-table' }, [
        el('thead', {}, [
          el(
            'tr',
            {},
            ['O que falta', 'De quem', 'De onde', 'Desde', 'Situação'].map((label) => el('th', { scope: 'col' }, [label])),
          ),
        ]),
        el('tbody', {}, rows),
      ]),
    );
  });
  return box;
}
