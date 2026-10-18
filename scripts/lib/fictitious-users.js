// Usuários FICTÍCIOS de desenvolvimento, um por grupo oficial, e o seed que os grava. Usado pelo `npm run db:seed:dev`
// (banco de Development) e pelo teste de integração dos 5 usuários (banco descartável pf_test_*). Nenhum dado real.
import { applyInitialAccessSeed, INITIAL_GRANTS, INITIAL_PROFILES, RETIRED_PROFILE_KEYS } from '../../src/server/core/access/seed.js';
import { hashPassword } from '../../src/server/core/auth/password.js';

export const FICTITIOUS_USERS = Object.freeze([
  Object.freeze({ login: 'admin.ficticio', profile: 'ADMIN' }),
  Object.freeze({ login: 'rh.ficticio', profile: 'RH' }),
  // 1.1-B (P-125): alteração nos cadastros do RH é aprovada por OUTRA pessoa do RH — sem um segundo RH, nada seria aprovado.
  Object.freeze({ login: 'rh2.ficticio', profile: 'RH' }),
  Object.freeze({ login: 'dp.ficticio', profile: 'DP' }),
  Object.freeze({ login: 'gestor.ficticio', profile: 'GESTOR' }),
  Object.freeze({ login: 'diretoria.ficticio', profile: 'DIRETORIA' }),
  Object.freeze({ login: 'gestor-area.ficticio', profile: 'GESTOR_AREA' }),
]);

/** Usuários fictícios retirados (o grupo deles saiu, P-88): inativados, nunca apagados. */
export const RETIRED_FICTITIOUS_LOGINS = Object.freeze(['colaborador.ficticio']);

/**
 * Cria os perfis oficiais (se o banco ainda não tiver perfis) e os 5 usuários fictícios. Idempotente: rodar de novo só
 * redefine a senha e o perfil de cada um. A senha nunca é registrada nem devolvida.
 * SOMENTE DESENVOLVIMENTO/TESTE: num banco já semeado, acrescenta as permissões iniciais que faltarem (ex.: P-51 e P-56,
 * criadas depois do primeiro seed). Pode devolver uma permissão retirada à mão do perfil oficial — por isso não é usado
 * em produção.
 * @param {{ access: object, credentials: object, password: string, newId: () => string, log?: (line: string) => void }} deps
 */
export async function seedFictitiousUsers({ access, credentials, password, newId, log = () => {} }) {
  const passwordHash = await hashPassword(password); // aplica a política mínima (12+ caracteres)

  if ((await access.listProfiles()).length === 0) {
    await applyInitialAccessSeed(access, newId);
    log(`Grupos oficiais criados (${INITIAL_PROFILES.map((profile) => profile.code).join(', ')}).`);
  }

  // Banco já semeado: cria os grupos oficiais novos (ex.: DIRETORIA e GESTOR DE ÁREA, b6) e inativa os retirados (P-88).
  for (const official of INITIAL_PROFILES) {
    if (!(await access.listProfiles()).some((profile) => profile.systemKey === official.systemKey)) {
      await access.insertProfile({ id: newId(), ...official, active: true, version: 1 });
      log(`Grupo oficial criado: ${official.code} (${official.name}).`);
    }
  }

  for (const retired of (await access.listProfiles()).filter((profile) => RETIRED_PROFILE_KEYS.includes(profile.systemKey))) {
    if (retired.active) {
      await access.updateProfile({ ...retired, active: false, version: retired.version + 1 }, retired.version);
      log(`Grupo retirado inativado (não apagado): ${retired.code}.`);
    }
  }

  const profiles = await access.listProfiles();
  const profileIdByCode = new Map(profiles.map((profile) => [profile.code, profile.id]));
  // Perfil oficial pela identidade técnica (systemKey), nunca pelo código visível.
  const officialId = new Map(
    INITIAL_PROFILES.map(({ code, systemKey }) => [code, profiles.find((profile) => profile.systemKey === systemKey)?.id]),
  );
  const existingGrants = new Set((await access.listGrants()).map((grant) => `${grant.profileId}|${grant.module}|${grant.action}`));
  for (const grant of INITIAL_GRANTS) {
    const profileId = officialId.get(grant.profile);
    if (profileId && !existingGrants.has(`${profileId}|${grant.module}|${grant.action}`)) {
      await access.addGrant({ profileId, module: grant.module, action: grant.action });
      log(`Permissão inicial acrescentada: ${grant.profile} × ${grant.module} × ${grant.action} (${grant.origin})`);
    }
  }

  for (const { login, profile } of FICTITIOUS_USERS) {
    const existing = await credentials.findByLogin(login);
    const userId = existing?.userId ?? newId();
    await access.saveUser({ id: userId, active: true, profileIds: [profileIdByCode.get(profile)] });
    await credentials.setCredentials(userId, login, passwordHash);
    log(`${existing ? 'Atualizado' : 'Criado'}: ${login} (${profile})`);
  }

  for (const login of RETIRED_FICTITIOUS_LOGINS) {
    const existing = await credentials.findByLogin(login);
    const user = existing ? await access.getUser(existing.userId) : null;
    if (user?.active) {
      await access.saveUser({ ...user, active: false });
      log(`Usuário fictício inativado (grupo retirado): ${login}`);
    }
  }
}
