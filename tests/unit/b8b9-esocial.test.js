// b8 + b9 — eSocial com a chave CPF + código da empresa e o leitor de XML real. Dados e XML FICTÍCIOS.
// Empresas do grupo (código × raiz do CNPJ) pela dupla checagem; XML do portal só com o registro LGPD completo; leitor real:
// embrulho do download, versões do leiaute, assinatura com prefixo, não celetista e recusas de rigor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esocialSamples } from '../../scripts/lib/esocial-samples.js';
import { parseEsocialEvent, parseXml } from '../../src/server/adapters/esocial-xml/esocial-xml-reader.js';
import {
  caepfCheckDigits,
  cnpjCheckDigits,
  describeCompany,
  eventEmployer,
  isValidCaepf,
  isValidCnpj,
  matchCompany,
} from '../../src/server/core/companies/inscriptions.js';
import { FICTITIOUS_COMPANY_REGISTRY, FICTITIOUS_EMPLOYER_CPF } from '../../scripts/lib/fictitious-collaborators.js';
import { withCollaboratorServer } from '../helpers/collaborator-http.js';
import { s2200 } from '../helpers/esocial-xml.js';

const CHECKS = '/api/esocial/checagens';
const samples = Object.fromEntries(esocialSamples().map((sample) => [sample.folder, sample]));
const payload = (files) => ({ arquivos: files.map(({ name, bytes }) => ({ nome: name, conteudo: bytes.toString('base64') })) });

const decide = async ({ get, send }, key, id) => {
  const { versao } = await (await get(`/api/aprovacoes/${id}`, key)).json();
  return send('POST', `/api/aprovacoes/${id}/decisao`, key, { decisao: 'aprovar', versao });
};

test('B8-TC-010 1.1-A14: dígitos de CNPJ, CPF e CAEPF; empregador do XML pela raiz (tpInsc 1) ou CPF (tpInsc 2)', () => {
  const cnpj = `99999993000${'1'}`.slice(0, 12);
  const full = `${cnpj}${cnpjCheckDigits(cnpj)}`;
  assert.equal(isValidCnpj(full), true);
  assert.equal(isValidCnpj(`${full.slice(0, 13)}${(Number(full[13]) + 1) % 10}`), false);
  assert.equal(isValidCnpj('11111111111111'), false);
  const caepfBase = '000999000001';
  assert.equal(isValidCaepf(`${caepfBase}${caepfCheckDigits(caepfBase)}`), true);
  assert.equal(isValidCaepf(`${caepfBase}${cnpjCheckDigits(caepfBase)}`), false); // não é o DV do CNPJ
  assert.deepEqual(eventEmployer({ employer: '99999991' }), { type: 'cnpj', number: '99999991' });
  assert.deepEqual(eventEmployer({ employer: full, employerType: '1' }), { type: 'cnpj', number: '99999993' });
  assert.deepEqual(eventEmployer({ employer: FICTITIOUS_EMPLOYER_CPF, employerType: '2' }), {
    type: 'cpf',
    number: FICTITIOUS_EMPLOYER_CPF,
  });
  assert.equal(eventEmployer({ employer: '12345' }), null);
});

const establishmentOf = (code) => FICTITIOUS_COMPANY_REGISTRY.find((company) => company.code === code).establishment;

test('B8-TC-012 1.1-A14: casa pelo estabelecimento; sem ele, pela raiz (um código) ou "ambígua" (dois); CPF; registro antigo (só raiz) casa pela raiz', () => {
  const registry = FICTITIOUS_COMPANY_REGISTRY;
  assert.deepEqual(
    matchCompany(registry, { employer: '99999993', employerType: '1', establishmentType: '1', establishment: establishmentOf('FIC-04') }),
    { code: 'FIC-04' },
  );
  assert.deepEqual(
    matchCompany(registry, { employer: '99999993', employerType: '1', establishmentType: '1', establishment: establishmentOf('FIC-03') }),
    { code: 'FIC-03' },
  );
  assert.equal(matchCompany(registry, { employer: '99999993', employerType: '1' }).problem, 'ambiguous');
  assert.deepEqual(matchCompany(registry, { employer: '99999991', employerType: '1' }), { code: 'FIC-01' });
  assert.deepEqual(matchCompany(registry, { employer: FICTITIOUS_EMPLOYER_CPF, employerType: '2' }), { code: 'FIC-07' });
  assert.equal(matchCompany(registry, { employer: '99999999', employerType: '1' }).problem, 'unknown-employer');
  const otherBranch = `999999930009`;
  assert.equal(
    matchCompany(registry, {
      employer: '99999993',
      employerType: '1',
      establishmentType: '1',
      establishment: `${otherBranch}${cnpjCheckDigits(otherBranch)}`,
    }).problem,
    'unknown-establishment',
  );
  // Registro de antes da A14 (código + raiz): casa pela raiz, com ou sem o estabelecimento no XML.
  const legacy = [{ code: 'OLD', cnpjRoot: '88888888', name: 'Antiga' }];
  assert.deepEqual(matchCompany(legacy, { employer: '88888888' }), { code: 'OLD' });
  assert.deepEqual(matchCompany(legacy, { employer: '88888888', establishmentType: '1', establishment: '88888888000100' }), {
    code: 'OLD',
  });
  assert.deepEqual(describeCompany(legacy[0]).status, 'Completar o estabelecimento');
});

test('B8-TC-011 Empresas do grupo (1.1-A14): o DP inclui por CNPJ completo ou CPF (vira pedido), o RH aprova; raiz repetida aceita, estabelecimento repetido recusado; CPF mascarado', async () => {
  await withCollaboratorServer(
    async (ctx) => {
      const { get, send } = ctx;
      const list = await (await get('/api/empresas', 'dp')).json();
      // As do servidor de teste são de antes da A14 (código + raiz): "completar o estabelecimento".
      assert.deepEqual(
        list.itens.map((item) => [item.codigo, item.empregador, item.estabelecimento, item.situacao]),
        [
          ['FIC-01', 'CNPJ 99.999.991', 'Sem estabelecimento', 'Completar o estabelecimento'],
          ['FIC-02', 'CNPJ 99.999.992', 'Sem estabelecimento', 'Completar o estabelecimento'],
        ],
      );
      const invalid = await send('PUT', '/api/empresas', 'dp', {
        codigo: '',
        nome: '',
        tipoEmpregador: 'cnpj',
        cnpj: '123',
        versao: list.versao,
      });
      assert.equal(invalid.status, 400);
      assert.deepEqual(
        (await invalid.json()).erros.map((item) => item.campo),
        ['codigo', 'nome', 'cnpj'],
      );
      const noType = await send('PUT', '/api/empresas', 'dp', { codigo: 'X', nome: 'X', versao: list.versao });
      assert.equal((await noType.json()).campo, 'tipoEmpregador');
      assert.equal(
        (
          await send('PUT', '/api/empresas', 'rh', {
            codigo: 'FIC-03',
            nome: 'X',
            tipoEmpregador: 'cnpj',
            cnpj: establishmentOf('FIC-03'),
            versao: 1,
          })
        ).status,
        403,
      );
      assert.equal((await get('/api/empresas', 'gestor')).status, 403);

      // A filial da FIC-01 (mesma raiz) é aceita; o CNPJ completo pode vir com pontuação.
      const branch = '999999910002';
      const branchCnpj = `${branch}${cnpjCheckDigits(branch)}`;
      const formatted = `${branchCnpj.slice(0, 2)}.${branchCnpj.slice(2, 5)}.${branchCnpj.slice(5, 8)}/${branchCnpj.slice(8, 12)}-${branchCnpj.slice(12)}`;
      const sent = await send('PUT', '/api/empresas', 'dp', {
        codigo: 'FIC-01F',
        nome: 'Filial 01',
        tipoEmpregador: 'cnpj',
        cnpj: formatted,
        versao: list.versao,
      });
      assert.equal(sent.status, 202);
      assert.equal((await decide(ctx, 'dp', (await sent.json()).aprovacao)).status, 403); // D51
      const pending = await (await get('/api/empresas', 'dp')).json();
      assert.equal(pending.itens.length, 2); // nada muda antes da aprovação
      const [request] = await (await get('/api/aprovacoes/decidir', 'rh')).json().then((body) => body.itens);
      assert.equal((await decide(ctx, 'rh', request.id)).status, 200);
      let after = await (await get('/api/empresas', 'rh')).json();
      const added = after.itens.find((item) => item.codigo === 'FIC-01F');
      assert.deepEqual([added.empregador, added.estabelecimento, added.situacao], ['CNPJ 99.999.991', `CNPJ ${formatted}`, 'Completa']);

      // O mesmo estabelecimento em outro código: recusado.
      const duplicate = await send('PUT', '/api/empresas', 'dp', {
        codigo: 'FIC-09',
        nome: 'Outra',
        tipoEmpregador: 'cnpj',
        cnpj: branchCnpj,
        versao: after.versao,
      });
      assert.deepEqual([duplicate.status, (await duplicate.json()).campo], [400, 'cnpj']);

      // Empregador pessoa física: o CPF nunca volta (lista, CSV, pedido e mensagens), só mascarado.
      const person = await send('PUT', '/api/empresas', 'dp', {
        codigo: 'FIC-PF',
        nome: 'Empregador PF',
        tipoEmpregador: 'cpf',
        cpf: FICTITIOUS_EMPLOYER_CPF,
        caepf: '',
        versao: after.versao,
      });
      assert.equal(person.status, 202);
      const personRequest = (await person.json()).aprovacao;
      const detail = await (await get(`/api/aprovacoes/${personRequest}`, 'rh')).json();
      assert.ok(!JSON.stringify(detail).includes(FICTITIOUS_EMPLOYER_CPF), 'o pedido não mostra o CPF');
      assert.equal((await decide(ctx, 'rh', personRequest)).status, 200);
      after = await (await get('/api/empresas', 'rh')).json();
      const pf = after.itens.find((item) => item.codigo === 'FIC-PF');
      assert.match(pf.empregador, /^CPF \*{3}\.\d{3}\.\d{3}-\*{2}$/);
      assert.equal(pf.estabelecimento, 'Sem estabelecimento');
      const csv = await (await get('/api/empresas.csv', 'rh')).text();
      assert.ok(!csv.includes(FICTITIOUS_EMPLOYER_CPF), 'o CSV não traz o CPF');
      assert.equal((await (await get('/api/empresas?busca=PF', 'rh')).json()).total, 1);
      const wrongCaepf = await send('PUT', '/api/empresas', 'dp', {
        codigo: 'FIC-PF2',
        nome: 'PF 2',
        tipoEmpregador: 'cpf',
        cpf: FICTITIOUS_EMPLOYER_CPF,
        caepf: '00099900000199',
        versao: after.versao,
      });
      assert.deepEqual([wrongCaepf.status, (await wrongCaepf.json()).campo], [400, 'caepf']);
    },
    { writable: true, queue: true },
  );
});
test('B9-TC-012 XML do portal é dado real: recusado até o registro LGPD completo (com o que falta); o fictício segue', async () => {
  await withCollaboratorServer(
    async ({ send }) => {
      const files = payload(samples['04-funcao-diferente'].files);
      const real = await send('POST', CHECKS, 'dp', files, { 'x-origem': 'portal' });
      assert.equal(real.status, 422);
      assert.match((await real.json()).error, /^Dados reais só com o registro LGPD completo\. Falta: /);
      const fake = await send('POST', CHECKS, 'dp', files);
      assert.equal(fake.status, 200);
      assert.equal((await fake.json()).origem, 'XML fictício de teste');
      assert.equal((await send('POST', CHECKS, 'dp', files, { 'x-origem': 'outra' })).status, 400);
    },
    { writable: true, queue: true },
  );
});

test('B9-TC-013 leitor real: embrulho do download e S-1.2; assinatura com prefixo; versão desconhecida informada; não celetista recusado', () => {
  const wrapped = samples['14-portal-embrulhado-s1-2'].files[0].bytes.toString('utf8');
  const event = parseEsocialEvent(wrapped);
  assert.deepEqual([event.type, event.layoutVersion, event.registration, event.employer], ['S-2200', 'S-1.2', 'F-0002', '99999991']);
  const unknown = parseEsocialEvent(samples['15-versao-desconhecida'].files[0].bytes.toString('utf8'));
  assert.equal(unknown.layoutVersion, 'v_S_01_09_00');
  assert.throws(() => parseEsocialEvent(samples['16-nao-celetista'].files[0].bytes.toString('utf8')), { code: 'event-not-celetista' });

  const signedWithPrefix = s2200({
    id: 'ID-P',
    cpf: '11111111111',
    registration: 'T-1',
    admissionDate: '2026-01-10',
    jobTitle: 'X',
    salary: '1',
  }).replace(
    /<Signature xmlns="http:\/\/www\.w3\.org\/2000\/09\/xmldsig#">([\s\S]*?)<\/Signature>/,
    '<ds:Signature xmlns:ds="http://www.w3.org/2000/09/xmldsig#">$1</ds:Signature>',
  );
  assert.deepEqual(
    [parseEsocialEvent(signedWithPrefix).hasSignature, parseEsocialEvent(signedWithPrefix).signatureVerified],
    [true, false],
  );
  assert.throws(() => parseEsocialEvent('<raiz><qualquer/></raiz>'), { message: 'O arquivo não é um evento do eSocial.' });
});

test('B9-TC-014 rigor do XML: atributo sem aspas, "&" solto, referência a caractere inválido e DOCTYPE recusados antes ou na leitura', () => {
  for (const bad of ['<a x=1></a>', '<a>solto & aqui</a>', '<a>&#x110000;</a>', '<a>&#0;</a>']) {
    assert.throws(() => parseXml(bad), { code: 'xml-malformed' }, bad);
  }

  assert.throws(() => parseXml('<!DOCTYPE a><a/>'), { code: 'xml-dtd-forbidden' });
  assert.equal(parseXml('<a>&lt;&amp;&#65;&#x42;</a>').textContent, '<&AB');
});
