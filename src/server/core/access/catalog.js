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
  // Ver valores sensíveis na leitura da trilha (antes/depois). [ASSUNÇÃO TÉCNICA TEMPORÁRIA]: quem recebe está em aberto (P-48, D25).
  'audit-sensitive': Object.freeze({ label: 'Valores sensíveis da auditoria', feature: 'F37', sensitive: true }),
  // O salário do S-1200 NÃO é permissão concedível: a baseline diz "só ao perfil DP" (F41/D39). Regra própria em
  // core/esocial/s1200-salary-policy.js, pela identidade técnica do perfil oficial (systemKey), nunca pelo texto visível.
});

export function isKnownAction(action) {
  return typeof action === 'string' && Object.hasOwn(ACTIONS, action);
}

export function isKnownModule(module) {
  return typeof module === 'string' && Object.hasOwn(MODULES, module);
}
