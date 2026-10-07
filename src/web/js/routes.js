// Tabela de rotas (sem DOM, testável no Node). O estado navegável fica na URL (lição B9 do protótipo).
// Nenhuma rota de módulo (F35–F41) existe na M0-A1.

export const APP_NAME = 'PeopleFlow';

export const ROUTES = Object.freeze([
  { path: '/', title: 'Início', page: 'home' },
  { path: '/sobre', title: 'Situação do projeto', page: 'about' },
]);

/** Resolve o caminho; rota desconhecida vira "não encontrado" (sem repetir o caminho no título). */
export function resolveRoute(pathname) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return ROUTES.find((route) => route.path === normalized) ?? { path: normalized, title: 'Página não encontrada', page: 'notFound' };
}

/** Título da aba: "Tela · PeopleFlow", sem dado sensível. */
export function documentTitle(route) {
  return `${route.title} · ${APP_NAME}`;
}
