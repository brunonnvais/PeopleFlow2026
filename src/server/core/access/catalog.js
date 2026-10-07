// F35 — Catálogo de ações e módulos protegidos. Perfis NÃO estão aqui: perfis são dados (seed + cadastro).
// Nova funcionalidade protegida = novo módulo aqui + authorizer.ensure no caso de uso.

/** Ações oficiais da matriz (F35 [DEF]). */
export const ACTIONS = Object.freeze({
  view: 'Ver',
  create: 'Criar',
  edit: 'Editar',
  approve: 'Aprovar',
  delete: 'Excluir',
  export: 'Exportar',
});

/** Módulos protegidos da entrega 1.0. [DECISÃO TÉCNICA] um módulo por funcionalidade; dado sensível com módulo próprio. */
export const MODULES = Object.freeze({
  'access-profiles': Object.freeze({ label: 'Perfis de acesso', feature: 'F35' }),
  parameters: Object.freeze({ label: 'Parametrização', feature: 'F36' }),
  audit: Object.freeze({ label: 'Auditoria', feature: 'F37' }),
  collaborators: Object.freeze({ label: 'Cadastro de colaboradores', feature: 'F39' }),
  imports: Object.freeze({ label: 'Importador de planilhas', feature: 'F40' }),
  esocial: Object.freeze({ label: 'Checagem eSocial', feature: 'F41' }),
  // F41/D39: "Dados salariais do S-1200 visíveis só ao perfil DP" — por PERMISSÃO concedida ao DP (DV-R09), nunca pelo nome.
  'esocial-remuneration': Object.freeze({ label: 'Remuneração do eSocial (S-1200)', feature: 'F41', sensitive: true }),
});

export function isKnownAction(action) {
  return typeof action === 'string' && Object.hasOwn(ACTIONS, action);
}

export function isKnownModule(module) {
  return typeof module === 'string' && Object.hasOwn(MODULES, module);
}
