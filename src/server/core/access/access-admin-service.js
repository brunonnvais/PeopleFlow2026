// F35 — Administração de perfis e permissões (dados, sem código novo). Toda escrita: autorização + portão D10 + auditoria.
// Gestão de USUÁRIOS (criar login, senha, vínculo com o colaborador) é a fase B do F35 (perguntas da pauta, itens 15-16).
import { randomUUID } from 'node:crypto';
import { ACTIONS, MODULES, PERMISSION_MATRIX, isKnownAction, isKnownModule, isMatrixPermission, segregationViolation } from './catalog.js';
import { SYSTEM_PROFILE_KEYS } from './seed.js';
import { applyChange } from '../shared/apply-change.js';
import { ConcurrencyError, NotFoundError, PendingDecisionError, ValidationError } from '../shared/errors.js';
import { normalizeText } from '../shared/values.js';

const MODULE = 'access-profiles';
const PROFILE_CODE = /^[A-Z][A-Z0-9_]{1,29}$/;
/** "Administrar perfis" = ver E editar perfis (sem "ver" a pessoa não chega à tela). */
const ADMIN_ACTIONS = Object.freeze(['view', 'edit']);
const permissionLabel = ({ module, action }) => `${MODULES[module].label} — ${ACTIONS[action].toLocaleLowerCase('pt-BR')}`;
/** "Salário — ver" e "Grupos de usuários — editar" não podem ficar no mesmo grupo… */
export const segregationMessage = (rule) =>
  `"${permissionLabel(rule)}" e "${permissionLabel(rule.conflict)}" não podem ficar no mesmo grupo: quem administra os grupos não vê salário (P-87).`;

export const LAST_ADMIN_MESSAGE = 'Pelo menos um grupo ativo precisa administrar os grupos.';

const grantKey = (grant) => `${grant.module}|${grant.action}`;
const foldName = (name) => String(name).normalize('NFC').toUpperCase();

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

  /**
   * F35-RN-007 [DECISÃO TÉCNICA DE SEGURANÇA]: depois da mudança simulada, ainda existe usuário ativo num perfil ativo que
   * ADMINISTRA perfis (ver + editar)? Vale para inativar perfil, retirar a permissão e o próprio administrador tirar de si.
   * @param {{ profileOverride?: { id: string, active: boolean }, removedGrants?: object[] }} change
   */
  async function assertAdministratorRemains({ profileOverride, removedGrants = [] }) {
    const [users, profiles, grants] = await Promise.all([store.listUsers(), store.listProfiles(), store.listGrants()]);
    const removed = new Set(removedGrants.map((grant) => `${grant.profileId}|${grantKey(grant)}`));
    const isActive = (profile) => (profileOverride && profile.id === profileOverride.id ? profileOverride.active : profile.active) === true;
    const kept = grants.filter((grant) => !removed.has(`${grant.profileId}|${grantKey(grant)}`));
    const administers = (profile) =>
      ADMIN_ACTIONS.every((action) => kept.some((g) => g.profileId === profile.id && g.module === MODULE && g.action === action));
    const adminProfileIds = new Set(
      profiles
        .filter(isActive)
        .filter(administers)
        .map((profile) => profile.id),
    );
    const remains = users.some((user) => user.active === true && user.profileIds.some((id) => adminProfileIds.has(id)));
    if (!remains) {
      throw new ValidationError('last-administrator', LAST_ADMIN_MESSAGE);
    }
  }

  async function requireProfile(profileId) {
    const profile = typeof profileId === 'string' ? await store.getProfile(profileId) : null;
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

  /** Permissões do perfil que estão na matriz (as demais, se existirem, não são mexidas pela tela). */
  async function matrixGrantsOf(profileId) {
    return (await store.findGrants([profileId])).filter((grant) => isMatrixPermission(grant.module, grant.action));
  }

  return Object.freeze({
    async listProfiles(identity) {
      await authorizer.ensure(identity, MODULE, 'view');
      return store.listProfiles();
    },

    /** Perfil com a matriz (módulos, ações possíveis e marcadas) para a tela. */
    async getProfile(identity, profileId) {
      await authorizer.ensure(identity, MODULE, 'view');
      const profile = await requireProfile(profileId);
      const granted = new Set((await matrixGrantsOf(profileId)).map(grantKey));
      const matrix = PERMISSION_MATRIX.map((entry) => ({
        module: entry.module,
        label: entry.label,
        sensitive: entry.sensitive,
        sensitiveNote: entry.sensitiveNote,
        actions: entry.actions.map((action) => ({ action, granted: granted.has(`${entry.module}|${action}`) })),
      }));
      return {
        profile,
        matrix,
        official: profile.systemKey !== null && profile.systemKey !== undefined,
        // P-63 [DECISÃO PROVISÓRIA]: o ADMIN oficial não pode ser inativado (pela identidade técnica, nunca pelo texto).
        canDeactivate: profile.systemKey !== SYSTEM_PROFILE_KEYS.admin,
        canEdit: await authorizer.can(identity, MODULE, 'edit'),
      };
    },

    /** Novo perfil como dado (F35-RN-001). Código e nome únicos (nome sem diferenciar maiúsculas). Todos os erros juntos. */
    async createProfile(identity, { code, name }, correlationId) {
      await authorizer.ensure(identity, MODULE, 'create');
      const errors = [];
      const normalizedCode = String(normalizeText(typeof code === 'string' ? code : '')).toUpperCase();
      if (normalizedCode === '') {
        errors.push({ field: 'código', code: 'required', message: 'Informe o código do grupo.' });
      } else if (!PROFILE_CODE.test(normalizedCode)) {
        errors.push({
          field: 'código',
          code: 'invalid-code',
          message: 'O código usa letras maiúsculas, números e "_", começa por letra e tem de 2 a 30 caracteres.',
        });
      }

      const normalizedName = String(normalizeText(typeof name === 'string' ? name : ''));
      if (normalizedName === '') {
        errors.push({ field: 'nome', code: 'required', message: 'Informe o nome do grupo.' });
      } else if (normalizedName.length > 200) {
        errors.push({ field: 'nome', code: 'too-long', message: 'O nome pode ter no máximo 200 caracteres.' });
      }

      if (errors.length === 0) {
        const existing = await store.listProfiles();
        if (existing.some((profile) => profile.code === normalizedCode)) {
          errors.push({ field: 'código', code: 'duplicate-code', message: 'Já existe um grupo com este código.' });
        }

        if (existing.some((profile) => foldName(profile.name) === foldName(normalizedName))) {
          errors.push({ field: 'nome', code: 'duplicate-name', message: 'Já existe um grupo com este nome.' });
        }
      }

      if (errors.length > 0) {
        throw new ValidationError(errors[0].code, errors[0].message, { field: errors[0].field, errors });
      }

      // Perfil criado pela aplicação nunca recebe systemKey (identidade técnica só dos perfis oficiais do seed).
      const profile = { id: newId(), systemKey: null, code: normalizedCode, name: normalizedName, active: true, version: 1 };
      return write(identity, { operation: 'create', entityType: 'profile', entityId: profile.id, correlationId }, async () => {
        await store.insertProfile(profile);
        return { before: null, after: profile, result: profile };
      });
    },

    /** Ativar/inativar. Sem mudança → não grava (como no F39). ADMIN oficial não é inativado (P-63). */
    async setProfileActive(identity, profileId, active, expectedVersion, correlationId) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const before = await requireProfile(profileId);
      if (before.version !== expectedVersion) {
        throw new ConcurrencyError();
      }

      if (before.active === (active === true)) {
        return before;
      }

      if (active !== true && before.systemKey === SYSTEM_PROFILE_KEYS.admin) {
        throw new ValidationError('protected-profile', 'O grupo Administrador oficial não pode ser inativado (decisão provisória P-63).');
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

    /**
     * Grava a matriz de uma vez (F35, revisão de 09/10/2026): `desired` = permissões marcadas na tela. Numa transação só,
     * com controle de versão do perfil (409 se outra pessoa alterou) e UM item de auditoria por permissão concedida ou
     * retirada. Sem diferença → não grava nada. A regra do administrador vale para o conjunto.
     * @param {Array<{ module: string, action: string }>} desired
     * @returns {Promise<{ profile: object, unchanged: boolean, granted: number, revoked: number }>}
     */
    async saveMatrix(identity, profileId, desired, expectedVersion, correlationId) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const before = await requireProfile(profileId);
      if (before.version !== expectedVersion) {
        throw new ConcurrencyError();
      }

      if (!Array.isArray(desired)) {
        throw new ValidationError('invalid-matrix', 'Permissões inválidas.', { field: 'permissoes' });
      }

      const wanted = new Map();
      for (const item of desired) {
        if (!item || !isMatrixPermission(item.module, item.action)) {
          throw new ValidationError('unknown-permission', 'Permissão fora da matriz.', { field: 'permissoes' });
        }

        wanted.set(grantKey(item), { profileId, module: item.module, action: item.action });
      }

      // Segregação (P-87): o mesmo grupo não fica com as duas permissões (ex.: administrar grupos e ver salário).
      const violation = segregationViolation([...wanted.values()].map((grant) => `${grant.module}:${grant.action}`));
      if (violation) {
        throw new ValidationError('segregation', segregationMessage(violation), { field: 'permissoes' });
      }

      const current = new Map((await matrixGrantsOf(profileId)).map((grant) => [grantKey(grant), grant]));
      const toGrant = [...wanted.keys()].filter((key) => !current.has(key)).map((key) => wanted.get(key));
      const toRevoke = [...current.keys()].filter((key) => !wanted.has(key)).map((key) => current.get(key));
      if (toGrant.length === 0 && toRevoke.length === 0) {
        return { profile: before, unchanged: true, granted: 0, revoked: 0 };
      }

      if (toRevoke.length > 0) {
        await assertAdministratorRemains({ removedGrants: toRevoke });
      }

      const after = { ...before, version: before.version + 1 };
      await transaction(async () => {
        if (toRevoke.length > 0) {
          await assertAdministratorRemains({ removedGrants: toRevoke }); // refeita dentro da transação (concorrência)
        }

        // A versão do perfil sobe primeiro: se outra pessoa salvou no meio, 409 e nada é gravado.
        await store.updateProfile(after, expectedVersion);
        for (const grant of toGrant) {
          await write(identity, { operation: 'grant', entityType: 'profile', entityId: profileId, correlationId }, async () => {
            await store.addGrant(grant);
            return { before: null, after: grant };
          });
        }

        for (const grant of toRevoke) {
          await write(identity, { operation: 'revoke', entityType: 'profile', entityId: profileId, correlationId }, async () => {
            await store.removeGrant(grant);
            return { before: grant, after: null };
          });
        }
      });

      return { profile: after, unchanged: false, granted: toGrant.length, revoked: toRevoke.length };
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
      await assertAdministratorRemains({ removedGrants: [grant] });
      return write(identity, { operation: 'revoke', entityType: 'profile', entityId: profileId, correlationId }, async () => {
        await assertAdministratorRemains({ removedGrants: [grant] }); // refeita dentro da transação (concorrência)
        await store.removeGrant(grant);
        return { before: grant, after: null, result: grant };
      });
    },
  });
}

/** Rótulo do módulo para telas e histórico ("Cadastro de colaboradores"); desconhecido → o próprio código. */
export const moduleLabel = (module) => MODULES[module]?.label ?? module;
