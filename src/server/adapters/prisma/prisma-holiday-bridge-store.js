// 1.1-C4.2 — Campanhas e formulários da emenda de feriados sobre Prisma/MySQL. A campanha repetida (feriado + escopo) é
// barrada pelo índice único: a corrida entre duas iguais vira ConcurrencyError (falha segura). Formulário: versão otimista.
import { Prisma } from '@prisma/client';
import { ConcurrencyError } from '../../core/shared/errors.js';

const scopeKeyOf = (scope) => `${scope.locationCode ?? '*'}|${scope.activityCode ?? '*'}`;
const toCampaign = (row) => ({
  ...row.data,
  id: row.id,
  holidayId: row.holidayId,
  openedAt: row.openedAt.toISOString(),
  version: row.version,
});
const toForm = (row) => ({
  ...row.data,
  id: row.id,
  campaignId: row.campaignId,
  ownerUserId: row.ownerUserId,
  status: row.status,
  version: row.version,
});
const formData = ({ id: _id, campaignId, ownerUserId, status, version, ...data }) => ({ campaignId, ownerUserId, status, version, data });
const isUniqueClash = (error) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/** @param {{ db: () => import('@prisma/client').PrismaClient }} context */
export function createPrismaHolidayBridgeStore({ db }) {
  return Object.freeze({
    async insertCampaign(campaign) {
      const { id, holidayId, openedAt, version, ...data } = campaign;
      try {
        await db().holidayBridgeCampaign.create({
          data: { id, holidayId, scopeKey: scopeKeyOf(campaign.scope), openedAt: new Date(openedAt), version, data },
        });
      } catch (error) {
        if (isUniqueClash(error)) throw new ConcurrencyError();
        throw error;
      }
    },

    async getCampaign(id) {
      const row = await db().holidayBridgeCampaign.findUnique({ where: { id } });
      return row ? toCampaign(row) : null;
    },

    async listCampaigns() {
      return (await db().holidayBridgeCampaign.findMany({ orderBy: { openedAt: 'asc' } })).map(toCampaign);
    },

    async insertForm(form) {
      await db().holidayBridgeForm.create({ data: { id: form.id, ...formData(form) } });
    },

    async getForm(id) {
      const row = await db().holidayBridgeForm.findUnique({ where: { id } });
      return row ? toForm(row) : null;
    },

    async listForms({ campaignId } = {}) {
      const rows = await db().holidayBridgeForm.findMany({ where: campaignId ? { campaignId } : {}, orderBy: { id: 'asc' } });
      return rows.map(toForm);
    },

    async updateForm(form, expectedVersion) {
      const { count } = await db().holidayBridgeForm.updateMany({ where: { id: form.id, version: expectedVersion }, data: formData(form) });
      if (count === 0) throw new ConcurrencyError();
    },
  });
}
