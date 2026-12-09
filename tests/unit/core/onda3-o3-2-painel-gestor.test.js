// Onda 3 / O3-2 (30 [DEF]) — Painel do gestor: a hierarquia abaixo (regra da P-78, C4.4-5, lida ao contrário), pessoas por
// regime, ausências (hoje, próximos 7 dias, na fila) e desligamentos com a data da trilha. Dados FICTÍCIOS, em memória.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AccessDeniedError } from '../../../src/server/core/shared/errors.js';
import { createManagerPanelService, hierarchyBelow } from '../../../src/server/core/manager-panel/manager-panel-service.js';

// u-dir gere FIC.A; em FIC.A está p-ger, ligada ao usuário u-ger, que gere FIC.B e FIC.C; em FIC.B está p-coord (u-coord),
// que gere FIC.D. Em FIC.D está p-volta, ligada a u-dir (ciclo: não pode repetir nem travar). FIC.X é de outro gestor.
const MANAGERS = [
  { costCenter: 'FIC.A', userId: 'u-dir' },
  { costCenter: 'FIC.B', userId: 'u-ger' },
  { costCenter: 'fic.c', userId: 'u-ger' },
  { costCenter: 'FIC.D', userId: 'u-coord' },
  { costCenter: 'FIC.X', userId: 'u-outro' },
];
const USERS = [
  { id: 'u-dir', collaboratorId: 'p-volta' },
  { id: 'u-ger', collaboratorId: 'p-ger' },
  { id: 'u-coord', collaboratorId: 'p-coord' },
  { id: 'u-outro', collaboratorId: null },
];
const person = (id, costCenter, extra = {}) => ({
  id,
  name: `Pessoa fictícia ${id}`,
  costCenter,
  status: 'active',
  employmentType: 'CLT',
  ...extra,
});
const PEOPLE = [
  person('p-ger', 'FIC.A'),
  person('p-a2', 'FIC.A', { status: 'on-leave' }),
  person('p-coord', 'FIC.B'),
  person('p-b2', 'FIC.B', { employmentType: 'PJ (teste)' }),
  person('p-c1', 'FIC.C'),
  person('p-volta', 'FIC.D'),
  person('p-d2', 'FIC.D', { status: 'terminated' }),
  person('p-d3', 'FIC.D', { status: 'terminated' }),
  person('p-x1', 'FIC.X'),
];

test('PG-TC-001 hierarquia: centros diretos e os abaixo pelos gestores da equipe (L8), sem repetir; ciclo para; maiúsculas não importam', () => {
  const centers = hierarchyBelow('u-dir', { managers: MANAGERS, users: USERS, people: PEOPLE });
  assert.deepEqual(
    [...centers.values()].map((item) => [item.code, item.depth]),
    [
      ['FIC.A', 1],
      ['FIC.B', 2],
      ['fic.c', 2],
      ['FIC.D', 3],
    ],
  );
  assert.deepEqual(
    [...hierarchyBelow('u-ger', { managers: MANAGERS, users: USERS, people: PEOPLE }).values()].map((item) => item.code),
    ['FIC.B', 'fic.c', 'FIC.D', 'FIC.A'], // p-volta (em FIC.D) é o usuário u-dir: o ramo dele também fica abaixo de u-ger
  );
  assert.equal(hierarchyBelow('u-sem-centro', { managers: MANAGERS, users: USERS, people: PEOPLE }).size, 0);
});

function setup({ allowed = true } = {}) {
  const absences = [
    { id: 'a1', collaboratorId: 'p-b2', typeId: 't1', from: '2027-02-08', to: '2027-02-12', status: 'approved' }, // hoje
    { id: 'a2', collaboratorId: 'p-c1', typeId: 't1', from: '2027-02-11', to: '2027-02-11', status: 'approved' }, // próximos dias
    { id: 'a3', collaboratorId: 'p-c1', typeId: 't1', from: '2027-02-20', to: '2027-02-20', status: 'approved' }, // depois dos 7 dias
    { id: 'a4', collaboratorId: 'p-x1', typeId: 't1', from: '2027-02-10', to: '2027-02-10', status: 'approved' }, // fora da hierarquia
  ];
  const pending = [
    { replay: { args: { input: { collaboratorId: 'p-ger', typeId: 't1', from: '2027-03-01', to: '2027-03-05' } } } },
    { replay: { args: { input: { collaboratorId: 'p-x1', typeId: 't1', from: '2027-03-01', to: '2027-03-01' } } } },
  ];
  const trail = [
    { entityId: 'p-d2', occurredAt: '2027-01-15T13:00:00.000Z', after: { status: 'terminated' } },
    { entityId: 'p-d3', occurredAt: '2027-02-01T02:00:00.000Z', after: { status: 'terminated' } }, // 31/01 em Brasília
  ];
  return createManagerPanelService({
    authorizer: {
      async ensure() {
        if (!allowed) throw new AccessDeniedError();
      },
    },
    managers: async () => MANAGERS,
    users: async () => USERS,
    collaborators: { list: async () => PEOPLE },
    absenceStore: { listAbsences: async () => absences },
    hrRecords: { list: async () => [{ id: 't1', name: 'Folga fictícia' }] },
    pendingAbsences: async () => pending,
    audit: { list: async ({ entityId }) => trail.filter((entry) => entry.entityId === entityId) },
    clock: () => new Date('2027-02-10T15:00:00.000Z'),
  });
}

test('PG-TC-002 painel: totais, regimes, ausências de hoje, próximos 7 dias e na fila só da hierarquia; vagas sem número', async () => {
  const panel = await setup().panel({ userId: 'u-dir' });
  assert.deepEqual([panel.today, panel.until], ['2027-02-10', '2027-02-17']);
  assert.deepEqual(panel.totals, { people: 6, active: 5, onLeave: 1, absentToday: 1, queued: 1, terminated: 2 });
  assert.deepEqual(panel.regimes, [
    { regime: 'CLT', active: 4, onLeave: 1 },
    { regime: 'PJ (teste)', active: 1, onLeave: 0 },
  ]);
  assert.deepEqual(
    panel.absentToday.map((item) => [item.collaboratorId, item.type, item.to]),
    [['p-b2', 'Folga fictícia', '2027-02-12']],
  );
  assert.deepEqual(
    panel.upcoming.map((item) => [item.collaboratorId, item.from]),
    [['p-c1', '2027-02-11']],
  );
  assert.deepEqual(
    panel.queued.map((item) => item.collaboratorId),
    ['p-ger'],
  );
  assert.deepEqual(
    panel.centers.map((item) => [item.code, item.direct, item.people]),
    [
      ['FIC.A', true, 2],
      ['FIC.B', false, 2],
      ['fic.c', false, 1],
      ['FIC.D', false, 1],
    ],
  );
  assert.equal(panel.vacancies, null);
});

test('PG-TC-003 desligamentos com a data da trilha (dia de Brasília), os mais recentes primeiro; sem permissão, nada', async () => {
  const panel = await setup().panel({ userId: 'u-dir' });
  assert.deepEqual(
    panel.terminations.map((item) => [item.collaboratorId, item.date]),
    [
      ['p-d3', '2027-01-31'],
      ['p-d2', '2027-01-15'],
    ],
  );
  const empty = await setup().panel({ userId: 'u-sem-centro' });
  assert.deepEqual([empty.centers.length, empty.totals.people], [0, 0]);
  await assert.rejects(setup({ allowed: false }).panel({ userId: 'u-dir' }), AccessDeniedError);
});
