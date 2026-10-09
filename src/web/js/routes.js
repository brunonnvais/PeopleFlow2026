// Tabela de rotas (sem DOM, testável no Node). O estado navegável fica na URL (lição B9 do protótipo).
// public: acessível sem login. Toda outra tela exige sessão (a proteção real dos dados é sempre no servidor).
// permission: "módulo:ação" que mostra o item de menu (F35); sem ela o item some e a API responde 403.

export const APP_NAME = 'PeopleFlow';
export const LOGIN_PATH = '/login';

export const ROUTES = Object.freeze([
  { path: '/', title: 'Início', page: 'home' },
  { path: '/sobre', title: 'Situação do projeto', page: 'about' },
  { path: '/colaboradores', title: 'Colaboradores', page: 'collaborators', permission: 'collaborators:view' },
  { path: LOGIN_PATH, title: 'Entrar', page: 'login', public: true },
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
