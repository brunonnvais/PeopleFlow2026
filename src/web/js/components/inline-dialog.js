// Regra do padrão visual (pedido do Tadeu, 26/11): nada sobreposto, deslocado ou cortado em zoom de 67% a 150%. As caixas de
// confirmação (Perguntar, Aprovar, Reprovar, Reenviar acesso, Desligar…) abrem NO FLUXO da página, logo abaixo do botão
// que as abriu, dentro do mesmo cartão — não mais centralizadas na janela (o modal mudava de lugar com o zoom e cobria ou
// se afastava do cartão). Continua sendo um <dialog> aberto (não modal): Esc fecha e o foco volta ao botão (quem abre cuida).
const READY = 'pfInlineReady';

/** Abre a caixa no lugar, abaixo do botão; Esc fecha. */
export function openInline(dialog) {
  dialog.classList.add('pf-dialog--inline');
  if (!dialog.dataset[READY]) {
    dialog.dataset[READY] = 'sim';
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        dialog.close();
      }
    });
  }

  if (!dialog.open) dialog.show();
  dialog.scrollIntoView({ block: 'nearest' });
}
