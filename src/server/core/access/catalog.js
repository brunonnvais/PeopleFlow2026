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

/**
 * Módulos protegidos da entrega 1.0. [DECISÃO TÉCNICA] um módulo por funcionalidade; dado sensível com módulo próprio.
 * actions: as ações que algum caso de uso USA de fato (a matriz da tela de perfis mostra só essas — F35, aprovado em
 * 09/10/2026). Uma ação nova entra aqui junto com o caso de uso que passar a usá-la.
 */
export const MODULES = Object.freeze({
  'access-profiles': Object.freeze({
    label: 'Perfis de acesso',
    feature: 'F35',
    actions: Object.freeze(['view', 'create', 'edit', 'export']),
  }),
  collaborators: Object.freeze({
    label: 'Cadastro de colaboradores',
    feature: 'F39',
    actions: Object.freeze(['view', 'create', 'edit', 'export']),
  }),
  audit: Object.freeze({ label: 'Auditoria', feature: 'F37', actions: Object.freeze(['view']) }),
  // Ver valores sensíveis na leitura da trilha (antes/depois). [ASSUNÇÃO TÉCNICA TEMPORÁRIA]: quem recebe está em aberto (P-48, D25).
  'audit-sensitive': Object.freeze({
    label: 'Valores sensíveis da auditoria',
    feature: 'F37',
    sensitive: true,
    actions: Object.freeze(['view']),
  }),
  parameters: Object.freeze({ label: 'Parametrização', feature: 'F36', actions: Object.freeze(['view', 'edit']) }),
  imports: Object.freeze({ label: 'Importador de planilhas', feature: 'F40', actions: Object.freeze(['view', 'create']) }),
  esocial: Object.freeze({ label: 'Checagem eSocial', feature: 'F41', actions: Object.freeze(['view', 'create']) }),
  // O salário do S-1200 NÃO é permissão concedível: a baseline diz "só ao perfil DP" (F41/D39). Regra própria em
  // core/esocial/s1200-salary-policy.js, pela identidade técnica do perfil oficial (systemKey), nunca pelo texto visível.
});

/** Matriz da tela de perfis: módulo × ações usadas, na ordem do catálogo. */
export const PERMISSION_MATRIX = Object.freeze(
  Object.entries(MODULES).map(([module, entry]) =>
    Object.freeze({ module, label: entry.label, sensitive: entry.sensitive === true, actions: entry.actions }),
  ),
);

/** A combinação está na matriz (módulo conhecido e ação usada por ele)? */
export function isMatrixPermission(module, action) {
  return isKnownModule(module) && MODULES[module].actions.includes(action);
}

export function isKnownAction(action) {
  return typeof action === 'string' && Object.hasOwn(ACTIONS, action);
}

export function isKnownModule(module) {
  return typeof module === 'string' && Object.hasOwn(MODULES, module);
}
