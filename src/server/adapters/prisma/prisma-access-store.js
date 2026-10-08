// Porta de acesso (F35) sobre Prisma/MySQL. Mesmo contrato do repositório em memória (adapters/memory/memory-access-store.js).
import { ConcurrencyError } from '../../core/shared/errors.js';
import { isUniqueViolation } from './prisma-context.js';

const toProfile = ({ id, systemKey, code, name, active, version }) => ({ id, systemKey, code, name, active, version });
const toUser = ({ id, active, profiles }) => ({ id, active, profileIds: profiles.map((link) => link.profileId).sort() });
const toGrant = ({ profileId, module, action }) => ({ profileId, module, action });

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaAccessStore({ db }) {
  return Object.freeze({
    /** Usuários são provisionados pela autenticação (etapa própria); aqui também para seed e testes. */
    async saveUser({ id, active, profileIds }) {
      await db().user.upsert({ where: { id }, create: { id, active }, update: { active } });
      await db().userProfile.deleteMany({ where: { userId: id } });
      if (profileIds.length > 0) {
        await db().userProfile.createMany({ data: profileIds.map((profileId) => ({ userId: id, profileId })) });
      }
    },
    async getUser(id) {
      const user = await db().user.findUnique({ where: { id }, include: { profiles: true } });
      return user ? toUser(user) : null;
    },
    async listUsers() {
      return (await db().user.findMany({ include: { profiles: true }, orderBy: { id: 'asc' } })).map(toUser);
    },

    async insertProfile(profile) {
      try {
        await db().profile.create({ data: toProfile({ ...profile, systemKey: profile.systemKey ?? null }) });
      } catch (error) {
        if (isUniqueViolation(error, 'system_key')) {
          throw new TypeError('Já existe um perfil com esta identidade técnica (systemKey).', { cause: error });
        }

        throw error;
      }
    },
    async getProfile(id) {
      const profile = await db().profile.findUnique({ where: { id } });
      return profile ? toProfile(profile) : null;
    },
    async getProfiles(ids) {
      return (await db().profile.findMany({ where: { id: { in: ids } } })).map(toProfile);
    },
    async listProfiles() {
      return (await db().profile.findMany({ orderBy: { code: 'asc' } })).map(toProfile);
    },
    /** Concorrência otimista; systemKey imutável (também garantido por trigger no banco). */
    async updateProfile(profile, expectedVersion) {
      const current = await db().profile.findUnique({ where: { id: profile.id } });
      if (!current || current.version !== expectedVersion) {
        throw new ConcurrencyError();
      }

      if ((current.systemKey ?? null) !== (profile.systemKey ?? null)) {
        throw new TypeError('A identidade técnica (systemKey) de um perfil não pode ser alterada.');
      }

      const { count } = await db().profile.updateMany({
        where: { id: profile.id, version: expectedVersion },
        data: { code: profile.code, name: profile.name, active: profile.active, version: profile.version },
      });
      if (count === 0) {
        throw new ConcurrencyError();
      }
    },

    async addGrant(grant) {
      await db().grant.upsert({
        where: { profileId_module_action: toGrant(grant) },
        create: toGrant(grant),
        update: {},
      });
    },
    async removeGrant(grant) {
      await db().grant.deleteMany({ where: toGrant(grant) });
    },
    async findGrants(profileIds) {
      return (await db().grant.findMany({ where: { profileId: { in: profileIds } } })).map(toGrant);
    },
    async listGrants() {
      return (await db().grant.findMany()).map(toGrant);
    },
  });
}
