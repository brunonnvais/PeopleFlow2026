// F39 — cadastro de colaboradores (núcleo). Dados SINTÉTICOS. Critérios: docs/m0-b0-nucleo-headless.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCollaboratorService } from '../../../src/server/core/collaborators/collaborator-service.js';
import { createApprovalRequiredGate } from '../../../src/server/core/audit/change-gate.js';
import {
  AccessDeniedError,
  ChangeNotApprovedError,
  ConcurrencyError,
  PendingDecisionError,
  StateConflictError,
} from '../../../src/server/core/shared/errors.js';
import { createMemoryCollaboratorStore } from '../../../src/server/adapters/memory/memory-collaborator-store.js';
import { createAccessWorld } from '../../helpers/access-world.js';
import { sequentialIds, testRegimeTags, testCostCenters } from '../../helpers/synthetic.js';
import { fictitiousCpf, insertChoiceReferences, payrollFields } from '../../helpers/collaborator-fixtures.js';
import { collaboratorKey } from '../../../src/server/core/collaborators/collaborator.js';
import { presentHistoryEntry } from '../../../src/server/core/collaborators/collaborator-history.js';

// Políticas de TESTE. A chave da v2.4 é CPF + empresa (D55; F39-TC-021); a unidade obrigatória segue em aberto (P-34).
const KEY_BY_REGISTRATION = (data) => data.registration;
const KEY_BY_REGISTRATION_AND_UNIT = (data) => `${data.registration}|${data.unit ?? ''}`;

const SYNTHETIC = Object.freeze({
  ...payrollFields(1, { cpf: '000.000.001-91', name: '  Pessoa   Fictícia 001 ' }),
  registration: 'T-0001',
  admissionDate: '10/01/2026',
  jobFunction: '  Operador   de Empilhadeira ',
  employmentType: 'CLT (teste)',
  unit: 'Unidade Sintética A',
});

/** 1.1-ajustes-rh: põe no cadastro (por outro colaborador sintético) as funções que o teste usa na alteração. */
async function addFunctions(service, identity, functions) {
  for (const [index, jobFunction] of functions.entries()) {
    await service.register(identity, { ...SYNTHETIC, cpf: fictitiousCpf(900 + index), registration: `REF-${index}`, jobFunction }, 'ref');
  }
}

async function setup({ keyOf = KEY_BY_REGISTRATION, unitRequired = true, gate } = {}) {
  const world = await createAccessWorld();
  const store = createMemoryCollaboratorStore();
  const service = createCollaboratorService({
    store,
    authorizer: world.authorizer,
    gate: gate ?? world.gate,
    audit: world.audit,
    newId: sequentialIds('colab'),
    keyOf,
    unitRequired,
    regimeTags: testRegimeTags, // 1.1-B (46)
    costCenters: testCostCenters, // QA da C: a cópia dos centros de custo
  });
  // 1.1-A1 (T-11, Q-T1): o RH cadastra e altera; o DP desliga.
  return { world, store, service, dp: world.identity('dp'), rh: world.identity('rh') };
}

test('F39-TC-001 políticas em aberto são obrigatórias: sem chave funcional ou sem regra de unidade, o caso de uso não monta', async () => {
  const world = await createAccessWorld();
  const deps = { store: createMemoryCollaboratorStore(), authorizer: world.authorizer, gate: world.gate, audit: world.audit };
  assert.throws(
    () => createCollaboratorService({ ...deps, unitRequired: true }),
    (error) => {
      assert.ok(error instanceof PendingDecisionError);
      assert.equal(error.details.question, 'P-24');
      return true;
    },
  );
  assert.throws(() => createCollaboratorService({ ...deps, keyOf: KEY_BY_REGISTRATION }), { code: 'policy-required' });
});

test('F39-TC-002 RH cadastra (1.1-A1, T-11): identidade técnica própria, campos normalizados, situação ativa, auditoria e portão', async () => {
  const { world, service, rh } = await setup();
  const created = await service.register(rh, SYNTHETIC, 'corr-1');

  assert.equal(created.id, 'colab-1');
  assert.notEqual(created.id, SYNTHETIC.registration);
  assert.deepEqual(
    { ...created },
    {
      id: 'colab-1',
      cpf: '00000000191',
      companyCode: 'FIC-01',
      name: 'Pessoa Fictícia 001',
      registration: 'T-0001',
      admissionDate: '2026-01-10',
      jobFunction: 'Operador de Empilhadeira',
      level: null, // 1.1-C2
      employmentType: 'CLT (teste)',
      costCenter: '01.02.02.04',
      department: 'Armazenagem',
      shift: '1º turno',
      unit: 'Unidade Sintética A',
      provider: null, // 1.1-F2
      status: 'active',
      salary: null, // 1.1-A6: só a carga traz salário
      regimeTagId: 'tag-clt-teste', // 1.1-B (46): a etiqueta do regime (o nome vem dela)
      timeClockExempt: false, // ponto (Bruno, 11/12): ninguém começa dispensado
      version: 1,
    },
  );
  assert.equal(world.gateRequests.length, 1);
  assert.equal(world.gateRequests[0].module, 'collaborators');
  const [entry] = await world.audit.list({ entityType: 'collaborator' });
  assert.equal(entry.operation, 'create');
  assert.equal(entry.before, null);
  assert.equal(entry.after.registration, 'T-0001');
  assert.equal(entry.actorUserId, 'u-rh'); // 1.1-A1 (T-11): o RH cadastra; o DP aprova
});

test('F39-TC-003 nenhum campo fora do cadastro (PIS, nascimento) é aceito; o salário só pela carga (1.1-A6)', async () => {
  const { service, store, rh } = await setup();
  for (const extra of [{ pis: '00000000000' }, { birthDate: '01/01/1990' }]) {
    await assert.rejects(service.register(rh, { ...SYNTHETIC, ...extra }, 'c'), { code: 'unknown-field' });
  }

  await assert.rejects(service.register(rh, { ...SYNTHETIC, salary: 1 }, 'c'), { code: 'salary-only-by-load' });
  assert.equal((await store.list()).length, 0);
  const created = await service.register(rh, SYNTHETIC, 'c1');
  await assert.rejects(service.update(rh, created.id, { salary: 2000 }, 1, 'c2'), {
    code: 'salary-only-by-load',
    message: 'O salário só entra pela carga da folha; a mudança de salário ainda não está disponível.',
  });
});

test('F39-TC-004 campos obrigatórios (P-84); admissão é data válida; CPF válido; situação conhecida', async () => {
  const { service, rh } = await setup();
  // 1.1-B (46): o regime deixou de ser obrigatório — vazio = CLT (testado em B-TC-020).
  const required = ['cpf', 'companyCode', 'name', 'registration', 'admissionDate', 'jobFunction'];
  for (const field of [...required, 'costCenter', 'department', 'shift']) {
    await assert.rejects(service.register(rh, { ...SYNTHETIC, [field]: '  ' }, 'c'), (error) =>
      ['required', 'invalid-date'].includes(error.code),
    );
  }

  await assert.rejects(service.register(rh, { ...SYNTHETIC, admissionDate: '31/02/2026' }, 'c'), (error) => {
    assert.equal(error.code, 'invalid-date');
    assert.ok(!error.message.includes('31/02'));
    return true;
  });
  await assert.rejects(service.register(rh, { ...SYNTHETIC, status: 'aposentado' }, 'c'), { code: 'invalid-status' });
  for (const cpf of ['000.000.001-92', '111.111.111-11', '123']) {
    await assert.rejects(service.register(rh, { ...SYNTHETIC, cpf }, 'c'), (error) => {
      assert.equal(error.code, 'invalid-cpf');
      assert.ok(!error.message.includes(cpf));
      return true;
    });
  }

  await assert.rejects(service.register(rh, { ...SYNTHETIC, companyCode: 'X'.repeat(21) }, 'c'), { code: 'too-long' });
});

test('F39-TC-005 unidade segue a política injetada: obrigatória ou pendente (P-34)', async () => {
  const required = await setup({ unitRequired: true });
  await assert.rejects(required.service.register(required.rh, { ...SYNTHETIC, unit: '' }, 'c'), { code: 'required' });

  const optional = await setup({ unitRequired: false });
  const created = await optional.service.register(optional.rh, { ...SYNTHETIC, unit: undefined }, 'c');
  assert.equal(created.unit, null);
});

test('F39-TC-006 unicidade pela chave da política, sem chave fixa no código', async () => {
  const byRegistration = await setup({ keyOf: KEY_BY_REGISTRATION });
  await byRegistration.service.register(byRegistration.rh, SYNTHETIC, 'c1');
  await assert.rejects(byRegistration.service.register(byRegistration.rh, { ...SYNTHETIC, unit: 'Unidade Sintética B' }, 'c2'), {
    code: 'duplicate-key',
  });

  const composite = await setup({ keyOf: KEY_BY_REGISTRATION_AND_UNIT });
  await composite.service.register(composite.rh, SYNTHETIC, 'c1');
  const second = await composite.service.register(composite.rh, { ...SYNTHETIC, unit: 'Unidade Sintética B' }, 'c2');
  assert.equal(second.registration, 'T-0001');
});

test('F39-TC-021 chave CPF + empresa (D55): mesmo CPF em outra empresa é outro vínculo; na mesma empresa é repetido', async () => {
  const { service, rh } = await setup({ keyOf: collaboratorKey });
  await service.register(rh, SYNTHETIC, 'c1');
  const other = await service.register(rh, { ...SYNTHETIC, companyCode: 'FIC-02', registration: 'T-0100' }, 'c2');
  assert.equal(other.cpf, '00000000191');
  await assert.rejects(service.register(rh, { ...SYNTHETIC, cpf: '00000000191', registration: 'T-0200' }, 'c3'), {
    code: 'duplicate-key',
  });
  const second = await service.register(rh, { ...SYNTHETIC, cpf: fictitiousCpf(2) }, 'c4');
  assert.equal(second.registration, 'T-0001'); // matrícula repetida não é a chave (conferência no item 5)
});

test('F39-TC-022 trocar o CPF exige "CPF do colaborador × ver" (P-83); os demais campos não', async () => {
  const world = await createAccessWorld();
  const store = createMemoryCollaboratorStore();
  // Mesmo autorizador, mas sem a permissão do CPF (grupo que edita sem ver o CPF).
  const authorizer = {
    ensure: async (identity, module, action) => {
      if (module === 'collaborator-cpf') throw new AccessDeniedError();
      return world.authorizer.ensure(identity, module, action);
    },
    can: async (identity, module, action) => module !== 'collaborator-cpf' && world.authorizer.can(identity, module, action),
  };
  const service = createCollaboratorService({
    store,
    authorizer,
    gate: world.gate,
    audit: world.audit,
    newId: sequentialIds('colab'),
    keyOf: collaboratorKey,
    unitRequired: false,
    regimeTags: testRegimeTags, // 1.1-B (46)
    costCenters: testCostCenters, // QA da C: a cópia dos centros de custo
  });
  const rh = world.identity('rh'); // 1.1-A1 (T-11): o RH cadastra e altera
  const created = await service.register(rh, SYNTHETIC, 'c1');
  await insertChoiceReferences(store, collaboratorKey, { jobFunctions: ['Conferente'] }); // 1.1-ajustes-rh
  await assert.rejects(service.update(rh, created.id, { cpf: fictitiousCpf(2) }, 1, 'c2'), AccessDeniedError);
  const same = await service.update(rh, created.id, { cpf: '000.000.001-91', jobFunction: 'Conferente' }, 1, 'c3');
  assert.deepEqual([same.cpf, same.jobFunction, same.version], ['00000000191', 'Conferente', 2]);
});

test('F39-TC-007 situação: ativo ↔ afastado pela edição; desligar só pela ação própria', async () => {
  const { service, rh, dp } = await setup();
  const created = await service.register(rh, SYNTHETIC, 'c1');
  const onLeave = await service.update(rh, created.id, { status: 'on-leave' }, 1, 'c2');
  assert.equal(onLeave.status, 'on-leave');
  const back = await service.update(rh, created.id, { status: 'active' }, 2, 'c3');
  assert.equal(back.status, 'active');

  await assert.rejects(service.update(rh, created.id, { status: 'terminated' }, 3, 'c4'), { code: 'use-terminate' });
  const terminated = await service.terminate(dp, created.id, 3, 'c5');
  assert.equal(terminated.status, 'terminated');
  await assert.rejects(service.terminate(dp, created.id, 4, 'c6'), { code: 'already-terminated' });
});

test('F39-TC-008 desligado não é alterado (QA da A1, d; reativação: P-138); cadastro já desligado pendente (P-37)', async () => {
  const { service, rh, dp } = await setup();
  const created = await service.register(rh, SYNTHETIC, 'c1');
  await service.terminate(dp, created.id, 1, 'c2');
  for (const changes of [{ status: 'active' }, { shift: 'Noturno' }]) {
    await assert.rejects(service.update(rh, created.id, changes, 2, 'c3'), (error) => {
      assert.ok(error instanceof StateConflictError);
      assert.equal(error.message, 'Colaborador desligado não pode ser alterado.');
      return true;
    });
  }

  // A recusa vem antes da versão: um pedido antigo (versão de antes do desligamento) aprovado depois também é recusado.
  await assert.rejects(service.update(rh, created.id, { shift: 'Noturno' }, 1, 'c3b'), StateConflictError);
  assert.equal((await service.get(rh, created.id)).status, 'terminated');
  await assert.rejects(service.register(rh, { ...SYNTHETIC, registration: 'T-0002', status: 'terminated' }, 'c4'), {
    code: 'initial-terminated-pending',
  });
});

test('F39-TC-009 autorização no servidor: só o RH cadastra/altera e só o DP desliga; os demais só veem; GESTOR nada', async () => {
  const { world, service, rh } = await setup();
  const created = await service.register(rh, SYNTHETIC, 'c1');
  // 1.1-A1 (T-11, Q-T1): o RH cadastra e altera; o DP desliga (permissão própria). Ninguém mais escreve.
  for (const key of ['gestor', 'diretoria', 'gestorArea', 'dp', 'admin']) {
    await assert.rejects(service.register(world.identity(key), { ...SYNTHETIC, registration: `X-${key}` }, 'c'), AccessDeniedError);
    await assert.rejects(service.update(world.identity(key), created.id, { unit: 'Unidade Sintética B' }, 1, 'c'), AccessDeniedError);
  }
  for (const key of ['gestor', 'diretoria', 'gestorArea', 'rh', 'admin']) {
    await assert.rejects(service.terminate(world.identity(key), created.id, 1, 'c'), AccessDeniedError);
  }

  await assert.rejects(service.get(world.identity('gestor'), created.id), AccessDeniedError);

  // P-51 [DECISÃO PROVISÓRIA]: ADMIN e RH veem a lista de colaboradores; DIRETORIA (P-85) e GESTOR DE ÁREA (P-86) também.
  for (const key of ['rh', 'dp', 'admin', 'diretoria', 'gestorArea']) {
    assert.equal((await service.get(world.identity(key), created.id)).id, created.id);
  }

  // Identidade forjada com perfis no corpo da requisição não muda nada.
  await assert.rejects(service.list({ userId: 'u-gestor', profiles: ['DP'] }), AccessDeniedError);
});

test('F39-TC-010 concorrência: edição com versão desatualizada é recusada', async () => {
  const { service, rh, dp } = await setup();
  const created = await service.register(rh, SYNTHETIC, 'c1');
  await addFunctions(service, rh, ['Conferente', 'Ajudante']);
  await service.update(rh, created.id, { jobFunction: 'Conferente' }, 1, 'c2');
  await assert.rejects(service.update(rh, created.id, { jobFunction: 'Ajudante' }, 1, 'c3'), ConcurrencyError);
  assert.equal((await service.get(dp, created.id)).jobFunction, 'Conferente');
});

test('F39-TC-011 auditoria de edição e desligamento com antes/depois', async () => {
  const { world, service, rh, dp } = await setup();
  const created = await service.register(rh, SYNTHETIC, 'c1');
  await service.update(rh, created.id, { unit: 'Unidade Sintética B' }, 1, 'c2');
  await service.terminate(dp, created.id, 2, 'c3');
  const trail = await world.audit.list({ entityId: created.id });
  assert.deepEqual(
    trail.map((entry) => entry.operation),
    ['create', 'update', 'terminate'],
  );
  assert.equal(trail[1].before.unit, 'Unidade Sintética A');
  assert.equal(trail[1].after.unit, 'Unidade Sintética B');
  assert.equal(trail[2].before.status, 'active');
  assert.equal(trail[2].after.status, 'terminated');
});

test('F39-TC-012 portão D10 recusando: nada é gravado nem auditado', async () => {
  const { world, service, store, rh } = await setup({ gate: createApprovalRequiredGate() });
  await assert.rejects(service.register(rh, SYNTHETIC, 'c'), ChangeNotApprovedError);
  assert.equal((await store.list()).length, 0);
  assert.equal((await world.audit.list()).length, 0);
});

test('F39-TC-020 salvar sem mudança (inclusive só espaços extras): não grava, não passa pelo portão, sem trilha, mesma versão', async () => {
  const { world, service, rh } = await setup();
  const created = await service.register(rh, SYNTHETIC, 'c1');
  await addFunctions(service, rh, ['Outra função']);
  const gateCalls = world.gateRequests.length;
  const auditCount = (await world.audit.list()).length;

  const same = await service.update(rh, created.id, { jobFunction: created.jobFunction }, 1, 'c2');
  const spaced = await service.update(rh, created.id, { jobFunction: `  ${created.jobFunction}   `, unit: ` ${created.unit} ` }, 1, 'c3');
  assert.equal(same.version, 1);
  assert.equal(spaced.version, 1);
  assert.equal(world.gateRequests.length, gateCalls);
  assert.equal((await world.audit.list()).length, auditCount);

  const changed = await service.update(rh, created.id, { jobFunction: 'Outra função' }, 1, 'c4');
  assert.equal(changed.version, 2);
  assert.equal((await world.audit.list()).length, auditCount + 1);
});

test('C2-TC-002 (Q-T5; C2-a) nível do colaborador: Júnior, Pleno, Sênior ou vazio; alterar o nível segue o fluxo da função (gestor do centro de custo)', async () => {
  const { collaboratorRouting } = await import('../../../src/server/core/collaborators/collaborator-service.js');
  const before = { costCenter: 'FIC.01.001', jobFunction: 'Conferente', level: null, shift: '1º turno' };
  assert.deepEqual(collaboratorRouting('update', before, { ...before, level: 'Pleno' }).steps, [
    { kind: 'manager', costCenter: 'FIC.01.001', fallback: 'dp' },
  ]);
  assert.deepEqual(collaboratorRouting('update', before, { ...before, shift: '2º turno' }).steps, [{ kind: 'dp' }]);
  const { service, rh } = await setup();
  const created = await service.register(rh, { ...SYNTHETIC, level: 'sênior' }, 'c-nivel');
  assert.equal(created.level, 'Sênior');
  await assert.rejects(service.register(rh, { ...SYNTHETIC, level: 'Master' }, 'c'), { code: 'invalid-level' });
});

test('DSP-TC-001 dispensa de registro de ponto (Bruno, 11/12): só RH e DP; portão D10 com o DP aprovando; trilha de quem mudou; a edição comum não mexe', async () => {
  const { world, service, store, rh, dp } = await setup();
  const created = await service.register(rh, SYNTHETIC, 'c1');
  assert.equal(created.timeClockExempt, false); // ninguém começa dispensado

  for (const key of ['admin', 'gestor', 'diretoria']) {
    await assert.rejects(service.setTimeClockExemption(world.identity(key), created.id, true, 1, 'x'), AccessDeniedError, key);
  }
  await assert.rejects(service.setTimeClockExemption(rh, created.id, 'sim', 1, 'x'), { code: 'invalid-exemption' });
  await assert.rejects(service.setTimeClockExemption(rh, created.id, true, 9, 'x'), ConcurrencyError);
  const calls = world.gateRequests.length;
  assert.equal((await service.setTimeClockExemption(rh, created.id, false, 1, 'x')).version, 1); // nada muda: sem pedido
  assert.equal(world.gateRequests.length, calls);

  const marked = await service.setTimeClockExemption(rh, created.id, true, 1, 'c2');
  assert.deepEqual([marked.timeClockExempt, marked.version], [true, 2]);
  const request = world.gateRequests.at(-1);
  assert.deepEqual([request.module, request.operation, request.proposal.routing.steps], ['collaborators', 'update', [{ kind: 'dp' }]]);
  assert.deepEqual(request.proposal.replay, { action: 'time-clock-exemption', args: { id: created.id, exempt: true, expectedVersion: 1 } });
  const [entry] = (await world.audit.list({ entityId: created.id })).slice(-1);
  assert.deepEqual([entry.actorUserId, entry.before.timeClockExempt, entry.after.timeClockExempt], [rh.userId, false, true]);
  assert.ok(entry.occurredAt);

  // a edição comum (RH) mantém a dispensa; o DP desmarca
  await service.update(rh, created.id, { unit: 'Unidade Sintética B' }, 2, 'c3');
  assert.equal((await store.findById(created.id)).timeClockExempt, true);
  const unmarked = await service.setTimeClockExemption(dp, created.id, false, 3, 'c4');
  assert.equal(unmarked.timeClockExempt, false);

  // desligado não muda
  await service.terminate(dp, created.id, 4, 'c5');
  await assert.rejects(service.setTimeClockExemption(dp, created.id, true, 5, 'c6'), StateConflictError);
});

test('DSP-TC-002 histórico: "Dispensado de registro de ponto: Não → Sim"; trilha antiga sem o campo não vira mudança; cadastro só mostra se "Sim"', () => {
  const base = { operation: 'update', occurredAt: '2027-03-01T12:00:00.000Z', context: {} };
  const changed = presentHistoryEntry({ ...base, before: { unit: 'A' }, after: { unit: 'A', timeClockExempt: true } }, 'rh.ficticio');
  assert.deepEqual(changed.mudancas, [{ campo: 'Dispensado de registro de ponto', antes: 'Não', depois: 'Sim' }]);
  const old = presentHistoryEntry({ ...base, before: { unit: 'A' }, after: { unit: 'B', timeClockExempt: false } }, 'rh.ficticio');
  assert.deepEqual(
    old.mudancas.map((item) => item.campo),
    ['Unidade'],
  );
  const created = presentHistoryEntry({ ...base, operation: 'create', before: null, after: { unit: 'A', timeClockExempt: false } }, 'rh');
  assert.ok(!created.mudancas.some((item) => item.campo === 'Dispensado de registro de ponto'));
});
