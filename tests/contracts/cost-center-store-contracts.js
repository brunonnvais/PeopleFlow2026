// 1.1-A — Contrato do repositório da cópia dos centros de custo e do registro das sincronizações. A MESMA suíte roda em
// memória (testes rápidos) e no MySQL real (integração). Dados fictícios.
import { test } from 'node:test';
import assert from 'node:assert/strict';

export const fictitiousCenter = (code, overrides = {}) => ({
  code,
  companyCode: code.split('.')[0],
  companyName: 'Empresa Fictícia',
  branchCode: code.split('.')[1],
  branchName: 'Filial Fictícia',
  branchCnpj: '00000001000100',
  locationCode: code.split('.')[2],
  locationName: 'Local Fictício',
  activityCode: code.split('.')[3],
  activityName: 'Atividade Fictícia',
  status: 'ATIVO',
  sourceUpdatedAt: '2026-10-01T12:00:00.000Z',
  syncedAt: '2026-10-17T12:00:00.000Z',
  absentFromSource: false,
  ...overrides,
});

const run = (id, overrides = {}) => ({
  id,
  mode: 'full',
  trigger: 'scheduled',
  actorUserId: null,
  startedAt: '2026-10-17T12:00:00.000Z',
  finishedAt: '2026-10-17T12:00:01.500Z',
  status: 'ok',
  counts: { received: 1, inserted: 1, updated: 0, unchanged: 0, inactivated: 0, invalid: 0, absent: 0 },
  errors: [],
  message: null,
  ...overrides,
});

/** @param {string} label @param {() => Promise<{ store: object }>} createStore */
export function defineCostCenterStoreContracts(label, createStore) {
  test(`${label}: cópia — inclui, atualiza (mesmo código), lista em ordem de código, sem excluir; datas ISO`, async () => {
    const { store } = await createStore();
    assert.deepEqual(await store.list(), []);
    assert.equal(await store.latestSourceUpdate(), null);
    await store.upsert(fictitiousCenter('02.001.001.001'));
    await store.upsert(fictitiousCenter('01.001.001.001', { sourceUpdatedAt: '2026-10-02T08:30:00.250Z' }));
    await store.upsert(fictitiousCenter('02.001.001.001', { status: 'INATIVO', absentFromSource: true }));
    const list = await store.list();
    assert.deepEqual(
      list.map((record) => [record.code, record.status, record.absentFromSource]),
      [
        ['01.001.001.001', 'ATIVO', false],
        ['02.001.001.001', 'INATIVO', true],
      ],
    );
    assert.deepEqual(list[0], fictitiousCenter('01.001.001.001', { sourceUpdatedAt: '2026-10-02T08:30:00.250Z' }));
    assert.equal(await store.latestSourceUpdate(), '2026-10-02T08:30:00.250Z');
  });

  test(`${label}: registro — mais recente primeiro; última completa bem-sucedida ignora falhas e o outro tipo`, async () => {
    const { store } = await createStore();
    assert.equal(await store.lastSuccessfulRun('full'), null);
    await store.saveRun(run('r1', { startedAt: '2026-10-16T10:00:00.000Z' }));
    await store.saveRun(run('r2', { startedAt: '2026-10-17T09:00:00.000Z', mode: 'incremental' }));
    await store.saveRun(run('r3', { startedAt: '2026-10-17T10:00:00.000Z', status: 'failed', errors: [{ code: null, reason: 'x' }] }));
    await store.saveRun(run('r4', { startedAt: '2026-10-16T11:00:00.000Z', status: 'partial', actorUserId: 'u-admin', trigger: 'manual' }));
    assert.deepEqual(
      (await store.listRuns()).map((item) => item.id),
      ['r3', 'r2', 'r4', 'r1'],
    );
    assert.equal((await store.lastSuccessfulRun('full')).id, 'r4');
    assert.equal((await store.lastSuccessfulRun('incremental')).id, 'r2');
    const saved = (await store.listRuns()).find((item) => item.id === 'r3');
    assert.deepEqual(saved, run('r3', { startedAt: '2026-10-17T10:00:00.000Z', status: 'failed', errors: [{ code: null, reason: 'x' }] }));
  });
}
