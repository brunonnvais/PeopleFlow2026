// Logo do PeopleFlow no alto do cartão das telas públicas de senha ("Esqueci a senha" e "Criar uma nova senha"). Pedido do
// Tadeu (26/11): a tela de login nova (ui-login-v2) tem a marca na coluna escura, mas essas telas ficaram sem logo.
// O kit tem uma versão para cada fundo; o CSS mostra só a do tema em uso (pf-logo-escuro / pf-logo-claro).
import { el } from '../dom.js';

const logo = (variant, file) =>
  el('img', {
    class: `pf-login-logo pf-logo-${variant}`,
    src: `/img/${file}`,
    alt: 'PeopleFlow',
    width: '205',
    height: '40',
  });

export const loginBrand = () =>
  el('p', { class: 'pf-login-brand' }, [
    logo('escuro', 'peopleflow-logo-horizontal-compacto-escuro.svg'),
    logo('claro', 'peopleflow-logo-horizontal-compacto-claro.svg'),
  ]);
