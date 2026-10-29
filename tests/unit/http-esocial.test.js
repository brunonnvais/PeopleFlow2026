// F41 fase A — checagem eSocial só na leitura sobre HTTP (sessão real, seed de F35, repositórios em memória). XML 100%
// FICTÍCIOS (scripts/lib/esocial-samples.js); matrículas do seed fictício. Nada é gravado no cadastro. Nenhum valor salarial
// sai do servidor, para ninguém (P-72).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esocialPackageSamples, esocialSamples, FICTITIOUS_CPF } from '../../scripts/lib/esocial-samples.js';
import { buildZip } from '../../scripts/lib/zip-writer.js';
import { fictitiousCollaborators } from '../../scripts/lib/fictitious-collaborators.js';
import { isValidCpf } from '../../src/server/core/shared/values.js';
import { withCollaboratorServer } from './../helpers/collaborator-http.js';
import { createMemoryCollaboratorStore } from '../../src/server/adapters/memory/memory-collaborator-store.js';
import { collaboratorKey } from '../../src/server/core/collaborators/collaborator.js';

const CHECKS = '/api/esocial/checagens';
const samples = Object.fromEntries(esocialSamples().map((sample) => [sample.folder, sample]));
const payload = (files) => ({ arquivos: files.map(({ name, bytes }) => ({ nome: name, conteudo: bytes.toString('base64') })) });
const SALARY_VALUES = ['1234.56', '1234,56', '2345.67', '2345,67', '321.09', '321,09', 'vrRubr', 'vrSalFx'];
const SEED_CPFS = fictitiousCollaborators(30).map(({ input }) => input.cpf);
const leaks = (text) => [...SALARY_VALUES, FICTITIOUS_CPF, ...SEED_CPFS, 'Pessoa Fictícia'].filter((needle) => text.includes(needle));

/**
 * Cadastro do servidor de teste: SÓ os 30 colaboradores do seed fictício (F-0009, F-0018 e F-0027 desligados), com a chave
 * CPF + empresa (D55). Os colaboradores próprios do ajudante (T-00x) usam os mesmos CPFs fictícios e confundiriam a chave.
 */
async function seededStore() {
  const store = createMemoryCollaboratorStore();
  for (const { input, terminate } of fictitiousCollaborators(30)) {
    await store.insert(
      { id: `seed-${input.registration}`, ...input, status: terminate ? 'terminated' : input.status, version: 1 },
      collaboratorKey(input),
    );
  }

  return store;
}

async function runCheck({ send, get }, folder) {
  const response = await send('POST', CHECKS, 'dp', payload(samples[folder].files));
  const body = await response.json();
  if (response.status !== 200) return { status: response.status, body };
  const report = await (await get(`${CHECKS}/${body.id}/relatorio?tamanho=25`, 'dp')).json();
  return { status: 200, body, items: report.itens.map((item) => [item.tipo, item.matricula, item.ocorrencia, item.arquivo]) };
}

test('F41-TC-040 exemplos: CPF do seed fictício (faixa 000.0xx) ou com dígito inválido; matrículas do seed (ou FIC-)', () => {
  assert.equal(isValidCpf(FICTITIOUS_CPF), false);
  for (const sample of esocialSamples()) {
    for (const { bytes } of sample.files) {
      const text = bytes.toString('latin1');
      for (const [, cpf] of text.matchAll(/<cpfTrab>(\d+)<\/cpfTrab>/g)) {
        assert.ok(cpf === FICTITIOUS_CPF || (SEED_CPFS.includes(cpf) && cpf.startsWith('0000')), sample.folder);
      }
      for (const [, registration] of text.matchAll(/<matricula>([^<]+)<\/matricula>/g)) {
        assert.match(registration, /^(F-00\d\d|FIC-\d+)$/, sample.folder);
      }
    }
  }
});

test('F41-TC-041 cada cenário da v2.1 dá a divergência esperada; nada gravado; nenhum valor, CPF ou nome sai', async () => {
  await withCollaboratorServer(
    async (server) => {
      const before = JSON.stringify(await server.store.list());
      const results = {};
      for (const folder of Object.keys(samples).filter((name) => /^(0[1-8]|1[2-6])-/.test(name))) {
        results[folder] = await runCheck(server, folder);
      }

      assert.deepEqual(results['01-sem-divergencia'].items, []);
      assert.deepEqual(results['01-sem-divergencia'].body.totais, {
        arquivos: 3,
        eventos: { s2200: 2, s2299: 1, s1200: 0 },
        divergencias: 0,
        avisos: 0,
        recusados: 0,
        ignorados: {},
      });
      assert.deepEqual(results['02-admitido-sem-s2200'].items, [
        ['divergencia', 'F-0003', 'Admitido sem S-2200 nos arquivos enviados.', null],
        ['aviso', null, 'S-1200 recebido: comparação de salário pendente (P-28); os valores não são lidos nesta fase.', 's1200-F-0003.xml'],
      ]);
      assert.deepEqual(results['03-desligado-sem-s2299'].items, [
        ['divergencia', 'F-0018', 'Desligado no cadastro sem S-2299 nos arquivos enviados.', null],
      ]);
      assert.deepEqual(results['04-funcao-diferente'].items, [
        ['divergencia', 'F-0004', 'Função diferente entre o cadastro e o S-2200 (confira no cadastro e no XML).', 's2200-F-0004.xml'],
      ]);
      assert.deepEqual(results['05-data-admissao-diferente'].items, [
        [
          'divergencia',
          'F-0005',
          'Data de admissão diferente entre o cadastro e o S-2200 (confira no cadastro e no XML).',
          's2200-F-0005.xml',
        ],
      ]);
      assert.deepEqual(results['06-salario-pendente-p28'].items, [
        ['aviso', null, 'S-1200 recebido: comparação de salário pendente (P-28); os valores não são lidos nesta fase.', 's1200-F-0006.xml'],
      ]);
      assert.deepEqual(results['07-avisos-p46'].items, [
        ['aviso', 'F-0008', 'S-2299 para colaborador ativo ou afastado no cadastro (classificação em aberto, P-46).', 's2299-F-0008.xml'],
        ['aviso', null, 'Colaborador não encontrado no cadastro (CPF + empresa); classificação em aberto (P-46).', 's2200-FIC-9999.xml'],
      ]);
      // b8/b9: empresa sem código, mesmo CPF em outra empresa, formato do portal embrulhado (S-1.2), versão nova, não celetista.
      assert.deepEqual(results['12-empresa-sem-codigo'].items, [
        [
          'erro',
          null,
          'Empresa do XML (CNPJ raiz 99999999) sem código cadastrado em "Empresas do grupo" (P-107); o arquivo não foi comparado.',
          's2200-empresa-sem-codigo.xml',
        ],
      ]);
      assert.deepEqual(results['13-mesmo-cpf-outra-empresa'].items, [
        [
          'aviso',
          null,
          'Colaborador não encontrado no cadastro (CPF + empresa); classificação em aberto (P-46).',
          's2200-F-0002-outra-empresa.xml',
        ],
      ]);
      assert.deepEqual(results['14-portal-embrulhado-s1-2'].items, []);
      assert.deepEqual(results['15-versao-desconhecida'].items, [
        [
          'aviso',
          null,
          'Versão do leiaute não reconhecida (v_S_01_09_00): o arquivo foi lido; confira (P-29, P-108).',
          's2200-F-0002-versao-nova.xml',
        ],
      ]);
      assert.deepEqual(results['16-nao-celetista'].items, [
        [
          'erro',
          null,
          'S-2200 sem dados de celetista (infoCeletista): outros regimes ainda não são tratados (P-108).',
          's2200-F-0002-estatutario.xml',
        ],
      ]);
      assert.deepEqual(results['08-recusados-por-arquivo'].items, [
        ['erro', null, 'XML com DOCTYPE ou ENTITY não é aceito.', 'xxe-entidade-externa.xml'],
        ['erro', null, 'XML com DOCTYPE ou ENTITY não é aceito.', 'expansao-de-entidades.xml'],
        ['erro', null, 'O arquivo não é um XML válido.', 'xml-malformado.xml'],
        ['aviso', null, 'Evento repetido no envio (mesmo Id do arquivo s2200-F-0002.xml); considerado uma vez.', 's2200-F-0002-copia.xml'],
      ]);
      // 1.1-G (Bruno, 29/10): outro tipo de evento (S-2206) é ignorado sem erro e contado por tipo
      assert.equal(results['08-recusados-por-arquivo'].body.totais.recusados, 3);
      assert.deepEqual(results['08-recusados-por-arquivo'].body.totais.ignorados, { 'S-2206': 1 });
      assert.ok(results['01-sem-divergencia'].body.pendencias.some((item) => item.pergunta === 'P-28'));

      assert.equal(JSON.stringify(await server.store.list()), before, 'o cadastro não muda');
      const everything = JSON.stringify(results);
      assert.deepEqual(leaks(everything), [], 'resposta e relatório sem valores, CPF ou nome');
      for (const result of Object.values(results)) {
        const csv = await (await server.get(`${CHECKS}/${result.body.id}/relatorio.csv`, 'dp')).text();
        assert.deepEqual(leaks(csv), []);
      }

      assert.deepEqual(leaks(server.lines.join('\n')), [], 'log sem valores, CPF ou nome');
    },
    { writable: true, store: await seededStore() },
  );
});

test('F41-TC-042 recusas do envio: codificação, tamanho, quantidade, base64 inválido, tipo e corpo; mensagem clara', async () => {
  await withCollaboratorServer(
    async (server) => {
      const iso = await runCheck(server, '09-codificacao-iso-8859-1');
      assert.equal(iso.status, 400);
      assert.equal(iso.body.error, 'O arquivo "s2200-iso-8859-1.xml" não está em UTF-8. Salve o XML em UTF-8.');
      // Só ASCII (decodifica como UTF-8), mas declarando outra codificação: recusado também.
      const declared = Buffer.from(
        samples['04-funcao-diferente'].files[0].bytes
          .toString('utf8')
          .replace('encoding="UTF-8"', 'encoding="ISO-8859-1"')
          .replace(/í/g, 'i'),
        'utf8',
      );
      const declaredResponse = await server.send('POST', CHECKS, 'dp', payload([{ name: 'declara.xml', bytes: declared }]));
      assert.equal((await declaredResponse.json()).error, 'O arquivo "declara.xml" declara outra codificação. Salve o XML em UTF-8.');
      const latin1Undeclared = Buffer.from(
        samples['01-sem-divergencia'].files[0].bytes.toString('utf8').replace('Fictícia', 'Fictícia é'),
        'latin1',
      );
      const notUtf8 = await server.send('POST', CHECKS, 'dp', payload([{ name: 'a.xml', bytes: latin1Undeclared }]));
      assert.equal(notUtf8.status, 400);
      assert.match((await notUtf8.json()).error, /não está em UTF-8\. Salve o XML em UTF-8\.$/);

      const big = await runCheck(server, '10-acima-de-100kb');
      assert.deepEqual([big.status, big.body.error], [413, 'O arquivo "s2200-grande.xml" passa de 100 KB.']);
      const many = await runCheck(server, '11-mais-de-1000-arquivos');
      assert.deepEqual([many.status, many.body.error], [400, 'Envie de 1 a 1.000 arquivos XML.']);
      for (const body of [
        {},
        { arquivos: [] },
        { arquivos: [{ nome: 'a.xml', conteudo: '***' }] },
        { arquivos: [{ nome: '', conteudo: 'QQ==' }] },
      ]) {
        assert.equal((await server.send('POST', CHECKS, 'dp', body)).status, 400, JSON.stringify(body));
      }

      assert.equal((await server.send('POST', CHECKS, 'dp', 'x', { 'content-type': 'text/plain' })).status, 415);
      // Com BOM UTF-8: aceito.
      const withBom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), samples['01-sem-divergencia'].files[0].bytes]);
      assert.equal((await server.send('POST', CHECKS, 'dp', payload([{ name: 'bom.xml', bytes: withBom }]))).status, 200);
    },
    { writable: true, store: await seededStore() },
  );
});

test('F41-TC-043 permissões com os 5 perfis: só o DP envia e vê; 403 ANTES de ler o corpo; sem sessão 401', async () => {
  await withCollaboratorServer(
    async ({ send, get }) => {
      for (const key of ['admin', 'rh', 'gestor', 'diretoria']) {
        assert.equal((await send('POST', CHECKS, key, 'x', { 'content-type': 'text/plain' })).status, 403, key);
        assert.equal((await get(`${CHECKS}/qualquer`, key)).status, 403, key);
        assert.equal((await get(`${CHECKS}/qualquer/relatorio`, key)).status, 403, key);
        assert.equal((await get(`${CHECKS}/qualquer/relatorio.csv`, key)).status, 403, key);
        const me = await (await get('/api/usuarios/me', key)).json();
        assert.ok(!me.permissions.includes('esocial:view') && !me.permissions.includes('esocial:create'), key);
      }

      const dp = await (await get('/api/usuarios/me', 'dp')).json();
      assert.ok(dp.permissions.includes('esocial:view') && dp.permissions.includes('esocial:create'));
      assert.equal((await send('POST', CHECKS, null, payload(samples['04-funcao-diferente'].files))).status, 401);
    },
    { writable: true },
  );
});

test('F41-TC-044 só "Checagem eSocial — ver": não envia (403); checagem de outra pessoa → 404, mesmo com "criar"', async () => {
  await withCollaboratorServer(
    async ({ send, get, world }) => {
      const { id } = await (await send('POST', CHECKS, 'dp', payload(samples['04-funcao-diferente'].files))).json();
      await world.store.addGrant({ profileId: world.profileIds.get('RH'), module: 'esocial', action: 'view' });
      assert.equal((await send('POST', CHECKS, 'rh', payload(samples['04-funcao-diferente'].files))).status, 403);
      assert.equal((await get(`${CHECKS}/${id}`, 'rh')).status, 404); // tem "ver", mas não enviou
      await world.store.addGrant({ profileId: world.profileIds.get('RH'), module: 'esocial', action: 'create' });
      assert.equal((await get(`${CHECKS}/${id}/relatorio`, 'rh')).status, 404);
      const summary = await (await get(`${CHECKS}/${id}`, 'dp')).json();
      assert.equal(summary.totais.divergencias, 1);
    },
    { writable: true, store: await seededStore() },
  );
});

test('F41-TC-045 fora de development/test: 503 para o DP; 403 para quem não tem a permissão', async () => {
  await withCollaboratorServer(async ({ send, get }) => {
    const response = await send('POST', CHECKS, 'dp', payload(samples['04-funcao-diferente'].files));
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /registro LGPD ainda não existe \(P-25\/P-26\)/);
    assert.equal((await get(`${CHECKS}/x`, 'dp')).status, 503);
    assert.equal((await send('POST', CHECKS, 'rh', payload(samples['04-funcao-diferente'].files))).status, 403);
  });
});

test('F41-TC-046 nome do arquivo não confiável: sem caminho; no CSV, nome que começa com "=" sai neutralizado', async () => {
  await withCollaboratorServer(
    async ({ send, get }) => {
      const [s2200] = samples['04-funcao-diferente'].files;
      const sent = await (await send('POST', CHECKS, 'dp', payload([{ name: 'C:\\pasta\\=1+1.xml', bytes: s2200.bytes }]))).json();
      assert.equal(sent.arquivo, '=1+1.xml');
      const csv = Buffer.from(await (await get(`${CHECKS}/${sent.id}/relatorio.csv`, 'dp')).arrayBuffer());
      assert.deepEqual([...csv.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
      assert.deepEqual(csv.subarray(3).toString('utf8').split('\r\n'), [
        'Tipo;Matrícula;Ocorrência;Arquivo',
        "Divergência;F-0004;Função diferente entre o cadastro e o S-2200 (confira no cadastro e no XML).;'=1+1.xml",
        '',
      ]);
    },
    { writable: true, store: await seededStore() },
  );
});

const PACKAGE = `${CHECKS}/pacote`;

test('G-TC-040 pacote .zip do portal (1.1-G): comparados como os soltos; outros tipos e "não XML" ignorados por tipo; nada vaza', async () => {
  await withCollaboratorServer(
    async (server) => {
      const [portal, nested] = esocialPackageSamples();
      const sent = await server.upload(PACKAGE, 'dp', portal.bytes, { fileName: portal.name, type: 'application/zip' });
      const body = await sent.json();
      assert.equal(sent.status, 200, JSON.stringify(body));
      assert.equal(body.arquivo, '20-pacote-do-portal.zip');
      assert.deepEqual(body.totais, {
        arquivos: 7,
        eventos: { s2200: 2, s2299: 1, s1200: 0 },
        divergencias: 0,
        avisos: 0,
        recusados: 0,
        ignorados: { 'não XML': 1, 'S-1210': 2, 'S-2205': 1 },
      });
      const again = await (await server.get(`${CHECKS}/${body.id}`, 'dp')).json();
      assert.deepEqual(again.totais.ignorados, body.totais.ignorados);

      const refused = async (bytes, options = {}) => {
        const response = await server.upload(PACKAGE, 'dp', bytes, { fileName: 'p.zip', type: 'application/zip', ...options });
        return [response.status, (await response.json()).error];
      };
      assert.deepEqual(await refused(nested.bytes), [400, '.zip dentro de .zip não é aceito. Envie o pacote do portal como ele vem.']);
      assert.deepEqual(await refused(buildZip([{ name: 'a.xml', content: '<x/>', encrypted: true }])), [
        400,
        '.zip cifrado (com senha) não é aceito. Envie o pacote sem senha.',
      ]);
      assert.deepEqual(await refused(Buffer.from('não é zip')), [400, 'O arquivo enviado não é um .zip.']);
      assert.deepEqual(await refused(portal.bytes, { type: 'text/csv' }), [415, 'Envie o .zip do download do portal.']);
      const tooMany = buildZip(
        Array.from({ length: 1001 }, (_, index) => ({ name: `s2200-${index}.xml`, content: samples['01-sem-divergencia'].files[0].bytes })),
      );
      assert.equal((await refused(tooMany))[0], 400);
      // o nome do .zip não confiável: sem caminho
      const named = await server.upload(PACKAGE, 'dp', portal.bytes, { fileName: '../../x/pacote.zip', type: 'application/zip' });
      assert.equal((await named.json()).arquivo, 'pacote.zip');
      assert.deepEqual(leaks(server.lines.join('\n')), [], 'log sem CPF, valores ou nome');
    },
    { writable: true, store: await seededStore() },
  );
});

test('G-TC-041 pacote: permissão ANTES de ler o corpo (403 para quem não tem "Checagem eSocial × criar"); sem sessão 401', async () => {
  await withCollaboratorServer(
    async (server) => {
      const [portal] = esocialPackageSamples();
      for (const key of ['admin', 'rh', 'gestor', 'diretoria']) {
        assert.equal((await server.upload(PACKAGE, key, Buffer.from('x'), { type: 'text/plain' })).status, 403, key);
      }

      assert.equal((await server.upload(PACKAGE, null, portal.bytes, { type: 'application/zip' })).status, 401);
    },
    { writable: true },
  );
});

test('G-TC-042 XML soltos: outro tipo de evento (S-1210) ignorado sem erro e contado; os comparados seguem', async () => {
  await withCollaboratorServer(
    async (server) => {
      const other = { name: 's1210.xml', bytes: Buffer.from('<eSocial xmlns="x"><evtPgtos Id="ID-FIC-G-1"/></eSocial>', 'utf8') };
      const response = await server.send('POST', CHECKS, 'dp', payload([...samples['01-sem-divergencia'].files, other]));
      const body = await response.json();
      assert.equal(response.status, 200);
      assert.deepEqual([body.totais.arquivos, body.totais.recusados, body.totais.ignorados], [4, 0, { 'S-1210': 1 }]);
    },
    { writable: true, store: await seededStore() },
  );
});

test('G-TC-043 XML soltos: soma acima de 20 MB → 413 antes de ler qualquer XML; 1.000 arquivos pequenos → aceitos', async () => {
  await withCollaboratorServer(
    async (server) => {
      const chunk = Buffer.alloc(100 * 1024, 0x61); // 100 KB fictícios (nem são XML: a soma é conferida antes)
      const over = Array.from({ length: 205 }, (_, index) => ({ name: `g-${index}.xml`, bytes: chunk }));
      const response = await server.send('POST', CHECKS, 'dp', payload(over));
      assert.deepEqual(
        [response.status, (await response.json()).error],
        [413, 'O envio passa de 20 MB no total (soma dos arquivos XML). Envie menos arquivos de uma vez.'],
      );
      const admission = samples['01-sem-divergencia'].files[0].bytes.toString('utf8');
      const thousand = Array.from({ length: 1000 }, (_, index) => ({
        name: `s2200-${index}.xml`,
        bytes: Buffer.from(admission.replace('ID-FIC-01-A', `ID-FIC-G-${index}`), 'utf8'),
      }));
      const accepted = await server.send('POST', CHECKS, 'dp', payload(thousand));
      assert.equal(accepted.status, 200);
      assert.equal((await accepted.json()).totais.arquivos, 1000);
    },
    { writable: true, store: await seededStore() },
  );
});

test('G-TC-044 revisão: permissão e registro LGPD ANTES de ler o corpo; 413 acima de 50 MB; .zip sem eventos comparados', async () => {
  await withCollaboratorServer(
    async (server) => {
      const huge = Buffer.alloc(51 * 1024 * 1024); // acima do limite do .zip
      // sem permissão: 403 (e não 413), mesmo com o corpo grande demais — o corpo não é lido
      const denied = await server.upload(PACKAGE, 'rh', huge, { fileName: 'p.zip', type: 'application/zip' });
      assert.equal(denied.status, 403);
      // dado real sem o registro LGPD: 422 antes de ler (o corpo nem é .zip) — nos dois envios
      const realPackage = await server.upload(PACKAGE, 'dp', Buffer.from('não é zip'), {
        fileName: 'p.zip',
        type: 'application/zip',
        headers: { 'x-origem': 'portal' },
      });
      assert.equal(realPackage.status, 422);
      assert.match((await realPackage.json()).error, /^Dados reais só com o registro LGPD completo/);
      const realLoose = await server.send(
        'POST',
        CHECKS,
        'dp',
        { arquivos: [{ nome: 'a.xml', conteudo: '***' }] },
        { 'x-origem': 'portal' },
      );
      assert.equal(realLoose.status, 422);
      // com permissão, acima de 50 MB: 413
      const tooLarge = await server.upload(PACKAGE, 'dp', huge, { fileName: 'p.zip', type: 'application/zip' });
      assert.deepEqual([tooLarge.status, (await tooLarge.json()).error], [413, 'O .zip passa de 50 MB.']);
      const none = await server.upload(PACKAGE, 'dp', buildZip([{ name: 's1210.xml', content: '<eSocial><evtPgtos Id="1"/></eSocial>' }]), {
        fileName: 'p.zip',
        type: 'application/zip',
      });
      assert.deepEqual(
        [none.status, (await none.json()).error],
        [400, 'O .zip não tem eventos S-2200, S-2299 nem S-1200 para comparar. Ignorados: S-1210: 1.'],
      );
    },
    { writable: true, queue: true },
  );
});
