// F35 — Administração de perfis e permissões (dados, sem código novo). Toda escrita: autorização + portão D10 + auditoria.
// Gestão de USUÁRIOS (criação, vínculo com a identidade corporativa) fica com a autenticação [PENDENTE — PADRÃO DA CASA].
import { randomUUID } from 'node:crypto';
import { isKnownAction, isKnownModule } from './catalog.js';
import { applyChange } from '../shared/apply-change.js';
import { ConcurrencyError, NotFoundError, PendingDecisionError, ValidationError } from '../shared/errors.js';
import { requireText } from '../shared/values.js';

const MODULE = 'access-profiles';
const PROFILE_CODE = /^[A-Z][A-Z0-9_]{1,29}$/;

/**
 * @param {{ store: object, authorizer: ReturnType<typeof import('./authorizer.js').createAuthorizer>,
 *           gate: object, audit: object, transaction?: Function, newId?: () => string }} deps
 */
export function createAccessAdminService({ store, authorizer, gate, audit, transaction, newId = randomUUID }) {
  // F35-RN-007 só se sustenta sob concorrência com transação serializável (T-04): sem ela, o caso de uso não monta.
  if (typeof transaction !== 'function') {
    throw new PendingDecisionError('transaction-required', 'A administração de perfis exige transação (mecanismo de dados, T-04).', 'T-04');
  }

  const write = (identity, change, persist) =>
    applyChange(
      { gate, audit, transaction },
      { actorUserId: identity.userId, actorLogin: identity.login, module: MODULE, ...change },
      persist,
    );

  /** F35-RN-007: depois da mudança simulada, ainda existe usuário ativo capaz de administrar perfis? */
  async function assertAdministratorRemains({ profileOverride, removedGrant }) {
    const [users, profiles, grants] = await Promise.all([store.listUsers(), store.listProfiles(), store.listGrants()]);
    const isActive = (profile) => (profileOverride && profile.id === profileOverride.id ? profileOverride.active : profile.active) === true;
    const adminProfileIds = new Set(
      grants
        .filter((grant) => grant.module === MODULE && grant.action === 'edit')
        .filter(
          (g) =>
            !(
              removedGrant &&
              g.profileId === removedGrant.profileId &&
              g.module === removedGrant.module &&
              g.action === removedGrant.action
            ),
        )
        .map((grant) => grant.profileId)
        .filter((profileId) => profiles.some((profile) => profile.id === profileId && isActive(profile))),
    );
    const remains = users.some((user) => user.active === true && user.profileIds.some((id) => adminProfileIds.has(id)));
    if (!remains) {
      throw new ValidationError(
        'last-administrator',
        'A alteração deixaria o sistema sem nenhum usuário ativo capaz de administrar perfis.',
      );
    }
  }

  async function requireProfile(profileId) {
    const profile = await store.getProfile(profileId);
    if (!profile) {
      throw new NotFoundError();
    }

    return profile;
  }

  function requireCatalogEntry(module, action) {
    if (!isKnownModule(module) || !isKnownAction(action)) {
      throw new ValidationError('unknown-permission', 'Módulo ou ação inexistente no catálogo.', { field: 'permissão' });
    }
  }

  return Object.freeze({
    async listProfiles(identity) {
      await authorizer.ensure(identity, MODULE, 'view');
      return store.listProfiles();
    },

    /** Novo perfil como dado (F35-RN-001). */
    async createProfile(identity, { code, name }, correlationId) {
      await authorizer.ensure(identity, MODULE, 'create');
      const normalizedCode = requireText(code, 'código').toUpperCase();
      if (!PROFILE_CODE.test(normalizedCode)) {
        throw new ValidationError('invalid-code', 'Código do perfil: letras maiúsculas, números e "_", começando por letra.', {
          field: 'código',
        });
      }

      // Perfil criado pela aplicação nunca recebe systemKey (identidade técnica só dos perfis oficiais do seed).
      const profile = { id: newId(), systemKey: null, code: normalizedCode, name: requireText(name, 'nome'), active: true, version: 1 };
      if ((await store.listProfiles()).some((existing) => existing.code === profile.code)) {
        throw new ValidationError('duplicate-code', 'Já existe um perfil com este código.', { field: 'código' });
      }

      return write(identity, { operation: 'create', entityType: 'profile', entityId: profile.id, correlationId }, async () => {
        await store.insertProfile(profile);
        return { before: null, after: profile, result: profile };
      });
    },

    async setProfileActive(identity, profileId, active, expectedVersion, correlationId) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const before = await requireProfile(profileId);
      if (before.version !== expectedVersion) {
        throw new ConcurrencyError();
      }

      if (active !== true) {
        await assertAdministratorRemains({ profileOverride: { id: profileId, active: false } });
      }

      const after = { ...before, active: active === true, version: before.version + 1 };
      return write(identity, { operation: 'update', entityType: 'profile', entityId: profileId, correlationId }, async () => {
        // Refeita dentro da transação: duas inativações simultâneas não podem remover juntos os últimos administradores.
        if (active !== true) {
          await assertAdministratorRemains({ profileOverride: { id: profileId, active: false } });
        }

        await store.updateProfile(after, expectedVersion);
        return { before, after, result: after };
      });
    },

    async grant(identity, profileId, module, action, correlationId) {
      await authorizer.ensure(identity, MODULE, 'edit');
      requireCatalogEntry(module, action);
      await requireProfile(profileId);
      const grant = { profileId, module, action };
      return write(identity, { operation: 'grant', entityType: 'profile', entityId: profileId, correlationId }, async () => {
        await store.addGrant(grant);
        return { before: null, after: grant, result: grant };
      });
    },

    async revoke(identity, profileId, module, action, correlationId) {
      await authorizer.ensure(identity, MODULE, 'edit');
      requireCatalogEntry(module, action);
      await requireProfile(profileId);
      const grant = { profileId, module, action };
      await assertAdministratorRemains({ removedGrant: grant });
      return write(identity, { operation: 'revoke', entityType: 'profile', entityId: profileId, correlationId }, async () => {
        await assertAdministratorRemains({ removedGrant: grant }); // refeita dentro da transação (concorrência)
        await store.removeGrant(grant);
        return { before: grant, after: null, result: grant };
      });
    },
  });
}
