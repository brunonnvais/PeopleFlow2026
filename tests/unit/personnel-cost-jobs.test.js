// Revisão do Thiago (18/11, N3): a tarefa que espera a escolha da competência não pode travar a importação para sempre.
// Serviço do custo com dependências FALSAS (sem banco, sem XML): só o caminho leitura → "confirmar" → expiração/cancelamento.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCostService, CONFIRM_TTL_MS, EXPIRED_MESSAGE } from '../../src/server/core/personnel-cost/cost-service.js';

const identity = { userId: 'u-dp', login: 'dp.ficticio' };
const other = { userId: 'u-ti', login: 'admin.ficticio' };

function serviceWithClock() {
  let now = Date.parse('2026-11-19T12:00:00Z');
  let next = 0;
  const service = createCostService({
    store: {},
    authorizer: { ensure: async () => {}, can: async () => true },
    gate: {},
    audit: {},
    approvals: {},
    // pacote com duas competências (fictício): a tarefa fica esperando a escolha
    readPackage: async () => ({
      events: [
        { type: 'S-1200', period: '2026-08' },
        { type: 'S-1200', period: '2026-08' },
        { type: 'S-1200', period: '2026-07' },
      ],
      packages: [],
    }),
    maxUploadBytes: 1024,
    collaborators: async () => [],
    companies: async () => [],
    valuePolicy: { mode: 'sealed', sealer: { seal: () => '', open: () => ({}) } },
    realDataGate: async () => ({ ready: true, missing: [] }),
    clock: () => new Date(now),
    newId: () => `job-${(next += 1)}`,
  });
  return { service, advance: (ms) => (now += ms) };
}

const upload = [{ name: 'a.zip', bytes: Buffer.from('x') }];

test('CP-TC-038 (N3) a espera da competência expira em 30 min e LIBERA a trava; antes disso, o próximo envio recebe "ocupado"', async () => {
  const { service, advance } = serviceWithClock();
  const job = await service.startImport(identity, upload, { correlationId: 'c1' });
  assert.equal((await service.settle(identity, job.id)).state, 'confirmar');

  await assert.rejects(service.startImport(other, upload, { correlationId: 'c2' }), { code: 'busy' });
  await assert.rejects(service.reserveUpload(other), { code: 'busy' }, 'a reserva (antes de ler o corpo) também vê a trava');

  advance(CONFIRM_TTL_MS + 1);
  // a limpeza vem ANTES da checagem da trava: o envio seguinte passa
  const second = await service.startImport(other, upload, { correlationId: 'c3' });
  assert.equal((await service.settle(other, second.id)).state, 'confirmar');
  const expired = service.jobStatus(identity, job.id);
  assert.deepEqual([expired.state, expired.error], ['expirada', EXPIRED_MESSAGE]);
  await assert.rejects(service.confirmCompetence(identity, job.id, '2026-08'), { code: 'not-waiting' }, 'expirada não grava');
});

test('CP-TC-039 (N2/N3) reserva antes do corpo: devolvida se a leitura falhar; consumida pela tarefa; cancelar libera a trava e só vale para quem enviou', async () => {
  const { service } = serviceWithClock();
  const dropped = await service.reserveUpload(identity);
  await assert.rejects(service.reserveUpload(other), { code: 'busy' });
  dropped.release(); // a conexão caiu durante a leitura
  dropped.release(); // de novo: sem efeito
  const reservation = await service.reserveUpload(identity);
  const job = await service.startImport(identity, upload, { correlationId: 'c1', reservation });
  reservation.release(); // a rota sempre devolve no fim: sem efeito, a tarefa ficou com a trava
  await assert.rejects(service.reserveUpload(other), { code: 'busy' });
  assert.equal((await service.settle(identity, job.id)).state, 'confirmar');

  await assert.rejects(service.cancelJob(other, job.id), { name: 'NotFoundError' }, 'só quem enviou');
  assert.equal((await service.cancelJob(identity, job.id)).state, 'cancelada');
  await assert.rejects(service.cancelJob(identity, job.id), { code: 'not-waiting' });
  (await service.reserveUpload(other)).release();

  // pedido inválido com a reserva na mão: a reserva é devolvida
  const held = await service.reserveUpload(identity);
  await assert.rejects(service.startImport(identity, upload, { correlationId: 'c4', mode: 'outro', reservation: held }), {
    code: 'invalid-mode',
  });
  (await service.reserveUpload(other)).release();
});
