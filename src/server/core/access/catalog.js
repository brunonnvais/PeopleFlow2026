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
  // CPF sem máscara (v2.4, 39: "o CPF é guardado no cadastro, com acesso restrito"). Quem recebe: P-83 (assunção, b2).
  'collaborator-cpf': Object.freeze({
    label: 'CPF do colaborador',
    feature: 'F39',
    sensitive: true,
    sensitiveNote: 'Permissão sensível: mostra o CPF completo. Quem a recebe é provisório (P-83).',
    actions: Object.freeze(['view']),
  }),
  audit: Object.freeze({ label: 'Auditoria', feature: 'F37', actions: Object.freeze(['view']) }),
  // Ver valores sensíveis na leitura da trilha (antes/depois). [ASSUNÇÃO TÉCNICA TEMPORÁRIA]: quem recebe está em aberto (P-48, D25).
  'audit-sensitive': Object.freeze({
    label: 'Valores sensíveis da auditoria',
    feature: 'F37',
    sensitive: true,
    sensitiveNote: 'Permissão sensível: quem pode ver valores sensíveis ainda não foi definido (P-48).',
    actions: Object.freeze(['view']),
  }),
  parameters: Object.freeze({ label: 'Parametrização', feature: 'F36', actions: Object.freeze(['view', 'edit']) }),
  imports: Object.freeze({ label: 'Importador de planilhas', feature: 'F40', actions: Object.freeze(['view', 'create']) }),
  esocial: Object.freeze({ label: 'Checagem eSocial', feature: 'F41', actions: Object.freeze(['view', 'create']) }),
  // Valor do S-1200: nesta fase NINGUÉM vê (descartado após a leitura, P-72). Quando P-28/P-48 forem decididas, o acesso
  // virá de uma permissão desta matriz — nunca do código do perfil.
});

/** Matriz da tela de perfis: módulo × ações usadas, na ordem do catálogo. */
export const PERMISSION_MATRIX = Object.freeze(
  Object.entries(MODULES).map(([module, entry]) =>
    Object.freeze({
      module,
      label: entry.label,
      sensitive: entry.sensitive === true,
      sensitiveNote: entry.sensitiveNote ?? null, // aviso mostrado na tela de perfis ao marcar (só texto; não cria regra)
      actions: entry.actions,
    }),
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
