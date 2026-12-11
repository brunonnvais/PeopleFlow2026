// Onda 2 / B6 (ponte do FLIT) e B7 (relatório de VA, refeição e VT × presença) — só a ESTRUTURA, com as regras pendentes
// como parâmetro sem valor: P-152 (último dia do FLIT) e ON2-14 (regra D5). Só CSV FICTÍCIO (P-151).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { payrollFields } from '../../helpers/collaborator-fixtures.js';
import { sequentialIds } from '../../helpers/synthetic.js';
import { FICT_CNPJ, FICT_CPFS } from '../../helpers/punch-files.js';
import { collaboratorKey } from '../../../src/server/core/collaborators/collaborator.js';
import { AccessDeniedError, PendingApprovalError, PendingDecisionError } from '../../../src/server/core/shared/errors.js';
import { formatCpf } from '../../../src/server/core/shared/values.js';
import { createMemoryAbsenceStore } from '../../../src/server/adapters/memory/memory-absence-store.js';
import { createMemoryHrRecordStore } from '../../../src/server/adapters/memory/memory-hr-record-store.js';
import { createMemoryHolidayBridgeStore } from '../../../src/server/adapters/memory/memory-holiday-bridge-store.js';
import { createMemoryTimePunchStore } from '../../../src/server/adapters/memory/memory-time-punch-store.js';
import {
  FLIT_REP,
  PUNCH_MODULE,
  createPunchImportService,
  detectKind,
  punchImportExecutor,
} from '../../../src/server/core/time-clock/punch-import.js';
import { flitCutoffErrors, isoOfBrazilianDay, readFlitBridge } from '../../../src/server/core/time-clock/flit-bridge-reader.js';
import { createTimelineReader } from '../../../src/server/core/time-clock/timeline-reader.js';
import { punchPolicy } from '../../../src/server/core/time-clock/timeline.js';
import {
  BENEFIT_REPORT_MODULE,
  countDays,
  createBenefitPresenceReport,
  monthPeriod,
} from '../../../src/server/core/benefits/benefit-presence-report.js';

const [CPF_A, CPF_B] = FICT_CPFS;
const COMPANIES = [{ code: '91', cnpjRoot: FICT_CNPJ.slice(0, 8), employerCpf: null, establishmentType: 'cnpj', establishment: FICT_CNPJ }];
const CENTERS = [{ code: 'FIC.01.001', status: 'ATIVO', companyCode: '91', branchCode: '01', locationCode: 'L1' }];
const PEOPLE = [
  { id: 'c1', ...payrollFields(1, { cpf: CPF_A, companyCode: '91', costCenter: 'FIC.01.001' }), status: 'active', version: 1 },
  { id: 'c2', ...payrollFields(2, { cpf: CPF_B, companyCode: '91', costCenter: 'FIC.01.001' }), status: 'active', version: 1 },
];
// Março de 2027: 01 e 08 são segundas-feiras. 10 = feriado fictício da empresa 91; 12 = ausência aprovada de c1.
const ROWS = [
  [CPF_A, '08/03/2027', '07:58'],
  [CPF_A, '08/03/2027', '17:00'],
  [formatCpf(CPF_A), '09/03/2027', '08:00'], // CPF com pontuação também entra
  [CPF_A, '09/03/2027', '17:00'],
  [CPF_A, '15/03/2027', '08:00'],
  [CPF_A, '15/03/2027', '17:00'],
  [CPF_B, '15/03/2027', '08:00'],
  [CPF_B, '15/03/2027', '17:00'],
];
const csv = (rows, { header = 'cpf;data;hora', eol = '\r\n' } = {}) => [header, ...rows.map((row) => row.join(';'))].join(eol) + eol;
const ON = { lateToleranceMinutes: 5, dailyToleranceMinutes: 10 }; // P-150: a jornada vem do AEJ; só a tolerância é parâmetro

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

async function setup({ lastDay = null, parameters = {} } = {}) {
  const env = await createApprovalWorld();
  for (const person of PEOPLE) await env.collaboratorStore.insert(person, collaboratorKey(person));
  const hrStore = env.world.track(createMemoryHrRecordStore());
  const record = (id, register, name, data) =>
    hrStore.save({ id, register, name, uniqueKey: name.toLowerCase(), data, active: true, version: 1 }, 0);
  await record('h1', 'holidays', 'Feriado fictício', { date: '2027-03-10', scopeLevel: 'empresa', scopeCode: '91' });
  await record('t1', 'absence-types', 'Folga fictícia', { description: '', countMode: 'corridos', firstApprover: 'rh' });
  const absenceStore = env.world.track(createMemoryAbsenceStore());
  await absenceStore.insertAbsence({
    id: 'a1',
    collaboratorId: 'c1',
    typeId: 't1',
    from: '2027-03-12',
    to: '2027-03-12',
    days: 1,
    status: 'approved',
    usesBalance: false,
    attachmentId: null,
    requestId: null,
    requestedBy: 'u-rh',
    approvedAt: '2027-03-01T12:00:00.000Z',
  });
  const store = env.world.track(createMemoryTimePunchStore());
  const deps = { authorizer: env.world.authorizer, gate: env.gate, audit: env.world.audit, transaction: env.world.transaction };
  const clock = () => new Date('2027-04-02T12:00:00.000Z');
  const imports = createPunchImportService({
    ...deps,
    store,
    companies: async () => COMPANIES,
    collaborators: () => env.collaboratorStore.list(),
    clock,
    newId: sequentialIds('arquivo'),
    flitLastDay: async () => lastDay,
  });
  env.approvals.registerExecutor(PUNCH_MODULE, punchImportExecutor(imports));
  const values = { ...parameters };
  const reader = createTimelineReader({
    store,
    absenceStore,
    hrRecords: hrStore,
    costCenters: async () => CENTERS,
    bridge: env.world.track(createMemoryHolidayBridgeStore()),
    policy: async () => punchPolicy(values.policy ?? {}),
    clock,
  });
  const report = createBenefitPresenceReport({
    reader,
    collaborators: env.collaboratorStore,
    parameterValue: async (key) => values[key] ?? null,
    authorizer: env.world.authorizer,
    clock,
  });
  const grant = (profile, module, action) => env.world.store.addGrant({ profileId: env.world.profileIds.get(profile), module, action });
  await grant('RH', PUNCH_MODULE, 'create');
  await grant('DP', BENEFIT_REPORT_MODULE, 'view');
  await grant('DP', BENEFIT_REPORT_MODULE, 'export');
  return { env, imports, report, values, store };
}

/**
 * P-150 (10/12): os dias de trabalho e as faltas vêm do AEJ. Março/2027 fictício de c1, como se um AEJ já tivesse sido
 * importado: horário nos dias úteis (o feriado 10 também), falta (07, código 2) em 11 e 12 e DSR (07, código 1) nos fins
 * de semana.
 */
async function seedAej(store) {
  const days = [];
  const absences = [];
  for (let day = 1; day <= 31; day += 1) {
    const date = `2027-03-${String(day).padStart(2, '0')}`;
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    const base = { companyCode: '91', cpf: PEOPLE[0].cpf, collaboratorId: 'c1', date };
    if (weekday === 0 || weekday === 6) absences.push({ ...base, key: `dsr-${date}`, code: '1', minutes: null, bankMove: null });
    else if (date === '2027-03-11' || date === '2027-03-12')
      absences.push({ ...base, key: `falta-${date}`, code: '2', minutes: null, bankMove: null });
    else days.push({ ...base, key: `dia-${date}`, scheduleCode: 'H1', durationMinutes: 480, pairs: [{ entry: '08:00', exit: '17:00' }] });
  }

  const at = { fileId: 'aej-ficticio', importedAt: '2027-04-01T12:00:00.000Z' };
  await store.insertJournalDays(days, at);
  await store.insertAejAbsences(absences, at);
}

async function importCsv(env, imports, content) {
  const id = await submitted(() => imports.submit(env.as('rh'), { content, origin: 'synthetic', companyCode: '91' }, 'c-flit'));
  await decide(env, 'dp', id);
}

test('FLT-TC-001 leitor do CSV da ponte: cabeçalho, CPF com ou sem pontuação, dia e hora de Brasília; BOM e linha em branco aceitos', () => {
  const parsed = readFlitBridge(`${String.fromCharCode(0xfeff)}${csv(ROWS.slice(0, 3))}\r\n`);
  assert.equal(parsed.kind, 'flit');
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.punches.length, 3);
  assert.equal(parsed.punches[0].occurredAt.toISOString(), '2027-03-08T10:58:00.000Z'); // 07:58 em Brasília
  assert.equal(parsed.punches[2].cpf, CPF_A);
  assert.equal(parsed.punches[2].line, 4);
  // BOM do UTF-8 lido como latin1 (a rota lê o arquivo em latin1)
  const latin1 = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(csv(ROWS.slice(0, 1)))]).toString('latin1');
  assert.equal(detectKind(latin1), 'flit');
  assert.equal(readFlitBridge(latin1).punches.length, 1);
  assert.equal(detectKind(csv([], { header: 'CPF ; Data ; Hora' })), 'flit');
  const blank = readFlitBridge(`cpf;data;hora\n\n${ROWS[0].join(';')}\n`);
  assert.equal(blank.punches.length, 1);
  assert.equal(blank.notices[0].code, 'blank-lines');
});

test('FLT-TC-002 leitor: erro por linha, sem eco do conteúdo; sem o cabeçalho, nada é lido', () => {
  const parsed = readFlitBridge(
    csv([
      [CPF_A, '08/03/2027'], // duas colunas
      ['12345678900', '08/03/2027', '08:00'], // CPF com dígito errado
      [CPF_A, '30/02/2027', '08:00'], // dia que não existe
      [CPF_A, '08/03/2027', '24:00'], // hora fora
      [CPF_A, '2027-03-08', '8:00'], // dia e hora fora do formato
    ]),
  );
  assert.deepEqual(
    parsed.errors.map((error) => [error.line, error.code]),
    [
      [2, 'invalid-columns'],
      [3, 'invalid-cpf'],
      [4, 'invalid-date'],
      [5, 'invalid-time'],
      [6, 'invalid-date'],
      [6, 'invalid-time'],
    ],
  );
  assert.equal(parsed.punches.length, 0);
  assert.ok(parsed.errors.every((error) => !error.message.includes(CPF_A) && !error.message.includes('2027')));
  assert.equal(readFlitBridge('nome;data;hora\n').errors[0].code, 'missing-header');
  assert.equal(isoOfBrazilianDay('29/02/2028'), '2028-02-29');
  assert.equal(isoOfBrazilianDay('29/02/2027'), null);
});

test('FLT-TC-003 importação: a empresa vem da tela; prévia sem gravar; aprovado pelo DP; reimportar não duplica', async () => {
  const { env, imports, store } = await setup();
  const content = csv(ROWS);
  const noCompany = await imports.preview(env.as('rh'), { content, origin: 'synthetic' });
  assert.equal(noCompany.ok, false);
  assert.equal(noCompany.errors[0].code, 'company-required');
  const unknown = await imports.preview(env.as('rh'), { content, origin: 'synthetic', companyCode: '99' });
  assert.equal(unknown.errors[0].code, 'company-required');

  const preview = await imports.preview(env.as('rh'), { content, origin: 'synthetic', companyCode: '91' });
  assert.equal(preview.kind, 'flit');
  assert.equal(preview.ok, true);
  assert.deepEqual(preview.company, { code: '91' });
  assert.equal(preview.totals.punches, 8);
  assert.equal(preview.totals.linked, 8);
  assert.equal(preview.totals.people, 2);
  assert.equal((await store.listPunches({})).length, 0); // a prévia não grava

  await importCsv(env, imports, content);
  const saved = await store.listPunches({});
  assert.equal(saved.length, 8);
  assert.ok(saved.every((punch) => punch.sourceKind === 'flit' && punch.repNumber === FLIT_REP && punch.companyCode === '91'));

  // outro arquivo que repete parte das marcações: só o que falta é novo
  const again = await imports.preview(env.as('rh'), {
    content: csv([...ROWS.slice(0, 2), [CPF_B, '16/03/2027', '08:00']]),
    origin: 'synthetic',
    companyCode: '91',
  });
  assert.equal(again.totals.alreadyImported, 2);
  assert.equal(again.totals.new, 1);
});

test('FLT-TC-004 origem: o CSV da ponte só entra como FLIT ou fictício; o FLIT real espera o registro LGPD (P-151)', async () => {
  const { env, imports } = await setup();
  const content = csv(ROWS);
  await assert.rejects(imports.preview(env.as('rh'), { content, origin: 'rhid-file', companyCode: '91' }), (error) => {
    // o arquivo real do RHiD é barrado antes (P-151); com o registro, o layout trocado também seria recusado
    assert.ok(error instanceof PendingDecisionError);
    return true;
  });
  await assert.rejects(imports.preview(env.as('rh'), { content, origin: 'flit-file', companyCode: '91' }), PendingDecisionError);

  const withLgpd = createPunchImportService({
    store: createMemoryTimePunchStore(),
    companies: async () => COMPANIES,
    collaborators: () => env.collaboratorStore.list(),
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    allowRealData: async () => true,
  });
  await assert.rejects(withLgpd.preview(env.as('rh'), { content, origin: 'rhid-file', companyCode: '91' }), {
    code: 'layout-origin-mismatch',
  });
  assert.equal((await withLgpd.preview(env.as('rh'), { content, origin: 'flit-file', companyCode: '91' })).ok, true);
});

test('FLT-TC-005 último dia aceito do FLIT (P-152): sem valor não corta; com valor, marcação depois dele bloqueia o arquivo', async () => {
  assert.deepEqual(flitCutoffErrors([{ localDate: '2027-03-15', line: 2 }], null), []);
  const { env, imports } = await setup({ lastDay: '2027-03-09' });
  const preview = await imports.preview(env.as('rh'), { content: csv(ROWS), origin: 'synthetic', companyCode: '91' });
  assert.equal(preview.ok, false);
  assert.deepEqual(
    preview.errors.map((error) => [error.line, error.code]),
    [6, 7, 8, 9].map((line) => [line, 'flit-after-last-day']),
  );
  await assert.rejects(imports.submit(env.as('rh'), { content: csv(ROWS), origin: 'synthetic', companyCode: '91' }, 'c'), {
    code: 'punch-file-invalid',
  });
  assert.equal((await imports.preview(env.as('rh'), { content: csv(ROWS.slice(0, 4)), origin: 'synthetic', companyCode: '91' })).ok, true);
});

const day = (overrides = {}) => ({
  workday: true,
  punches: [],
  absence: null,
  holidays: [],
  bridge: null,
  covered: true,
  occurrences: [],
  ...overrides,
});

test('BEN-TC-001 contagem: sem regra (ON2-14) só os dias; cada opção conta do seu jeito; sem os dias de trabalho (ON2-12), null', () => {
  const days = [
    day({ punches: [{ time: '08:00' }, { time: '17:00' }] }),
    day({ occurrences: [{ kind: 'falta' }] }),
    day({ absence: { typeName: 'Folga' } }),
    day({ holidays: ['Feriado'] }),
    day({ bridge: { generatesAbsence: false } }), // emenda que não gera falta: ninguém é esperado
    day({ bridge: { generatesAbsence: true }, punches: [{ time: '08:00' }, { time: '12:00' }] }),
    day({ workday: false, covered: false }),
  ];
  assert.deepEqual(countDays(days, new Map()), {
    daysWithPunch: 2,
    workdays: 6,
    absent: 1,
    absenceDays: 1,
    holidays: 1,
    bridgeDays: 2,
    uncovered: 1,
  });
  const both = countDays(
    days,
    new Map([
      ['va', 'Dias com marcação'],
      ['vt', 'Dias de trabalho sem falta nem ausência'],
    ]),
  );
  assert.equal(both.va, 2);
  assert.equal(both.vt, 2); // os dias 1 e 6
  assert.equal('refeicao' in both, false);
  const unknownWorkdays = countDays(
    days.map((item) => ({ ...item, workday: null })),
    new Map([['vt', 'Dias de trabalho sem falta nem ausência']]),
  );
  assert.equal(unknownWorkdays.workdays, null);
  assert.equal(unknownWorkdays.vt, null);
  assert.deepEqual(monthPeriod('2027-02'), { from: '2027-02-01', to: '2027-02-28' });
  assert.deepEqual(monthPeriod('2027-12'), { from: '2027-12-01', to: '2027-12-31' });
  assert.equal(monthPeriod('2027-13'), null);
});

test('BEN-TC-002 relatório: só com a permissão; sem a regra, sem coluna de benefício e com o aviso; mês padrão = o anterior', async () => {
  const { env, imports, report, values, store } = await setup();
  await importCsv(env, imports, csv(ROWS));
  await seedAej(store);
  await assert.rejects(report.grid(env.as('rh'), new URLSearchParams()), AccessDeniedError);

  values.policy = ON;
  const page = await report.grid(env.as('dp'), new URLSearchParams());
  assert.equal(page.month, '2027-03'); // hoje = 02/04/2027
  assert.deepEqual(
    page.columns.map((column) => column.key),
    ['colaborador', 'centrocusto', 'ponto', 'marcacao', 'trabalho', 'faltas', 'ausencias', 'feriados', 'emendas', 'semarquivo'],
  );
  assert.match(page.regras.nota, /VA, refeição e VT/);
  const c1 = page.rows.find((row) => row.id === 'c1');
  // 23 dias de trabalho no AEJ; marcação em 08, 09 e 15; feriado 10; ausência 12 (o AEJ diz falta, mas está abonada); falta 11
  assert.deepEqual([c1.marcacao, c1.trabalho, c1.faltas, c1.ausencias, c1.feriados, c1.emendas, c1.semarquivo], [3, 23, 1, 1, 1, 0, 23]);
  await assert.rejects(report.grid(env.as('dp'), new URLSearchParams(), '2027-3'), { code: 'invalid-month' });
});

test('BEN-TC-003 com a regra preenchida, a coluna do benefício aparece (e vai ao CSV); exportar pede a permissão própria', async () => {
  const { env, imports, report, values, store } = await setup();
  await importCsv(env, imports, csv(ROWS));
  await seedAej(store);
  Object.assign(values, {
    policy: ON,
    'beneficios.va-dias': 'Dias com marcação',
    'beneficios.vt-dias': 'Dias de trabalho sem falta nem ausência',
  });
  const page = await report.grid(env.as('dp'), new URLSearchParams(), '2027-03');
  assert.deepEqual(
    page.columns.slice(-2).map((column) => [column.key, column.label]),
    [
      ['va', 'Dias de VA'],
      ['vt', 'Dias de VT'],
    ],
  );
  assert.match(page.regras.nota, /refeição/);
  const c1 = page.rows.find((row) => row.id === 'c1');
  assert.equal(c1.va, 3);
  assert.equal(c1.vt, 20); // 23 úteis − feriado − ausência − falta

  const exported = await report.exportCsv(env.as('dp'), new URLSearchParams(), '2027-03');
  let text = '';
  for await (const chunk of exported.chunks()) text += chunk;
  assert.match(text, /Dias de VA;Dias de VT/);
  assert.equal(exported.total, 2);
  await assert.rejects(report.exportCsv(env.as('rh'), new URLSearchParams(), '2027-03'), AccessDeniedError);
});
