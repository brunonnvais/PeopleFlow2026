// F39 — Casos de uso do cadastro: o DP cadastra, edita e desliga (F39 [DEF]). Toda escrita: F35 + portão D10 + auditoria (F37).
// Identidade técnica opaca (id gerado). A CHAVE FUNCIONAL é política injetada obrigatória (P-24, P-32): o código não escolhe.
import { randomUUID } from 'node:crypto';
import { assertEditTransition, assertInitialStatus, buildCollaboratorData, COLLABORATOR_FIELDS } from './collaborator.js';
import { CPF_PERMISSION } from './collaborator-grid.js';
import { applyChange } from '../shared/apply-change.js';
import { ConcurrencyError, NotFoundError, ValidationError, requirePolicy } from '../shared/errors.js';

const MODULE = 'collaborators';

const snapshot = ({ id: _id, version: _version, ...data }) => data;

/**
 * b1 (A2 [DEF]; P-90): o que é da GESTÃO — o gestor do centro de custo aprova. Cargo = "função" até o cadastro de cargos
 * (02). Desligar também é de gestão. O resto (dados cadastrais e pessoais) → RH.
 */
export const MANAGEMENT_FIELDS = Object.freeze(['jobFunction', 'costCenter']);

/** Etapas da aprovação de uma alteração (P-91: cadastro novo e alteração mista → gestor do centro de custo de destino e RH). */
export function collaboratorRouting(operation, before, after) {
  if (operation === 'terminate') return { steps: [{ kind: 'manager', costCenter: before.costCenter }] };
  if (operation === 'create') return { steps: [{ kind: 'manager', costCenter: after.costCenter }, { kind: 'hr' }] };
  const changed = Object.keys(COLLABORATOR_FIELDS).filter((field) => (before[field] ?? null) !== (after[field] ?? null));
  const steps = [];
  if (changed.some((field) => MANAGEMENT_FIELDS.includes(field))) steps.push({ kind: 'manager', costCenter: after.costCenter });
  if (changed.some((field) => !MANAGEMENT_FIELDS.includes(field))) steps.push({ kind: 'hr' });
  return { steps };
}

const labelOf = (data) => `Colaborador ${data.name ?? data.registration} (matrícula ${data.registration})`;

/**
 * @param {{ store: object, authorizer: object, gate: object, audit: object, transaction?: Function, newId?: () => string,
 *           keyOf: (data: object) => string, unitRequired: boolean }} deps
 *   keyOf — chave funcional de unicidade (P-24/P-32), sem padrão.
 *   unitRequired — unidade obrigatória ou pode ficar pendente (P-34), sem padrão.
 */
export function createCollaboratorService({ store, authorizer, gate, audit, transaction, newId = randomUUID, keyOf, unitRequired }) {
  requirePolicy(keyOf, 'chave funcional do colaborador', 'P-24');
  requirePolicy(unitRequired, 'unidade obrigatória', 'P-34');
  const policy = { unitRequired: unitRequired === true };

  const write = (identity, change, persist) =>
    applyChange(
      { gate, audit, transaction },
      { actorUserId: identity.userId, actorLogin: identity.login, module: MODULE, entityType: 'collaborator', ...change },
      persist,
    );

  async function requireCollaborator(id) {
    const found = await store.findById(id);
    if (!found) {
      throw new NotFoundError();
    }

    return found;
  }

  function functionalKey(data) {
    const key = keyOf(data);
    if (typeof key !== 'string' || key === '') {
      throw new ValidationError('invalid-key', 'Não foi possível determinar a chave do colaborador.', { field: 'chave' });
    }

    return key;
  }

  async function assertKeyAvailable(key, ownId) {
    const existing = await store.findByKey(key);
    if (existing && existing.id !== ownId) {
      throw new ValidationError('duplicate-key', 'Já existe colaborador com a mesma chave.', { field: 'chave' });
    }
  }

  /** Valida sem gravar (também usado pela prévia do importador). */
  function validate(input) {
    const data = buildCollaboratorData(input, policy);
    assertInitialStatus(data.status);
    return { data, key: functionalKey(data) };
  }

  return Object.freeze({
    /** Chave funcional calculada pela política (usada pelo importador para idempotência). */
    keyOf: functionalKey,
    validate,

    async get(identity, id) {
      await authorizer.ensure(identity, MODULE, 'view');
      return requireCollaborator(id);
    },

    async list(identity) {
      await authorizer.ensure(identity, MODULE, 'view');
      return store.list();
    },

    async findByKey(identity, key) {
      await authorizer.ensure(identity, MODULE, 'view');
      return store.findByKey(key);
    },

    /** Cadastrar (admissão registrada pelo DP até a 2.1 — F12). */
    async register(identity, input, correlationId, { batchId, approval, origin } = {}) {
      // b4: na carga inicial aprovada (6.8 C7), quem gerou responde pelo "Importador × criar" (a Ivonilda, do RH, também
      // gera); o cadastro manual continua exigindo "Cadastro de colaboradores × criar".
      if (origin?.kind === 'initial-load') {
        if (!approval) throw new TypeError('A carga inicial só grava com o pedido aprovado.');
        await authorizer.ensure(identity, 'imports', 'create');
      } else {
        await authorizer.ensure(identity, MODULE, 'create');
      }

      const { data, key } = validate(input);
      await assertKeyAvailable(key);
      const record = { id: newId(), ...data, version: 1 };
      const proposal = {
        label: labelOf(data),
        lockKey: `collaborator-key:${key}`, // P-92: dois cadastros pendentes com a mesma chave CPF + empresa
        before: null,
        after: snapshot(record),
        routing: collaboratorRouting('create', null, data),
        replay: { action: 'register', args: { input } },
      };

      return write(
        identity,
        { operation: 'create', entityId: approval ? record.id : null, correlationId, batchId, proposal, approval, origin },
        async () => {
          await store.insert(record, key);
          return { before: null, after: snapshot(record), result: record };
        },
      );
    },

    /** Editar campos do cadastro mínimo (inclui ativo ↔ afastado — [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] P-37). */
    async update(identity, id, changes, expectedVersion, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const before = await requireCollaborator(id);
      if (before.version !== expectedVersion) {
        throw new ConcurrencyError();
      }

      const data = buildCollaboratorData({ ...snapshot(before), ...changes }, policy);
      assertEditTransition(before.status, data.status);
      // Nada mudou nos campos (depois da normalização, ex.: espaços extras): não grava, não passa pelo portão D10, não
      // registra trilha e não incrementa a versão — salvar sem mudança não polui a auditoria (QA de 09/10/2026).
      if (Object.keys(COLLABORATOR_FIELDS).every((field) => (before[field] ?? null) === (data[field] ?? null))) {
        return before;
      }

      // Trocar o CPF exige poder vê-lo (P-83): quem só vê o CPF mascarado não o sobrescreve às cegas nem usa a recusa
      // de chave repetida para descobrir CPFs cadastrados. [DECISÃO TÉCNICA DE SEGURANÇA]
      if (data.cpf !== (before.cpf ?? null)) {
        await authorizer.ensure(identity, CPF_PERMISSION.module, CPF_PERMISSION.action);
      }

      const key = functionalKey(data);
      await assertKeyAvailable(key, id);
      const after = { id, ...data, version: before.version + 1 };

      const proposal = {
        label: labelOf(data),
        lockKey: `collaborator:${id}`,
        before: snapshot(before),
        after: snapshot(after),
        routing: collaboratorRouting('update', before, data),
        replay: { action: 'update', args: { id, changes, expectedVersion } },
      };
      return write(identity, { operation: 'update', entityId: id, correlationId, proposal, approval }, async () => {
        await store.update(after, key, expectedVersion);
        return { before: snapshot(before), after: snapshot(after), result: after };
      });
    },

    /** Desligar (F39 [DEF]). Ação da matriz: editar — [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] P-39. Sem data/motivo (P-38). */
    async terminate(identity, id, expectedVersion, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const before = await requireCollaborator(id);
      if (before.version !== expectedVersion) {
        throw new ConcurrencyError();
      }

      if (before.status === 'terminated') {
        throw new ValidationError('already-terminated', 'O colaborador já está desligado.', { field: 'situação' });
      }

      const after = { ...before, status: 'terminated', version: before.version + 1 };
      const proposal = {
        label: labelOf(before),
        lockKey: `collaborator:${id}`,
        before: snapshot(before),
        after: snapshot(after),
        routing: collaboratorRouting('terminate', before, after),
        replay: { action: 'terminate', args: { id, expectedVersion } },
      };
      return write(identity, { operation: 'terminate', entityId: id, correlationId, proposal, approval }, async () => {
        await store.update(after, functionalKey(snapshot(after)), expectedVersion);
        return { before: snapshot(before), after: snapshot(after), result: after };
      });
    },
  });
}

/** Executor da fila (b1): reaplica a alteração aprovada como quem gerou, com as mesmas validações. */
export const collaboratorExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { action, args } = request.replay;
  if (action === 'register') return service.register(identity, args.input, request.correlationId, { approval });
  if (action === 'update')
    return service.update(identity, args.id, args.changes, args.expectedVersion, request.correlationId, { approval });
  if (action === 'terminate') return service.terminate(identity, args.id, args.expectedVersion, request.correlationId, { approval });
  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};
