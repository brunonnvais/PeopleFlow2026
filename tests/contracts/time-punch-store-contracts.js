// Onda 2 / B2 — Contrato do repositório de marcações do ponto: o mesmo para o adaptador em memória (testes rápidos) e o
// Prisma (MySQL 8.4). Dados FICTÍCIOS.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { syntheticCpf } from '../helpers/synthetic.js';

const key = (text) => createHash('sha256').update(text).digest('hex');
const CPF = syntheticCpf('900000009');

export const punchRecord = (n, overrides = {}) => ({
  key: key(`afd|REPFICT|${n}`),
  sourceKind: 'afd',
  repNumber: 'REPFICT',
  nsr: n,
  occurredAt: new Date(Date.UTC(2027, 2, 8, 10, n)),
  cpf: CPF,
  companyCode: '91',
  collaboratorId: n % 2 === 0 ? 'col-a' : null,
  linkStatus: n % 2 === 0 ? 'linked' : 'not-found',
  markKind: null,
  markSource: null,
  collector: '04',
  online: true,
  ...overrides,
});

const fileOf = (id, fingerprint) => ({
  id,
  fingerprint,
  kind: 'afd',
  origin: 'synthetic',
  companyCode: '91',
  content: '0000000001 conteúdo fictício',
  stagedBy: 'u-rh',
  stagedAt: new Date('2027-04-02T12:00:00.000Z'),
  status: 'pending',
});

/**
 * @param {(name: string, fn: () => Promise<void>) => void} test
 * @param {() => Promise<object>} createStore repositório vazio a cada contrato
 */
export function defineTimePunchStoreContracts(test, createStore) {
  test('contrato de marcações: arquivo em espera, depois importado; procura pela impressão digital só acha o importado', async () => {
    const store = await createStore();
    const fingerprint = key('arquivo-1');
    await store.stageFile(fileOf('f1', fingerprint));
    assert.equal((await store.getFile('f1')).status, 'pending');
    assert.equal(await store.findImportedByFingerprint(fingerprint), null);
    await store.finishFile('f1', { totals: { new: 2 }, importedAt: new Date('2027-04-02T13:00:00.000Z') });
    const file = await store.getFile('f1');
    assert.deepEqual([file.status, file.totals, file.importedAt], ['imported', { new: 2 }, '2027-04-02T13:00:00.000Z']);
    assert.deepEqual(await store.findImportedByFingerprint(fingerprint), { id: 'f1', importedAt: '2027-04-02T13:00:00.000Z' });
    assert.equal(await store.getFile('nao-existe'), null);
  });

  test('contrato de marcações: grava só chaves novas; a já gravada nunca muda; existingKeys devolve as gravadas', async () => {
    const store = await createStore();
    await store.stageFile(fileOf('f1', key('a')));
    const first = [punchRecord(1), punchRecord(2)];
    assert.equal(await store.insertPunches(first, { fileId: 'f1', importedAt: new Date('2027-04-02T13:00:00.000Z') }), 2);
    // a mesma chave com outro conteúdo (e outra nova): só a nova entra; a antiga continua como estava
    const again = [punchRecord(1, { collaboratorId: 'col-x', linkStatus: 'linked' }), punchRecord(3)];
    assert.equal(await store.insertPunches(again, { fileId: 'f1', importedAt: new Date('2027-04-02T14:00:00.000Z') }), 1);
    const all = await store.listPunches();
    assert.equal(all.length, 3);
    const one = all.find((item) => item.nsr === 1);
    assert.deepEqual([one.collaboratorId, one.linkStatus, one.importedAt], [null, 'not-found', '2027-04-02T13:00:00.000Z']);
    assert.equal(one.occurredAt, '2027-03-08T10:01:00.000Z');
    assert.equal(one.cpf, CPF);
    assert.equal(await store.maxNsr('REPFICT'), 3);
    assert.equal(await store.maxNsr('OUTRO-REP'), 0);
    const keys = await store.existingKeys([punchRecord(1).key, punchRecord(9).key]);
    assert.deepEqual([...keys], [punchRecord(1).key]);
  });

  test('contrato de marcações (B5): filtro por colaborador e instantes; período coberto por empresa; justificativa única por dia e ocorrência', async () => {
    const store = await createStore();
    await store.stageFile(fileOf('f1', key('b5')));
    const at = { fileId: 'f1', importedAt: new Date('2027-04-02T13:00:00.000Z') };
    await store.insertPunches([punchRecord(2), punchRecord(4), punchRecord(5), punchRecord(6, { companyCode: '92' })], at);
    const mine = await store.listPunches({
      collaboratorId: 'col-a',
      fromInstant: '2027-03-08T10:03:00.000Z',
      toInstant: '2027-03-08T10:06:00.000Z',
    });
    assert.deepEqual(
      mine.map((item) => item.nsr),
      [4, 6],
    );
    assert.deepEqual(await store.coverage('91'), { from: '2027-03-08T10:02:00.000Z', to: '2027-03-08T10:05:00.000Z' });
    assert.equal(await store.coverage('99'), null);

    const justification = {
      id: 'j1',
      collaboratorId: 'col-a',
      date: '2027-03-08',
      kind: 'atraso',
      reasonId: 'm1',
      requestId: 'r1',
      requestedBy: 'u-gestor',
      approvedAt: new Date('2027-04-03T12:00:00.000Z'),
    };
    await store.insertJustification(justification);
    await assert.rejects(() => store.insertJustification({ ...justification, id: 'j2' }));
    await store.insertJustification({ ...justification, id: 'j3', kind: 'falta' });
    const list = await store.listJustifications({ collaboratorId: 'col-a' });
    assert.deepEqual(
      list.map((item) => [item.id, item.kind, item.approvedAt]),
      [
        ['j1', 'atraso', '2027-04-03T12:00:00.000Z'],
        ['j3', 'falta', '2027-04-03T12:00:00.000Z'],
      ],
    );
    assert.deepEqual(await store.listJustifications({ collaboratorId: 'outro' }), []);
  });

  test('contrato de marcações (AEJ × AFD): completeRep só completa o REP de código do arquivo; REP conhecido nunca muda', async () => {
    const store = await createStore();
    const at = { fileId: 'arq-aej', importedAt: new Date('2027-04-02T12:00:00.000Z') };
    const fromAej = punchRecord(1, { key: key('aej|AEJ-REP-7|x'), sourceKind: 'aej', repNumber: 'AEJ-REP-7', nsr: null });
    const known = punchRecord(2, { key: key('aej|REPFICT|y'), sourceKind: 'aej' });
    assert.equal(await store.insertPunches([fromAej, known], at), 2);
    assert.equal(
      await store.completeRep([
        { key: fromAej.key, repNumber: 'REPAFD', nsr: 41 },
        { key: known.key, repNumber: 'OUTRO', nsr: 42 },
        { key: key('nenhuma'), repNumber: 'REPAFD', nsr: 43 },
      ]),
      1,
    );
    const byKey = new Map((await store.listPunches()).map((p) => [p.key, p]));
    assert.equal(byKey.get(fromAej.key).repNumber, 'REPAFD');
    assert.equal(byKey.get(fromAej.key).nsr, 41);
    assert.equal(byKey.get(known.key).repNumber, 'REPFICT');
    assert.equal(await store.completeRep([{ key: fromAej.key, repNumber: 'OUTRO', nsr: 1 }]), 0); // já completado
  });

  test('contrato de marcações (P-150): horário do dia e registros 07 do AEJ; só chave nova entra; filtro por colaborador e dias', async () => {
    const store = await createStore();
    const at = { fileId: 'arq-aej', importedAt: new Date('2027-04-02T12:00:00.000Z') };
    const day = (date, collaboratorId = 'col-a') => ({
      key: key(`aej-dia|91|${CPF}|${date}|${collaboratorId}`),
      companyCode: '91',
      cpf: CPF,
      collaboratorId,
      date,
      scheduleCode: 'H1',
      durationMinutes: 480,
      pairs: [
        { entry: '08:00', exit: '12:00' },
        { entry: '13:00', exit: '17:00' },
      ],
    });
    assert.equal(await store.insertJournalDays([day('2027-03-08'), day('2027-03-09'), day('2027-03-09', null)], at), 3);
    assert.equal(await store.insertJournalDays([{ ...day('2027-03-08'), scheduleCode: 'OUTRO' }], at), 0); // nunca muda
    const days = await store.listJournalDays({ collaboratorId: 'col-a', from: '2027-03-09', to: '2027-03-31' });
    assert.deepEqual(days, [
      {
        collaboratorId: 'col-a',
        date: '2027-03-09',
        scheduleCode: 'H1',
        durationMinutes: 480,
        pairs: [
          { entry: '08:00', exit: '12:00' },
          { entry: '13:00', exit: '17:00' },
        ],
      },
    ]);
    assert.equal((await store.listJournalDays({ from: '2027-03-08', to: '2027-03-08' })).length, 1);

    const absence = (date, code, extra = {}) => ({
      key: key(`aej-ausencia|91|${CPF}|${date}|${code}`),
      companyCode: '91',
      cpf: CPF,
      collaboratorId: 'col-a',
      date,
      code,
      minutes: null,
      bankMove: null,
      ...extra,
    });
    const absences = [absence('2027-03-07', '1'), absence('2027-03-10', '2'), absence('2027-03-11', '3', { minutes: 30, bankMove: '1' })];
    assert.equal(await store.insertAejAbsences(absences, at), 3);
    assert.equal(await store.insertAejAbsences(absences, at), 0);
    assert.deepEqual(
      (await store.listAejAbsences({ collaboratorId: 'col-a', from: '2027-03-08', to: '2027-03-31' })).map((item) => [
        item.date,
        item.code,
        item.minutes,
        item.bankMove,
      ]),
      [
        ['2027-03-10', '2', null, null],
        ['2027-03-11', '3', 30, '1'],
      ],
    );
    assert.deepEqual(await store.listAejAbsences({ collaboratorId: 'outro' }), []);
  });
}
