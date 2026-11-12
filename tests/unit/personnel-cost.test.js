// 1.2-esocial-custo (AA-18) — Núcleo do custo de pessoal pelo eSocial, sem banco: leitura do pacote (XSD oficial S-1.3; S-1.2
// só estrutural), versão vigente (retificação e S-3000), classificação das verbas, fora do cadastro, duas empresas, competência
// mista, conferência com os retornos, máscara (AA-17) e cifra. Só XML SINTÉTICOS (tests/helpers/esocial-cost-samples.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCostPackage } from '../../src/server/adapters/esocial-xml/esocial-cost-package.js';
import { assembleCompetence, competenceOf, ROW_AMOUNTS } from '../../src/server/core/personnel-cost/cost-package.js';
import { classify, registrationKey } from '../../src/server/core/personnel-cost/cost-rules.js';
import { companyResolver, registryMatcher } from '../../src/server/core/personnel-cost/cost-registry.js';
import { createSealer, maskAmounts } from '../../src/server/core/personnel-cost/cost-values.js';
import { createScrambler } from '../../src/server/core/lgpd/scrambler.js';
import {
  RESCISSION_RUBRICS,
  RUBRICS,
  fakeCpf,
  receiptOf,
  s1010,
  s1200,
  s2299,
  s2200Stub,
  s3000,
  s5001,
  s5003,
  s5011,
  worker,
  zipOf,
} from '../helpers/esocial-cost-samples.js';

const MB = 1024 * 1024;
const read = (files, options = {}) =>
  readCostPackage([{ name: 'pacote.zip', bytes: zipOf(files) }], { maxUploadBytes: 250 * MB, ...options });
const assemble = (result, options = {}) =>
  assembleCompetence(result.events, {
    competence: competenceOf(result.events.filter((event) => event.type === 'S-1200')).predominant,
    ...options,
  });

test('CC-TC-001 pacote do portal: usa só S-1200, S-1010, S-5001, S-5003, S-5011 e S-3000; conta e ignora os demais; XSD oficial S-1.3 aprova os sintéticos', async () => {
  const a = worker(1);
  const result = await read([
    ...a.files,
    { name: 'S-1010.xml', text: s1010({ rubric: RUBRICS.salario }) },
    { name: 'S-5011.xml', text: s5011({ baseCents: a.base, discountCents: a.discount }) },
    { name: 'S-2200.xml', text: s2200Stub() },
    { name: 'leia-me.txt', text: 'não é XML' },
  ]);
  assert.deepEqual(result.counts, { 'S-1200': 1, 'S-5001': 1, 'S-5003': 1, 'S-1010': 1, 'S-5011': 1 });
  assert.deepEqual(result.ignored, { 'S-2200': 1, 'não XML': 1 });
  assert.deepEqual([result.rejected, result.withoutSchema, result.files], [[], 0, 7]);
  assert.match(result.packages[0].sha256, /^[0-9a-f]{64}$/);
});

test('CC-TC-002 XML inválido vai para os rejeitados com o motivo (estrutura ou XSD), sem derrubar o resto; o motivo nunca traz valor do XML', async () => {
  const a = worker(2);
  const invalidXsd = s1200({
    cpf: fakeCpf(3),
    registration: 'M0003',
    items: [{ rubric: RUBRICS.salario, cents: 1000 }],
    receipt: receiptOf(3),
  }).replace('<codLotacao>LOT01</codLotacao>', '<codLotacao>LOT01</codLotacao><campoInventado>SEGREDO-123</campoInventado>');
  const result = await read([
    ...a.files,
    { name: 'quebrado.xml', text: '<eSocial><evtRemun>' },
    { name: 'fora-do-xsd.xml', text: invalidXsd },
  ]);
  assert.equal(result.events.filter((event) => event.type === 'S-1200').length, 1);
  assert.deepEqual(result.rejected.map((item) => item.file).sort(), ['fora-do-xsd.xml', 'quebrado.xml']);
  const reason = result.rejected.find((item) => item.file === 'fora-do-xsd.xml').reason;
  assert.match(reason, /^Fora do XSD oficial do eSocial: /);
  assert.ok(!reason.includes('SEGREDO-123'));
});

test('CC-TC-003 S-1.2: lido pela estrutura (sem XSD publicado), contado como "sem esquema"; S-1.3 valida pelo XSD', async () => {
  const old = worker(4, { layout: 'S-1.2' });
  const result = await read(old.files);
  assert.equal(result.withoutSchema, 3);
  assert.equal(result.rejected.length, 0);
  assert.equal(assemble(result).rows.length, 1);
});

test('CC-TC-004 classificação pela natureza e pelo tipo; desconto de natureza 1000 continua desconto; sem tipo = sem classificação; o de/para vale sobre a automática', () => {
  assert.equal(classify({ nature: '1000', type: '1' }), 'base');
  assert.equal(classify({ nature: '1003', type: '1' }), 'overtime');
  assert.equal(classify({ nature: '1205', type: '1' }), 'night');
  assert.equal(classify({ nature: '1202', type: '1' }), 'unhealthy');
  assert.equal(classify({ nature: '1203', type: '1' }), 'hazard');
  assert.equal(classify({ nature: '1002', type: '1' }), 'dsr');
  assert.equal(classify({ nature: '1099', type: '1' }), 'otherEarnings');
  assert.equal(classify({ nature: '1000', type: '2' }), 'deductions');
  assert.equal(classify({ nature: '9901', type: '3' }), 'informative');
  assert.equal(classify({ nature: '9901', type: '4' }), 'informative');
  assert.equal(classify({ nature: '1000', type: null }), null);
  assert.equal(classify(null), null);
  assert.equal(classify({ nature: '1099', type: '1' }, 'overtime'), 'overtime');
  assert.equal(registrationKey(' 000123 '), '123');
  assert.equal(registrationKey('ab-1'), 'AB-1');
});

test('CC-TC-005 rubrica sem natureza/tipo no recibo e sem S-1010: sem classificação, o valor não entra em nenhuma coluna (vai para a lista)', async () => {
  const cpf = fakeCpf(5);
  const odd = { ...RUBRICS.premio, code: '7777', nature: '', type: '' };
  const result = await read([
    {
      name: 'a.xml',
      text: s1200({
        cpf,
        registration: 'M5',
        items: [
          { rubric: RUBRICS.salario, cents: 200000 },
          { rubric: odd, cents: 12345 },
        ],
        receipt: receiptOf(5),
      }),
    },
  ]);
  const assembled = assemble(result);
  assert.deepEqual(
    assembled.unclassified.map((item) => item.code),
    ['7777'],
  );
  assert.equal(assembled.rows[0].amounts.earnings, 200000);
  assert.equal(assembled.rows[0].amounts.unclassified, 12345);
  // com o de/para, entra
  const fixed = assemble(result, { overrides: new Map([[assembled.unclassified[0].key, 'otherEarnings']]) });
  assert.deepEqual([fixed.unclassified.length, fixed.rows[0].amounts.earnings], [0, 212345]);
});

test('CC-TC-006 retificação: vale só a versão retificadora; o retorno (S-5001/S-5003) do recibo retificado não conta', async () => {
  const cpf = fakeCpf(6);
  const original = receiptOf(60);
  const fixedReceipt = receiptOf(61);
  const result = await read([
    { name: 'orig.xml', text: s1200({ cpf, registration: 'M6', items: [{ rubric: RUBRICS.salario, cents: 100000 }], receipt: original }) },
    {
      name: 'ret.xml',
      text: s1200({
        cpf,
        registration: 'M6',
        items: [{ rubric: RUBRICS.salario, cents: 150000 }],
        receipt: fixedReceipt,
        retifies: original,
      }),
    },
    { name: '5001a.xml', text: s5001({ cpf, registration: 'M6', baseReceipt: original, baseCents: 100000, discountCents: 9000 }) },
    { name: '5001b.xml', text: s5001({ cpf, registration: 'M6', baseReceipt: fixedReceipt, baseCents: 150000, discountCents: 13500 }) },
  ]);
  const assembled = assemble(result);
  assert.deepEqual([assembled.stats.vigentes, assembled.stats.rectified], [1, 1]);
  assert.deepEqual(
    [assembled.rows[0].amounts.base, assembled.rows[0].amounts.inssBase, assembled.rows[0].amounts.inss],
    [150000, 150000, 13500],
  );
});

test('CC-TC-007 exclusão por S-3000: o S-1200 excluído sai; retorno de S-1200 que não veio no pacote = pacote possivelmente incompleto', async () => {
  const kept = worker(7);
  const gone = worker(8);
  const missing = worker(9);
  const result = await read([
    ...kept.files,
    ...gone.files,
    { name: 'excl.xml', text: s3000({ cpf: gone.cpf, excludedReceipt: gone.receipt }) },
    missing.files[1], // só o S-5001 de um S-1200 que não veio
  ]);
  const assembled = assemble(result);
  assert.deepEqual([assembled.stats.vigentes, assembled.stats.excluded, assembled.rows.length], [1, 1, 1]);
  assert.equal(assembled.rows[0].cpf, kept.cpf);
  assert.deepEqual(assembled.stats.orphanReturns, { s5001: 1, s5003: 0 });
});

test('CC-TC-008 cadastro por CPF + empresa (D55): a empresa sai do ESTABELECIMENTO (matriz e filial com a mesma raiz); a matrícula do eSocial fica como atributo; quem não casa entra marcado', async () => {
  // 00001 (matriz) e 00002 (filial) com a mesma raiz: só o estabelecimento separa
  const companies = [
    { code: '00001', cnpjRoot: '12345678', establishmentType: 'cnpj', establishment: '12.345.678/0001-90' },
    { code: '00002', cnpjRoot: '12345678', establishmentType: 'cnpj', establishment: '12345678000270' },
  ];
  const matriz = worker(10, { registration: 'E-000123-XYZ' });
  const filial = worker(11, { establishment: '12345678000270' });
  const outside = worker(12);
  const result = await read([...matriz.files, ...filial.files, ...outside.files]);
  const people = [
    {
      id: 'c1',
      cpf: matriz.cpf,
      companyCode: '00001',
      registration: '000123',
      admissionDate: '2024-03-01',
      name: 'Pessoa Fictícia 1',
      department: 'Depto',
      costCenter: 'CC1',
      jobFunction: 'Conferente',
    },
    { id: 'c2', cpf: filial.cpf, companyCode: '00002', registration: '000124', admissionDate: '2024-03-01' },
    { id: 'c3', cpf: outside.cpf, companyCode: '00002', registration: '000125', admissionDate: '2024-03-01' }, // outra empresa
  ];
  const { match } = registryMatcher(people, { competence: '2026-08' });
  const assembled = assemble(result, { registry: match, companyOf: companyResolver(companies) });
  const byCpf = (cpf) => assembled.rows.find((item) => item.cpf === cpf);
  assert.deepEqual(
    [byCpf(matriz.cpf).companyCode, byCpf(filial.cpf).companyCode, byCpf(outside.cpf).companyCode],
    ['00001', '00002', '00001'],
  );
  assert.deepEqual(
    [byCpf(matriz.cpf).inRegistry, byCpf(matriz.cpf).registry.department, byCpf(matriz.cpf).registration],
    [true, 'Depto', 'E-000123-XYZ'],
  );
  assert.equal(byCpf(filial.cpf).registry.id, 'c2');
  assert.equal(byCpf(outside.cpf).inRegistry, false, 'mesmo CPF em outra empresa não casa');
  assert.equal(assembled.outsideRegistry, 1);
  // sem estabelecimento cadastrado: vale a raiz, só se ela tiver uma empresa
  assert.equal(companyResolver([{ code: '00005', cnpjRoot: '99999999' }])({ number: '99999999000100' }, '99999999'), '00005');
  assert.equal(companyResolver(companies)({ number: '12345678000999' }, '12345678'), null);
});

test('CC-TC-014 mais de um vínculo do mesmo CPF na mesma empresa: desempate pela admissão (S-2200 do pacote, senão a mais recente até o fim da competência); empate = vínculo ambíguo', () => {
  const cpf = fakeCpf(30);
  const people = [
    { id: 'antigo', cpf, companyCode: '00001', admissionDate: new Date('2020-01-10') },
    { id: 'novo', cpf, companyCode: '00001', admissionDate: new Date('2026-07-01') },
    { id: 'futuro', cpf, companyCode: '00001', admissionDate: new Date('2026-10-01') },
  ];
  const byPackage = registryMatcher(people, { competence: '2026-08', admissions: [{ cpf, registration: 'E1', date: '2020-01-10' }] });
  assert.equal(byPackage.match(cpf, '00001', 'E1').id, 'antigo');
  const byDate = registryMatcher(people, { competence: '2026-08' });
  assert.equal(byDate.match(cpf, '00001', 'E9').id, 'novo');
  assert.equal(byDate.stats.tieBroken, 1);
  const tie = registryMatcher(
    [
      { id: 'a', cpf, companyCode: '00001', admissionDate: '2026-07-01' },
      { id: 'b', cpf, companyCode: '00001', admissionDate: '2026-07-01' },
    ],
    { competence: '2026-08' },
  );
  assert.equal(tie.match(cpf, '00001', 'E1'), null);
  assert.equal(tie.stats.ambiguous, 1);
});

test('CC-TC-015 INSS do segurado: vencimento com codIncCP 31 é DEVOLUÇÃO e subtrai (as bases seguem a incidência; a natureza só escolhe a coluna)', async () => {
  const cpf = fakeCpf(31);
  const refund = { code: '204FERI', table: 'TAB1', nature: '9201', type: '1', cp: '31', fgts: '00', description: 'DEVOLUCAO INSS' };
  const items = [
    { rubric: RUBRICS.salario, cents: 300000 },
    { rubric: RUBRICS.inss, cents: 27000 },
    { rubric: refund, cents: 2000 },
  ];
  const result = await read([
    { name: 'a.xml', text: s1200({ cpf, registration: 'M31', items, receipt: receiptOf(31) }) },
    { name: 'b.xml', text: s5001({ cpf, registration: 'M31', baseReceipt: receiptOf(31), baseCents: 300000, discountCents: 25000 }) },
  ]);
  const company = assemble(result).companies[0];
  assert.equal(company.inss.rubrics, 25000);
  assert.equal(company.inss.rubrics, company.inss.s5001);
});

test('CC-TC-009 duas empresas: totais por empresa; conferência das rubricas × S-5001/S-5011/S-5003 sem diferença nos sintéticos coerentes', async () => {
  const a = worker(12, { root: '11111111' });
  const b = worker(13, { root: '22222222' });
  const c = worker(14, { root: '22222222' });
  const result = await read([
    ...a.files,
    ...b.files,
    ...c.files,
    { name: '5011a.xml', text: s5011({ root: '11111111', baseCents: a.base, discountCents: a.discount }) },
    { name: '5011b.xml', text: s5011({ root: '22222222', baseCents: b.base + c.base, discountCents: b.discount + c.discount }) },
  ]);
  const assembled = assemble(result);
  assert.deepEqual(
    assembled.companies.map((company) => [company.employer, company.workers]),
    [
      ['11111111', 1],
      ['22222222', 2],
    ],
  );
  for (const company of assembled.companies) {
    assert.equal(company.inssBase.rubrics, company.inssBase.s5001, company.employer);
    assert.equal(company.inssBase.s5001, company.inssBase.s5011, company.employer);
    assert.equal(company.inss.rubrics, company.inss.s5001, company.employer);
    assert.equal(company.inss.s5001, company.inss.s5011, company.employer);
    assert.equal(company.fgtsBase.rubrics, company.fgtsBase.s5003, company.employer);
    assert.equal(company.fgts.calculated, company.fgts.s5003, company.employer);
  }

  const row = assembled.rows.find((item) => item.cpf === a.cpf).amounts;
  assert.equal(row.earnings, row.base + row.overtime + row.dsr);
  assert.equal(row.totalEsocial, row.earnings + row.fgts);
  assert.deepEqual([row.inssBase, row.inss, row.fgtsBase, row.fgts], [a.base, a.discount, a.fgtsBase, a.fgts]);
});

test('CC-TC-010 competência mista: a predominante é sugerida e a mistura é avisada; montar outra competência usa só os S-1200 dela', async () => {
  const result = await read([...worker(15).files, ...worker(16).files, ...worker(17, { period: '2026-07' }).files]);
  const { predominant, periods, mixed } = competenceOf(result.events.filter((event) => event.type === 'S-1200'));
  assert.deepEqual([predominant, mixed], ['2026-08', true]);
  assert.deepEqual(periods, [
    { period: '2026-08', count: 2 },
    { period: '2026-07', count: 1 },
  ]);
  assert.equal(assembleCompetence(result.events, { competence: '2026-07' }).rows.length, 1);
});

test('CC-TC-011 máscara (AA-17): nenhum valor individual diferente de zero igual ao do XML; proventos = valor HMAC do CPF; mesmo CPF, mesmo valor', async () => {
  const scrambler = createScrambler('chave-de-teste-ficticia-com-32-caracteres-ou-mais');
  const result = await read([...worker(18).files, ...worker(19).files, ...worker(20).files]);
  const realValues = new Set();
  for (const event of result.events) {
    if (event.type === 'S-1200') for (const item of event.items) realValues.add(item.cents);
    if (event.type === 'S-5001') for (const base of event.bases) realValues.add(base.cents);
    if (event.type === 'S-5003')
      for (const w of event.workers) for (const base of w.bases) realValues.add(base.baseCents).add(base.depositCents);
  }

  for (const row of assemble(result).rows) {
    for (const name of ROW_AMOUNTS) if (row.amounts[name] !== 0) realValues.add(row.amounts[name]);
    const masked = maskAmounts(row.amounts, row.cpf, scrambler);
    assert.equal(masked.earnings, Math.round(scrambler.salary(row.cpf) * 100) + (masked.earnings === row.amounts.earnings ? 1 : 0));
    for (const name of ROW_AMOUNTS) {
      if (masked[name] !== 0) assert.ok(!realValues.has(masked[name]), `${name} mascarado igual a um valor real`);
    }

    assert.deepEqual(maskAmounts(row.amounts, row.cpf, scrambler), masked);
  }
});

test('CC-TC-012 cifra em repouso (sem a máscara): abre com a mesma chave; outra chave ou texto alterado não abrem', () => {
  const sealer = createSealer('chave-do-custo-ficticia-para-teste-1234567890');
  const value = { base: 300000, fgts: 24000 };
  const sealed = sealer.seal(value);
  assert.match(sealed, /^v1:/);
  assert.ok(!sealed.includes('300000'));
  assert.deepEqual(sealer.open(sealed), value);
  assert.throws(() => createSealer('outra-chave-ficticia-para-teste-0987654321').open(sealed));
  const parts = sealed.split(':');
  parts[3] = `${parts[3][0] === 'A' ? 'B' : 'A'}${parts[3].slice(1)}`; // um byte dos dados alterado
  assert.throws(() => sealer.open(parts.join(':')));
  assert.throws(() => createSealer('curta'), TypeError);
});

test('CC-TC-013 limites: envio acima do limite configurado é recusado com o valor encontrado; .zip dentro de .zip recusado', async () => {
  const files = worker(21).files;
  await assert.rejects(read(files, { maxUploadBytes: 100 }), { code: 'package-limit' });
  await assert.rejects(read([{ name: 'dentro.zip', text: zipOf(files) }]), { code: 'zip-nested' });
});

test('CC-TC-016 verbas rescisórias (S-2299/S-2399, opção ligada): coluna própria, somam nos proventos e nas bases pela incidência; a conferência (S-1200 + S-2299) × S-5001/S-5003 fecha; S-3000 e retificação valem; opção desligada = fora', async () => {
  const cpf = fakeCpf(40);
  const salary = [{ rubric: RUBRICS.salario, cents: 150000 }];
  const rescission = [
    { rubric: RESCISSION_RUBRICS.saldo, cents: 50000 },
    { rubric: RESCISSION_RUBRICS.aviso, cents: 200000 },
    { rubric: RESCISSION_RUBRICS.inss, cents: 18000 },
  ];
  const s1200Receipt = receiptOf(40);
  const firstTermination = receiptOf(41, '1.2');
  const termination = receiptOf(42, '1.2');
  const tsvCpf = fakeCpf(43);
  const files = [
    { name: 'r.xml', text: s1200({ cpf, registration: 'M40', items: salary, receipt: s1200Receipt }) },
    // primeira versão do desligamento, retificada pela segunda
    {
      name: 'd1.xml',
      text: s2299({ cpf, registration: 'M40', items: [{ rubric: RESCISSION_RUBRICS.saldo, cents: 1 }], receipt: firstTermination }),
    },
    { name: 'd2.xml', text: s2299({ cpf, registration: 'M40', items: rescission, receipt: termination, retifies: firstTermination }) },
    // o retorno aponta o último evento (o S-2299) e soma S-1200 + S-2299
    { name: 'b.xml', text: s5001({ cpf, registration: 'M40', baseReceipt: termination, baseCents: 200000, discountCents: 18000 }) },
    { name: 'f.xml', text: s5003({ cpf, registration: 'M40', baseReceipt: termination, baseCents: 400000, depositCents: 32000 }) },
    // TSVE (S-2399) excluído por S-3000: não entra
    { name: 't.xml', text: s2299({ cpf: tsvCpf, registration: null, items: rescission, receipt: receiptOf(44, '1.2'), tsv: true }) },
    { name: 'x.xml', text: s3000({ cpf: tsvCpf, excludedReceipt: receiptOf(44, '1.2') }) },
  ];
  const result = await read(files);
  assert.equal(result.rejected.length, 0, JSON.stringify(result.rejected));
  const on = assemble(result);
  assert.deepEqual(on.stats.terminations, {
    total: 3,
    vigentes: 1,
    excluded: 1,
    rectified: 1,
    notAccepted: 0,
    otherPeriod: 0,
    included: true,
  });
  assert.equal(on.rows.length, 1);
  const row = on.rows[0].amounts;
  assert.deepEqual([row.base, row.rescission, row.earnings, row.deductions], [150000, 250000, 400000, 18000]);
  const company = on.companies[0];
  assert.deepEqual([company.inssBase.rubrics, company.inssBase.s5001], [200000, 200000]);
  assert.deepEqual([company.inss.rubrics, company.inss.s5001], [18000, 18000]);
  assert.deepEqual([company.fgtsBase.rubrics, company.fgtsBase.s5003], [400000, 400000]);
  assert.deepEqual(on.stats.orphanReturns, { s5001: 0, s5003: 0 });

  const off = assemble(result, { includeRescission: false });
  assert.equal(off.stats.terminations.included, false);
  assert.deepEqual([off.rows[0].amounts.rescission, off.rows[0].amounts.earnings], [0, 150000]);
  assert.notEqual(off.companies[0].inssBase.rubrics, off.companies[0].inssBase.s5001, 'sem a rescisão, a conferência mostra a diferença');
});

test('CC-TC-017 conferência S-5001 × S-5011: salário-maternidade (tpValor 32 × vrSalMat) e retorno sem rubrica no mês entram nos totais dos retornos', async () => {
  const mother = fakeCpf(50);
  const onlyPrior = fakeCpf(51);
  const maternity = { code: '0400', table: 'TAB1', nature: '4050', type: '1', cp: '21', fgts: '11', description: 'SALARIO MATERNIDADE' };
  const files = [
    {
      name: 'm.xml',
      text: s1200({ cpf: mother, registration: 'M50', items: [{ rubric: maternity, cents: 300000 }], receipt: receiptOf(50) }),
    },
    {
      name: 'm5001.xml',
      text: s5001({ cpf: mother, registration: 'M50', baseReceipt: receiptOf(50), baseCents: 300000, discountCents: 27000 }).replace(
        '<tpValor>11</tpValor>',
        '<tpValor>32</tpValor>',
      ),
    },
    // S-1200 sem itens do mês (aqui: sem rubrica nenhuma lida) e o retorno dele
    {
      name: 'p.xml',
      text: s1200({ cpf: onlyPrior, registration: 'M51', items: [{ rubric: RUBRICS.baseInfo, cents: 1 }], receipt: receiptOf(51) }),
    },
    {
      name: 'p5001.xml',
      text: s5001({ cpf: onlyPrior, registration: 'M51', baseReceipt: receiptOf(51), baseCents: 50000, discountCents: 4000 }),
    },
    { name: 'cs.xml', text: s5011({ baseCents: 50000, maternityCents: 300000, discountCents: 31000 }) },
  ];
  const company = assemble(await read(files)).companies[0];
  assert.deepEqual([company.inssBase.s5001, company.inssBase.s5011], [350000, 350000], 'vrSalMat soma do lado do S-5011');
  assert.deepEqual([company.inss.s5001, company.inss.s5011], [31000, 31000], 'o retorno sem rubrica entra no total do S-5001');
  assert.equal(company.inssBase.rubrics, 300000, 'nas rubricas, só o que veio no S-1200');
});
