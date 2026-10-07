// F41 / D39 [DEF]: "Dados salariais do S-1200 visíveis só ao perfil DP".
// Regra ESPECÍFICA desta baseline, reconhecida pela identidade técnica estável do perfil oficial DP (systemKey do seed),
// nunca pelo texto visível do perfil. Não é concedível: perfil personalizado não obtém o salário por permissão.
// NÃO é a política ampla de sigilo salarial da D25 (nível de sigilo por perfil, P-41), que continua em aberto.
import { SYSTEM_PROFILE_KEYS } from '../access/seed.js';

/** @param {{ authorizer: { hasActiveSystemProfile(identity: object, systemKey: string): Promise<boolean> } }} deps */
export function createS1200SalaryPolicy({ authorizer }) {
  return Object.freeze({
    /** true somente se o usuário ativo tem o perfil oficial DP ativo. */
    canSeeSalary: (identity) => authorizer.hasActiveSystemProfile(identity, SYSTEM_PROFILE_KEYS.dp),
  });
}
