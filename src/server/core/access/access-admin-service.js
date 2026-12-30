// F35 — Administração de perfis e permissões (dados, sem código novo). Toda escrita: autorização + portão D10 + auditoria.
// Gestão de USUÁRIOS (criar login, senha, vínculo com o colaborador) é a fase B do F35 (perguntas da pauta, itens 15-16).
import { randomUUID } from 'node:crypto';
import {
  ACTIONS,
  MODULES,
  PERMISSION_MATRIX,
  SELF_GRANT_FORBIDDEN,
  isKnownAction,
  isKnownModule,
  isMatrixPermission,
  segregationViolation,
} from './catalog.js';
import { PROFILE_KINDS, SYSTEM_PROFILE_KEYS, profileKind } from './seed.js';
import { forbiddenGrantReason } from './forbidden-grants.js';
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
/** Q-T4 (substitui a P-87): quem administra grupos não dá "Salário × ver" a si mesmo. */
export const SELF_SALARY_GRANT_MESSAGE =
  'Você não pode dar a permissão de ver salário a um grupo do qual faz parte (Q-T4): peça a outra pessoa que administra os grupos.';

const grantKey = (grant) => `${grant.module}|${grant.action}`;
/** b1 (S5, P-93): mexer em "Salário × ver" de um grupo é acesso sensível; o resto das mudanças de grupos vai ao RH (P-94). */
/** T-16: o alcance de equipe também é acesso sensível. */
const isSalaryGrant = (grant) => SELF_GRANT_FORBIDDEN.has(grantKey(grant));
const ACCESS_ROUTING = Object.freeze({ steps: [Object.freeze({ kind: 'access' })] });
const HR_ROUTING = Object.freeze({ steps: [Object.freeze({ kind: 'hr' })] });
const foldName = (name) => String(name).normalize('NFC').toUpperCase();

/**
 * @param {{ store: object, authorizer: ReturnType<typeof import('./authorizer.js').createAuthorizer>,
 *           gate: object, audit: object, transaction?: Function, newId?: () => string,
 *           users?: { loginOf(userId: string): Promise<string|null> } }} deps
 *   users: login de cada usuário (pessoas do grupo, b1); sem ele, a tela mostra só a quantidade.
 */
export function createAccessAdminService({ store, authorizer, gate, audit, transaction, newId = randomUUID, users = null }) {
  const loginOf = async (userId) => (users ? users.loginOf(userId) : null);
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
  async function assertAdministratorRemains({ profileOverride, removedGrants = [], userOverride }) {
    const [storedUsers, profiles, grants] = await Promise.all([store.listUsers(), store.listProfiles(), store.listGrants()]);
    const allUsers = storedUsers.map((user) => (userOverride && user.id === userOverride.id ? { ...user, ...userOverride } : user));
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
    const remains = allUsers.some((user) => user.active === true && user.profileIds.some((id) => adminProfileIds.has(id)));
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

  /** Proposta de uma permissão avulsa (concedida ou retirada). Salário → acesso sensível (S5, P-93); o resto → RH. */
  function singleGrantProposal(profile, grant, granting) {
    const key = grantKey(grant);
    return {
      label: `Permissões do grupo ${profile.code}`,
      lockKey: `profile:${profile.id}`,
      before: { permissions: granting ? [] : [key] },
      after: { permissions: granting ? [key] : [] },
      routing: isSalaryGrant(grant) ? ACCESS_ROUTING : HR_ROUTING,
      replay: { action: granting ? 'grant' : 'revoke', args: { profileId: profile.id, module: grant.module, action: grant.action } },
    };
  }

  /**
   * b1 (S5, S9): trocar pessoas de um grupo com "Salário × ver" ou do grupo GESTOR DE ÁREA (a baseline o nomeia na regra
   * S9: identidade técnica, nunca o texto) é acesso sensível. O resto → RH (P-94).
   */
  async function membershipRouting(profile) {
    const grants = await store.findGrants([profile.id]);
    const sensitive = profile.systemKey === SYSTEM_PROFILE_KEYS.gestorArea || grants.some(isSalaryGrant);
    return sensitive ? ACCESS_ROUTING : HR_ROUTING;
  }

  /** Q-T4: quem gera o pedido não dá "Salário × ver" (total ou equipe) a um grupo do qual faz parte. */
  async function assertNotSelfSalaryGrant(identity, profileId, newGrants) {
    if (!newGrants.some(isSalaryGrant)) return;
    const actor = await store.getUser(identity.userId);
    if (actor?.profileIds?.includes(profileId)) {
      throw new ValidationError('self-salary-grant', SELF_SALARY_GRANT_MESSAGE, { field: 'permissoes' });
    }
  }

  /**
   * NSI-360 (Tadeu, 28/12/2026; LGPD): permissão que o grupo oficial nunca pode receber (ex.: ver salário no Gestor de área).
   * A regra fica em forbidden-grants.js (pela systemKey); o banco repete por trigger. Vale também ao aprovar um pedido da fila
   * (o executor reaplica por aqui).
   */
  function assertGrantAllowed(profile, newGrants) {
    for (const grant of newGrants) {
      const reason = forbiddenGrantReason(profile, grant);
      if (reason) throw new ValidationError('forbidden-grant', reason, { field: 'permissoes' });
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
        actions: entry.actions.map((action) => {
          const forbiddenReason = forbiddenGrantReason(profile, { module: entry.module, action });
          return { action, granted: granted.has(`${entry.module}|${action}`), ...(forbiddenReason ? { forbiddenReason } : {}) };
        }),
      }));
      return {
        profile,
        matrix,
        official: profile.systemKey !== null && profile.systemKey !== undefined,
        kindLabel: PROFILE_KINDS[profileKind(profile.systemKey)],
        // P-63 [DECISÃO PROVISÓRIA]: o ADMIN oficial não pode ser inativado (pela identidade técnica, nunca pelo texto).
        canDeactivate: profile.systemKey !== SYSTEM_PROFILE_KEYS.admin,
        canEdit: await authorizer.can(identity, MODULE, 'edit'),
      };
    },

    /** Novo perfil como dado (F35-RN-001). Código e nome únicos (nome sem diferenciar maiúsculas). Todos os erros juntos. */
    async createProfile(identity, { code, name }, correlationId, { approval } = {}) {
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
      const proposal = {
        label: `Novo grupo ${normalizedCode} (${normalizedName})`,
        lockKey: `profile-code:${normalizedCode}`,
        before: null,
        after: { code: profile.code, name: profile.name, active: true },
        routing: HR_ROUTING,
        replay: { action: 'createProfile', args: { code, name } },
      };
      return write(
        identity,
        { operation: 'create', entityType: 'profile', entityId: profile.id, correlationId, proposal, approval },
        async () => {
          await store.insertProfile(profile);
          return { before: null, after: profile, result: profile };
        },
      );
    },

    /** Ativar/inativar. Sem mudança → não grava (como no F39). ADMIN oficial não é inativado (P-63). */
    async setProfileActive(identity, profileId, active, expectedVersion, correlationId, { approval } = {}) {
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

      // 1.1-S1 (revisão): reativar um grupo que tem salário dá salário a quem está nele — acesso sensível e Q-T4.
      const reactivatesSalary = active === true && (await store.findGrants([profileId])).some(isSalaryGrant);
      if (reactivatesSalary) await assertNotSelfSalaryGrant(identity, profileId, await store.findGrants([profileId]));

      const after = { ...before, active: active === true, version: before.version + 1 };
      const proposal = {
        label: `${active === true ? 'Ativar' : 'Inativar'} o grupo ${before.code}`,
        lockKey: `profile:${profileId}`,
        before: { code: before.code, name: before.name, active: before.active },
        after: { code: after.code, name: after.name, active: after.active },
        routing: reactivatesSalary ? ACCESS_ROUTING : HR_ROUTING,
        replay: { action: 'setProfileActive', args: { profileId, active: active === true, expectedVersion } },
      };
      return write(
        identity,
        { operation: 'update', entityType: 'profile', entityId: profileId, correlationId, proposal, approval },
        async () => {
          // Refeita dentro da transação: duas inativações simultâneas não podem remover juntos os últimos administradores.
          if (active !== true) {
            await assertAdministratorRemains({ profileOverride: { id: profileId, active: false } });
          }

          if (reactivatesSalary) await assertNotSelfSalaryGrant(identity, profileId, await store.findGrants([profileId]));
          await store.updateProfile(after, expectedVersion);
          return { before, after, result: after };
        },
      );
    },

    /**
     * Grava a matriz de uma vez (F35, revisão de 09/10/2026): `desired` = permissões marcadas na tela. Numa transação só,
     * com controle de versão do perfil (409 se outra pessoa alterou) e UM item de auditoria por permissão concedida ou
     * retirada. Sem diferença → não grava nada. A regra do administrador vale para o conjunto.
     * @param {Array<{ module: string, action: string }>} desired
     * @returns {Promise<{ profile: object, unchanged: boolean, granted: number, revoked: number }>}
     */
    async saveMatrix(identity, profileId, desired, expectedVersion, correlationId, { approval } = {}) {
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

      assertGrantAllowed(before, toGrant);
      await assertNotSelfSalaryGrant(identity, profileId, toGrant);

      if (toRevoke.length > 0) {
        await assertAdministratorRemains({ removedGrants: toRevoke });
      }

      // b1: a matriz inteira é UM pedido (um só "de → para"). Aprovado, cada permissão vira um item da trilha, como antes.
      if (!approval) {
        const touchesSalary = toGrant.concat(toRevoke).some(isSalaryGrant);
        await gate.ensureCanApplyNow({
          actorUserId: identity.userId,
          actorLogin: identity.login,
          module: MODULE,
          entityType: 'profile',
          entityId: profileId,
          operation: 'update',
          correlationId,
          proposal: {
            label: `Permissões do grupo ${before.code}`,
            lockKey: `profile:${profileId}`,
            before: { permissions: [...current.keys()].sort() },
            after: { permissions: [...wanted.keys()].sort() },
            routing: touchesSalary ? ACCESS_ROUTING : HR_ROUTING,
            replay: { action: 'saveMatrix', args: { profileId, desired, expectedVersion } },
          },
        });
      }

      const after = { ...before, version: before.version + 1 };
      await transaction(async () => {
        if (toRevoke.length > 0) {
          await assertAdministratorRemains({ removedGrants: toRevoke }); // refeita dentro da transação (concorrência)
        }

        await assertNotSelfSalaryGrant(identity, profileId, toGrant); // refeita na transação (Q-T4; duas aprovações juntas)
        // A versão do perfil sobe primeiro: se outra pessoa salvou no meio, 409 e nada é gravado.
        await store.updateProfile(after, expectedVersion);
        for (const grant of toGrant) {
          await write(identity, { operation: 'grant', entityType: 'profile', entityId: profileId, correlationId, approval }, async () => {
            await store.addGrant(grant);
            return { before: null, after: grant };
          });
        }

        for (const grant of toRevoke) {
          await write(identity, { operation: 'revoke', entityType: 'profile', entityId: profileId, correlationId, approval }, async () => {
            await store.removeGrant(grant);
            return { before: grant, after: null };
          });
        }
      });

      return { profile: after, unchanged: false, granted: toGrant.length, revoked: toRevoke.length };
    },

    /**
     * Pessoas do grupo (b1): usuários com o grupo e os que podem entrar nele. O cadastro de usuários (login, e-mail) é do b5.
     * @returns {Promise<{ members: { userId: string, login: string|null }[], candidates: { userId: string, login: string|null }[] }>}
     */
    async listMembers(identity, profileId) {
      await authorizer.ensure(identity, MODULE, 'view');
      await requireProfile(profileId);
      const all = (await store.listUsers()).filter((user) => user.active === true);
      const withLogin = async (user) => ({ userId: user.id, login: await loginOf(user.id) });
      const members = await Promise.all(all.filter((user) => user.profileIds.includes(profileId)).map(withLogin));
      const candidates = await Promise.all(all.filter((user) => !user.profileIds.includes(profileId)).map(withLogin));
      const byLogin = (a, b) => String(a.login ?? '').localeCompare(String(b.login ?? ''), 'pt-BR');
      return { members: members.sort(byLogin), candidates: candidates.sort(byLogin) };
    },

    /**
     * Incluir (member = true) ou tirar (false) uma pessoa do grupo. Sem mudança → não grava. Tirar não pode deixar o
     * sistema sem administrador (F35-RN-007). A trilha fica no grupo ("Pessoa incluída/retirada").
     */
    async setMember(identity, profileId, userId, member, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const profile = await requireProfile(profileId);
      const user = typeof userId === 'string' ? await store.getUser(userId) : null;
      if (!user || user.active !== true) {
        throw new ValidationError('invalid-user', 'Escolha um usuário ativo.', { field: 'usuario' });
      }

      const has = user.profileIds.includes(profileId);
      if (has === (member === true)) return { unchanged: true };
      // Q-T4: incluir a si mesmo num grupo com "Salário × ver" também é dar a permissão a si mesmo.
      if (member === true && userId === identity.userId && (await store.findGrants([profileId])).some(isSalaryGrant)) {
        throw new ValidationError('self-salary-grant', SELF_SALARY_GRANT_MESSAGE, { field: 'usuario' });
      }

      const profileIds = member === true ? [...user.profileIds, profileId] : user.profileIds.filter((id) => id !== profileId);
      if (member !== true) {
        if (profileIds.length === 0) {
          throw new ValidationError('last-group', 'A pessoa precisa ficar em pelo menos um grupo.', { field: 'usuario' });
        }

        await assertAdministratorRemains({ userOverride: { id: userId, profileIds } });
      }

      const login = await loginOf(userId);
      const person = { userId, login };
      const proposal = {
        label: `${member === true ? 'Incluir' : 'Tirar'} ${login ?? 'pessoa'} ${member === true ? 'no' : 'do'} grupo ${profile.code}`,
        lockKey: `membership:${profileId}:${userId}`,
        before: member === true ? null : person,
        after: member === true ? person : null,
        routing: await membershipRouting(profile),
        replay: { action: 'setMember', args: { profileId, userId, member: member === true } },
      };
      const operation = member === true ? 'add-member' : 'remove-member';
      return write(identity, { operation, entityType: 'profile', entityId: profileId, correlationId, proposal, approval }, async () => {
        if (member !== true) await assertAdministratorRemains({ userOverride: { id: userId, profileIds } }); // concorrência
        if (member === true && userId === identity.userId && (await store.findGrants([profileId])).some(isSalaryGrant)) {
          throw new ValidationError('self-salary-grant', SELF_SALARY_GRANT_MESSAGE, { field: 'usuario' }); // refeita (Q-T4)
        }
        await store.saveUser({ ...user, profileIds });
        return { before: proposal.before, after: proposal.after, result: { profileId, userId, member: member === true } };
      });
    },

    async grant(identity, profileId, module, action, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      requireCatalogEntry(module, action);
      const profile = await requireProfile(profileId);
      const grant = { profileId, module, action };
      assertGrantAllowed(profile, [grant]);
      await assertNotSelfSalaryGrant(identity, profileId, [grant]);
      const proposal = singleGrantProposal(profile, grant, true);
      return write(
        identity,
        { operation: 'grant', entityType: 'profile', entityId: profileId, correlationId, proposal, approval },
        async () => {
          await assertNotSelfSalaryGrant(identity, profileId, [grant]); // refeita na transação (Q-T4)
          await store.addGrant(grant);
          return { before: null, after: grant, result: grant };
        },
      );
    },

    async revoke(identity, profileId, module, action, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      requireCatalogEntry(module, action);
      const profile = await requireProfile(profileId);
      const grant = { profileId, module, action };
      await assertAdministratorRemains({ removedGrants: [grant] });
      const proposal = singleGrantProposal(profile, grant, false);
      return write(
        identity,
        { operation: 'revoke', entityType: 'profile', entityId: profileId, correlationId, proposal, approval },
        async () => {
          await assertAdministratorRemains({ removedGrants: [grant] }); // refeita dentro da transação (concorrência)
          await store.removeGrant(grant);
          return { before: grant, after: null, result: grant };
        },
      );
    },
  });
}

/** Executor da fila (b1): reaplica a mudança aprovada como quem gerou, com as mesmas validações. */
export const accessAdminExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { action, args } = request.replay;
  const options = { approval };
  if (action === 'createProfile') return service.createProfile(identity, args, request.correlationId, options);
  if (action === 'setProfileActive') {
    return service.setProfileActive(identity, args.profileId, args.active, args.expectedVersion, request.correlationId, options);
  }

  if (action === 'saveMatrix')
    return service.saveMatrix(identity, args.profileId, args.desired, args.expectedVersion, request.correlationId, options);
  if (action === 'grant') return service.grant(identity, args.profileId, args.module, args.action, request.correlationId, options);
  if (action === 'revoke') return service.revoke(identity, args.profileId, args.module, args.action, request.correlationId, options);
  if (action === 'setMember') return service.setMember(identity, args.profileId, args.userId, args.member, request.correlationId, options);
  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};

/** Rótulo do módulo para telas e histórico ("Cadastro de colaboradores"); desconhecido → o próprio código. */
export const moduleLabel = (module) => MODULES[module]?.label ?? module;
