// 1.1-A15 (P-146; IN RFB 2.229/2024) — CNPJ alfanumérico: 12 caracteres (letras maiúsculas ou números) + 2 dígitos
// verificadores numéricos, mesmo módulo 11 com o valor ASCII − 48 de cada caractere. Exemplo de referência da Receita
// (12.ABC.345/01DE-35) e CNPJs FICTÍCIOS montados pelo cálculo; os numéricos de antes continuam iguais.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cnpjCheckDigits,
  cnpjChars,
  describeCompany,
  eventEmployer,
  eventEstablishment,
  isValidCaepf,
  isValidCnpj,
  matchCompany,
} from '../../src/server/core/companies/inscriptions.js';
import { withCollaboratorServer } from '../helpers/collaborator-http.js';

const REFERENCE = '12.ABC.345/01DE-35'; // exemplo público da Receita Federal
const branchBase = 'Z9AB0C1D0002'; // fictício: raiz Z9AB0C1D, ordem 0002
const branch = `${branchBase}${cnpjCheckDigits(branchBase)}`;

const decide = async ({ get, send }, key, id) => {
  const { versao } = await (await get(`/api/aprovacoes/${id}`, key)).json();
  return send('POST', `/api/aprovacoes/${id}/decisao`, key, { decisao: 'aprovar', versao });
};

test('A15-TC-010 dígitos verificadores alfanuméricos: exemplo da Receita; minúsculas e pontuação; numéricos inalterados; recusas', () => {
  assert.equal(cnpjCheckDigits('12ABC34501DE'), '35');
  assert.equal(isValidCnpj(REFERENCE), true);
  assert.equal(isValidCnpj('12abc34501de35'), true); // minúsculas = maiúsculas
  assert.equal(cnpjChars(' 12.abc.345/01de-35 '), '12ABC34501DE35');
  assert.equal(isValidCnpj('12ABC34501DE36'), false); // dígito errado
  assert.equal(isValidCnpj('12ABC34501DEA5'), false); // dígito verificador com letra
  assert.equal(isValidCnpj('12ABC34501D'), false); // curto
  assert.equal(isValidCnpj('12ABC34501DÉ35'), false); // acento não é caractere do CNPJ
  assert.equal(cnpjCheckDigits('000000000000'), '00');
  assert.equal(isValidCnpj('00000000000000'), false); // um caractere só (passa no cálculo, recusado como antes)
  // Os numéricos de antes continuam válidos com os mesmos dígitos.
  assert.equal(cnpjCheckDigits('112223330001'), '81');
  assert.equal(isValidCnpj('11.222.333/0001-81'), true);
  assert.equal(isValidCnpj('11.222.333/0001-82'), false);
  // O CAEPF continua só números.
  assert.equal(isValidCaepf('12ABC34501DE35'), false);
});

test('A15-TC-011 eSocial: empregador (raiz) e estabelecimento alfanuméricos casam com o código da empresa; CPF e CAEPF como antes', () => {
  const companies = [
    {
      code: 'FIC-A1',
      name: 'Matriz alfanumérica',
      cnpjRoot: '12ABC345',
      employerCpf: null,
      establishmentType: 'cnpj',
      establishment: '12ABC34501DE35',
    },
    {
      code: 'FIC-A2',
      name: 'Filial alfanumérica',
      cnpjRoot: 'Z9AB0C1D',
      employerCpf: null,
      establishmentType: 'cnpj',
      establishment: branch,
    },
  ];
  assert.deepEqual(eventEmployer({ employerType: '1', employer: '12abc345' }), { type: 'cnpj', number: '12ABC345' });
  assert.deepEqual(eventEmployer({ employerType: '1', employer: REFERENCE }), { type: 'cnpj', number: '12ABC345' });
  assert.deepEqual(eventEstablishment({ establishmentType: '1', establishment: REFERENCE }), { type: 'cnpj', number: '12ABC34501DE35' });
  assert.equal(eventEstablishment({ establishmentType: '3', establishment: '12ABC34501DE35' }), null); // CAEPF só números
  assert.deepEqual(matchCompany(companies, { employerType: '1', employer: '12ABC345', establishmentType: '1', establishment: REFERENCE }), {
    code: 'FIC-A1',
  });
  assert.deepEqual(matchCompany(companies, { employerType: '1', employer: 'Z9AB0C1D' }), { code: 'FIC-A2' }); // só a raiz, um código
  assert.equal(
    matchCompany(companies, { employerType: '1', employer: 'Z9AB0C1D', establishmentType: '1', establishment: REFERENCE }).problem,
    'inconsistent',
  );
  assert.deepEqual(describeCompany(companies[0]), {
    employer: 'CNPJ 12.ABC.345',
    establishment: 'CNPJ 12.ABC.345/01DE-35',
    status: 'Completa',
  });
});

test('A15-TC-012 Empresas do grupo: o DP inclui com CNPJ alfanumérico (minúsculas viram maiúsculas), o RH aprova; raiz e máscara como os numéricos; inválido recusado', async () => {
  await withCollaboratorServer(
    async (ctx) => {
      const { get, send } = ctx;
      const list = await (await get('/api/empresas', 'dp')).json();
      const invalid = await send('PUT', '/api/empresas', 'dp', {
        codigo: 'FIC-A1',
        nome: 'Matriz alfanumérica (fictícia)',
        tipoEmpregador: 'cnpj',
        cnpj: '12.ABC.345/01DE-36',
        versao: list.versao,
      });
      assert.equal(invalid.status, 400);
      assert.match((await invalid.json()).error, /14 caracteres: letras ou números, os 2 últimos números/);
      const sent = await send('PUT', '/api/empresas', 'dp', {
        codigo: 'FIC-A1',
        nome: 'Matriz alfanumérica (fictícia)',
        tipoEmpregador: 'cnpj',
        cnpj: '12.abc.345/01de-35',
        versao: list.versao,
      });
      assert.equal(sent.status, 202);
      assert.equal((await decide(ctx, 'rh', (await sent.json()).aprovacao)).status, 200);
      const after = await (await get('/api/empresas', 'dp')).json();
      const company = after.itens.find((item) => item.codigo === 'FIC-A1');
      assert.deepEqual(
        [company.empregador, company.estabelecimento, company.situacao],
        ['CNPJ 12.ABC.345', 'CNPJ 12.ABC.345/01DE-35', 'Completa'],
      );
      // O mesmo CNPJ completo (em outra grafia) não pode repetir em outro código.
      const repeated = await send('PUT', '/api/empresas', 'dp', {
        codigo: 'FIC-A9',
        nome: 'Repetida',
        tipoEmpregador: 'cnpj',
        cnpj: '12ABC34501de35',
        versao: after.versao,
      });
      assert.equal(repeated.status, 400);
    },
    { writable: true, queue: true },
  );
});

test('A15-TC-013 (revisão) entrada: qualquer separador sai (traço Unicode, vírgula, espaço invisível); letra fora de A–Z reprova; tpInsc vazio com raiz alfanumérica', () => {
  assert.equal(isValidCnpj('11,222,333/0001‑81'), true); // vírgulas e traço não separável (U+2011)
  assert.equal(isValidCnpj('12.ABC.345/01DE–35'), true); // traço médio
  assert.equal(isValidCnpj('12ABC34501DE​35'), true); // espaço de largura zero
  assert.equal(isValidCnpj('12ABC34501DE35'.replace('C', 'ı')), false); // "ı" não vira "I"
  assert.equal(isValidCnpj('12ABſ34501DE35'), false); // "ſ" não vira "S"
  assert.deepEqual(eventEmployer({ employerType: '', employer: '12abc345' }), { type: 'cnpj', number: '12ABC345' });
  assert.deepEqual(eventEstablishment({ establishmentType: '1', establishment: '12abc34501de35' }), {
    type: 'cnpj',
    number: '12ABC34501DE35',
  });
});
