// Tabela de rotas (sem DOM, testável no Node). O estado navegável fica na URL (lição B9 do protótipo).
// public: acessível sem login. Toda outra tela exige sessão (a proteção real dos dados é sempre no servidor).
// permission: "módulo:ação" que mostra o item de menu (F35); sem ela o item some e a API responde 403. Várias separadas
// por "|" = basta uma (ex.: o importador aparece para quem tem "ver" ou "criar").
// Rotas com parâmetro (pattern): o id vem da URL, mas quem decide o acesso é sempre o servidor; o título da aba nunca
// repete o id (lição B9).

export const APP_NAME = 'PeopleFlow';
export const LOGIN_PATH = '/login';

const ID = '([A-Za-z0-9-]{1,64})';

export const ROUTES = Object.freeze([
  { path: '/', title: 'Início', page: 'home' },
  { path: '/sobre', title: 'Situação do projeto', page: 'about' },
  { path: '/colaboradores', title: 'Colaboradores', page: 'collaborators', permission: 'collaborators:view' },
  { path: '/colaboradores/novo', title: 'Novo colaborador', page: 'collaboratorNew', section: '/colaboradores' },
  { pattern: new RegExp(`^/colaboradores/${ID}$`), title: 'Colaborador', page: 'collaboratorDetail', section: '/colaboradores' },
  {
    pattern: new RegExp(`^/colaboradores/${ID}/editar$`),
    title: 'Editar colaborador',
    page: 'collaboratorEdit',
    section: '/colaboradores',
  },
  { path: '/perfis', title: 'Perfis de acesso', page: 'profiles', permission: 'access-profiles:view' },
  { path: '/perfis/novo', title: 'Novo perfil', page: 'profileNew', section: '/perfis' },
  { pattern: new RegExp(`^/perfis/${ID}$`), title: 'Perfil de acesso', page: 'profileDetail', section: '/perfis' },
  {
    path: '/importacoes/colaboradores',
    title: 'Importar colaboradores',
    page: 'importUpload',
    permission: 'imports:view|imports:create',
  },
  {
    pattern: new RegExp(`^/importacoes/${ID}$`),
    title: 'Prévia da importação',
    page: 'importPreview',
    section: '/importacoes/colaboradores',
  },
  { path: '/esocial', title: 'Checagem eSocial', page: 'esocialUpload', permission: 'esocial:view|esocial:create' },
  { pattern: new RegExp(`^/esocial/${ID}$`), title: 'Resultado da checagem eSocial', page: 'esocialResult', section: '/esocial' },
  { path: LOGIN_PATH, title: 'Entrar', page: 'login', public: true },
]);

/** Resolve o caminho; rota desconhecida vira "não encontrado" (sem repetir o caminho no título). */
export function resolveRoute(pathname) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const exact = ROUTES.find((route) => route.path === normalized);
  if (exact) {
    return exact;
  }

  for (const route of ROUTES) {
    const match = route.pattern?.exec(normalized);
    if (match) {
      return { ...route, path: normalized, params: { id: match[1] } };
    }
  }

  return { path: normalized, title: 'Página não encontrada', page: 'notFound' };
}

/** Título da aba: "Tela · PeopleFlow", sem dado sensível. */
export function documentTitle(route) {
  return `${route.title} · ${APP_NAME}`;
}
