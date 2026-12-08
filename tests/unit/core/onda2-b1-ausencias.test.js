// Onda 2 / B1 (04 × 43 × 45) — Motor de ausências: tipos (cadastro), contagem com feriados e dias emendados, sobreposição,
// anexo, saldo de férias e limite de acúmulo. Dados 100% FICTÍCIOS (feriado inventado em 09/03/2027, códigos de empresa,
// filial e Local inventados).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ABSENCE_TYPE_REGISTER,
  parseAbsenceType,
  presentAbsenceType,
  requireActiveType,
} from '../../../src/server/core/absences/absence-types.js';
import { approvedBridgeDays, collaboratorScope, holidaysForScope } from '../../../src/server/core/absences/absence-calendar.js';
import {
  MAX_PERIOD_DAYS,
  accumulationStatus,
  assertAbsence,
  MAX_ATTACHMENT_BYTES,
  checkAttachment,
  countDays,
  evaluateAbsence,
  findOverlaps,
  periodErrors,
} from '../../../src/server/core/absences/absence-engine.js';
import { PendingDecisionError, ValidationError } from '../../../src/server/core/shared/errors.js';

const CENTER = { code: 'CC-FICT-1', companyCode: '91', branchCode: '001', locationCode: 'L-FICT-A' };
const SCOPE = collaboratorScope(CENTER);
const holiday = (name, date, scopeLevel, scopeCode, active = true) => ({
  name,
  active,
  data: { date, typeId: 't', scopeLevel, scopeCode },
});
const HOLIDAYS = [
  holiday('Feriado Fictício da Empresa', '2027-03-09', 'empresa', '91'),
  holiday('Feriado Fictício de Outro Local', '2027-03-10', 'local', 'L-FICT-B'),
  holiday('Feriado Fictício Inativo', '2027-03-11', 'empresa', '91', false),
  holiday('Feriado Fictício da Filial', '2027-03-15', 'filial', '91.001'),
];
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const POLICY = { maxAttachmentBytes: 1024 };

const type = (overrides = {}) => ({
  id: 'tipo-1',
  register: ABSENCE_TYPE_REGISTER,
  name: 'Tipo Fictício',
  active: true,
  data: { description: '', requiresAttachment: false, usesVacationBalance: false, countMode: 'uteis', ...overrides },
});

const bridgeFor = (collaboratorId) =>
  approvedBridgeDays(
    [{ id: 'camp-1', bridgeDate: '2027-03-08', effectType: { name: 'Efeito Fictício' } }],
    [
      {
        campaignId: 'camp-1',
        status: 'approved',
        rows: [
          { collaboratorId: 'col-1', bridge: true },
          { collaboratorId: 'col-2', bridge: false },
        ],
      },
      { campaignId: 'camp-1', status: 'to-fill', rows: [{ collaboratorId: 'col-3', bridge: true }] },
    ],
    collaboratorId,
  );

const base = (overrides = {}) => ({
  collaboratorId: 'col-1',
  from: '2027-03-08',
  to: '2027-03-14',
  type: type(),
  holidays: holidaysForScope(HOLIDAYS, SCOPE),
  bridgeDays: bridgeFor('col-1'),
  existing: [],
  attachment: null,
  balanceDays: null,
  policy: POLICY,
  ...overrides,
});

test('AUS-TC-001 tipo de ausência: nome, descrição, Sim/Não e contagem obrigatórios; sem valor padrão', () => {
  const parsed = parseAbsenceType({
    nome: '  Folga  Fictícia ',
    descricao: 'x',
    exigeAnexo: 'nao',
    usaSaldoFerias: 'sim',
    contagem: 'corridos',
    primeiraAprovacao: 'gestor',
  });
  assert.deepEqual(parsed, {
    name: 'Folga Fictícia',
    data: { description: 'x', requiresAttachment: false, usesVacationBalance: true, countMode: 'corridos', firstApprover: 'gestor' },
  });

  // vazio NÃO vira "Não": o RH precisa escolher
  assert.throws(
    () => parseAbsenceType({ nome: 'Tipo', exigeAnexo: '', usaSaldoFerias: 'nao', contagem: 'uteis' }),
    (error) => error instanceof ValidationError && error.details.field === 'exigeAnexo',
  );
  assert.throws(
    () => parseAbsenceType({ nome: '', exigeAnexo: 'sim', usaSaldoFerias: 'nao', contagem: 'semanas' }),
    (error) => error.details.errors.map((item) => item.field).join() === 'nome,contagem,primeiraAprovacao',
  );
  assert.deepEqual(presentAbsenceType({ name: 'T', active: false, data: parsed.data }), {
    name: 'T',
    description: 'x',
    requiresAttachment: 'Não',
    usesVacationBalance: 'Sim',
    countMode: 'Dias corridos',
    firstApprover: 'Gestor do centro de custo',
    status: 'Inativo',
  });
});

test('AUS-TC-002 tipo inativo não recebe pedido novo', () => {
  assert.throws(() => requireActiveType({ ...type(), active: false }), /tipo de ausência ativo/);
  assert.throws(() => requireActiveType({ ...type(), register: 'holidays' }), /tipo de ausência ativo/);
  assert.equal(requireActiveType(type()).id, 'tipo-1');
  const result = evaluateAbsence(base({ type: { ...type(), active: false } }));
  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, 'inactive-absence-type');
});

test('AUS-TC-003 feriados pela abrangência do colaborador (empresa, filial, Local); inativo e de outro Local não entram', () => {
  assert.deepEqual(SCOPE, { empresa: '91', filial: '91.001', local: 'L-FICT-A' });
  const map = holidaysForScope(HOLIDAYS, SCOPE);
  assert.deepEqual([...map.keys()].sort(), ['2027-03-09', '2027-03-15']);
  // sem centro de custo: o motor não supõe a empresa
  assert.equal(holidaysForScope(HOLIDAYS, collaboratorScope(null)).size, 0);
});

test('AUS-TC-004 dia emendado: só formulário aprovado e Emendar = Sim do próprio colaborador', () => {
  assert.deepEqual([...bridgeFor('col-1').keys()], ['2027-03-08']);
  assert.equal(bridgeFor('col-1').get('2027-03-08').effectType.name, 'Efeito Fictício');
  assert.equal(bridgeFor('col-2').size, 0); // Emendar = Não
  assert.equal(bridgeFor('col-3').size, 0); // formulário ainda não aprovado
});

test('AUS-TC-005 contagem: corridos conta tudo; úteis tira fim de semana, feriado e dia emendado', () => {
  const breakdown = countDays({
    from: '2027-03-08',
    to: '2027-03-14',
    holidays: holidaysForScope(HOLIDAYS, SCOPE),
    bridgeDays: bridgeFor('col-1'),
  });
  assert.equal(breakdown.calendarDays, 7);
  assert.equal(breakdown.weekendDays, 2);
  assert.equal(breakdown.holidayDays, 1);
  assert.equal(breakdown.bridgeDays, 1);
  assert.equal(breakdown.businessDays, 3);
  assert.equal(evaluateAbsence(base()).days, 3);
  assert.equal(evaluateAbsence(base({ type: type({ countMode: 'corridos' }) })).days, 7);
  // outro colaborador do mesmo Local, sem emenda: o dia 08 volta a ser útil
  assert.equal(evaluateAbsence(base({ collaboratorId: 'col-2', bridgeDays: bridgeFor('col-2') })).days, 4);
});

test('AUS-TC-006 feriado e dia emendado no período viram aviso, não bloqueio (ON2-4)', () => {
  const result = evaluateAbsence(base());
  assert.equal(result.ok, true);
  assert.deepEqual(
    result.notices.map((notice) => notice.code),
    ['holiday-in-period', 'bridge-day-in-period'],
  );
  assert.match(result.notices[0].message, /09\/03\/2027 é feriado \(Feriado Fictício da Empresa\)/);
});

test('AUS-TC-007 período só com dias que não contam é recusado nos úteis', () => {
  const result = evaluateAbsence(base({ from: '2027-03-13', to: '2027-03-15' })); // sáb, dom e feriado da filial
  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, 'no-counted-days');
});

test('AUS-TC-008 período inválido: datas, fim antes do início e período longo demais; mensagem sem o valor', () => {
  assert.equal(periodErrors('2027-02-30', '2027-03-01')[0].code, 'invalid-date');
  assert.equal(periodErrors('2027-03-02', '2027-03-01')[0].code, 'end-before-start');
  assert.equal(periodErrors('2027-01-01', '2028-01-02')[0].code, 'period-too-long');
  assert.deepEqual(periodErrors('2027-01-01', '2028-01-01'), []); // 366 dias
  assert.equal(MAX_PERIOD_DAYS, 366);
  const result = evaluateAbsence(base({ from: 'xx', to: '2027-03-01' }));
  assert.equal(result.ok, false);
  assert.doesNotMatch(result.errors[0].message, /xx/);
});

test('AUS-TC-009 sobreposição com outra ausência do mesmo colaborador bloqueia; de outro colaborador e a própria não', () => {
  const existing = [
    { id: 'a1', collaboratorId: 'col-1', from: '2027-03-12', to: '2027-03-20', typeName: 'Tipo Fictício B' },
    { id: 'a2', collaboratorId: 'col-9', from: '2027-03-08', to: '2027-03-14' },
    { id: 'a3', collaboratorId: 'col-1', from: '2027-03-01', to: '2027-03-07' }, // termina na véspera: não cruza
  ];
  assert.deepEqual(
    findOverlaps({ collaboratorId: 'col-1', from: '2027-03-08', to: '2027-03-14' }, existing).map((item) => item.id),
    ['a1'],
  );
  assert.deepEqual(findOverlaps({ collaboratorId: 'col-1', from: '2027-03-12', to: '2027-03-12', ignoreId: 'a1' }, existing), []);
  const result = evaluateAbsence(base({ existing }));
  assert.equal(result.ok, false);
  assert.match(result.errors[0].message, /Já existe "Tipo Fictício B" de 12\/03\/2027 a 20\/03\/2027/);
  assert.equal(result.errors[0].overlapId, 'a1');
});

test('AUS-TC-010 anexo: obrigatório quando o tipo exige; PDF/JPG/PNG pelo conteúdo; tamanho; sem o nome do arquivo', () => {
  const required = { requiresAttachment: true };
  assert.equal(checkAttachment(required, null, { maxBytes: 1024 }).error.code, 'attachment-required');
  assert.deepEqual(checkAttachment({ requiresAttachment: false }, null, { maxBytes: 1024 }), { ok: true, file: null });
  const ok = checkAttachment(required, { bytes: PDF, name: 'nome-de-pessoa.pdf' }, { maxBytes: 1024 });
  assert.equal(ok.ok, true);
  assert.deepEqual(Object.keys(ok.file).sort(), ['extension', 'mediaType', 'sha256', 'size']);
  assert.equal(ok.file.mediaType, 'application/pdf');
  assert.equal(checkAttachment(required, { bytes: PNG }, { maxBytes: 1024 }).file.extension, 'png');
  // um .exe renomeado para .pdf é recusado pelo conteúdo
  assert.equal(
    checkAttachment(required, { bytes: new Uint8Array([0x4d, 0x5a, 0, 0]), name: 'a.pdf' }, { maxBytes: 1024 }).error.code,
    'attachment-kind',
  );
  assert.equal(checkAttachment(required, { bytes: new Uint8Array(0) }, { maxBytes: 1024 }).error.code, 'attachment-empty');
  assert.equal(checkAttachment(required, { bytes: PDF }, { maxBytes: 4 }).error.code, 'attachment-too-large');
  // o tamanho máximo é política obrigatória: sem ela, a conta não roda
  // ON2-2 (tamanho) decidido em 08/12: 10 MB quando a política não diz outro valor
  assert.equal(MAX_ATTACHMENT_BYTES, 10 * 1024 * 1024);
  assert.ok(checkAttachment(required, { bytes: PDF }, {}).ok);
  const big = new Uint8Array(MAX_ATTACHMENT_BYTES + 1);
  big.set(PDF);
  assert.equal(checkAttachment(required, { bytes: big }).error.message, 'O anexo passa de 10 MB.');

  const result = evaluateAbsence(base({ type: type({ requiresAttachment: true }) }));
  assert.equal(result.errors[0].code, 'attachment-required');
  assert.equal(evaluateAbsence(base({ type: type({ requiresAttachment: true }), attachment: { bytes: PDF } })).ok, true);
});

test('AUS-TC-011 férias só com saldo: sem saldo carregado recusa; acima do saldo recusa; tipo que não usa saldo ignora', () => {
  const vacation = type({ usesVacationBalance: true, countMode: 'corridos' });
  assert.equal(evaluateAbsence(base({ type: vacation, balanceDays: null })).errors[0].code, 'no-vacation-balance');
  const over = evaluateAbsence(base({ type: vacation, balanceDays: 6 }));
  assert.equal(over.errors[0].code, 'insufficient-vacation-balance');
  assert.match(over.errors[0].message, /7 dias e o saldo é de 6/);
  assert.equal(evaluateAbsence(base({ type: vacation, balanceDays: 7 })).ok, true);
  assert.equal(evaluateAbsence(base({ balanceDays: null })).ok, true);
});

test('AUS-TC-012 limite de acúmulo: valor é política obrigatória (ON2-5), nunca número no código', () => {
  assert.throws(
    () => accumulationStatus(40, {}),
    (error) => error instanceof PendingDecisionError && error.details.question === 'ON2-5',
  );
  assert.throws(() => accumulationStatus(40, { limitDays: 0 }), ValidationError);
  assert.deepEqual(accumulationStatus(40, { limitDays: 30 }), { accruedDays: 40, limitDays: 30, overLimit: true, excessDays: 10 });
  assert.equal(accumulationStatus(30, { limitDays: 30 }).overLimit, false);
});

test('AUS-TC-013 assertAbsence lança o primeiro erro com todos os campos (sem valores) e devolve a conta quando passa', () => {
  assert.throws(
    () =>
      assertAbsence(
        base({
          type: type({ requiresAttachment: true }),
          existing: [{ id: 'a', collaboratorId: 'col-1', from: '2027-03-10', to: '2027-03-10' }],
        }),
      ),
    (error) =>
      error instanceof ValidationError &&
      error.code === 'absence-overlap' &&
      error.details.errors.map((item) => item.code).join() === 'absence-overlap,attachment-required',
  );
  assert.equal(assertAbsence(base()).days, 3);
});
