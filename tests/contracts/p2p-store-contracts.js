// AK-4 — Contrato do repositório do P2P (pontos, eventos de acesso, leituras). A MESMA suíte roda em memória (testes rápidos)
// e no MySQL real (integração). Dados fictícios.
import { test } from 'node:test';
import assert from 'node:assert/strict';

export const fictitiousEvent = (eventId, overrides = {}) => ({
  eventId,
  kind: eventId.startsWith('invite-') ? 'invite' : 'resident',
  occurredAt: new Date('2026-11-16T10:58:00.000Z'),
  p2pPersonId: 'person-501',
  externalEmployeeId: eventId.startsWith('invite-') ? null : '9001',
  unitId: '90',
  local: 'LOCAL-FICT-A',
  accessPointId: 'fx-9001',
  direction: 'entry',
  result: 'granted',
  passage: 'pedestrian',
  ...overrides,
});

const point = (accessPointId, overrides = {}) => ({
  accessPointId,
  unitId: '90',
  code: 'CATRACA FICTICIA',
  name: 'CATRACA FICTICIA',
  direction: 'entry',
  passage: 'pedestrian',
  ...overrides,
});

/** @param {string} label @param {() => Promise<{ store: object }>} createStore */
export function defineP2pStoreContracts(label, createStore) {
  test(`${label}: P2P — o mesmo event_id não duplica e o evento gravado não muda numa releitura`, async () => {
    const { store } = await createStore();
    const first = await store.insertEvents([fictitiousEvent('resident-1'), fictitiousEvent('invite-2')], {
      readRunId: 'run-1',
      receivedAt: '2026-11-26T12:00:00.000Z',
    });
    assert.equal(first, 2);

    const again = await store.insertEvents([fictitiousEvent('resident-1', { result: 'denied' }), fictitiousEvent('resident-3')], {
      readRunId: 'run-2',
      receivedAt: '2026-11-26T12:10:00.000Z',
    });
    assert.equal(again, 1, 'só o evento novo entra');
    assert.equal(await store.insertEvents([], { readRunId: 'run-3', receivedAt: '2026-11-26T12:20:00.000Z' }), 0);

    const events = await store.listEvents();
    assert.deepEqual(
      events.map((item) => item.eventId),
      ['invite-2', 'resident-1', 'resident-3'],
    );
    const kept = events.find((item) => item.eventId === 'resident-1');
    assert.equal(kept.result, 'granted', 'a releitura não altera o evento já gravado');
    assert.equal(kept.readRunId, 'run-1');
    assert.equal(kept.occurredAt, '2026-11-16T10:58:00.000Z');
    assert.equal(kept.linkStatus, 'pending', 'a ligação com o cadastro (AK-5) vem depois');
    assert.equal(kept.collaboratorId, null);
    assert.equal(events.find((item) => item.eventId === 'invite-2').externalEmployeeId, null);
    for (const item of events) assert.ok(!('plate' in item) && !('vehicle' in item), 'sem placa (minimização)');
  });

  test(`${label}: P2P — pontos incluídos e atualizados pelo access_point_id`, async () => {
    const { store } = await createStore();
    await store.saveAccessPoints([point('fx-9002'), point('fx-9001')], '2026-11-26T12:00:00.000Z');
    await store.saveAccessPoints([point('fx-9001', { name: 'CATRACA FICTICIA NOVA', direction: 'unknown' })], '2026-11-26T13:00:00.000Z');
    const points = await store.listAccessPoints();
    assert.deepEqual(
      points.map((item) => [item.accessPointId, item.name, item.direction, item.syncedAt]),
      [
        ['fx-9001', 'CATRACA FICTICIA NOVA', 'unknown', '2026-11-26T13:00:00.000Z'],
        ['fx-9002', 'CATRACA FICTICIA', 'entry', '2026-11-26T12:00:00.000Z'],
      ],
    );
  });

  test(`${label}: P2P — registro da leitura (janela, quantidades, falhas sem dado pessoal)`, async () => {
    const { store } = await createStore();
    const run = {
      id: '00000000-0000-4000-8000-000000000001',
      source: 'simulador',
      trigger: 'manual',
      windowFrom: '2026-11-16T03:00:00.000Z',
      windowTo: '2026-11-23T03:00:00.000Z',
      startedAt: '2026-11-26T12:00:00.000Z',
      finishedAt: null,
      status: 'running',
      counts: {},
      errors: [],
      message: null,
    };
    await store.saveRun(run);
    await store.saveRun({
      ...run,
      finishedAt: '2026-11-26T12:00:02.000Z',
      status: 'ok',
      counts: { pages: 2, received: 15, inserted: 14, duplicates: 0, invalid: 1 },
      errors: [{ eventId: 'resident-x', reason: 'occurred_at ausente ou sem fuso (ISO 8601 com offset).' }],
    });
    const saved = await store.getRun(run.id);
    assert.equal(saved.status, 'ok');
    assert.equal(saved.finishedAt, '2026-11-26T12:00:02.000Z');
    assert.equal(saved.windowTo, '2026-11-23T03:00:00.000Z');
    assert.deepEqual(saved.counts, { pages: 2, received: 15, inserted: 14, duplicates: 0, invalid: 1 });
    assert.equal(saved.errors.length, 1);
    assert.equal(await store.getRun('00000000-0000-4000-8000-000000000099'), null);
  });

  test(`${label}: P2P — O3-3 filtro por período e sem ligação; ligação gravada sem mudar o evento; leituras mais recentes primeiro`, async () => {
    const { store } = await createStore();
    await store.insertEvents(
      [
        fictitiousEvent('resident-10', { occurredAt: new Date('2026-12-01T11:00:00.000Z') }),
        fictitiousEvent('resident-11', { occurredAt: new Date('2026-12-02T11:00:00.000Z') }),
        fictitiousEvent('resident-12', { occurredAt: new Date('2026-12-03T11:00:00.000Z') }),
      ],
      { readRunId: 'run-1', receivedAt: '2026-12-03T12:00:00.000Z' },
    );
    const window = await store.listEvents({ from: '2026-12-02T00:00:00.000Z', to: '2026-12-03T23:59:59.999Z' });
    assert.deepEqual(
      window.map((item) => item.eventId),
      ['resident-11', 'resident-12'],
    );

    await store.setLinks([
      { eventId: 'resident-10', collaboratorId: '00000000-0000-4000-8000-0000000000c1', linkStatus: 'linked' },
      { eventId: 'resident-11', collaboratorId: null, linkStatus: 'ambiguous' },
    ]);
    const unlinked = await store.listEvents({ unlinkedOnly: true });
    assert.deepEqual(
      unlinked.map((item) => [item.eventId, item.linkStatus]),
      [
        ['resident-11', 'ambiguous'],
        ['resident-12', 'pending'],
      ],
    );
    const linked = (await store.listEvents()).find((item) => item.eventId === 'resident-10');
    assert.equal(linked.collaboratorId, '00000000-0000-4000-8000-0000000000c1');
    assert.equal(linked.externalEmployeeId, '9001');
    assert.equal(linked.occurredAt, '2026-12-01T11:00:00.000Z');

    const base = { source: 'simulador', trigger: 'manual', windowFrom: '2026-12-01T00:00:00.000Z', windowTo: '2026-12-02T00:00:00.000Z' };
    const ids = ['00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2'];
    await store.saveRun({
      ...base,
      id: ids[0],
      startedAt: '2026-12-02T10:00:00.000Z',
      finishedAt: null,
      status: 'ok',
      counts: {},
      errors: [],
    });
    await store.saveRun({
      ...base,
      id: ids[1],
      startedAt: '2026-12-02T11:00:00.000Z',
      finishedAt: null,
      status: 'ok',
      counts: {},
      errors: [],
    });
    const runs = await store.listRuns({ limit: 5 });
    assert.deepEqual(
      runs.map((run) => run.id),
      [ids[1], ids[0]],
    );
  });
}
