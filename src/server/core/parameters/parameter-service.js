// F36 — Casos de uso da parametrização: consultar, alterar valor/situação (autorização + D10 + auditoria) e ler o valor em vigor.
import { defineCatalog, validateParameterValue } from './parameter-definitions.js';
import { applyChange } from '../shared/apply-change.js';
import { ConcurrencyError, NotFoundError, ValidationError } from '../shared/errors.js';

const MODULE = 'parameters';

/**
 * @param {{ catalog: object[], store: { get(key: string): Promise<object|null>, save(record: object, expectedVersion: number): Promise<void> },
 *           authorizer: object, gate: object, audit: object, transaction?: Function }} deps
 */
export function createParameterService({ catalog, store, authorizer, gate, audit, transaction }) {
  const definitions = defineCatalog(catalog);

  function requireDefinition(key) {
    const definition = definitions.get(key);
    if (!definition) {
      throw new NotFoundError();
    }

    return definition;
  }

  /** Registro atual; sem registro gravado, vale o valor inicial da definição (versão 0, ativo). */
  async function current(definition) {
    return (await store.get(definition.key)) ?? { key: definition.key, value: definition.initialValue, active: true, version: 0 };
  }

  const view = (definition, record) => ({ key: definition.key, label: definition.label, type: definition.type, ...record });

  return Object.freeze({
    async list(identity) {
      await authorizer.ensure(identity, MODULE, 'view');
      return Promise.all([...definitions.values()].map(async (definition) => view(definition, await current(definition))));
    },

    async get(identity, key) {
      await authorizer.ensure(identity, MODULE, 'view');
      const definition = requireDefinition(key);
      return view(definition, await current(definition));
    },

    /** Altera valor e/ou situação. `expectedVersion` é a versão lida (concorrência otimista). */
    async update(identity, key, { value, active }, expectedVersion, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const definition = requireDefinition(key);
      const before = await current(definition);
      if (before.version !== expectedVersion) {
        throw new ConcurrencyError();
      }

      const after = {
        key,
        value: value === undefined ? before.value : validateParameterValue(definition, value),
        active: active === undefined ? before.active : active === true,
        version: before.version + 1,
      };
      const sensitiveFields = definition.sensitive ? ['value'] : [];

      return applyChange(
        { gate, audit, transaction },
        {
          actorUserId: identity.userId,
          actorLogin: identity.login,
          module: MODULE,
          operation: 'update',
          entityType: 'parameter',
          entityId: key,
          correlationId,
          sensitiveFields,
          approval,
          // b1: parametrização é do RH (F36); a aprovação vai para o RH (P-94). Valor sensível não vai para a proposta.
          proposal: {
            label: `Parâmetro ${definition.label}`,
            lockKey: `parameter:${key}`,
            before: { active: before.active, ...(definition.sensitive ? {} : { value: before.value }) },
            after: { active: after.active, ...(definition.sensitive ? {} : { value: after.value }) },
            routing: { steps: [{ kind: 'hr' }] },
            replay: { action: 'update', args: { key, value, active, expectedVersion } },
          },
        },
        async () => {
          await store.save(after, expectedVersion);
          return { before, after, result: after };
        },
      );
    },

    /**
     * Leitura interna (sem permissão) do valor em vigor e da versão, para outro módulo mostrar e pedir a troca (1.1-D: o
     * corte do organograma, visto por todos). Parâmetro inativo não está em vigor: vale o valor inicial do catálogo.
     */
    async effective(key) {
      const definition = requireDefinition(key);
      const record = await current(definition);
      return { value: record.active ? record.value : definition.initialValue, version: record.version };
    },

    /** Leitura interna do valor em vigor por outros módulos. Parâmetro inativo não está em vigor (F36: status ativo/inativo). */
    async requireActiveValue(key) {
      const definition = requireDefinition(key);
      const record = await current(definition);
      if (!record.active) {
        throw new ValidationError('parameter-inactive', `O parâmetro "${definition.label}" está inativo.`, { field: key });
      }

      return record.value;
    },
  });
}

/** Executor da fila (b1): reaplica a alteração aprovada como quem gerou. */
export const parameterExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { key, value, active, expectedVersion } = request.replay.args;
  return service.update(identity, key, { value, active }, expectedVersion, request.correlationId, { approval });
};
