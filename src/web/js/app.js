// Casca da aplicação (JavaScript puro, sem framework). Navegação por URL com History API:
// links reais (copiáveis, abrem em nova aba), voltar/avançar e refresh mantêm a tela (lições B9–B11 do protótipo).
import { el } from './dom.js';
import { stateView } from './components/state.js';
import { documentTitle, resolveRoute } from './routes.js';

const pages = {
  home: () => [
    el('h1', {}, ['PeopleFlow']),
    el('p', {}, ['Sistema de Gestão de Pessoas do Grupo Serbom.']),
    el('p', { class: 'pf-muted' }, ['Fundação técnica da entrega 1.0 (M0-A1). Nenhum módulo funcional está disponível ainda.']),
  ],
  about: () => [
    el('h1', {}, ['Situação do projeto']),
    el('p', {}, ['Baseline vigente: Especificação Funcional v2.1. Planejamento: Backlog da Fase 1 v0.4 (documento derivado).']),
    el('p', {}, ['Padrão técnico do ImobGest: pendente do modelo a ser fornecido. Componentes visuais desta tela são provisórios.']),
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

function navigate(href) {
  if (href !== window.location.pathname) {
    window.history.pushState({}, '', href);
  }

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
