// NSI-360 (decisão do Tadeu, 28/12/2026, definitiva; requisito de LGPD): "GESTOR DE ÁREA NÃO VÊ SALÁRIO. [...] Garanta que a
// permissão de ver salário não possa sequer ser atribuída ao perfil Gestor de área, por tela ou por banco."
//
// Lugar ÚNICO das permissões que um grupo oficial nunca pode receber. O grupo é achado pela identidade técnica estável do seed
// (systemKey), nunca pelo código ou pelo nome visível (perfis são dados). O banco repete a mesma regra por trigger na migração
// 20261230090000_salario_sem_gestor_area (o teste unitário NSI360-TC-005 confere que as duas listas são iguais).
import { SYSTEM_PROFILE_KEYS } from './seed.js';

/** Módulos que mostram salário: total, da equipe e a visão individual do custo de pessoal (verbas e salário de cada pessoa). */
export const SALARY_VISIBILITY_MODULES = Object.freeze(['salary', 'salary-team', 'personnel-cost-individual']);

export const GESTOR_AREA_SALARY_MESSAGE =
  'O grupo Gestor de área não pode receber permissão de ver salário (decisão do Tadeu de 28/12/2026, LGPD). Nada foi gravado.';

/** systemKey → módulos proibidos (todas as ações) e a mensagem mostrada na tela. */
export const FORBIDDEN_GRANTS_BY_SYSTEM_PROFILE = Object.freeze({
  [SYSTEM_PROFILE_KEYS.gestorArea]: Object.freeze({
    modules: SALARY_VISIBILITY_MODULES,
    origin: 'NSI-360 (Tadeu, 28/12/2026; LGPD)',
    message: GESTOR_AREA_SALARY_MESSAGE,
  }),
});

/**
 * Por que esta permissão não pode ser dada a este grupo? Devolve a mensagem, ou null se pode.
 * @param {{ systemKey?: string|null }} profile
 * @param {{ module: string, action?: string }} grant
 */
export function forbiddenGrantReason(profile, grant) {
  const rule = profile?.systemKey ? FORBIDDEN_GRANTS_BY_SYSTEM_PROFILE[profile.systemKey] : undefined;
  return rule && rule.modules.includes(grant.module) ? rule.message : null;
}
