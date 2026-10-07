// F41 — Casos de uso da checagem eSocial: importar XML (DP), comparar com o cadastro e consultar eventos.
// Sigilo: valores do S-1200 e divergências salariais só para quem tem a permissão "esocial-remuneration × ver" (seed: DP).
// Nunca pelo nome do perfil (DV-R09). CPF não é devolvido nas consultas.
import { parseEsocialEvent } from './esocial-events.js';
import { compareRegistryWithEsocial } from './esocial-comparison.js';
import { applyChange } from '../shared/apply-change.js';
import { ValidationError, requirePolicy } from '../shared/errors.js';

const MODULE = 'esocial';
const SALARY_MODULE = 'esocial-remuneration';

/** Remove CPF sempre; remove valores salariais sem a permissão. */
function eventForViewer({ cpf: _cpf, ...event }, canSeeSalary) {
  if (canSeeSalary) {
    return event;
  }

  if (event.type === 'S-2200') {
    const rest = { ...event };
    delete rest.fixedSalary;
    return rest;
  }

  if (event.type === 'S-1200') {
    const { items, ...rest } = event;
    return { ...rest, itemCount: items.length, amountsHidden: true };
  }

  return event;
}

/**
 * @param {{ eventStore: object, collaborators: object, authorizer: object, gate: object, audit: object, transaction?: Function,
 *           matchKey: object, salaryPolicy?: object, comparisonScope: (registry: object[]) => object[] }} deps
 */
export function createEsocialCheckService({
  eventStore,
  collaborators,
  authorizer,
  gate,
  audit,
  transaction,
  matchKey,
  salaryPolicy,
  comparisonScope,
}) {
  requirePolicy(matchKey, 'correspondência entre XML e cadastro', 'P-45');
  // P-44: "admitido sem S-2200" vale para todo o cadastro ou só para admissões a partir de uma data? Sem padrão no código.
  requirePolicy(comparisonScope, 'conjunto do cadastro comparado', 'P-44');

  return Object.freeze({
    /** Importa os XML baixados do portal. Reimportar o mesmo evento (mesmo Id) não duplica. O cadastro não é alterado. */
    async importXml(identity, files, correlationId) {
      await authorizer.ensure(identity, MODULE, 'create');
      const imported = [];
      const duplicates = [];
      const errors = [];
      for (const { fileName, content } of files) {
        let event;
        try {
          event = parseEsocialEvent(content);
        } catch (error) {
          if (!(error instanceof ValidationError)) throw error;
          errors.push({ fileName, code: error.code, message: error.message });
          continue;
        }

        if (await eventStore.has(event.eventId)) {
          duplicates.push({ fileName, eventId: event.eventId });
          continue;
        }

        const change = {
          actorUserId: identity.userId,
          module: MODULE,
          operation: 'import',
          entityType: 'esocial-event',
          entityId: event.eventId,
        };
        await applyChange({ gate, audit, transaction }, { ...change, correlationId }, async () => {
          await eventStore.insert(event);
          // Auditoria sem CPF e sem valores salariais.
          return { before: null, after: { type: event.type, eventId: event.eventId, fileName } };
        });
        imported.push({ fileName, type: event.type, eventId: event.eventId });
      }

      return { imported, duplicates, errors, signatureVerified: false };
    },

    /** Divergências entre o cadastro e os eventos importados. */
    async compare(identity) {
      await authorizer.ensure(identity, MODULE, 'view');
      const registry = comparisonScope(await collaborators.list(identity));
      const result = compareRegistryWithEsocial({ collaborators: registry, events: await eventStore.list(), matchKey, salaryPolicy });
      if (await authorizer.can(identity, SALARY_MODULE, 'view')) {
        return result;
      }

      return { ...result, divergences: result.divergences.filter((divergence) => divergence.type !== 'salary-mismatch') };
    },

    async listEvents(identity) {
      await authorizer.ensure(identity, MODULE, 'view');
      const canSeeSalary = await authorizer.can(identity, SALARY_MODULE, 'view');
      return (await eventStore.list()).map((event) => eventForViewer(event, canSeeSalary));
    },
  });
}
