// Onda 2 / B2b — contrato do repositório das leituras do RHiD (memória e MySQL). Dados FICTÍCIOS.
import assert from 'node:assert/strict';

export const justification = (id, overrides = {}) => ({
  justificationId: String(id),
  personId: '501',
  typeId: '1',
  start: '2027-03-09T00:00:00',
  end: '2027-03-09T23:59:59',
  approval: 'approved',
  excluded: false,
  ...overrides,
});

export function defineRhidStoreContracts(test, makeStore) {
  test('RHID-ST-001 contrato: a leitura é guardada com a trilha e relida igual', async () => {
    const store = await makeStore();
    const run = {
      id: 'leitura-ficticia-1',
      source: 'simulador',
      windowFrom: '2027-03-01',
      windowTo: '2027-03-31',
      startedAt: new Date('2027-04-01T08:00:00Z'),
      finishedAt: new Date('2027-04-01T08:00:05Z'),
      status: 'ok',
      counts: { devices: 2, punchesInserted: 7 },
      events: [{ at: '2027-04-01T08:00:01.000Z', step: 'equipamentos', status: 'ok', total: 2 }],
    };
    await store.saveRun(run);
    const back = await store.getRun(run.id);
    assert.equal(back.startedAt, '2027-04-01T08:00:00.000Z');
    assert.deepEqual(back.counts, run.counts);
    assert.deepEqual(back.events, run.events);
    assert.equal(await store.getRun('nao-existe'), null);
  });

  test('RHID-ST-002 contrato: justificativas entram por id; a mesma de novo não conta; mudança atualiza', async () => {
    const store = await makeStore();
    const seen1 = new Date('2027-04-01T08:00:00Z');
    const seen2 = new Date('2027-04-02T08:00:00Z');
    assert.equal(
      await store.saveJustifications([justification(9001), justification(9002, { end: null })], { runId: 'r1', seenAt: seen1 }),
      2,
    );
    assert.equal(await store.saveJustifications([justification(9001)], { runId: 'r2', seenAt: seen2 }), 0);
    assert.equal(await store.saveJustifications([justification(9001, { excluded: true })], { runId: 'r2', seenAt: seen2 }), 1);
    const list = await store.listJustifications();
    assert.deepEqual(
      list.map((item) => [item.justificationId, item.excluded, item.runId]),
      [
        ['9001', true, 'r2'],
        ['9002', false, 'r1'],
      ],
    );
    assert.equal(list[0].firstSeenAt, seen1.toISOString());
    assert.equal(list[0].updatedAt, seen2.toISOString());
    assert.equal(list[1].end, null);
  });
}
