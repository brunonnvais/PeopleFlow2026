// Onda 2 / B2 (05; D28; D55) — Leitor do AFD e do AEJ (Portaria 671) e importação das marcações: prévia, vínculo CPF +
// empresa, tudo ou nada, reimportação sem duplicar, aprovação na fila (etapa do DP) e dado real bloqueado até a P-151.
// Arquivos 100% FICTÍCIOS gerados por tests/helpers/punch-files.js (empregador, REP, CPFs e horários inventados).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FICT_CNPJ, FICT_CPFS, FICT_REP, buildAej, buildAfd } from '../../helpers/punch-files.js';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { sequentialIds } from '../../helpers/synthetic.js';
import { cpfOfField, parseNormDateTime, readAfd } from '../../../src/server/core/time-clock/afd-reader.js';
import { readAej } from '../../../src/server/core/time-clock/aej-reader.js';
import {
  companyOfEmployer,
  createPunchImportService,
  detectKind,
  planPunchImport,
  punchImportExecutor,
  PUNCH_MODULE,
} from '../../../src/server/core/time-clock/punch-import.js';
import { createMemoryTimePunchStore } from '../../../src/server/adapters/memory/memory-time-punch-store.js';
import { isValidCnpj } from '../../../src/server/core/companies/inscriptions.js';
import { AccessDeniedError, PendingApprovalError, PendingDecisionError, ValidationError } from '../../../src/server/core/shared/errors.js';

const [CPF_A, CPF_B, CPF_C] = FICT_CPFS;
const COMPANIES = [
  // formato de "Empresas do grupo" (1.1-A14): estabelecimento CNPJ completo
  { code: '91', cnpjRoot: FICT_CNPJ.slice(0, 8), employerCpf: null, establishmentType: 'cnpj', establishment: FICT_CNPJ },
  { code: '92', cnpjRoot: '92000000', employerCpf: null, establishmentType: 'cnpj', establishment: '92000000000100' },
];
const COLLABORATORS = [
  { id: 'col-a', cpf: CPF_A, companyCode: '91' },
  { id: 'col-b', cpf: CPF_B, companyCode: '92' }, // mesmo CPF existe, mas em OUTRA empresa: não liga (D55)
];
const afdPunches = [
  { nsr: 1, at: '2027-03-08T07:58:00-0300', cpf: CPF_A },
  { nsr: 2, at: '2027-03-08T12:01:00-0300', cpf: CPF_A, cpfField: `${CPF_A} ` }, // 11 dígitos + espaço (visto no exemplo)
  { nsr: 3, at: '2027-03-08T08:10:00-0300', cpf: CPF_B },
  { nsr: 4, at: '2027-03-08T08:15:00-0300', cpf: CPF_C, type: 3 },
];

test('PT-TC-001 AFD: cabeçalho, marcações tipo 3 e 7, trailer conferido, assinatura; tipo 5 só contado (sem nome)', () => {
  assert.equal(isValidCnpj(FICT_CNPJ), true);
  const parsed = readAfd(buildAfd({ punches: afdPunches.map((p) => ({ ...p, nsr: p.nsr + 1 })), employees: 1 }));
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.header.employer.id, FICT_CNPJ);
  assert.equal(parsed.header.repNumber, FICT_REP);
  assert.deepEqual(parsed.header.period, { from: '2027-03-01', to: '2027-03-31' });
  assert.equal(parsed.header.layoutVersion, '003');
  assert.equal(parsed.counts[5], 1);
  assert.equal(parsed.counts[7], 3);
  assert.equal(parsed.counts[3], 1);
  assert.equal(parsed.signature, true);
  assert.deepEqual(
    parsed.punches.map((p) => [p.nsr, p.cpf, p.recordType]),
    [
      [2, CPF_A, 7],
      [3, CPF_A, 7],
      [4, CPF_B, 7],
      [5, CPF_C, 3],
    ],
  );
  assert.equal(parsed.punches[0].occurredAt.toISOString(), '2027-03-08T10:58:00.000Z');
  assert.equal(parsed.punches[0].collector, '04');
  assert.equal(parsed.punches[0].online, true);
  // nenhum campo de nome sai do leitor
  assert.doesNotMatch(JSON.stringify(parsed), /NOME FICTICIO/);
});

test('PT-TC-002 AFD: erros de estrutura com a linha e o motivo, nunca o conteúdo', () => {
  const broken = buildAfd({
    punches: [
      { nsr: 2, at: '2027-03-08T07:58:00-0300', cpf: CPF_A },
      { nsr: 2, at: '2027-03-08T08:00:00-0300', cpf: CPF_A }, // NSR repetido
      { nsr: 3, at: '2027-02-30T08:00:00-0300', cpf: CPF_A }, // data inexistente
      { nsr: 4, at: '2027-03-08T08:00:00-0300', cpf: '12345678900', cpfField: '012345678900' }, // CPF inválido
    ],
  });
  const parsed = readAfd(broken);
  assert.deepEqual(
    parsed.errors.map((e) => [e.line, e.code]),
    [
      [3, 'nsr-out-of-order'],
      [4, 'invalid-date-time'],
      [5, 'invalid-cpf'],
    ],
  );
  assert.doesNotMatch(JSON.stringify(parsed.errors), /12345678900|2027-02-30/);

  assert.equal(readAfd(buildAfd({ punches: afdPunches, trailer: `999999999${'0'.repeat(54)}9` })).errors.at(-1).code, 'trailer-mismatch');
  assert.equal(readAfd(buildAfd({ punches: afdPunches, signature: null })).notices[0].code, 'no-signature-line');
  assert.equal(readAfd('lixo\r\n').errors[0].code, 'missing-header');
  const truncated = buildAfd({ punches: afdPunches }).replace(/\r\n999999999.*$/s, '\r\n');
  assert.equal(readAfd(truncated).errors.at(-1).code, 'missing-trailer');
  const lines = buildAfd({ punches: afdPunches }).split('\r\n');
  lines[1] = lines[1].slice(0, 136); // marcação tipo 7 com 136 posições
  assert.equal(readAfd(lines.join('\r\n')).errors[0].code, 'invalid-length');
  // LF sozinho também é aceito
  assert.deepEqual(readAfd(buildAfd({ punches: afdPunches, eol: '\n' })).errors, []);
});

test('PT-TC-003 data e hora e CPF da norma', () => {
  assert.equal(parseNormDateTime('2027-03-08T07:58:00-0300').toISOString(), '2027-03-08T10:58:00.000Z');
  assert.equal(parseNormDateTime('2027-03-08 07:58:00-0300'), null);
  assert.equal(parseNormDateTime('2027-02-29T07:58:00-0300'), null);
  assert.equal(cpfOfField(`0${CPF_A}`), CPF_A);
  assert.equal(cpfOfField(`${CPF_A} `), CPF_A);
  assert.equal(cpfOfField('000000000000'), null);
});

test('PT-TC-004 AEJ: vínculos (sem nome), marcações E/S/D com fonte, ausências, trailer conferido; motivo vira só "tem motivo"', () => {
  const text = buildAej({
    bonds: [
      { id: '1', cpf: CPF_A },
      { id: '2', cpf: CPF_C },
    ],
    punches: [
      { bond: '1', at: '2027-03-08T07:58:00-0300', kind: 'E' },
      { bond: '1', at: '2027-03-08T12:00:00-0300', kind: 'S' },
      { bond: '2', at: '2027-03-08T08:30:00-0300', kind: 'D', source: 'I', reason: 'MOTIVO FICTICIO COM DADO' },
    ],
    absences: [{ bond: '2', code: '2', date: '2027-03-09' }],
  });
  const parsed = readAej(text);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.header.layoutVersion, '002');
  assert.deepEqual(
    parsed.punches.map((p) => [p.cpf, p.kind, p.source, p.hasReason, p.repNumber]),
    [
      [CPF_A, 'E', 'O', false, FICT_REP],
      [CPF_A, 'S', 'O', false, FICT_REP],
      [CPF_C, 'D', 'I', true, FICT_REP],
    ],
  );
  assert.deepEqual(parsed.absences, [{ bondId: '2', code: '2', date: '2027-03-09', minutes: null, bankType: null, cpf: CPF_C }]);
  assert.doesNotMatch(JSON.stringify(parsed), /NOME FICTICIO|MOTIVO FICTICIO/);
});

test('PT-TC-005 AEJ: vínculo desconhecido, tipo de marcação fora da norma, trailer que não confere; REP fora do 02 só avisa', () => {
  const parsed = readAej(
    buildAej({
      bonds: [{ id: '1', cpf: CPF_A }],
      punches: [
        { bond: '9', at: '2027-03-08T07:58:00-0300' },
        { bond: '1', at: '2027-03-08T07:58:00-0300', rep: '7' },
        { bond: '1', at: '2027-03-08T07:58:00-0300', kind: 'X' },
      ],
      trailer: '99|1|1|1|1|9|0|0|1',
    }),
  );
  assert.deepEqual(
    parsed.errors.map((e) => e.code),
    ['unknown-bond', 'invalid-mark-kind', 'trailer-mismatch'],
  );
  // P-150 (10/12): o RHiD real cita REPs fora do registro 02 — a marcação entra com o código do arquivo e a prévia avisa
  assert.deepEqual(
    parsed.notices.map((n) => n.code),
    ['unknown-rep'],
  );
  assert.ok(parsed.punches.some((p) => p.repNumber === 'AEJ-REP-7'));
});

test('PT-TC-020 P-150: 04 vira horário (pares hhmm, minutos); cada dia ganha o horário da 1ª entrada; 06 com 3 campos', () => {
  const parsed = readAej(
    buildAej({
      bonds: [
        { id: '1', cpf: CPF_A },
        { id: '2', cpf: CPF_C },
      ],
      schedules: ['04|H1|480|0800|1200|1300|1700', '04|N1|360|2200|0400||'],
      punches: [
        { bond: '1', at: '2027-03-08T08:03:00-0300', kind: 'E', seq: 1, schedule: 'H1' },
        { bond: '1', at: '2027-03-08T12:00:00-0300', kind: 'S', seq: 1, schedule: '' },
        { bond: '1', at: '2027-03-08T13:00:00-0300', kind: 'E', seq: 2, schedule: '' },
        { bond: '2', at: '2027-03-08T22:00:00-0300', kind: 'E', seq: 1, schedule: 'N1' },
      ],
    }),
  );
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(
    parsed.schedules.map((item) => [item.code, item.durationMinutes, item.pairs.map((pair) => `${pair.entry}-${pair.exit}`)]),
    [
      ['H1', 480, ['08:00-12:00', '13:00-17:00']],
      ['N1', 360, ['22:00-04:00']],
    ],
  );
  assert.deepEqual(
    parsed.days.map((day) => [day.cpf, day.date, day.scheduleCode]),
    [
      [CPF_A, '2027-03-08', 'H1'],
      [CPF_C, '2027-03-08', 'N1'],
    ],
  );
  const withRegistration = readAej(
    buildAej({ bonds: [{ id: '1', cpf: CPF_A }] })
      .replace('08|', '06|1|MAT-FIC-1\r\n08|')
      .replace(/99\|1\|1\|1\|1\|0\|0\|/, '99|1|1|1|1|0|1|'),
  );
  assert.deepEqual(withRegistration.errors, []);
  assert.deepEqual(withRegistration.registrations, { 1: { esocial: 'MAT-FIC-1', payroll: null } });
});

test('PT-TC-021 P-150: 04 fora do formato, marcação com horário que não existe, dois horários no mesmo dia → erro', () => {
  const parsed = readAej(
    buildAej({
      bonds: [{ id: '1', cpf: CPF_A }],
      schedules: ['04|H1|480|08:00|12:00', '04|H2|480|0800|1200', '04|H3|480|0900|1300'],
      punches: [
        { bond: '1', at: '2027-03-08T08:00:00-0300', kind: 'E', seq: 1, schedule: 'H9' },
        { bond: '1', at: '2027-03-09T08:00:00-0300', kind: 'E', seq: 1, schedule: 'H2' },
        { bond: '1', at: '2027-03-09T13:00:00-0300', kind: 'E', seq: 1, schedule: 'H3' },
      ],
    }),
  );
  assert.deepEqual(
    parsed.errors.map((e) => e.code),
    ['invalid-schedule', 'unknown-schedule', 'conflicting-schedule'],
  );
});

test('PT-TC-022 P-150: 07 com os códigos da norma (1 DSR, 2 falta, 3 banco de horas, 4 folga de feriado); 3 exige minutos e movimento', () => {
  const ok = readAej(
    buildAej({
      bonds: [{ id: '1', cpf: CPF_A }],
      absences: [
        { bond: '1', code: '1', date: '2027-03-07' },
        { bond: '1', code: '2', date: '2027-03-08' },
        { bond: '1', code: '3', date: '2027-03-09', minutes: 30, move: '1' },
        { bond: '1', code: '4', date: '2027-03-10' },
      ],
    }),
  );
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(
    ok.absences.map((a) => [a.code, a.minutes, a.bankType]),
    [
      ['1', null, null],
      ['2', null, null],
      ['3', 30, '1'],
      ['4', null, null],
    ],
  );
  const wrong = readAej(
    buildAej({
      bonds: [{ id: '1', cpf: CPF_A }],
      absences: [
        { bond: '1', code: '5', date: '2027-03-07' },
        { bond: '1', code: '3', date: '2027-03-09' },
      ],
    }),
  );
  assert.deepEqual(
    wrong.errors.map((e) => e.code),
    ['invalid-absence', 'invalid-hour-bank'],
  );
});

test('PT-TC-006 empresa pelo empregador do cabeçalho (CNPJ completo), nunca pela raiz; arquivo de outra empresa é recusado', () => {
  assert.equal(companyOfEmployer({ idType: 'cnpj', id: FICT_CNPJ }, COMPANIES).code, '91');
  assert.equal(companyOfEmployer({ idType: 'cnpj', id: '91000000000228' }, COMPANIES), null); // mesma raiz, outra filial
  const plan = planPunchImport({
    parsed: readAfd(buildAfd({ punches: afdPunches, employer: '93000000000100' })),
    companies: COMPANIES,
    collaborators: COLLABORATORS,
    existingKeys: new Set(),
  });
  assert.equal(plan.ok, false);
  assert.equal(plan.errors[0].code, 'unknown-employer');
  assert.equal(plan.records.length, 0);
});

test('PT-TC-007 prévia: vínculo CPF + empresa; CPF de outra empresa não liga; sem colaborador vira "not-found" com CPF mascarado', () => {
  const plan = planPunchImport({
    parsed: readAfd(buildAfd({ punches: afdPunches })),
    companies: COMPANIES,
    collaborators: COLLABORATORS,
    existingKeys: new Set(),
  });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.totals, {
    punches: 4,
    new: 4,
    alreadyImported: 0,
    repeatedInFile: 0,
    linked: 2,
    notFound: 2,
    people: 3,
    peopleNotFound: 2,
    fromAej: 0,
    repCompleted: 0,
  });
  assert.deepEqual(
    plan.records.map((r) => [r.collaboratorId, r.linkStatus]),
    [
      ['col-a', 'linked'],
      ['col-a', 'linked'],
      [null, 'not-found'],
      [null, 'not-found'],
    ],
  );
  assert.equal(plan.notFound.length, 2);
  for (const item of plan.notFound) assert.match(item.cpf, /^\*\*\*\.\d{3}\.\d{3}-\*\*$/);
  assert.doesNotMatch(JSON.stringify(plan.notFound), new RegExp(`${CPF_B}|${CPF_C}`));
});

test('PT-TC-008 sem duplicar: chave REP + NSR (AFD) e REP + CPF + horário (AEJ); o que já existe não entra', () => {
  const parsed = readAfd(buildAfd({ punches: afdPunches }));
  const first = planPunchImport({ parsed, companies: COMPANIES, collaborators: COLLABORATORS, existingKeys: new Set() });
  const existing = new Set(first.records.slice(0, 3).map((r) => r.key));
  const again = planPunchImport({ parsed, companies: COMPANIES, collaborators: COLLABORATORS, existingKeys: existing });
  assert.equal(again.totals.new, 1);
  assert.equal(again.totals.alreadyImported, 3);

  // AEJ com a mesma marcação duas vezes: conta uma
  const aej = readAej(
    buildAej({
      bonds: [{ id: '1', cpf: CPF_A }],
      punches: [
        { bond: '1', at: '2027-03-08T07:58:00-0300' },
        { bond: '1', at: '2027-03-08T07:58:00-0300' },
      ],
    }),
  );
  const plan = planPunchImport({ parsed: aej, companies: COMPANIES, collaborators: COLLABORATORS, existingKeys: new Set() });
  assert.equal(plan.totals.new, 1);
  assert.equal(plan.totals.repeatedInFile, 1);
  assert.equal(detectKind(buildAej()), 'aej');
  assert.equal(detectKind(buildAfd()), 'afd');
  assert.equal(detectKind('nome;cpf'), null);
});

async function setup({ allowRealData = async () => false } = {}) {
  const env = await createApprovalWorld();
  const store = env.world.track(createMemoryTimePunchStore());
  const service = createPunchImportService({
    store,
    companies: async () => COMPANIES,
    collaborators: async () => COLLABORATORS,
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    transaction: env.world.transaction,
    clock: () => new Date('2027-04-02T12:00:00.000Z'),
    newId: sequentialIds('arquivo'),
    allowRealData,
  });
  env.approvals.registerExecutor(PUNCH_MODULE, punchImportExecutor(service));
  await env.world.store.addGrant({ profileId: env.world.profileIds.get('RH'), module: PUNCH_MODULE, action: 'create' });
  return { env, store, service };
}

const decide = async (env, key, id, decision = 'approve', reason = null) => {
  const { version } = await env.approvalStore.get(id);
  return env.approvals.decide(env.as(key), id, { decision, reason, expectedVersion: version }, `corr-${key}`);
};

async function submit(work) {
  try {
    await work();
  } catch (error) {
    if (error instanceof PendingApprovalError) return error.details.requestId;
    throw error;
  }

  throw new Error('Esperava o envio para aprovação.');
}

test('PT-TC-010 serviço: prévia sem gravar; envio vira pedido na fila (etapa DP); só depois da aprovação as marcações entram', async () => {
  const { env, store, service } = await setup();
  const source = { content: buildAfd({ punches: afdPunches }), origin: 'synthetic' };
  const preview = await service.preview(env.as('rh'), source);
  assert.equal(preview.ok, true);
  assert.equal(preview.kind, 'afd');
  assert.equal(preview.totals.new, 4);
  assert.equal(preview.alreadyImportedAt, null);
  assert.equal((await store.listPunches()).length, 0);

  const requestId = await submit(() => service.submit(env.as('rh'), source, 'c-ponto'));
  const { request } = await env.approvals.get(env.as('rh'), requestId);
  assert.deepEqual(
    request.steps.map((s) => s.kind),
    ['dp'],
  );
  assert.equal((await store.listPunches()).length, 0); // nada antes da aprovação

  await decide(env, 'dp', requestId);
  const punches = await store.listPunches();
  assert.equal(punches.length, 4);
  assert.deepEqual(Object.keys(punches[0]).includes('name'), false);

  // a trilha guarda só totais: nunca CPF nem horário
  const trail = JSON.stringify(await env.world.audit.list({}));
  assert.doesNotMatch(trail, new RegExp(`${CPF_A}|${CPF_B}|${CPF_C}`));

  // o mesmo arquivo de novo: a prévia diz que já foi importado e o envio não tem nada novo
  const again = await service.preview(env.as('rh'), source);
  assert.equal(again.totals.new, 0);
  assert.equal(again.alreadyImportedAt, '2027-04-02T12:00:00.000Z');
  await assert.rejects(
    () => service.submit(env.as('rh'), source, 'c-ponto-2'),
    (error) => error.code === 'nothing-to-import',
  );
});

test('PT-TC-011 tudo ou nada: arquivo com qualquer erro não vira pedido', async () => {
  const { env, store, service } = await setup();
  const content = buildAfd({ punches: [...afdPunches, { nsr: 4, at: '2027-03-08T09:00:00-0300', cpf: CPF_A }] });
  const preview = await service.preview(env.as('rh'), { content, origin: 'synthetic' });
  assert.equal(preview.ok, false);
  assert.equal(preview.totals, null);
  await assert.rejects(
    () => service.submit(env.as('rh'), { content, origin: 'synthetic' }, 'c'),
    (error) => error instanceof ValidationError && error.code === 'punch-file-invalid' && error.details.line === 6,
  );
  assert.equal((await env.approvalStore.list?.())?.length ?? 0, 0);
  assert.equal((await store.listPunches()).length, 0);
});

test('PT-TC-012 dois arquivos que se sobrepõem: o segundo grava só o que falta', async () => {
  const { env, store, service } = await setup();
  const first = { content: buildAfd({ punches: afdPunches.slice(0, 2) }), origin: 'synthetic' };
  await decide(env, 'dp', await submit(() => service.submit(env.as('rh'), first, 'c1')));
  const second = { content: buildAfd({ punches: afdPunches }), origin: 'synthetic' };
  assert.equal((await service.preview(env.as('rh'), second)).totals.new, 2);
  await decide(env, 'dp', await submit(() => service.submit(env.as('rh'), second, 'c2')));
  assert.equal((await store.listPunches()).length, 4);
});

test('PT-TC-013 negados: sem a permissão; arquivo real antes do registro LGPD (P-151); conteúdo que não é AFD nem AEJ', async () => {
  const { env, service } = await setup();
  const source = { content: buildAfd({ punches: afdPunches }), origin: 'synthetic' };
  await assert.rejects(() => service.preview(env.as('gestor'), source), AccessDeniedError);
  await assert.rejects(
    () => service.preview(env.as('rh'), { ...source, origin: 'rhid-file' }),
    (error) => error instanceof PendingDecisionError && error.details.question === 'P-151',
  );
  await assert.rejects(
    () => service.preview(env.as('rh'), { content: 'nome;cpf\r\n', origin: 'synthetic' }),
    (e) => e.code === 'unknown-punch-layout',
  );
  await assert.rejects(
    () => service.preview(env.as('rh'), { content: '', origin: 'synthetic' }),
    (e) => e.code === 'empty-file',
  );
  await assert.rejects(
    () => service.preview(env.as('rh'), { ...source, origin: 'outra' }),
    (e) => e.code === 'unknown-origin',
  );
  // com o registro LGPD (injetado), o arquivo real passa da guarda
  const allowed = await setup({ allowRealData: async () => true });
  assert.equal((await allowed.service.preview(allowed.env.as('rh'), { ...source, origin: 'rhid-file' })).ok, true);
});

test('PT-TC-014 quem enviou não aprova (D51)', async () => {
  const { env, service } = await setup();
  await env.world.store.addGrant({ profileId: env.world.profileIds.get('DP'), module: PUNCH_MODULE, action: 'create' });
  const id = await submit(() => service.submit(env.as('dp'), { content: buildAfd({ punches: afdPunches }), origin: 'synthetic' }, 'c'));
  await assert.rejects(() => decide(env, 'dp', id), AccessDeniedError);
});

test('PT-TC-023 AEJ sem o registro 02 (como o de 16 a 30/11): aviso, não erro; vínculo sem marcação é só contado (não é falta)', () => {
  const parsed = readAej(
    buildAej({
      withoutRepRegistry: true,
      bonds: [
        { id: '1', cpf: CPF_A },
        { id: '2', cpf: CPF_B }, // sem nenhuma marcação no período
      ],
      punches: [{ bond: '1', at: '2027-03-08T08:00:00-0300', rep: '7' }],
    }),
  );
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(
    parsed.notices.map((n) => n.code),
    ['no-rep-registry'],
  );
  assert.equal(parsed.punches[0].repType, null);
  assert.deepEqual(parsed.bonds, { total: 2, withoutPunches: 1, invalidCpf: 0 });
  assert.equal(parsed.absences.length, 0); // nenhuma falta inventada para quem não marcou
});

test('PT-TC-024 vínculo do 03 com CPF de dígito errado: sem marcação → aviso e ausências fora; com marcação → erro', () => {
  const wrongCpf = `${CPF_A.slice(0, 10)}${(Number(CPF_A[10]) + 1) % 10}`;
  const noPunch = readAej(
    buildAej({
      bonds: [
        { id: '1', cpf: CPF_A },
        { id: '2', cpf: wrongCpf },
      ],
      punches: [{ bond: '1', at: '2027-03-08T08:00:00-0300' }],
      absences: [{ bond: '2', code: '1', date: '2027-03-07' }],
    }),
  );
  assert.deepEqual(noPunch.errors, []);
  assert.deepEqual(
    noPunch.notices.map((n) => n.code),
    ['invalid-bond-cpf'],
  );
  assert.equal(noPunch.absences.length, 0);
  assert.deepEqual(noPunch.bonds, { total: 1, withoutPunches: 0, invalidCpf: 1 });
  assert.doesNotMatch(JSON.stringify(noPunch.notices), new RegExp(wrongCpf));

  const withPunch = readAej(buildAej({ bonds: [{ id: '2', cpf: wrongCpf }], punches: [{ bond: '2', at: '2027-03-08T08:00:00-0300' }] }));
  assert.deepEqual(
    withPunch.errors.map((e) => e.code),
    ['invalid-bond-cpf'],
  );
});

test('PT-TC-025 AEJ sem 02 depois do AFD: o REP vem do AFD já importado (mesmo CPF e instante) e a marcação não duplica', async () => {
  const { env, store, service } = await setup();
  const afd = { content: buildAfd({ punches: afdPunches.slice(0, 2) }), origin: 'synthetic' };
  await decide(env, 'dp', await submit(() => service.submit(env.as('rh'), afd, 'c-afd')));
  const aej = {
    content: buildAej({
      withoutRepRegistry: true,
      bonds: [{ id: '1', cpf: CPF_A }],
      punches: [
        { bond: '1', at: afdPunches[0].at, rep: '9' }, // a mesma marcação do AFD
        { bond: '1', at: afdPunches[1].at, rep: '9', kind: 'S', seq: 1, schedule: '' }, // idem
        { bond: '1', at: '2027-03-09T08:00:00-0300', rep: '9' }, // só no AEJ
      ],
    }),
    origin: 'synthetic',
  };
  const preview = await service.preview(env.as('rh'), aej);
  assert.equal(preview.ok, true);
  assert.equal(preview.totals.repFromAfd, 2);
  assert.equal(preview.totals.new, 1);
  await decide(env, 'dp', await submit(() => service.submit(env.as('rh'), aej, 'c-aej')));
  const punches = await store.listPunches();
  assert.equal(punches.length, 3);
  assert.deepEqual(
    punches.map((p) => p.repNumber),
    [FICT_REP, FICT_REP, 'AEJ-REP-9'],
  );
});

test('PT-TC-026 AFD depois do AEJ sem 02: a marcação não duplica; o AFD só completa o REP e o NSR da do AEJ', async () => {
  const { env, store, service } = await setup();
  const aej = {
    content: buildAej({
      withoutRepRegistry: true,
      bonds: [{ id: '1', cpf: CPF_A }],
      punches: [
        { bond: '1', at: afdPunches[0].at, rep: '9' },
        { bond: '1', at: afdPunches[1].at, rep: '9', kind: 'S', seq: 1, schedule: '' },
        { bond: '1', at: '2027-03-09T08:00:00-0300', rep: '9' }, // só no AEJ
      ],
    }),
    origin: 'synthetic',
  };
  await decide(env, 'dp', await submit(() => service.submit(env.as('rh'), aej, 'c-aej')));

  const afd = { content: buildAfd({ punches: afdPunches.slice(0, 2) }), origin: 'synthetic' };
  const preview = await service.preview(env.as('rh'), afd);
  assert.equal(preview.ok, true);
  assert.equal(preview.totals.new, 0);
  assert.equal(preview.totals.fromAej, 2);
  assert.equal(preview.totals.repCompleted, 2);
  await decide(env, 'dp', await submit(() => service.submit(env.as('rh'), afd, 'c-afd')));

  const punches = await store.listPunches();
  assert.equal(punches.length, 3); // uma marcação por instante
  assert.deepEqual(
    punches.map((p) => [p.sourceKind, p.repNumber, p.nsr]),
    [
      ['aej', FICT_REP, 1],
      ['aej', FICT_REP, 2],
      ['aej', 'AEJ-REP-9', null],
    ],
  );

  // o mesmo AFD de novo: nada a gravar nem a completar
  const again = await service.preview(env.as('rh'), afd);
  assert.deepEqual([again.totals.new, again.totals.fromAej, again.totals.repCompleted], [0, 2, 0]);
  await assert.rejects(
    () => service.submit(env.as('rh'), afd, 'c-afd-2'),
    (error) => error.code === 'nothing-to-import',
  );
});
