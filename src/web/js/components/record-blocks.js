// Ficha em blocos (pedido do Tadeu, 26/11; estrutura da referência VERT_REF-153 com a identidade do PeopleFlow): um cartão
// por assunto, título e texto de ajuda curto, campos numa grade de 12 colunas, caixa contornada com o rótulo sobre a borda.
// Abaixo de 960 px a grade cai para 2 colunas e abaixo de 600 px para 1 (CSS). Sem regra de negócio: só apresentação.
import { el } from '../dom.js';

/** Largura do campo na grade de 12 colunas: curto 3, médio 4, metade 6, longo 8, linha inteira 12. */
export const SPAN = Object.freeze({ short: 3, medium: 4, half: 6, long: 8, full: 12 });

/** Chip (situação, regime): tom neutro, positivo, alerta ou perigo. */
export const chip = (text, tone = 'neutral') => el('span', { class: `pf-chip pf-chip--${tone}` }, [text]);

/**
 * Campo só leitura: rótulo (dt) sobre a borda e valor (dd). Vazio vira "—".
 * @param {string} label @param {string|Node|(string|Node)[]} value @param {number} [span]
 */
export function readField(label, value, span = SPAN.half, { note = null } = {}) {
  const content = Array.isArray(value) ? value : [value];
  const empty = content.every((part) => part === null || part === undefined || part === '');
  return el('div', { class: `pf-campo pf-col-${span}` }, [
    el('dt', { class: 'pf-campo-rotulo' }, [label]),
    el('dd', { class: 'pf-campo-valor' }, empty ? ['—'] : content.filter((part) => part !== null && part !== undefined)),
    ...(note ? [el('dd', { class: 'pf-campo-nota' }, [note])] : []),
  ]);
}

/**
 * Bloco (cartão) de um assunto.
 * @param {{ id: string, title: string, help?: string|null, fields?: Node[], extra?: Node[] }} options
 */
export function recordBlock({ id, title, help = null, fields = [], extra = [] }) {
  const titleId = `pf-bloco-${id}`;
  return el('section', { class: 'pf-bloco', 'aria-labelledby': titleId }, [
    el('h2', { id: titleId, class: 'pf-bloco-titulo' }, [title]),
    ...(fields.length > 0 ? [el('dl', { class: 'pf-grade' }, fields)] : []),
    ...extra,
    ...(help ? [el('p', { class: 'pf-bloco-ajuda' }, [help])] : []),
  ]);
}
