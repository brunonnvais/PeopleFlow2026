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
    async register(identity, input, correlationId, { batchId } = {}) {
      await authorizer.ensure(identity, MODULE, 'create');
      const { data, key } = validate(input);
      await assertKeyAvailable(key);
      const record = { id: newId(), ...data, version: 1 };

      return write(identity, { operation: 'create', entityId: record.id, correlationId, batchId }, async () => {
        await store.insert(record, key);
        return { before: null, after: snapshot(record), result: record };
      });
    },

    /** Editar campos do cadastro mínimo (inclui ativo ↔ afastado — [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] P-37). */
    async update(identity, id, changes, expectedVersion, correlationId) {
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

      return write(identity, { operation: 'update', entityId: id, correlationId }, async () => {
        await store.update(after, key, expectedVersion);
        return { before: snapshot(before), after: snapshot(after), result: after };
      });
    },

    /** Desligar (F39 [DEF]). Ação da matriz: editar — [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] P-39. Sem data/motivo (P-38). */
    async terminate(identity, id, expectedVersion, correlationId) {
      await authorizer.ensure(identity, MODULE, 'edit');
      const before = await requireCollaborator(id);
      if (before.version !== expectedVersion) {
        throw new ConcurrencyError();
      }

      if (before.status === 'terminated') {
        throw new ValidationError('already-terminated', 'O colaborador já está desligado.', { field: 'situação' });
      }

      const after = { ...before, status: 'terminated', version: before.version + 1 };
      return write(identity, { operation: 'terminate', entityId: id, correlationId }, async () => {
        await store.update(after, functionalKey(snapshot(after)), expectedVersion);
        return { before: snapshot(before), after: snapshot(after), result: after };
      });
    },
  });
}
