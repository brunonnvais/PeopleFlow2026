// F35 — Autorização no servidor (P4). A identidade é só { userId }, resolvida no servidor pelo provedor de identidade
// [PENDENTE — PADRÃO DA CASA]. Usuário, perfis e permissões são SEMPRE lidos do repositório: nada vindo do navegador é confiado.
// Falha segura: qualquer dúvida nega. Sem cache: mudanças valem na próxima verificação.
import { isKnownAction, isKnownModule } from './catalog.js';
import { AccessDeniedError } from '../shared/errors.js';

/**
 * @typedef {{ userId: string }} Identity
 * @typedef {{ getUser(id: string): Promise<{ id: string, active: boolean, profileIds: string[] }|null>,
 *             getProfiles(ids: string[]): Promise<{ id: string, active: boolean }[]>,
 *             findGrants(profileIds: string[]): Promise<{ profileId: string, module: string, action: string }[]> }} AccessReader
 */

/** @param {{ store: AccessReader }} deps */
export function createAuthorizer({ store }) {
  /** @param {Identity} identity */
  async function can(identity, module, action) {
    if (!identity || typeof identity.userId !== 'string' || identity.userId === '') {
      return false;
    }

    if (!isKnownModule(module) || !isKnownAction(action)) {
      return false;
    }

    const user = await store.getUser(identity.userId);
    if (!user || user.active !== true || !Array.isArray(user.profileIds) || user.profileIds.length === 0) {
      return false;
    }

    const activeProfileIds = (await store.getProfiles(user.profileIds)).filter((profile) => profile.active === true).map((p) => p.id);
    if (activeProfileIds.length === 0) {
      return false;
    }

    // União das permissões dos perfis ativos do usuário.
    const grants = await store.findGrants(activeProfileIds);
    return grants.some((grant) => grant.module === module && grant.action === action && activeProfileIds.includes(grant.profileId));
  }

  return Object.freeze({
    can,

    /** Lança AccessDeniedError (mensagem única, sem detalhe) se não autorizado. */
    async ensure(identity, module, action) {
      if (!(await can(identity, module, action))) {
        throw new AccessDeniedError();
      }
    },
  });
}
