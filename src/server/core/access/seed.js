// F35 — Dados iniciais (seed). Perfis e permissões são DADOS: podem ser alterados sem mudar código.
// Cada permissão cita a origem. O que não tem texto na baseline não recebe seed (P-21, P-40).

/** Perfis iniciais citados em F35 [DEF]. */
export const INITIAL_PROFILES = Object.freeze([
  { code: 'ADMIN', name: 'Administrador' },
  { code: 'RH', name: 'Recursos Humanos' },
  { code: 'DP', name: 'Departamento Pessoal' },
  { code: 'GESTOR', name: 'Gestor' },
  { code: 'COLABORADOR', name: 'Colaborador' },
]);

const grants = (profile, module, actions, origin) => actions.map((action) => ({ profile, module, action, origin }));

/** Permissões iniciais com origem. */
export const INITIAL_GRANTS = Object.freeze([
  // [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (P-40): alguém precisa administrar os perfis; a baseline não diz quem.
  ...grants('ADMIN', 'access-profiles', ['view', 'create', 'edit'], '[ASSUNÇÃO FUNCIONAL TEMPORÁRIA] P-40'),
  // F36: "Parametrização pelo RH".
  ...grants('RH', 'parameters', ['view', 'edit'], 'F36'),
  // F39 [DEF]: "o DP cadastra, edita e desliga o colaborador". Desligar = editar: [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] P-39.
  ...grants('DP', 'collaborators', ['view', 'create', 'edit'], 'F39; P-39'),
  // F40 [DEF]: "gravação só depois da conferência do DP"; backlog 0.7/0.8 (piloto Meire).
  ...grants('DP', 'imports', ['view', 'create'], 'F40'),
  // F41 [DEF]: o DP carrega os XML e vê as divergências.
  ...grants('DP', 'esocial', ['view', 'create'], 'F41'),
  // F41 [DEF] / D39: "Dados salariais do S-1200 visíveis só ao perfil DP".
  ...grants('DP', 'esocial-remuneration', ['view'], 'F41; D39'),
]);

/**
 * Grava o seed num repositório de acesso vazio.
 * @param {{ insertProfile(profile: object): Promise<void>, addGrant(grant: object): Promise<void> }} store
 * @param {() => string} newId
 */
export async function applyInitialAccessSeed(store, newId) {
  const idsByCode = new Map();
  for (const profile of INITIAL_PROFILES) {
    const id = newId();
    idsByCode.set(profile.code, id);
    await store.insertProfile({ id, code: profile.code, name: profile.name, active: true, version: 1 });
  }

  for (const grant of INITIAL_GRANTS) {
    await store.addGrant({ profileId: idsByCode.get(grant.profile), module: grant.module, action: grant.action });
  }

  return idsByCode;
}
