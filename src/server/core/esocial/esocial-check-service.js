// F41 — Casos de uso da checagem eSocial: importar os arquivos baixados do portal (DP), comparar com o cadastro e consultar eventos.
// O núcleo NÃO conhece XML: recebe um leitor (porta) que entrega o evento normalizado, e valida esse evento (esocial-event-model.js).
// Sigilo (P-72): os valores salariais (S-1200 e salário fixo do S-2200) são descartados logo após a leitura: nunca são
// gravados, devolvidos ou registrados, para NINGUÉM — nem o DP. Comparação de salário pendente (P-28). CPF nunca é devolvido.
// (A regra antiga "salário só ao perfil oficial DP", por systemKey, foi removida: perfis são dados.)
import { compareRegistryWithEsocial } from './esocial-comparison.js';
import { normalizeEsocialEvent, withoutSalaryValues } from './esocial-event-model.js';
import { applyChange } from '../shared/apply-change.js';
import { ValidationError, requirePolicy } from '../shared/errors.js';

const MODULE = 'esocial';

/** Campos devolvidos, por tipo (lista de permitidos: campo novo nunca vaza por omissão). CPF e valores nunca. */
const PUBLIC_FIELDS = Object.freeze({
  'S-2200': ['type', 'eventId', 'employer', 'signatureVerified', 'registration', 'admissionDate', 'jobTitle', 'cbo'],
  'S-2299': ['type', 'eventId', 'employer', 'signatureVerified', 'registration', 'terminationDate', 'reasonCode'],
  'S-1200': ['type', 'eventId', 'employer', 'signatureVerified', 'period'],
});

const pick = (event, fields) =>
  Object.fromEntries(fields.filter((field) => Object.hasOwn(event, field)).map((field) => [field, event[field]]));

function eventForViewer(event) {
  const visible = pick(event, PUBLIC_FIELDS[event.type] ?? ['type', 'eventId']);
  return event.type === 'S-1200' ? { ...visible, itemCount: event.items.length, amountsHidden: true } : visible;
}

/** Ambientes em que um leitor NÃO aprovado para dados reais (ex.: o protótipo sintético) pode ser usado. */
const UNAPPROVED_READER_ENVIRONMENTS = Object.freeze(['development', 'test']);

/**
 * @param {{ eventStore: object, collaborators: object, authorizer: object, gate: object, audit: object, transaction?: Function,
 *           eventReader: { read(content: string): object }, matchKey: object,
 *           comparisonScope: (registry: object[]) => object[], environment: string }} deps
 */
export function createEsocialCheckService({
  eventStore,
  collaborators,
  authorizer,
  gate,
  audit,
  transaction,
  eventReader,
  matchKey,
  comparisonScope,
  environment,
}) {
  if (typeof eventReader?.read !== 'function') {
    throw new TypeError('Leitor de eventos do eSocial não informado.');
  }

  // Leitor não aprovado para XML real (protótipo sintético) só em development/test. Ambiente vem da configuração validada.
  if (eventReader.approvedForRealData !== true && !UNAPPROVED_READER_ENVIRONMENTS.includes(environment)) {
    throw new Error('Leitor de eventos do eSocial não aprovado para dados reais: só pode ser usado em development ou test.');
  }

  requirePolicy(matchKey, 'correspondência entre XML e cadastro', 'P-45');
  // P-44: "admitido sem S-2200" vale para todo o cadastro ou só para admissões a partir de uma data? Sem padrão no código.
  requirePolicy(comparisonScope, 'conjunto do cadastro comparado', 'P-44');

  return Object.freeze({
    /** Importa os arquivos baixados do portal. Reimportar o mesmo evento (mesmo Id) não duplica. O cadastro não é alterado. */
    async importEventFiles(identity, files, correlationId) {
      await authorizer.ensure(identity, MODULE, 'create');
      const imported = [];
      const duplicates = [];
      const errors = [];
      for (const { fileName, content } of files) {
        let event;
        try {
          event = withoutSalaryValues(normalizeEsocialEvent(eventReader.read(content)));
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
          actorLogin: identity.login,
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
      // Sem política salarial: a comparação de salário fica pendente (P-28) e nunca gera divergência nesta fase.
      return compareRegistryWithEsocial({ collaborators: registry, events: await eventStore.list(), matchKey });
    },

    async listEvents(identity) {
      await authorizer.ensure(identity, MODULE, 'view');
      return (await eventStore.list()).map((event) => eventForViewer(event));
    },
  });
}
