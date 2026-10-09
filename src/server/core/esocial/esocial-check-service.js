// F41 — Casos de uso da checagem eSocial: importar os arquivos baixados do portal (DP), comparar com o cadastro e consultar eventos.
// O núcleo NÃO conhece XML: recebe um leitor (porta) que entrega o evento normalizado, e valida esse evento (esocial-event-model.js).
// Sigilo: valores do S-1200 e divergências salariais só para o perfil oficial DP (s1200-salary-policy.js). CPF nunca é devolvido.
import { compareRegistryWithEsocial } from './esocial-comparison.js';
import { normalizeEsocialEvent } from './esocial-event-model.js';
import { createS1200SalaryPolicy } from './s1200-salary-policy.js';
import { applyChange } from '../shared/apply-change.js';
import { ValidationError, requirePolicy } from '../shared/errors.js';

const MODULE = 'esocial';

/** Campos devolvidos a quem NÃO pode ver salário, por tipo (lista de permitidos: campo novo nunca vaza por omissão). CPF nunca. */
const PUBLIC_FIELDS = Object.freeze({
  'S-2200': ['type', 'eventId', 'employer', 'signatureVerified', 'registration', 'admissionDate', 'jobTitle', 'cbo'],
  'S-2299': ['type', 'eventId', 'employer', 'signatureVerified', 'registration', 'terminationDate', 'reasonCode'],
  'S-1200': ['type', 'eventId', 'employer', 'signatureVerified', 'period'],
});

const pick = (event, fields) =>
  Object.fromEntries(fields.filter((field) => Object.hasOwn(event, field)).map((field) => [field, event[field]]));

function eventForViewer(event, canSeeSalary) {
  if (canSeeSalary) {
    const rest = { ...event };
    delete rest.cpf;
    return rest;
  }

  const visible = pick(event, PUBLIC_FIELDS[event.type] ?? ['type', 'eventId']);
  return event.type === 'S-1200' ? { ...visible, itemCount: event.items.length, amountsHidden: true } : visible;
}

/** Ambientes em que um leitor NÃO aprovado para dados reais (ex.: o protótipo sintético) pode ser usado. */
const UNAPPROVED_READER_ENVIRONMENTS = Object.freeze(['development', 'test']);

/**
 * @param {{ eventStore: object, collaborators: object, authorizer: object, gate: object, audit: object, transaction?: Function,
 *           eventReader: { read(content: string): object }, matchKey: object, salaryPolicy?: object,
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
  salaryPolicy,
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
  const s1200Salary = createS1200SalaryPolicy({ authorizer });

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
          event = normalizeEsocialEvent(eventReader.read(content));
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
      const result = compareRegistryWithEsocial({ collaborators: registry, events: await eventStore.list(), matchKey, salaryPolicy });
      if (await s1200Salary.canSeeSalary(identity)) {
        return result;
      }

      return { ...result, divergences: result.divergences.filter((divergence) => divergence.type !== 'salary-mismatch') };
    },

    async listEvents(identity) {
      await authorizer.ensure(identity, MODULE, 'view');
      const canSeeSalary = await s1200Salary.canSeeSalary(identity);
      return (await eventStore.list()).map((event) => eventForViewer(event, canSeeSalary));
    },
  });
}
