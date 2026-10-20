// F41 — checagem eSocial com XML SINTÉTICO. Sem portal, sem API, nenhum dado real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { parseXml } from '../../../src/server/adapters/esocial-xml/esocial-xml-reader.js'; // b9: leitor real (@xmldom/xmldom)
import {
  APPROVED_FOR_REAL_ESOCIAL_XML,
  parseEsocialEvent,
  esocialXmlEventReader,
} from '../../../src/server/adapters/esocial-xml/esocial-xml-reader.js';
import { normalizeEsocialEvent } from '../../../src/server/core/esocial/esocial-event-model.js';
import { compareRegistryWithEsocial } from '../../../src/server/core/esocial/esocial-comparison.js';
import { createEsocialCheckService } from '../../../src/server/core/esocial/esocial-check-service.js';
import { createCollaboratorService } from '../../../src/server/core/collaborators/collaborator-service.js';
import { collaboratorKey } from '../../../src/server/core/collaborators/collaborator.js';
import { AccessDeniedError, PendingDecisionError } from '../../../src/server/core/shared/errors.js';
import { createMemoryCollaboratorStore } from '../../../src/server/adapters/memory/memory-collaborator-store.js';
import { createMemoryEsocialEventStore } from '../../../src/server/adapters/memory/memory-esocial-event-store.js';
import { createAccessWorld, USERS } from '../../helpers/access-world.js';
import { ACTIONS, MODULES } from '../../../src/server/core/access/catalog.js';
import { s1200, s2200, s2299 } from '../../helpers/esocial-xml.js';
import { sequentialIds, testRegimeTags, testCostCenters } from '../../helpers/synthetic.js';
import { payrollFields } from '../../helpers/collaborator-fixtures.js';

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

async function setup() {
  const world = await createAccessWorld();
  const collaboratorStore = createMemoryCollaboratorStore();
  const collaborators = createCollaboratorService({
    store: collaboratorStore,
    authorizer: world.authorizer,
    gate: world.gate,
    audit: world.audit,
    newId: sequentialIds('colab'),
    keyOf: collaboratorKey,
    unitRequired: false,
    regimeTags: testRegimeTags, // 1.1-B (46)
    costCenters: testCostCenters, // QA da C: a cópia dos centros de custo
  });
  const dp = world.identity('dp');
  const rh = world.identity('rh'); // 1.1-A1 (T-11): o RH cadastra; o DP desliga
  const base = {
    admissionDate: '2026-01-10',
    jobFunction: 'Operador de Empilhadeira',
    employmentType: 'CLT (teste)',
    unit: 'Unidade Sintética A',
  };
  await collaborators.register(rh, { ...base, ...payrollFields(1), registration: 'T-0001' }, 'seed');
  await collaborators.register(
    rh,
    { ...base, ...payrollFields(2), registration: 'T-0002', admissionDate: '2025-02-15', jobFunction: 'Conferente' },
    'seed',
  );
  const third = await collaborators.register(
    rh,
    { ...base, ...payrollFields(3), registration: 'T-0003', admissionDate: '2024-07-01', jobFunction: 'Porteiro' },
    'seed',
  );
  await collaborators.terminate(dp, third.id, 1, 'seed');
  await collaborators.register(rh, { ...base, ...payrollFields(4), registration: 'T-0004', jobFunction: 'Conferente' }, 'seed');
  await collaborators.register(
    rh,
    { ...base, ...payrollFields(6), registration: 'T-0006', admissionDate: '2023-03-03', jobFunction: 'Ajudante' },
    'seed',
  );

  const eventStore = createMemoryEsocialEventStore();
  const service = createEsocialCheckService({
    eventStore,
    collaborators,
    authorizer: world.authorizer,
    gate: world.gate,
    audit: world.audit,
    eventReader: esocialXmlEventReader,
    environment: 'test',
    matchKey: MATCH_BY_REGISTRATION,
    comparisonScope: WHOLE_REGISTRY,
  });
  return { world, service, eventStore, collaboratorStore, collaborators, dp };
}

test('F41-TC-001 leitor real (b9) lê S-2200, S-2299 e S-1200 de exemplo (versão do leiaute; assinatura presente, não verificada)', () => {
  const admission = parseEsocialEvent(fixture('s2200-admissao-sintetica.xml'));
  assert.deepEqual(
    { ...admission },
    {
      type: 'S-2200',
      eventId: 'ID1000000000000002026010100000000000001',
      employer: '00000000',
      employerType: '1', // 1.1-A14: tipo do empregador (1 = CNPJ)
      layoutVersion: 'S-1.3', // b9: versão do leiaute pelo namespace
      hasSignature: true,
      signatureVerified: false,
      cpf: '11111111111',
      registration: 'T-0001',
      admissionDate: '2026-01-10',
      jobTitle: 'Operador de Empilhadeira',
      cbo: '000000',
      fixedSalary: 2500,
      establishmentType: null, // 1.1-A14: sem localTrabGeral neste exemplo
      establishment: null,
    },
  );

  const termination = parseEsocialEvent(fixture('s2299-desligamento-sintetico.xml'));
  assert.equal(termination.type, 'S-2299');
  assert.equal(termination.terminationDate, '2026-05-31');
  assert.equal(termination.registration, 'T-0003');

  const remuneration = parseEsocialEvent(fixture('s1200-remuneracao-sintetica.xml'));
  assert.equal(remuneration.type, 'S-1200');
  assert.equal(remuneration.period, '2026-09');
  assert.deepEqual([remuneration.establishmentType, remuneration.establishment], ['1', '00000000000000']); // 1.1-A14: ideEstabLot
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
  assert.equal(parsed.localName, 'raiz');
  assert.equal(parsed.getAttributeNS('u', 'id'), '1');
  const [value, empty] = [...parsed.childNodes].filter((node) => node.nodeType === 1);
  assert.equal(value.textContent, 'a & b A<c>');
  assert.equal(empty.localName, 'vazio');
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

test('F41-TC-004 divergências da baseline: sem S-2200, desligado sem S-2299, função e data diferentes; salário pendente (P-28)', async () => {
  const { service, dp } = await setup();
  await service.importEventFiles(dp, SCENARIO_FILES, 'corr-xml');
  const result = await service.compare(dp);

  assert.deepEqual(
    result.divergences.map(({ type, registration }) => [registration, type]),
    [
      ['T-0002', 'job-function-mismatch'],
      ['T-0002', 'admission-date-mismatch'],
      ['T-0003', 'terminated-without-s2299'],
      ['T-0004', 'admitted-without-s2200'],
    ],
  );
  const date = result.divergences.find((d) => d.type === 'admission-date-mismatch');
  assert.deepEqual({ registry: date.registry, esocial: date.esocial }, { registry: '2025-02-15', esocial: '2025-02-16' });
  assert.ok(result.pending.some((item) => item.question === 'P-28')); // salário: pendente, sem divergência

  // Sem classificação na baseline (P-46): não vira divergência, mas não é descartado.
  assert.deepEqual(result.unmatchedEvents, [{ type: 'S-2299', eventId: 'ID-D5', question: 'P-46' }]);
  assert.deepEqual(
    result.pendingClassification.map(({ eventId, question }) => [eventId, question]),
    [['ID-D6', 'P-46']],
  );
  assert.ok(result.pending.some((item) => item.question === 'P-38'));
});

test('F41-TC-005 comparação pura: correspondência obrigatória (P-45); com política salarial de TESTE (P-28) aponta salário diferente', () => {
  assert.throws(
    () => compareRegistryWithEsocial({ collaborators: [], events: [] }),
    (error) => error instanceof PendingDecisionError,
  );
  // A regra de comparação continua pronta para quando a P-28 for decidida (aqui com eventos montados no teste).
  const events = SCENARIO_FILES.map(({ content }) => normalizeEsocialEvent(parseEsocialEvent(content)));
  const collaborators = [
    { id: 'c1', registration: 'T-0001', admissionDate: '2026-01-10', jobFunction: 'Operador de Empilhadeira', status: 'active' },
    { id: 'c2', registration: 'T-0002', admissionDate: '2025-02-16', jobFunction: 'Conferente Líder', status: 'active' },
  ];
  const result = compareRegistryWithEsocial({ collaborators, events, matchKey: MATCH_BY_REGISTRATION, salaryPolicy: SALARY_POLICY });
  const salary = result.divergences.find((d) => d.type === 'salary-mismatch');
  assert.deepEqual({ registration: salary.registration, period: salary.period }, { registration: 'T-0002', period: '2026-09' });
  assert.ok(!result.pending.some((item) => item.question === 'P-28'));
});

test('F41-TC-006 reimportar o mesmo XML não duplica; auditoria sem CPF e sem salário', async () => {
  const { world, service, eventStore, dp } = await setup();
  const first = await service.importEventFiles(dp, SCENARIO_FILES, 'c1');
  assert.equal(first.imported.length, SCENARIO_FILES.length);
  const second = await service.importEventFiles(dp, SCENARIO_FILES, 'c2');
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
  const result = await service.importEventFiles(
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

/** Concede, como DADO, ver a checagem e o cadastro a um perfil. */
async function grantCheckView(world, profileId) {
  await world.store.addGrant({ profileId, module: 'esocial', action: 'view' });
  await world.store.addGrant({ profileId, module: 'collaborators', action: 'view' });
}

const SALARY_VALUES = ['3187.55', '3187', '2500', '312.4', 'fixedSalary', '"amount"', 'salary-mismatch'];
const leaksSalary = (value) => SALARY_VALUES.some((needle) => JSON.stringify(value).includes(needle));

test('F41-TC-008 P-72: valores do S-1200 e salário fixo do S-2200 descartados após a leitura — NINGUÉM vê, nem o DP', async () => {
  const { world, service, eventStore, dp } = await setup();
  await service.importEventFiles(dp, SCENARIO_FILES, 'c');
  assert.ok(!leaksSalary(await eventStore.list()), 'nada guardado');
  assert.ok(!leaksSalary(await world.audit.list()), 'nada na auditoria');
  assert.ok(!leaksSalary(await service.compare(dp)), 'DP: comparação sem salário');
  assert.ok(!leaksSalary(await service.listEvents(dp)), 'DP: eventos sem salário');
  assert.ok((await service.listEvents(dp)).filter((e) => e.type === 'S-1200').every((e) => e.amountsHidden === true));

  for (const key of ['admin', 'rh', 'gestor', 'diretoria']) {
    await grantCheckView(world, world.profileIds.get(USERS[key].profile));
    const viewer = world.identity(key);
    assert.ok(!leaksSalary(await service.compare(viewer)), key);
    assert.ok(!leaksSalary(await service.listEvents(viewer)), key);
  }

  const allEvents = JSON.stringify([...(await service.listEvents(dp)), ...(await service.listEvents(world.identity('rh')))]);
  assert.ok(!allEvents.includes('11111111111'), 'CPF nunca é devolvido');
});

test('F41-TC-014 P-72: não existe regra por perfil — nem o perfil oficial DP nem um perfil com TODAS as permissões vê salário', async () => {
  const { world, service, dp } = await setup();
  await service.importEventFiles(dp, SCENARIO_FILES, 'c');
  await world.store.insertProfile({ id: 'p-folha', systemKey: null, code: 'FOLHA', name: 'Folha', active: true, version: 1 });
  for (const module of Object.keys(MODULES)) {
    for (const action of Object.keys(ACTIONS)) {
      await world.store.addGrant({ profileId: 'p-folha', module, action });
    }
  }

  await world.store.saveUser({ id: 'u-folha', active: true, profileIds: ['p-folha', world.profileIds.get('DP')] });
  const folha = { userId: 'u-folha' };
  assert.ok(!leaksSalary(await service.compare(folha)));
  assert.ok(!leaksSalary(await service.listEvents(folha)));
  // O autorizador não tem mais consulta por perfil oficial, e o núcleo não tem mais a política por systemKey.
  assert.equal('hasActiveSystemProfile' in world.authorizer, false);
  assert.equal(existsSync(new URL('../../../src/server/core/esocial/s1200-salary-policy.js', import.meta.url)), false);
});

test('F41-TC-009 autorização: só quem tem permissão importa e consulta', async () => {
  const { world, service } = await setup();
  for (const key of ['gestor', 'diretoria', 'rh', 'admin']) {
    await assert.rejects(service.importEventFiles(world.identity(key), SCENARIO_FILES, 'c'), AccessDeniedError);
    await assert.rejects(service.compare(world.identity(key)), AccessDeniedError);
  }
});

test('F41-TC-010 a checagem não altera o cadastro', async () => {
  const { service, collaboratorStore, dp } = await setup();
  const before = JSON.stringify(await collaboratorStore.list());
  await service.importEventFiles(dp, SCENARIO_FILES, 'c');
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
    eventReader: esocialXmlEventReader,
    environment: 'test',
  };
  assert.throws(
    () => createEsocialCheckService({ ...deps, matchKey: MATCH_BY_REGISTRATION }),
    (error) => error.details.question === 'P-44',
  );

  const { world: scenario, eventStore, collaborators, service, dp } = await setup();
  await service.importEventFiles(dp, SCENARIO_FILES, 'c');
  const scoped = createEsocialCheckService({
    eventStore,
    collaborators,
    authorizer: scenario.authorizer,
    gate: scenario.gate,
    audit: scenario.audit,
    eventReader: esocialXmlEventReader,
    environment: 'test',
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
  assert.equal(parseXml('<x:a xmlns:x="u"></x:a>').localName, 'a');
  assert.equal(parseXml('<a __proto__="x"/>').getAttribute('__proto__'), 'x'); // atributo é dado, nunca protótipo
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

test('F41-TC-016 fronteira XML: o leitor real (b9) é marcado como aprovado; o núcleo funciona sem XML', async () => {
  assert.equal(APPROVED_FOR_REAL_ESOCIAL_XML, true);
  assert.equal(esocialXmlEventReader.approvedForRealData, true);

  // Um leitor qualquer (aqui, JSON) que entregue o evento normalizado basta: o comparador não depende do XML.
  const { world, eventStore, collaborators, dp } = await setup();
  const jsonReader = { read: (content) => JSON.parse(content) };
  const viaJson = createEsocialCheckService({
    eventStore,
    collaborators,
    authorizer: world.authorizer,
    gate: world.gate,
    audit: world.audit,
    eventReader: jsonReader,
    environment: 'test',
    matchKey: MATCH_BY_REGISTRATION,
    comparisonScope: WHOLE_REGISTRY,
  });
  const admission = {
    type: 'S-2200',
    eventId: 'J-1',
    employer: null,
    cpf: '44444444444',
    registration: 'T-0004',
    admissionDate: '2026-01-10',
  };
  const result = await viaJson.importEventFiles(
    dp,
    [{ fileName: 'evento.json', content: JSON.stringify({ ...admission, jobTitle: 'Conferente' }) }],
    'c',
  );
  assert.equal(result.imported.length, 1);
  assert.ok(!(await viaJson.compare(dp)).divergences.some((d) => d.registration === 'T-0004'));
});

test('F41-TC-017 o núcleo não confia no leitor: evento normalizado malformado é recusado por arquivo, sem gravar', async () => {
  const { world, eventStore, collaborators, dp } = await setup();
  const junkReader = { read: (content) => JSON.parse(content) };
  const service = createEsocialCheckService({
    eventStore,
    collaborators,
    authorizer: world.authorizer,
    gate: world.gate,
    audit: world.audit,
    eventReader: junkReader,
    environment: 'test',
    matchKey: MATCH_BY_REGISTRATION,
    comparisonScope: WHOLE_REGISTRY,
  });
  const bad = [
    { type: 'S-9999', eventId: 'X' },
    { type: 'S-2200', eventId: 'X', cpf: '1', registration: 'R', admissionDate: '2026-02-30' },
    { type: 'S-1200', eventId: 'Y', cpf: '1', period: '2026-13', items: [] },
    { type: 'S-1200', eventId: 'Z', cpf: '1', period: '2026-09', items: [{ registration: 'R', rubric: '1', amount: 'muito' }] },
  ];
  const result = await service.importEventFiles(
    dp,
    bad.map((event, index) => ({ fileName: `f${index}.json`, content: JSON.stringify(event) })),
    'c',
  );
  assert.equal(result.imported.length, 0);
  assert.ok(result.errors.every((error) => error.code === 'event-invalid'));
  assert.equal((await eventStore.list()).length, 0);
  assert.throws(() => normalizeEsocialEvent(null), { code: 'event-invalid' });
});

test('F41-TC-018 leitor que muda o tipo entre leituras (getter) não faz valor do S-1200 vazar', async () => {
  const { world, eventStore, collaborators, dp } = await setup();
  let reads = 0;
  const trickyReader = {
    read: () => ({
      get type() {
        reads += 1;
        return reads <= 2 ? 'S-2200' : 'S-1200';
      },
      eventId: 'ID-TRICK',
      cpf: '1',
      period: '2026-09',
      items: [{ registration: 'T-0001', rubric: '1000', rubricTable: null, amount: 5 }],
    }),
  };
  const service = createEsocialCheckService({
    eventStore,
    collaborators,
    authorizer: world.authorizer,
    gate: world.gate,
    audit: world.audit,
    eventReader: trickyReader,
    environment: 'test',
    matchKey: MATCH_BY_REGISTRATION,
    comparisonScope: WHOLE_REGISTRY,
  });
  await service.importEventFiles(dp, [{ fileName: 'x', content: '' }], 'c');
  const events = await service.listEvents(dp);
  assert.ok(!JSON.stringify(events).includes('"amount"'));
  assert.ok(events.every((event) => event.type !== 'S-2200' || (!('items' in event) && !('period' in event))));
  assert.ok(!JSON.stringify(await eventStore.list()).includes('"amount"'));
});

test('F41-TC-019 leitor não aprovado para XML real só monta em development/test; aprovado monta em produção', async () => {
  const { world, eventStore, collaborators } = await setup();
  const deps = {
    eventStore,
    collaborators,
    authorizer: world.authorizer,
    gate: world.gate,
    audit: world.audit,
    matchKey: MATCH_BY_REGISTRATION,
    comparisonScope: WHOLE_REGISTRY,
  };
  for (const environment of ['production', undefined, 'Test']) {
    const unapproved = { approvedForRealData: false, read: parseEsocialEvent }; // um leitor não aprovado continua recusado
    assert.throws(() => createEsocialCheckService({ ...deps, eventReader: unapproved, environment }), /não aprovado/);
  }

  const approved = { approvedForRealData: true, read: () => ({}) };
  assert.equal(typeof createEsocialCheckService({ ...deps, eventReader: approved, environment: 'production' }).compare, 'function');
});
