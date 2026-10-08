// Casca da aplicação (JavaScript puro, sem framework). Navegação por URL com History API:
// links reais (copiáveis, abrem em nova aba), voltar/avançar e refresh mantêm a tela (lições B9–B11 do protótipo).
import { el } from './dom.js';
import { stateView } from './components/state.js';
import { documentTitle, resolveRoute } from './routes.js';

const pages = {
  home: () => [
    el('h1', {}, ['PeopleFlow']),
    el('p', {}, ['Sistema de Gestão de Pessoas do Grupo Serbom.']),
    el('p', { class: 'pf-muted' }, ['Fundação técnica do PeopleFlow v2.1. Nenhum módulo funcional está disponível ainda.']),
  ],
  about: () => [
    el('h1', {}, ['Situação do projeto']),
    el('p', {}, ['Baseline vigente: Especificação Funcional v2.1. Planejamento: Backlog da Fase 1 v0.4 (documento derivado).']),
    el('p', {}, ['Padrão técnico da casa: em adoção (aparência e base técnica). Acesso com login ainda não disponível.']),
  ],
  notFound: () => [
    el('h1', {}, ['Página não encontrada']),
    stateView('notFound', 'O endereço acessado não existe.', [el('a', { href: '/', 'data-link': '' }, ['Voltar ao início'])]),
  ],
};

function render() {
  const route = resolveRoute(window.location.pathname);
  const main = document.getElementById('conteudo');
  main.replaceChildren(...pages[route.page]());
  document.title = documentTitle(route);
  for (const link of document.querySelectorAll('.pf-nav a')) {
    if (link.getAttribute('href') === route.path) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  }
}

// Menu lateral (padrão da casa): no celular recolhe e abre pelo botão do Header; em telas largas fica sempre visível.
const menuButton = document.querySelector('.pf-menu-button');
const sidebar = document.getElementById('pf-sidebar');

function setMenuOpen(open) {
  sidebar.dataset.open = String(open);
  menuButton.setAttribute('aria-expanded', String(open));
  menuButton.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
}

menuButton.addEventListener('click', () => setMenuOpen(sidebar.dataset.open !== 'true'));

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && sidebar.dataset.open === 'true') {
    setMenuOpen(false);
    menuButton.focus();
  }
});

function navigate(href) {
  if (href !== window.location.pathname) {
    window.history.pushState({}, '', href);
  }

  setMenuOpen(false);
  render();
  document.getElementById('conteudo').focus();
}

// Intercepta só links internos marcados; o resto segue o comportamento normal do navegador.
document.addEventListener('click', (event) => {
  const link = event.target instanceof Element ? event.target.closest('a[data-link]') : null;
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return;
  }

  event.preventDefault();
  navigate(link.getAttribute('href'));
});

window.addEventListener('popstate', render);
render();
