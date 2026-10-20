// 1.1-A14 (P-141) — a checagem do eSocial casa o XML com o código da empresa pelo estabelecimento; sem ele, pela raiz (ou
// CPF do empregador) e, com mais de um código, "empresa ambígua". Empresas e XML FICTÍCIOS (cenários 17, 18 e 19).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esocialSamples } from '../../../scripts/lib/esocial-samples.js';
import { FICTITIOUS_COMPANY_REGISTRY, FICTITIOUS_EMPLOYER_CPF } from '../../../scripts/lib/fictitious-collaborators.js';
import { AMBIGUOUS_COMPANY_WARNING, createEsocialPreviewService } from '../../../src/server/core/esocial/esocial-preview-service.js';
import { esocialXmlEventReader } from '../../../src/server/adapters/esocial-xml/esocial-xml-reader.js';
import { createMemoryImportExecutionStore } from '../../../src/server/adapters/memory/memory-import-execution-store.js';

const samples = Object.fromEntries(esocialSamples().map((sample) => [sample.folder, sample]));
const identity = { userId: 'u-dp', login: 'dp' };
const filesOf = (folder) => samples[folder].files.map(({ name, bytes }) => ({ fileName: name, content: bytes.toString('utf8') }));

function service(companies = FICTITIOUS_COMPANY_REGISTRY, registry = []) {
  return createEsocialPreviewService({
    collaborators: { list: async () => registry }, // ninguém no cadastro: o arquivo casado vira "não encontrado no cadastro"
    executions: createMemoryImportExecutionStore(),
    authorizer: { ensure: async () => {}, can: async () => true },
    eventReader: esocialXmlEventReader,
    matchKey: { ofCollaborator: (c) => `${c.cpf}|${c.companyCode}`, ofReference: (ref) => `${ref.cpf}|${ref.companyCode}` },
    scope: (all) => all,
    companyRegistry: async () => companies,
  });
}

async function itemsOf(folder, companies) {
  const checker = service(companies);
  const result = await checker.check(identity, filesOf(folder));
  return (await checker.report(identity, result.id)).items;
}

const NOT_FOUND = /não encontrado no cadastro/;

test('A14-TC-020 matriz e filial com a mesma raiz: cada XML casa com o próprio código pelo estabelecimento (sem "ambígua")', async () => {
  const items = await itemsOf('17-matriz-e-filial');
  assert.equal(items.filter((item) => NOT_FOUND.test(item.message)).length, 2);
  assert.ok(!items.some((item) => item.message === AMBIGUOUS_COMPANY_WARNING));
  assert.ok(!items.some((item) => item.kind === 'error'));
});

test('A14-TC-021 sem estabelecimento no XML e a raiz com dois códigos: aviso "empresa ambígua"; o arquivo não é comparado', async () => {
  const items = await itemsOf('18-raiz-com-dois-codigos-sem-estabelecimento');
  assert.deepEqual(
    items.map(({ kind, message }) => ({ kind, message })),
    [{ kind: 'warning', message: AMBIGUOUS_COMPANY_WARNING }],
  );
});

test('A14-TC-022 empregador pessoa física (tpInsc 2): casa com o código do CPF; o CPF não aparece no relatório', async () => {
  const items = await itemsOf('19-empregador-pessoa-fisica');
  assert.equal(items.filter((item) => NOT_FOUND.test(item.message)).length, 1);
  assert.ok(!JSON.stringify(items).includes(FICTITIOUS_EMPLOYER_CPF));
  // Sem o código do CPF em "Empresas do grupo": erro que não mostra o número.
  const without = await itemsOf(
    '19-empregador-pessoa-fisica',
    FICTITIOUS_COMPANY_REGISTRY.filter((company) => company.code !== 'FIC-07'),
  );
  assert.equal(without.length, 1);
  assert.equal(without[0].kind, 'error');
  assert.match(without[0].message, /empregador pessoa física \(CPF\)/);
  assert.ok(!JSON.stringify(without).includes(FICTITIOUS_EMPLOYER_CPF));
});

test('A14-TC-023 estabelecimento do XML que não está em nenhum código do empregador: erro dizendo o CNPJ do estabelecimento', async () => {
  const onlyMatriz = FICTITIOUS_COMPANY_REGISTRY.filter((company) => company.code !== 'FIC-04');
  const items = await itemsOf('17-matriz-e-filial', onlyMatriz);
  const errors = items.filter((item) => item.kind === 'error');
  assert.equal(errors.length, 1);
  assert.match(
    errors[0].message,
    /^Estabelecimento do XML \(CNPJ 99\.999\.993\/0002-\d{2}\) sem código cadastrado em "Empresas do grupo" \(CNPJ raiz 99999993\)/,
  );
});

test('A14-TC-024 revisão: CAEPF mascarado (começa pela base do CPF); estabelecimento de outro empregador é erro; o pedido mostra a mudança escondida pela máscara', async () => {
  const { describeCompany, matchCompany, caepfCheckDigits } = await import('../../../src/server/core/companies/inscriptions.js');
  const { presentChanges } = await import('../../../src/server/core/approvals/approval-presenter.js');
  const base = `${FICTITIOUS_EMPLOYER_CPF.slice(0, 9)}001`;
  const caepf = `${base}${caepfCheckDigits(base)}`;
  const person = {
    code: 'PF',
    name: 'PF',
    cnpjRoot: null,
    employerCpf: FICTITIOUS_EMPLOYER_CPF,
    establishmentType: 'caepf',
    establishment: caepf,
  };
  const shown = describeCompany(person);
  assert.ok(!JSON.stringify(shown).includes(FICTITIOUS_EMPLOYER_CPF.slice(0, 9)), 'nem a base do CPF aparece');
  assert.match(shown.establishment, /^CAEPF \*{3}\.\d{3}\.\d{3}\/\d{3}-\*{2}$/);
  // Estabelecimento da FIC-04 com o empregador da FIC-01: inconsistente, não casa com ninguém.
  const filial = FICTITIOUS_COMPANY_REGISTRY.find((company) => company.code === 'FIC-04').establishment;
  assert.equal(
    matchCompany(FICTITIOUS_COMPANY_REGISTRY, { employer: '99999991', employerType: '1', establishmentType: '1', establishment: filial })
      .problem,
    'inconsistent',
  );
  // Dois CPFs com o mesmo miolo: a máscara é igual, mas o pedido mostra que mudou.
  const other = `${FICTITIOUS_EMPLOYER_CPF.slice(0, 2)}9${FICTITIOUS_EMPLOYER_CPF.slice(3, 9)}`;
  const { fictitiousCpf } = await import('../../../scripts/lib/fictitious-collaborators.js');
  const changedCpf = fictitiousCpf(Number(other));
  const changes = presentChanges({
    module: 'companies',
    before: { ...person, establishmentType: null, establishment: null },
    after: { ...person, employerCpf: changedCpf, establishmentType: null, establishment: null },
  });
  const employer = changes.find((change) => change.campo === 'Empregador');
  assert.ok(employer, 'a troca do CPF aparece no pedido');
  assert.match(employer.depois, /\(alterado\)$/);
  assert.ok(!JSON.stringify(changes).includes(changedCpf) && !JSON.stringify(changes).includes(FICTITIOUS_EMPLOYER_CPF));
});

// P-144 (Bruno, 20/10): S-2299 sem estabelecimento, raiz com mais de um código → CPF + matrícula entre os códigos da raiz.
const termination = (cpf, registration) => `<?xml version="1.0" encoding="UTF-8"?>
<eSocial xmlns="http://www.esocial.gov.br/schema/evt/evtDeslig/v_S_01_03_00">
  <evtDeslig Id="ID-A14-P144">
    <ideEvento><indRetif>1</indRetif><tpAmb>2</tpAmb></ideEvento>
    <ideEmpregador><tpInsc>1</tpInsc><nrInsc>99999993</nrInsc></ideEmpregador>
    <ideVinculo><cpfTrab>${cpf}</cpfTrab><matricula>${registration}</matricula></ideVinculo>
    <infoDeslig><mtvDeslig>02</mtvDeslig><dtDeslig>2026-09-30</dtDeslig></infoDeslig>
  </evtDeslig>
</eSocial>
`;
const person = (companyCode, registration = 'P144-1') => ({
  id: `c-${companyCode}-${registration}`,
  cpf: '00000014400',
  companyCode,
  name: 'Pessoa Fictícia P-144',
  registration,
  admissionDate: '2024-01-10',
  jobFunction: 'Conferente',
  status: 'active',
});

async function terminationItems(registry, registration = 'P144-1') {
  const checker = service(FICTITIOUS_COMPANY_REGISTRY, registry);
  const result = await checker.check(identity, [{ fileName: 's2299.xml', content: termination('00000014400', registration) }]);
  return (await checker.report(identity, result.id)).items;
}

test('A14-TC-025 P-144: S-2299 da raiz com dois códigos casa pelo CPF + matrícula (um só); nenhum ou dois → "empresa ambígua"', async () => {
  // Um só colaborador (na filial FIC-04) com esse CPF e matrícula: casa, e a checagem compara (ativo com S-2299 → aviso P-46).
  const one = await terminationItems([person('FIC-04')]);
  assert.ok(!one.some((item) => /Empresa ambígua/.test(item.message)));
  assert.ok(one.some((item) => /S-2299 para colaborador ativo/.test(item.message)));
  // Nenhum, dois (o mesmo CPF e matrícula na matriz e na filial) ou só fora da raiz (FIC-01): continua ambígua e o
  // arquivo não é comparado (o cadastro inteiro entra neste teste, por isso só se olha o aviso e a comparação do S-2299).
  for (const registry of [[person('FIC-04', 'OUTRA')], [person('FIC-03'), person('FIC-04')], [person('FIC-01')]]) {
    const items = await terminationItems(registry);
    assert.ok(items.some((item) => item.message === AMBIGUOUS_COMPANY_WARNING));
    assert.ok(!items.some((item) => /S-2299 para colaborador ativo/.test(item.message)), 'não comparado');
  }
});
