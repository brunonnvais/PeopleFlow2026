// Aviso da D10 nas telas que gravam (F39, F35): conforme o servidor (/api/usuarios/me); NUNCA diz que a alteração foi
// aprovada ou conferida. writesBlocked: fora de dev/teste o servidor recusa e a tela desabilita o salvar.
import { el } from '../dom.js';

/**
 * Aviso da D10 conforme o servidor (/api/usuarios/me). NUNCA diz que a alteração foi aprovada ou conferida.
 * @param {{ modo: string }|undefined} d10
 * @param {string} [detail] quem aprova nesta tela (ex.: a regra do cadastro de colaboradores)
 */
export function d10Notice(d10, detail) {
  const text =
    d10?.modo === 'fila-de-aprovacao'
      ? `A alteração vai para aprovação e só vale depois de aprovada; quem gerou não aprova. Acompanhe em "Aprovações".${detail ? ` ${detail}` : ''}`
      : d10?.modo === 'aplica-direto-desenvolvimento'
        ? 'Ambiente de desenvolvimento: a alteração é gravada direto. A dupla checagem e aprovação (D10) ainda não está implementada — o fluxo está em definição (P-23). Toda alteração fica registrada na auditoria.'
        : 'Esta alteração exige dupla checagem e aprovação antes de ser aplicada (D10). O fluxo de aprovação ainda não está disponível (P-23): nada será gravado.';
  return el('div', { class: 'pf-d10', role: 'note', 'data-mode': d10?.modo ?? 'recusa' }, [
    el('strong', {}, ['Dupla checagem (D10): ']),
    text,
  ]);
}

/** Com a fila (b1) a gravação vira pedido; só o modo "recusa" (sem fila) bloqueia o salvar. */
export const writesBlocked = (user) => !['fila-de-aprovacao', 'aplica-direto-desenvolvimento'].includes(user?.d10?.modo);
