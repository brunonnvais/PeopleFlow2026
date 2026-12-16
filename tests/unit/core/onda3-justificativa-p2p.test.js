// NSI-12 — justificativa do gestor direto para a diferença entre presença (P2P) e ponto (v2.4 §9.1 [DEF]: "Gestor direto
// justifica → RH valida"; 06: "justificativa do gestor direto"). E a AM-12 (validador das justificativas do ponto, DP → RH)
// atrás de PF_PONTO_JUSTIFICATIVA_RH, desligada por padrão. Dados FICTÍCIOS, em memória.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AccessDeniedError, NotFoundError, PendingApprovalError } from '../../../src/server/core/shared/errors.js';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { createMemoryHrRecordStore } from '../../../src/server/adapters/memory/memory-hr-record-store.js';
import { createMemoryP2pStore } from '../../../src/server/adapters/memory/memory-p2p-store.js';
import { createMemoryTimePunchStore } from '../../../src/server/adapters/memory/memory-time-punch-store.js';
import { SIMULATED_UNIT } from '../../../src/server/adapters/p2p/simulated-p2p-transport.js';
import {
  PRESENCE_CHECK_TEAM_MODULE,
  PRESENCE_JUSTIFICATION_KIND,
  createPresenceService,
  presenceJustificationExecutor,
} from '../../../src/server/core/presence/presence-service.js';
import { presentChanges } from '../../../src/server/core/approvals/approval-presenter.js';
import { loadConfig } from '../../../src/server/config.js';

const person = (id, costCenter) => ({
  id,
  name: `Pessoa fictícia ${id}`,
  registration: `90${id.slice(-1)}`,
  costCenter,
  unit: null,
  status: 'active',
  employmentType: null,
});
// u-gestor é gestor direto de FIC.A; p-1 (FIC.A) tem usuário e é gestor de FIC.B (nível 2 para u-gestor)
const PEOPLE = [person('p-1', 'FIC.A'), person('p-2', 'FIC.A'), person('p-3', 'FIC.B')];
const PUNCHES = { 'p-2': ['07:46'], 'p-3': ['08:00'] };

async function setup({ now = '2026-12-09T12:00:00-03:00' } = {}) {
  const env = await createApprovalWorld();
  const p2pStore = env.world.track(createMemoryP2pStore());
  const ev = (eventId, collaboratorId, occurredAt) => ({
    eventId,
    occurredAt,
    direction: 'entry',
    result: 'granted',
    kind: 'resident',
    accessPointId: 'fx-1',
    externalEmployeeId: null,
    p2pPersonId: null,
    local: null,
    unitId: SIMULATED_UNIT,
    passage: 'pedestrian',
    collaboratorId,
  });
  await p2pStore.insertEvents(
    [ev('resident-1', 'p-1', '2026-12-08T10:40:00.000Z'), ev('resident-2', 'p-2', '2026-12-08T10:45:00.000Z')].map(
      ({ collaboratorId: _linked, ...item }) => item,
    ),
    { readRunId: 'run-1', receivedAt: '2026-12-08T12:00:00.000Z' },
  );
  await p2pStore.setLinks([
    { eventId: 'resident-1', collaboratorId: 'p-1', linkStatus: 'linked' },
    { eventId: 'resident-2', collaboratorId: 'p-2', linkStatus: 'linked' },
  ]);
  const hrRecords = env.world.track(createMemoryHrRecordStore());
  const record = (id, name, active = true) =>
    hrRecords.save({ id, register: 'justification-reasons', name, uniqueKey: name.toLowerCase(), data: {}, active, version: 1 }, 0);
  await record('m1', 'Motivo fictício');
  await record('m2', 'Motivo fictício inativo', false);
  const justifications = env.world.track(createMemoryTimePunchStore());
  const service = createPresenceService({
    p2pStore,
    reader: {
      async timelinesFor(list, from, to) {
        const days = from <= '2026-12-08' && to >= '2026-12-08' ? ['2026-12-08'] : [];
        return {
          ctx: {},
          timelines: new Map(
            list.map((item) => [
              item.id,
              days.map((date) => ({ date, punches: (PUNCHES[item.id] ?? []).map((time) => ({ time })), covered: true })),
            ]),
          ),
        };
      },
    },
    collaborators: { list: async () => PEOPLE },
    hrRecords,
    managers: async () => [
      { costCenter: 'FIC.A', userId: 'u-gestor' },
      { costCenter: 'FIC.B', userId: 'u-chefe-b' },
    ],
    users: async () => [
      { id: 'u-gestor', collaboratorId: null },
      { id: 'u-chefe-b', collaboratorId: 'p-1' },
    ],
    parameterValue: async () => null,
    authorizer: env.world.authorizer,
    audit: env.world.audit,
    clock: () => new Date(now),
    justifications,
    pendingRequests: () => env.approvals.pendingOfModule(PRESENCE_CHECK_TEAM_MODULE),
    gate: env.gate,
    transaction: env.world.transaction,
    newId: () => 'just-1',
  });
  env.approvals.registerExecutor(PRESENCE_CHECK_TEAM_MODULE, presenceJustificationExecutor(service));
  const grant = (profile, module, action) => env.world.store.addGrant({ profileId: env.world.profileIds.get(profile), module, action });
  for (const action of ['view', 'create']) await grant('GESTOR', PRESENCE_CHECK_TEAM_MODULE, action);
  await grant('RH', 'presence-check', 'view');
  return { env, service, justifications };
}

const RANGE = { from: '2026-12-08', to: '2026-12-08' };
const rowsOf = async (service, identity) =>
  (await service.check(identity, new URLSearchParams(), RANGE)).rows.map((row) => [row.id.split('|')[0], row.situacao, row.justificativa]);

async function submitted(work) {
  try {
    await work();
  } catch (error) {
    if (error instanceof PendingApprovalError) return error.details.requestId;
    throw error;
  }

  throw new Error('Esperava o envio para aprovação.');
}

const decide = async (env, key, id) => {
  const { version } = await env.approvalStore.get(id);
  return env.approvals.decide(env.as(key), id, { decision: 'approve', reason: null, expectedVersion: version }, `corr-${key}`);
};

test('PJ-TC-001 o gestor direto vê "Sem justificativa" só nos dias com diferença da equipe direta; o nível abaixo e o "Confere" não têm o que justificar', async () => {
  const { env, service } = await setup();
  const check = await service.check(env.as('gestor'), new URLSearchParams(), RANGE);
  assert.equal(check.canJustify, true);
  assert.deepEqual(await rowsOf(service, env.as('gestor')), [
    ['p-1', 'sem-marcacao', 'aberta'],
    ['p-2', 'confere', null],
    ['p-3', 'sem-passagem', null], // FIC.B é o nível 2: vê, mas quem justifica é o gestor direto de FIC.B
  ]);
  // o RH vê todos (sem "criar"): a situação aparece, sem o botão
  const rh = await service.check(env.as('rh'), new URLSearchParams(), RANGE);
  assert.equal(rh.canJustify, false);
  assert.deepEqual(
    rh.rows.map((row) => row.justificativa),
    ['aberta', null, 'aberta'],
  );
});

test('PJ-TC-002 recusas: fora da equipe direta não existe; "Confere" não se justifica; motivo inativo; sem "criar" = 403', async () => {
  const { env, service } = await setup();
  const input = { collaboratorId: 'p-1', date: '2026-12-08', reasonId: 'm1' };
  await assert.rejects(() => service.justify(env.as('gestor'), { ...input, collaboratorId: 'p-3' }, 'c'), NotFoundError);
  await assert.rejects(() => service.justify(env.as('gestor'), { ...input, collaboratorId: 'p-2' }, 'c'), {
    code: 'nothing-to-justify',
  });
  await assert.rejects(() => service.justify(env.as('gestor'), { ...input, reasonId: 'm2' }, 'c'), { code: 'invalid-reason' });
  await assert.rejects(() => service.justify(env.as('gestor'), { ...input, date: '08/12/2026' }, 'c'), { code: 'invalid-date' });
  await assert.rejects(() => service.justify(env.as('rh'), input, 'c'), AccessDeniedError);
  await assert.rejects(() => service.reasons(env.as('rh')), AccessDeniedError);
  assert.deepEqual(
    (await service.reasons(env.as('gestor'))).map((item) => item.name),
    ['Motivo fictício'],
  );
  assert.equal((await service.day(env.as('gestor'), input)).justificativa, 'aberta');
});

test('PJ-TC-003 vira pedido na Central com etapa do RH; o DP não aprova; o RH aprova; grava com o tipo "presenca"; não justifica duas vezes', async () => {
  const { env, service, justifications } = await setup();
  const input = { collaboratorId: 'p-1', date: '2026-12-08', reasonId: 'm1' };
  const requestId = await submitted(() => service.justify(env.as('gestor'), input, 'c-just'));
  assert.deepEqual((await rowsOf(service, env.as('gestor')))[0], ['p-1', 'sem-marcacao', 'fila']);
  assert.deepEqual(await justifications.listJustifications(), []); // nada antes da aprovação (D10)

  const { request } = await env.approvals.get(env.as('rh'), requestId);
  assert.deepEqual(
    request.steps.map((step) => step.kind),
    ['hr'],
  );
  assert.deepEqual(
    presentChanges(request).map((item) => [item.campo, item.depois]),
    [
      ['Colaborador', 'Pessoa fictícia p-1'],
      ['Centro de custo', 'FIC.A'],
      ['Dia', '08/12/2026'],
      ['Situação (presença × ponto)', 'Passagem sem marcação'],
      ['Passagens nas barreiras', 'entrada 07:40'],
      ['Marcações do dia', 'Nenhuma'],
      ['Motivo', 'Motivo fictício'],
    ],
  );
  await assert.rejects(() => decide(env, 'dp', requestId)); // a etapa é do RH
  await decide(env, 'rh', requestId);
  const stored = await justifications.listJustifications();
  assert.deepEqual(
    stored.map((item) => [item.collaboratorId, item.date, item.kind, item.reasonId, item.requestedBy]),
    [['p-1', '2026-12-08', PRESENCE_JUSTIFICATION_KIND, 'm1', 'u-gestor']],
  );
  assert.deepEqual((await rowsOf(service, env.as('gestor')))[0], ['p-1', 'sem-marcacao', 'justificada']);
  await assert.rejects(() => service.justify(env.as('gestor'), input, 'c'), { code: 'already-justified' });
});

test('PJ-TC-004 AM-12: PF_PONTO_JUSTIFICATIVA_RH desligada por padrão (DP); "sim" troca para o RH; valor inválido para o servidor', () => {
  const base = { PF_ENV: 'test', PF_HTTP_PORT: '6000', PF_DB_NAME: 'peopleflow_test', PF_DB_USER: 'u', PF_DB_PASSWORD: 'x' };
  assert.equal(loadConfig(base).timeJustificationValidator, 'dp');
  assert.equal(loadConfig({ ...base, PF_PONTO_JUSTIFICATIVA_RH: 'nao' }).timeJustificationValidator, 'dp');
  assert.equal(loadConfig({ ...base, PF_PONTO_JUSTIFICATIVA_RH: 'Sim' }).timeJustificationValidator, 'hr');
  assert.throws(() => loadConfig({ ...base, PF_PONTO_JUSTIFICATIVA_RH: 'talvez' }), /PF_PONTO_JUSTIFICATIVA_RH/);
});

test('PJ-TC-010 NSI-13 alerta antecipado: hoje entra na comparação como "Dia em andamento" — o gestor vê, mas só justifica a partir de amanhã', async () => {
  const { env, service } = await setup({ now: '2026-12-08T15:00:00-03:00' });
  const check = await service.check(env.as('gestor'), new URLSearchParams(), RANGE);
  assert.equal(check.today, '2026-12-08');
  assert.deepEqual(await rowsOf(service, env.as('gestor')), [
    ['p-1', 'sem-marcacao', 'em-andamento'], // passou na barreira e ainda não marcou: o alerta
    ['p-2', 'confere', null],
    ['p-3', 'sem-passagem', 'em-andamento'],
  ]);
  await assert.rejects(
    service.justify(env.as('gestor'), { collaboratorId: 'p-1', date: '2026-12-08', reasonId: 'm1' }, 'corr-1'),
    (error) => error.code === 'day-in-progress',
  );
  // no dia seguinte, o mesmo dia abre para justificar
  const { env: next, service: later } = await setup();
  assert.deepEqual((await rowsOf(later, next.as('gestor')))[0], ['p-1', 'sem-marcacao', 'aberta']);
});
