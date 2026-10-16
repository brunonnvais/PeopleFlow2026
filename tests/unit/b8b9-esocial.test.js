// b8 + b9 — eSocial com a chave CPF + código da empresa e o leitor de XML real. Dados e XML FICTÍCIOS.
// Empresas do grupo (código × raiz do CNPJ) pela dupla checagem; XML do portal só com o registro LGPD completo; leitor real:
// embrulho do download, versões do leiaute, assinatura com prefixo, não celetista e recusas de rigor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esocialSamples } from '../../scripts/lib/esocial-samples.js';
import { parseEsocialEvent, parseXml } from '../../src/server/adapters/esocial-xml/esocial-xml-reader.js';
import { cnpjRoot } from '../../src/server/core/companies/company-service.js';
import { withCollaboratorServer } from '../helpers/collaborator-http.js';
import { s2200 } from '../helpers/esocial-xml.js';

const CHECKS = '/api/esocial/checagens';
const samples = Object.fromEntries(esocialSamples().map((sample) => [sample.folder, sample]));
const payload = (files) => ({ arquivos: files.map(({ name, bytes }) => ({ nome: name, conteudo: bytes.toString('base64') })) });

const decide = async ({ get, send }, key, id) => {
  const { versao } = await (await get(`/api/aprovacoes/${id}`, key)).json();
  return send('POST', `/api/aprovacoes/${id}/decisao`, key, { decisao: 'aprovar', versao });
};

test('B8-TC-010 raiz do CNPJ: 8 dígitos da inscrição (raiz ou CNPJ completo, com ou sem pontuação); outro tamanho → nada', () => {
  assert.equal(cnpjRoot('99999991'), '99999991');
  assert.equal(cnpjRoot('99.999.991/0001-91'), '99999991');
  assert.equal(cnpjRoot('12345'), null);
  assert.equal(cnpjRoot(null), null);
});

test('B8-TC-011 Empresas do grupo: o DP inclui (vira pedido) e o RH aprova; erros de uma vez; raiz repetida recusada; só o DP edita', async () => {
  await withCollaboratorServer(
    async (ctx) => {
      const { get, send } = ctx;
      const list = await (await get('/api/empresas', 'dp')).json();
      assert.deepEqual(
        list.itens.map((item) => [item.codigo, item.cnpjRaiz]),
        [
          ['FIC-01', '99999991'],
          ['FIC-02', '99999992'],
        ],
      );
      const invalid = await send('PUT', '/api/empresas', 'dp', { codigo: '', cnpjRaiz: '123', nome: '', versao: list.versao });
      assert.equal(invalid.status, 400);
      assert.deepEqual(
        (await invalid.json()).erros.map((item) => item.campo),
        ['codigo', 'cnpjRaiz', 'nome'],
      );
      const duplicate = await send('PUT', '/api/empresas', 'dp', {
        codigo: 'FIC-03',
        cnpjRaiz: '99999991',
        nome: 'Outra',
        versao: list.versao,
      });
      assert.equal((await duplicate.json()).campo, 'cnpjRaiz');
      assert.equal(
        (await send('PUT', '/api/empresas', 'rh', { codigo: 'FIC-03', cnpjRaiz: '99999993', nome: 'X', versao: 1 })).status,
        403,
      );
      assert.equal((await get('/api/empresas', 'gestor')).status, 403);

      const sent = await send('PUT', '/api/empresas', 'dp', {
        codigo: 'FIC-03',
        cnpjRaiz: '99.999.993',
        nome: 'Empresa Fictícia 03',
        versao: list.versao,
      });
      assert.equal(sent.status, 202);
      assert.equal((await decide(ctx, 'dp', (await sent.json()).aprovacao)).status, 403); // D51
      const pending = await (await get('/api/empresas', 'dp')).json();
      assert.equal(pending.itens.length, 2); // nada muda antes da aprovação
      const [request] = await (await get('/api/aprovacoes/decidir', 'rh')).json().then((body) => body.itens);
      assert.equal((await decide(ctx, 'rh', request.id)).status, 200);
      const after = await (await get('/api/empresas', 'rh')).json();
      const { codigo, cnpjRaiz, nome } = after.itens.at(-1); // lista no padrão F38 (b10)
      assert.deepEqual({ codigo, cnpjRaiz, nome }, { codigo: 'FIC-03', cnpjRaiz: '99999993', nome: 'Empresa Fictícia 03' });
      assert.equal((await get('/api/empresas.csv', 'rh')).status, 200);
      assert.equal((await (await get('/api/empresas?busca=03', 'rh')).json()).total, 1);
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
