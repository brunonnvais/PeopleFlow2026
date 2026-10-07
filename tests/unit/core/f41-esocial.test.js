// F41 — checagem eSocial com XML SINTÉTICO. Sem portal, sem API, nenhum dado real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseXml } from '../../../src/server/core/esocial/xml-reader.js';
import { parseEsocialEvent } from '../../../src/server/core/esocial/esocial-events.js';
import { compareRegistryWithEsocial } from '../../../src/server/core/esocial/esocial-comparison.js';
import { createEsocialCheckService } from '../../../src/server/core/esocial/esocial-check-service.js';
import { createCollaboratorService } from '../../../src/server/core/collaborators/collaborator-service.js';
import { AccessDeniedError, PendingDecisionError } from '../../../src/server/core/shared/errors.js';
import { createMemoryCollaboratorStore } from '../../../src/server/adapters/memory/memory-collaborator-store.js';
import { createMemoryEsocialEventStore } from '../../../src/server/adapters/memory/memory-esocial-event-store.js';
import { createAccessWorld } from '../../helpers/access-world.js';
import { s1200, s2200, s2299 } from '../../helpers/esocial-xml.js';
import { sequentialIds } from '../../helpers/synthetic.js';

const fixture = (name) => readFileSync(new URL(`../../fixtures/esocial/${name}`, import.meta.url), 'utf8');

// Políticas de TESTE (P-45 e P-28 em aberto): correspondência pela matrícula; salário = rubrica 1000 contra uma referência sintética.
const MATCH_BY_REGISTRATION = { ofCollaborator: (c) => c.registration, ofReference: (ref) => ref.registration };
const SALARY_REFERENCE = { 'T-0001': 2500, 'T-0002': 3000 };
const SALARY_POLICY = { referenceOf: (c) => SALARY_REFERENCE[c.registration] ?? null, rubrics: ['1000'] };
// Política de TESTE (P-44 em aberto): compara o cadastro inteiro.
const WHOLE_REGISTRY = (registry) => registry;

const SCENARIO_FILES = [
  [
    'adm-1.xml',
    s2200({
      id: 'ID-A1',
      cpf: '11111111111',
      registration: 'T-0001',
      admissionDate: '2026-01-10',
      jobTitle: 'OPERADOR DE EMPILHADEIRA',
      salary: '2500.00',
    }),
  ],
  [
    'adm-2.xml',
    s2200({
      id: 'ID-A2',
      cpf: '22222222222',
      registration: 'T-0002',
      admissionDate: '2025-02-16',
      jobTitle: 'Conferente Líder',
      salary: '3100.00',
    }),
  ],
  [
    'adm-3.xml',
    s2200({
      id: 'ID-A3',
      cpf: '33333333333',
      registration: 'T-0003',
      admissionDate: '2024-07-01',
      jobTitle: 'Porteiro',
      salary: '2000.00',
    }),
  ],
  [
    'adm-6.xml',
    s2200({
      id: 'ID-A6',
      cpf: '66666666666',
      registration: 'T-0006',
      admissionDate: '2023-03-03',
      jobTitle: 'Ajudante',
      salary: '1900.00',
    }),
  ],
  ['desl-5.xml', s2299({ id: 'ID-D5', cpf: '55555555555', registration: 'T-0005', terminationDate: '2026-05-31' })],
  ['desl-6.xml', s2299({ id: 'ID-D6', cpf: '66666666666', registration: 'T-0006', terminationDate: '2026-06-30' })],
  [
    'rem-1.xml',
    s1200({
      id: 'ID-R1',
      cpf: '11111111111',
      period: '2026-09',
      items: [
        { registration: 'T-0001', rubric: '1000', amount: '2500.00' },
        { registration: 'T-0001', rubric: '1100', amount: '312.40' },
      ],
    }),
  ],
  [
    'rem-2.xml',
    s1200({ id: 'ID-R2', cpf: '22222222222', period: '2026-09', items: [{ registration: 'T-0002', rubric: '1000', amount: '3187.55' }] }),
  ],
].map(([fileName, content]) => ({ fileName, content }));

async function setup({ salaryPolicy = SALARY_POLICY } = {}) {
  const world = await createAccessWorld();
  const collaboratorStore = createMemoryCollaboratorStore();
  const collaborators = createCollaboratorService({
    store: collaboratorStore,
    authorizer: world.authorizer,
    gate: world.gate,
    audit: world.audit,
    newId: sequentialIds('colab'),
    keyOf: (data) => data.registration,
    unitRequired: false,
  });
  const dp = world.identity('dp');
  const base = {
    admissionDate: '2026-01-10',
    jobFunction: 'Operador de Empilhadeira',
    employmentType: 'CLT (teste)',
    unit: 'Unidade Sintética A',
  };
  await collaborators.register(dp, { ...base, registration: 'T-0001' }, 'seed');
  await collaborators.register(dp, { ...base, registration: 'T-0002', admissionDate: '2025-02-15', jobFunction: 'Conferente' }, 'seed');
  const third = await collaborators.register(
    dp,
    { ...base, registration: 'T-0003', admissionDate: '2024-07-01', jobFunction: 'Porteiro' },
    'seed',
  );
  await collaborators.terminate(dp, third.id, 1, 'seed');
  await collaborators.register(dp, { ...base, registration: 'T-0004', jobFunction: 'Conferente' }, 'seed');
  await collaborators.register(dp, { ...base, registration: 'T-0006', admissionDate: '2023-03-03', jobFunction: 'Ajudante' }, 'seed');

  const eventStore = createMemoryEsocialEventStore();
  const service = createEsocialCheckService({
    eventStore,
    collaborators,
    authorizer: world.authorizer,
    gate: world.gate,
    audit: world.audit,
    matchKey: MATCH_BY_REGISTRATION,
    salaryPolicy,
    comparisonScope: WHOLE_REGISTRY,
  });
  return { world, service, eventStore, collaboratorStore, collaborators, dp };
}

test('F41-TC-001 lê os XML sintéticos S-2200, S-2299 e S-1200 (assinatura presente, não verificada)', () => {
  const admission = parseEsocialEvent(fixture('s2200-admissao-sintetica.xml'));
  assert.deepEqual(
    { ...admission },
    {
      type: 'S-2200',
      eventId: 'ID1000000000000002026010100000000000001',
      employer: '00000000',
      hasSignature: true,
      signatureVerified: false,
      cpf: '11111111111',
      registration: 'T-0001',
      admissionDate: '2026-01-10',
      jobTitle: 'Operador de Empilhadeira',
      cbo: '000000',
      fixedSalary: 2500,
    },
  );

  const termination = parseEsocialEvent(fixture('s2299-desligamento-sintetico.xml'));
  assert.equal(termination.type, 'S-2299');
  assert.equal(termination.terminationDate, '2026-05-31');
  assert.equal(termination.registration, 'T-0003');

  const remuneration = parseEsocialEvent(fixture('s1200-remuneracao-sintetica.xml'));
  assert.equal(remuneration.type, 'S-1200');
  assert.equal(remuneration.period, '2026-09');
  assert.deepEqual(remuneration.items, [
    { registration: 'T-0001', rubric: '1000', rubricTable: 'T1', amount: 2500 },
    { registration: 'T-0001', rubric: '1100', rubricTable: 'T1', amount: 312.4 },
  ]);
});

test('F41-TC-002 XML seguro: DOCTYPE/ENTITY recusados; malformado recusado; entidades, CDATA e prefixos tratados', () => {
  const xxe = '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><x>&e;</x>';
  assert.throws(() => parseXml(xxe), { code: 'xml-dtd-forbidden' });
  for (const bad of ['<a><b></a></b>', '<a>', '<a></a><b></b>', '<a>&desconhecida;</a>', 'texto', '<a x=1></a>', '<a>solto & aqui</a>']) {
    assert.throws(() => parseXml(bad), { code: 'xml-malformed' }, bad);
  }

  assert.throws(() => parseXml(`<a>${'x'.repeat(2_000_001)}</a>`), { code: 'xml-too-large' });
  const parsed = parseXml('<ns:raiz xmlns:ns="u" ns:id="1"><!-- c --><ns:v>a &amp; b &#65;<![CDATA[<c>]]></ns:v><vazio/></ns:raiz>');
  assert.equal(parsed.name, 'raiz');
  assert.equal(parsed.attributes.id, '1');
  assert.equal(parsed.children[0].text, 'a & b A<c>');
  assert.equal(parsed.children[1].name, 'vazio');
});

test('F41-TC-003 evento não suportado, elemento obrigatório ausente e data inválida: erro sem o valor', () => {
  assert.throws(() => parseEsocialEvent('<eSocial><evtTabRubrica Id="X"/></eSocial>'), { code: 'event-unsupported' });
  const withoutRegistration = s2200({
    id: 'ID-X',
    cpf: '11111111111',
    registration: '',
    admissionDate: '2026-01-10',
    jobTitle: 'X',
    salary: '1',
  });
  assert.throws(
    () => parseEsocialEvent(withoutRegistration),
    (error) => error.code === 'event-incomplete' && error.details.field === 'matricula',
  );
  const badDate = s2299({ id: 'ID-Y', cpf: '11111111111', registration: 'T-9', terminationDate: '2026-02-30' });
  assert.throws(
    () => parseEsocialEvent(badDate),
    (error) => error.code === 'event-invalid-date' && !error.message.includes('2026-02-30'),
  );
  const noId = s2299({ id: '', cpf: '1', registration: 'T-9', terminationDate: '2026-02-01' });
  assert.throws(() => parseEsocialEvent(noId), { code: 'event-incomplete' });
});

test('F41-TC-004 divergências da baseline: sem S-2200, desligado sem S-2299, função, data e salário diferentes', async () => {
  const { service, dp } = await setup();
  await service.importXml(dp, SCENARIO_FILES, 'corr-xml');
  const result = await service.compare(dp);

  assert.deepEqual(
    result.divergences.map(({ type, registration }) => [registration, type]),
    [
      ['T-0002', 'job-function-mismatch'],
      ['T-0002', 'admission-date-mismatch'],
      ['T-0002', 'salary-mismatch'],
      ['T-0003', 'terminated-without-s2299'],
      ['T-0004', 'admitted-without-s2200'],
    ],
  );
  const salary = result.divergences.find((d) => d.type === 'salary-mismatch');
  assert.deepEqual(
    { period: salary.period, registry: salary.registry, esocial: salary.esocial },
    { period: '2026-09', registry: 3000, esocial: 3187.55 },
  );
  const date = result.divergences.find((d) => d.type === 'admission-date-mismatch');
  assert.deepEqual({ registry: date.registry, esocial: date.esocial }, { registry: '2025-02-15', esocial: '2025-02-16' });

  // Sem classificação na baseline (P-46): não vira divergência, mas não é descartado.
  assert.deepEqual(result.unmatchedEvents, [{ type: 'S-2299', eventId: 'ID-D5', question: 'P-46' }]);
  assert.deepEqual(
    result.pendingClassification.map(({ eventId, question }) => [eventId, question]),
    [['ID-D6', 'P-46']],
  );
  assert.ok(result.pending.some((item) => item.question === 'P-38'));
});

test('F41-TC-005 políticas em aberto: correspondência obrigatória (P-45); sem política salarial a comparação fica pendente (P-28)', async () => {
  assert.throws(
    () => compareRegistryWithEsocial({ collaborators: [], events: [] }),
    (error) => error instanceof PendingDecisionError,
  );
  const { service, dp } = await setup({ salaryPolicy: null });
  await service.importXml(dp, SCENARIO_FILES, 'c');
  const result = await service.compare(dp);
  assert.ok(!result.divergences.some((d) => d.type === 'salary-mismatch'));
  assert.ok(result.pending.some((item) => item.question === 'P-28'));
});

test('F41-TC-006 reimportar o mesmo XML não duplica; auditoria sem CPF e sem salário', async () => {
  const { world, service, eventStore, dp } = await setup();
  const first = await service.importXml(dp, SCENARIO_FILES, 'c1');
  assert.equal(first.imported.length, SCENARIO_FILES.length);
  const second = await service.importXml(dp, SCENARIO_FILES, 'c2');
  assert.equal(second.imported.length, 0);
  assert.equal(second.duplicates.length, SCENARIO_FILES.length);
  assert.equal((await eventStore.list()).length, SCENARIO_FILES.length);

  const trail = JSON.stringify(await world.audit.list({ entityType: 'esocial-event' }));
  for (const forbidden of ['11111111111', '3187.55', '3187', '2500']) {
    assert.ok(!trail.includes(forbidden), forbidden);
  }
});

test('F41-TC-007 arquivo inválido é relatado por arquivo, sem valores; os demais são importados', async () => {
  const { service, dp } = await setup();
  const result = await service.importXml(
    dp,
    [
      { fileName: 'quebrado.xml', content: '<eSocial><evtAdmissao>' },
      ...SCENARIO_FILES.slice(0, 1),
      { fileName: 'tabela.xml', content: '<eSocial><evtTabRubrica Id="Z"/></eSocial>' },
    ],
    'c',
  );
  assert.deepEqual(
    result.errors.map(({ fileName, code }) => [fileName, code]),
    [
      ['quebrado.xml', 'xml-malformed'],
      ['tabela.xml', 'event-unsupported'],
    ],
  );
  assert.equal(result.imported.length, 1);
  assert.equal(result.signatureVerified, false);
});

test('F41-TC-008 sigilo salarial por permissão: quem vê a checagem sem a permissão de remuneração não recebe salário', async () => {
  const { world, service, dp } = await setup();
  await service.importXml(dp, SCENARIO_FILES, 'c');

  // RH recebe, como DADO, permissão para ver a checagem e o cadastro, mas não a remuneração do S-1200.
  const rhProfile = world.profileIds.get('RH');
  await world.store.addGrant({ profileId: rhProfile, module: 'esocial', action: 'view' });
  await world.store.addGrant({ profileId: rhProfile, module: 'collaborators', action: 'view' });
  const rh = world.identity('rh');

  const rhResult = JSON.stringify(await service.compare(rh));
  assert.ok(!rhResult.includes('salary-mismatch'));
  assert.ok(!rhResult.includes('3187.55') && !rhResult.includes('3000'));
  const rhEvents = await service.listEvents(rh);
  const rhJson = JSON.stringify(rhEvents);
  assert.ok(!rhJson.includes('3187.55') && !rhJson.includes('2500') && !rhJson.includes('fixedSalary'));
  assert.ok(rhEvents.filter((e) => e.type === 'S-1200').every((e) => e.amountsHidden === true));

  const dpEvents = JSON.stringify(await service.listEvents(dp));
  assert.ok(dpEvents.includes('3187.55'));
  assert.ok(!dpEvents.includes('11111111111') && !rhJson.includes('11111111111'), 'CPF nunca é devolvido');
  assert.ok(JSON.stringify(await service.compare(dp)).includes('salary-mismatch'));
});

test('F41-TC-009 autorização: só quem tem permissão importa e consulta', async () => {
  const { world, service } = await setup();
  for (const key of ['gestor', 'colaborador', 'rh', 'admin']) {
    await assert.rejects(service.importXml(world.identity(key), SCENARIO_FILES, 'c'), AccessDeniedError);
    await assert.rejects(service.compare(world.identity(key)), AccessDeniedError);
  }
});

test('F41-TC-010 a checagem não altera o cadastro', async () => {
  const { service, collaboratorStore, dp } = await setup();
  const before = JSON.stringify(await collaboratorStore.list());
  await service.importXml(dp, SCENARIO_FILES, 'c');
  await service.compare(dp);
  assert.equal(JSON.stringify(await collaboratorStore.list()), before);
});

test('F41-TC-011 conjunto comparado é política obrigatória (P-44): sem ela o caso de uso não monta; com ela, só o conjunto entra', async () => {
  const world = await createAccessWorld();
  const deps = {
    eventStore: createMemoryEsocialEventStore(),
    collaborators: {},
    authorizer: world.authorizer,
    gate: world.gate,
    audit: world.audit,
  };
  assert.throws(
    () => createEsocialCheckService({ ...deps, matchKey: MATCH_BY_REGISTRATION }),
    (error) => error.details.question === 'P-44',
  );

  const { world: scenario, eventStore, collaborators, service, dp } = await setup();
  await service.importXml(dp, SCENARIO_FILES, 'c');
  const scoped = createEsocialCheckService({
    eventStore,
    collaborators,
    authorizer: scenario.authorizer,
    gate: scenario.gate,
    audit: scenario.audit,
    matchKey: MATCH_BY_REGISTRATION,
    salaryPolicy: SALARY_POLICY,
    comparisonScope: (registry) => registry.filter((c) => c.admissionDate >= '2026-01-01'), // TESTE: só admissões a partir de 2026
  });
  const result = await scoped.compare(dp);
  assert.deepEqual(
    result.divergences.map(({ registration, type }) => [registration, type]),
    [['T-0004', 'admitted-without-s2200']],
  );
});

test('F41-TC-012 XML: referência a caractere inválido, controle, aninhamento excessivo e prefixo de fechamento diferente são recusados', () => {
  for (const bad of ['<a>&#x110000;</a>', '<a>&#0;</a>', '<a>&#x1;</a>', '<a>\u0001</a>', '<x:a></y:a>']) {
    assert.throws(() => parseXml(bad), { code: 'xml-malformed' }, JSON.stringify(bad));
  }

  assert.throws(() => parseXml('<a>'.repeat(100) + '</a>'.repeat(100)), { code: 'xml-too-deep' });
  assert.equal(parseXml('<x:a xmlns:x="u"></x:a>').name, 'a');
  assert.equal(Object.getPrototypeOf(parseXml('<a __proto__="x"/>').attributes), null);
});

test('F41-TC-013 eventos sem correspondência aparecem uma vez; S-1200 sem itens não é descartado', () => {
  const events = [
    parseEsocialEvent(
      s1200({
        id: 'ID-M',
        cpf: '77777777777',
        period: '2026-09',
        items: [
          { registration: 'X-1', rubric: '1000', amount: '1.00' },
          { registration: 'X-2', rubric: '1000', amount: '1.00' },
        ],
      }),
    ),
    parseEsocialEvent(s1200({ id: 'ID-V', cpf: '88888888888', period: '2026-09', items: [] })),
  ];
  const result = compareRegistryWithEsocial({ collaborators: [], events, matchKey: MATCH_BY_REGISTRATION });
  assert.deepEqual(result.unmatchedEvents.map((event) => event.eventId).sort(), ['ID-M', 'ID-V']);
});
