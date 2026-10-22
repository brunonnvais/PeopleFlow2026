// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] Campanhas e formulários da emenda de feriados (1.1-C4.2) em memória (T-07). Mesmo contrato
// do Prisma: campanha única por feriado + escopo; concorrência otimista pela versão.
import { transactional } from './memory-transaction.js';
import { ConcurrencyError } from '../../core/shared/errors.js';

const scopeKeyOf = (scope) => `${scope.locationCode ?? '*'}|${scope.activityCode ?? '*'}`;

export function createMemoryHolidayBridgeStore() {
  const campaigns = new Map();
  const forms = new Map();
  const copy = (value) => structuredClone(value);

  return Object.freeze({
    ...transactional([campaigns, forms]),
    async insertCampaign(campaign) {
      const clash = [...campaigns.values()].some(
        (other) => other.holidayId === campaign.holidayId && scopeKeyOf(other.scope) === scopeKeyOf(campaign.scope),
      );
      if (clash || campaigns.has(campaign.id)) throw new ConcurrencyError();
      campaigns.set(campaign.id, copy(campaign));
    },
    async getCampaign(id) {
      return campaigns.has(id) ? copy(campaigns.get(id)) : null;
    },
    async listCampaigns() {
      return [...campaigns.values()].map(copy);
    },
    async insertForm(form) {
      if (forms.has(form.id)) throw new ConcurrencyError();
      forms.set(form.id, copy(form));
    },
    async getForm(id) {
      return forms.has(id) ? copy(forms.get(id)) : null;
    },
    /** Formulários (de uma campanha, se informada), na ordem de inclusão. */
    async listForms({ campaignId } = {}) {
      return [...forms.values()].filter((form) => !campaignId || form.campaignId === campaignId).map(copy);
    },
    async updateForm(form, expectedVersion) {
      if (forms.get(form.id)?.version !== expectedVersion) throw new ConcurrencyError();
      forms.set(form.id, copy(form));
    },
  });
}
