// 1.2-esocial-custo (AA-18) — Custo de pessoal pelo eSocial sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável
// pf_test_*; nunca Development). Pacotes SINTÉTICOS (tests/helpers/esocial-cost-samples.js). Cobre: importação em tarefa,
// conferência, fora do cadastro, valores cifrados (também com a máscara do salário ligada, P-161), aprovação por outra pessoa (D51),
// rubrica sem classificação bloqueando, de/para pela fila, reimportação cancelando a aprovação, competência mista,
// exportação .xlsx com rodapé e trilha LGPD, e as permissões.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import * as XLSX from 'xlsx';
import { createTestDatabase } from '../helpers/test-database.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from '../../src/server/adapters/prisma/prisma-credential-store.js';
import { composeApp } from '../../src/server/composition.js';
import { createLogger } from '../../src/server/logger.js';
import { seedFictitiousUsers } from '../../scripts/lib/fictitious-users.js';
import { LGPD_TREATMENTS } from '../../src/server/core/lgpd/lgpd-catalog.js';
import { RUBRICS, s1200, s5011, worker, zipOf, receiptOf, fakeCpf } from '../helpers/esocial-cost-samples.js';

let database;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const SCRAMBLE_KEY = randomBytes(24).toString('base64url');
const COST_KEY = randomBytes(24).toString('base64url');
const logLines = [];

before(async () => {
  database = await createTestDatabase();
  const context = createPrismaContext(database.prisma);
  await seedFictitiousUsers({
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    password,
    newId: randomUUID,
  });
  // um SEGUNDO membro do DP (só neste banco de teste), como no 8443 (o DP tem mais de uma pessoa): o de/para pedido por uma
  // pessoa do DP é aprovado por outra do DP ("Custo × aprovar"; D51). Nenhum outro grupo ganha permissão do custo aqui.
  const dpGroup = await database.prisma.profile.findFirst({ where: { code: 'DP' } });
  const secondDp = await database.prisma.user.findFirst({ where: { login: 'rh3.ficticio' } });
  await database.prisma.userProfile.create({ data: { userId: secondDp.id, profileId: dpGroup.id } });
  // empresa fictícia do grupo, pelo CNPJ do estabelecimento (o mesmo dos XML sintéticos)
  await database.prisma.parameterValue.create({
    data: {
      key: 'companies.registry',
      value: {
        companies: [
          { code: 'FIC-01', name: 'Empresa Fictícia', cnpjRoot: '12345678', establishmentType: 'cnpj', establishment: '12345678000190' },
        ],
      },
      active: true,
      version: 1,
    },
  });
  // uma pessoa fictícia no cadastro (a matrícula do cadastro é diferente da do eSocial: casa por CPF + empresa, D55)
  await database.prisma.collaborator.create({
    data: {
      id: randomUUID(),
      functionalKey: `teste-${randomUUID()}`,
      cpf: fakeCpf(501),
      companyCode: 'FIC-01',
      name: 'Pessoa Fictícia 501',
      registration: '000501',
      admissionDate: new Date('2024-03-01'),
      jobFunction: 'Conferente',
      costCenter: '01.01',
      department: 'Expedição',
      status: 'ativo',
      version: 1,
    },
  });
});

after(async () => {
  await database?.drop();
});

async function withApp(run, { maskSalary = false } = {}) {
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: (line) => logLines.push(line) }),
    config: {
      environment: 'homologacao',
      trustProxy: 'loopback',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
      scrambleKey: SCRAMBLE_KEY,
      scrambleRealData: false, // AA-2: CPF e nome reais na homologação
      maskSalary,
      costKey: COST_KEY,
      costMaxUploadBytes: 50 * 1024 * 1024,
    },
  });
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const cookies = new Map();
  const cookieOf = async (login) => {
    if (!cookies.has(login)) {
      const response = await fetch(`${base}/api/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: base },
        body: JSON.stringify({ login, password }),
      });
      assert.equal(response.status, 204, login);
      cookies.set(login, response.headers.getSetCookie()[0].split(';')[0]);
    }

    return cookies.get(login);
  };
  const call = async (login, method, path, body) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: base, cookie: await cookieOf(login) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const decide = async (login, id, decisao = 'aprovar') => {
    const { versao } = await (await call(login, 'GET', `/api/aprovacoes/${id}`)).json();
    return call(login, 'POST', `/api/aprovacoes/${id}/decisao`, {
      decisao,
      versao,
      ...(decisao === 'reprovar' ? { motivo: 'teste' } : {}),
    });
  };
  /** Envia o pacote e espera a tarefa sair de "lendo"/"gravando". */
  /** Decide com a versão lida por outra pessoa (quem decide pode nem conseguir abrir o pedido): testa a permissão de decidir. */
  const decideWithVersionFrom = async (login, id, reader) => {
    const { versao } = await (await call(reader, 'GET', `/api/aprovacoes/${id}`)).json();
    return call(login, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao: 'aprovar', versao });
  };
  /** Envia um .zip (ou vários: zips/names) e espera a tarefa. mode: 'complementar' (padrão: substituir). */
  const importZip = async (login, files, { name = 'pacote-agosto.zip', mode = null, zips = null, names = null } = {}) => {
    const parts = (zips ?? [files]).map((list) => zipOf(list)); // .zip determinístico: o mesmo conteúdo, o mesmo SHA-256
    const body = Buffer.concat(parts);
    const sent = await fetch(`${base}/api/custo-pessoal/importacoes`, {
      method: 'POST',
      headers: {
        'content-type': 'application/zip',
        'x-tamanhos': parts.map((part) => part.length).join(','),
        'x-nomes-arquivos': encodeURIComponent(JSON.stringify(names ?? [name])),
        ...(mode ? { 'x-modo': mode } : {}),
        origin: base,
        cookie: await cookieOf(login),
      },
      body,
    });
    if (sent.status !== 202) return { status: sent.status, body: await sent.json() };
    return { status: 202, body: await waitJob(login, (await sent.json()).id) };
  };
  const waitJob = async (login, id) => {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const job = await (await call(login, 'GET', `/api/custo-pessoal/tarefas/${id}`)).json();
      if (!['lendo', 'gravando'].includes(job.situacao)) return job;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    throw new Error('a tarefa não terminou');
  };
  /** N2: envia SÓ os cabeçalhos do envio (o corpo nunca chega) e devolve a resposta — o servidor tem de responder sem ler. */
  const rawHeaders = async (login, headers) => {
    const cookie = await cookieOf(login);
    return new Promise((resolve, reject) => {
      const sent = httpRequest(`${base}/api/custo-pessoal/importacoes`, {
        method: 'POST',
        headers: { 'content-type': 'application/zip', origin: base, cookie, ...headers },
      });
      const timer = setTimeout(() => {
        sent.destroy();
        reject(new Error('o servidor esperou o corpo'));
      }, 5000);
      sent.on('response', (response) => {
        let text = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => {
          text += chunk;
        });
        response.on('end', () => {
          clearTimeout(timer);
          sent.destroy();
          resolve({ status: response.statusCode, body: text ? JSON.parse(text) : null });
        });
      });
      sent.on('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
      sent.flushHeaders();
    });
  };
  try {
    await run({ call, decide, decideWithVersionFrom, importZip, waitJob, rawHeaders });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

let lgpdDone = false;
async function completeLgpd(app) {
  if (lgpdDone) return;
  for (const { key } of LGPD_TREATMENTS) {
    const sent = await app.call('admin.ficticio', 'PUT', `/api/lgpd/tratamentos/${key}`, { basesLegais: ['art7-II'], versao: 0 });
    assert.equal(sent.status, 202, key);
    assert.equal((await app.decide('diretoria.ficticio', (await sent.json()).aprovacao)).status, 200, key);
  }

  lgpdDone = true;
}

const query = (sql, ...params) => database.prisma.$queryRawUnsafe(sql, ...params);

test('CP-TC-030 MySQL: importa (tarefa), confere, cifra os valores, casa o cadastro por CPF + empresa (D55), aprova por outra pessoa e exporta com rodapé e trilha LGPD', async () => {
  await withApp(async (app) => {
    // antes do registro LGPD completo, o pacote (dado real) é recusado antes de ler o corpo
    assert.equal((await app.importZip('admin.ficticio', worker(500).files)).status, 422);
    await completeLgpd(app);
    const known = worker(501, { registration: '501', period: '2026-05' });
    const other = worker(502, { period: '2026-05' });
    const files = [
      ...known.files,
      ...other.files,
      {
        name: 'S-5011.xml',
        text: s5011({ period: '2026-05', baseCents: known.base + other.base, discountCents: known.discount + other.discount }),
      },
    ];
    const job = (await app.importZip('admin.ficticio', files)).body;
    assert.equal(job.situacao, 'concluida', job.erro);

    const conference = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${job.importacao}`)).json();
    assert.deepEqual(
      [conference.competencia, conference.codigoSituacao, conference.resumo.trabalhadores, conference.resumo.foraDoCadastro],
      ['2026-05', 'pending', 2, 1],
    );
    assert.ok(
      conference.empresas[0].linhas.every((line) => line.destaque === false),
      'sintéticos coerentes: sem diferença',
    );
    assert.equal(conference.resumo.verbasRescisorias, true, 'verbas rescisórias: opção ligada por padrão');
    assert.equal(conference.listaForaDoCadastro.length, 1);
    assert.match(conference.listaForaDoCadastro[0].cpf, /^\*\*\*\.\d{3}\.\*\*\*-\*\*$/);

    // banco: nada de XML; valores individuais só cifrados; totais reais à parte
    const [stored] = await query(
      'SELECT CAST(`packages` AS CHAR) AS p, CAST(`summary` AS CHAR) AS s FROM `cost_imports` WHERE `id` = ?',
      job.importacao,
    );
    assert.ok(!stored.p.includes('<') && !stored.s.includes('<eSocial'), 'XML não guardado');
    assert.match(JSON.parse(stored.p)[0].sha256, /^[0-9a-f]{64}$/);
    const rows = await query(
      'SELECT `amounts`, `sealed`, `name`, `department`, `in_registry` AS inRegistry FROM `cost_rows` WHERE `import_id` = ?',
      job.importacao,
    );
    assert.ok(rows.every((row) => row.amounts === null && row.sealed.startsWith('v1:')));
    assert.ok(rows.every((row) => !row.sealed.includes(String(known.items[0].cents))));
    const matched = rows.find((row) => Number(row.inRegistry) === 1);
    assert.deepEqual([matched.name, matched.department], ['Pessoa Fictícia 501', 'Expedição']);

    // tabela (visão individual): só o DP; ADMIN sem visão individual enquanto a AA-18 estiver pendente do Tadeu
    assert.equal((await app.call('admin.ficticio', 'GET', '/api/custo-pessoal/linhas')).status, 403);
    assert.equal((await app.call('admin.ficticio', 'GET', `/api/custo-pessoal/importacoes/${job.importacao}`)).status, 200); // conferência agregada
    for (const login of ['rh.ficticio', 'gestor.ficticio']) {
      assert.equal((await app.call(login, 'GET', '/api/custo-pessoal/linhas')).status, 403, login);
      assert.equal((await app.call(login, 'GET', '/api/custo-pessoal/importacoes')).status, 403, login);
    }

    const table = await (await app.call('dp.ficticio', 'GET', '/api/custo-pessoal/linhas?de=2026-05&ate=2026-05')).json();
    assert.equal(table.itens.length, 2);
    const knownRow = table.itens.find((row) => row.matricula === '000501');
    assert.equal(knownRow.matriculaEsocial, '501', 'a matrícula do eSocial fica como atributo');
    assert.equal(knownRow.empresa, 'FIC-01');
    assert.equal(knownRow.valores.base, known.items[0].cents / 100);
    assert.equal(knownRow.valores.inss, known.discount / 100);
    assert.match(knownRow.cpf, /^\*\*\*\./);
    assert.deepEqual(table.aprovacao, ['Competência 05/2026 · NÃO APROVADO']);

    // D51: quem importou não aprova; o DP aprova
    const requestId = conference.pedido;
    assert.equal((await app.decide('admin.ficticio', requestId)).status, 403);
    assert.equal((await app.decide('dp.ficticio', requestId)).status, 200);
    const approved = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${job.importacao}`)).json();
    assert.deepEqual([approved.codigoSituacao, approved.aprovadoPor], ['approved', 'dp.ficticio']);

    // exportação: só com "visão individual × exportar"; rodapé da aprovação; trilha LGPD com filtros e nº de linhas
    assert.equal((await app.call('rh.ficticio', 'GET', '/api/custo-pessoal/linhas.xlsx')).status, 403);
    const xlsx = await app.call('dp.ficticio', 'GET', '/api/custo-pessoal/linhas.xlsx?de=2026-05&ate=2026-05');
    assert.equal(xlsx.status, 200);
    const sheet = XLSX.read(Buffer.from(await xlsx.arrayBuffer()), { type: 'buffer' }).Sheets['Custo eSocial'];
    const lines = XLSX.utils.sheet_to_json(sheet, { header: 1 });
    assert.equal(lines[0][0], 'Competência');
    assert.equal(lines[3][0], 'Total');
    assert.ok(lines.some((line) => /^Competência 05\/2026 · Aprovado por dp\.ficticio em \d{2}\/\d{2}\/\d{4}$/.test(String(line[0]))));
    const [trail] = await query(
      "SELECT CAST(`after` AS CHAR) AS a FROM `audit_entries` WHERE `entity_type` = 'restricted-access' AND CAST(`after` AS CHAR) LIKE '%exportação (.xlsx)%'",
    );
    assert.ok(trail && JSON.parse(trail.a).count === 2 && JSON.parse(trail.a).recordLabel.includes('2026-05'));
    assert.ok(!logLines.join('\n').includes(known.cpf), 'CPF nunca no log');
  });
});

test('CP-TC-031 MySQL: rubrica sem classificação bloqueia a aprovação; o de/para pedido pelo DP vale depois de aprovado por outra pessoa; aí a competência é aprovada', async () => {
  await withApp(async (app) => {
    await completeLgpd(app);
    const odd = { ...RUBRICS.premio, code: '7777', nature: '', type: '' };
    const cpf = fakeCpf(511);
    const files = [
      {
        name: 'a.xml',
        text: s1200({
          cpf,
          registration: 'M511',
          period: '2026-04',
          items: [
            { rubric: RUBRICS.salario, cents: 200000 },
            { rubric: odd, cents: 5000 },
          ],
          receipt: receiptOf(511),
        }),
      },
    ];
    const job = (await app.importZip('admin.ficticio', files)).body;
    assert.equal(job.situacao, 'concluida', job.erro);
    const conference = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${job.importacao}`)).json();
    assert.deepEqual(
      conference.semClassificacao.map((item) => item.code),
      ['7777'],
    );
    const blocked = await app.decide('dp.ficticio', conference.pedido);
    assert.equal(blocked.status, 400);
    assert.match((await blocked.json()).error, /sem classificação/);

    const rubrics = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${job.importacao}/rubricas`)).json();
    const target = rubrics.rubrics.find((item) => item.code === '7777');
    const sent = await app.call('dp.ficticio', 'PUT', '/api/custo-pessoal/rubricas', {
      chave: target.key,
      classe: 'otherEarnings',
      versao: 0,
    });
    assert.equal(sent.status, 202);
    const { aprovacao } = await sent.json();
    assert.equal((await app.decide('dp.ficticio', aprovacao)).status, 403); // D51
    assert.equal(
      (await app.decideWithVersionFrom('diretoria.ficticio', aprovacao, 'dp.ficticio')).status,
      403,
      'a DIRETORIA só consulta (AA-18)',
    );
    // rubrica de custo é assunto do DP: sem "Custo × aprovar", o Gestor de área (e qualquer outro grupo) recebe 403
    assert.equal((await app.decideWithVersionFrom('gestor-area.ficticio', aprovacao, 'dp.ficticio')).status, 403);
    assert.equal((await app.decide('rh3.ficticio', aprovacao)).status, 200, 'outra pessoa do DP aprova');

    // Revisão do Thiago (18/11, N1): as linhas gravadas NÃO têm a rubrica (ficou fora na importação) — aprovar agora
    // liberaria o mês com R$ 50,00 faltando. A aprovação fica bloqueada até importar de novo.
    const rowOf = async () =>
      (await (await app.call('dp.ficticio', 'GET', '/api/custo-pessoal/linhas?de=2026-04&ate=2026-04')).json()).itens.find(
        (row) => row.matriculaEsocial === 'M511',
      );
    const before = await rowOf();
    assert.deepEqual([before.valores.base, before.valores.otherEarnings, before.valores.earnings], [2000, 0, 2000]);
    const stale = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${job.importacao}`)).json();
    assert.deepEqual(
      [stale.aprovacao.bloqueio, stale.aprovacao.desatualizadas, stale.semClassificacao.length],
      ['reimport', 1, 0],
      'classificada, mas o valor não está na importação',
    );
    const refused = await app.decide('dp.ficticio', conference.pedido);
    assert.equal(refused.status, 400);
    assert.match((await refused.json()).error, /Importe de novo para aplicar/);

    // importar de novo aplica o de/para: o VALOR entra na coluna e nos proventos; aí a competência é aprovada
    const again = (await app.importZip('admin.ficticio', files)).body;
    assert.equal(again.situacao, 'concluida', again.erro);
    const after = await rowOf();
    assert.deepEqual([after.valores.base, after.valores.otherEarnings, after.valores.earnings], [2000, 50, 2050]);
    assert.equal(after.valores.totalEsocial - before.valores.totalEsocial >= 50, true, 'o Total eSocial passa a ter os R$ 50,00');
    const fresh = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${again.importacao}`)).json();
    assert.deepEqual([fresh.aprovacao.bloqueio, fresh.aprovacao.desatualizadas], [null, 0]);
    assert.equal((await app.decide('dp.ficticio', fresh.pedido)).status, 200);
  });
});

test('CP-TC-031b MySQL (revisão do Thiago, 18/11, N1): trocar a classe de uma rubrica JÁ classificada depois da importação também bloqueia a aprovação até importar de novo', async () => {
  await withApp(async (app) => {
    await completeLgpd(app);
    const cpf = fakeCpf(512);
    const files = [
      {
        name: 'a.xml',
        text: s1200({
          cpf,
          registration: 'M512',
          period: '2026-06',
          items: [
            { rubric: RUBRICS.salario, cents: 300000 },
            { rubric: RUBRICS.premio, cents: 7000 },
          ],
          receipt: receiptOf(512),
        }),
      },
    ];
    const job = (await app.importZip('admin.ficticio', files)).body;
    assert.equal(job.situacao, 'concluida', job.erro);
    const rubrics = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${job.importacao}/rubricas`)).json();
    const premio = rubrics.rubrics.find((item) => item.code === RUBRICS.premio.code);
    assert.ok(premio.automatic, 'o prêmio já vem classificado');
    const target = Object.keys(rubrics.classes).find((klass) => klass !== premio.automatic && klass !== 'deductions');
    const sent = await app.call('dp.ficticio', 'PUT', '/api/custo-pessoal/rubricas', {
      chave: premio.key,
      classe: target,
      versao: premio.version,
    });
    assert.equal(sent.status, 202);
    assert.equal((await app.decide('rh3.ficticio', (await sent.json()).aprovacao)).status, 200);

    const conference = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${job.importacao}`)).json();
    assert.equal(conference.aprovacao.bloqueio, 'reimport');
    assert.equal((await app.decide('dp.ficticio', conference.pedido)).status, 400);
    const again = (await app.importZip('admin.ficticio', files)).body;
    const row = (await (await app.call('dp.ficticio', 'GET', '/api/custo-pessoal/linhas?de=2026-06&ate=2026-06')).json()).itens.find(
      (item) => item.matriculaEsocial === 'M512',
    );
    assert.equal(row.valores[target], target === 'base' ? 3070 : 70, 'o prêmio está na classe nova');
    const fresh = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${again.importacao}`)).json();
    assert.equal(fresh.aprovacao.bloqueio, null);
  });
});

test('CP-TC-037 MySQL (revisão do Thiago, 18/11, N2/N3): limite e trava conferidos ANTES de ler o corpo; a tarefa que espera a competência pode ser cancelada e libera a trava', async () => {
  await withApp(async (app) => {
    await completeLgpd(app);
    // N2: só os cabeçalhos — o servidor responde sem esperar o corpo (Content-Length declarado, nada enviado)
    const headersOnly = (headers) => app.rawHeaders('admin.ficticio', headers);
    const big = await headersOnly({ 'content-length': String(60 * 1024 * 1024), 'x-tamanhos': String(60 * 1024 * 1024) });
    assert.equal(big.status, 413);
    assert.match(big.body.error, /limite 50 MB/);
    const many = Array.from({ length: 21 }, () => '10');
    const tooMany = await headersOnly({ 'content-length': '210', 'x-tamanhos': many.join(',') });
    assert.equal(tooMany.status, 400, 'a expressão do X-Tamanhos já limita a 20 arquivos');

    // N3: pacote com duas competências fica esperando a escolha (e segura a trava)
    const mixed = (
      await app.importZip('admin.ficticio', [
        ...worker(531, { period: '2025-08' }).files,
        ...worker(532, { period: '2025-08' }).files,
        ...worker(533, { period: '2025-07' }).files,
      ])
    ).body;
    assert.equal(mixed.situacao, 'confirmar');
    // N2: com a trava ligada, o próximo envio é recusado (429) antes de o corpo ser lido
    const busy = await headersOnly({ 'content-length': String(10 * 1024 * 1024), 'x-tamanhos': String(10 * 1024 * 1024) });
    assert.equal(busy.status, 429);
    // só quem enviou cancela
    assert.equal((await app.call('dp.ficticio', 'POST', `/api/custo-pessoal/tarefas/${mixed.id}/cancelar`)).status, 404);
    const cancelled = await app.call('admin.ficticio', 'POST', `/api/custo-pessoal/tarefas/${mixed.id}/cancelar`);
    assert.equal(cancelled.status, 200);
    assert.deepEqual(
      [(await cancelled.json()).situacao, (await app.waitJob('admin.ficticio', mixed.id)).erro],
      ['cancelada', 'Importação cancelada. Nada foi gravado.'],
    );
    assert.equal((await app.call('admin.ficticio', 'POST', `/api/custo-pessoal/tarefas/${mixed.id}/cancelar`)).status, 400, 'já cancelada');
    const confirmLater = await app.call('admin.ficticio', 'POST', `/api/custo-pessoal/tarefas/${mixed.id}/competencia`, {
      competencia: '2025-08',
    });
    assert.equal(confirmLater.status, 400, 'cancelada não grava');
    const [{ n }] = await query("SELECT COUNT(*) AS n FROM `cost_imports` WHERE `competence` IN ('2025-07', '2025-08')");
    assert.equal(Number(n), 0, 'nada gravado');
    // a trava foi liberada: o próximo envio passa
    const next = (await app.importZip('admin.ficticio', worker(534, { period: '2025-07' }).files)).body;
    assert.equal(next.situacao, 'concluida', next.erro);
  });
});

test('CP-TC-032 MySQL: reimportar a mesma competência substitui a anterior e CANCELA a aprovação (pendente ou dada), com registro na trilha; competência mista pede confirmação', async () => {
  await withApp(async (app) => {
    await completeLgpd(app);
    const first = (await app.importZip('admin.ficticio', worker(521, { period: '2026-03' }).files)).body;
    const firstConference = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${first.importacao}`)).json();
    const second = (await app.importZip('admin.ficticio', worker(522, { period: '2026-03' }).files)).body;
    assert.equal(second.situacao, 'concluida', second.erro);
    const [request] = await query(
      'SELECT `status`, CAST(`payload` AS CHAR) AS p FROM `approval_requests` WHERE `id` = ?',
      firstConference.pedido,
    );
    assert.equal(request.status, 'rejected');
    assert.match(request.p, /"type": ?"cancelled"/);
    const [{ status }] = await query('SELECT `status` FROM `cost_imports` WHERE `id` = ?', first.importacao);
    assert.equal(status, 'replaced');

    // aprovada e reimportada: a aprovação deixa de valer
    const secondConference = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${second.importacao}`)).json();
    assert.equal((await app.decide('dp.ficticio', secondConference.pedido)).status, 200);
    const third = (await app.importZip('admin.ficticio', worker(523, { period: '2026-03' }).files)).body;
    assert.equal(third.situacao, 'concluida');
    const [trail] = await query(
      "SELECT CAST(`before` AS CHAR) AS b, CAST(`after` AS CHAR) AS a FROM `audit_entries` WHERE `entity_type` = 'cost-import' AND `entity_id` = ? AND `operation` = 'update' ORDER BY `occurred_at` DESC LIMIT 1",
      second.importacao,
    );
    assert.deepEqual(
      [JSON.parse(trail.b).status, JSON.parse(trail.a).status, JSON.parse(trail.a).approvalCancelled],
      ['approved', 'replaced', true],
    );
    const table = await (await app.call('dp.ficticio', 'GET', '/api/custo-pessoal/linhas?de=2026-03&ate=2026-03')).json();
    assert.equal(table.itens.length, 1, 'só a importação vigente');

    // competência mista: a tarefa espera a confirmação
    const mixed = (
      await app.importZip('admin.ficticio', [
        ...worker(524, { period: '2026-02' }).files,
        ...worker(525, { period: '2026-02' }).files,
        ...worker(526, { period: '2026-01' }).files,
      ])
    ).body;
    assert.deepEqual([mixed.situacao, mixed.sugerida], ['confirmar', '2026-02']);
    const confirmed = await app.call('admin.ficticio', 'POST', `/api/custo-pessoal/tarefas/${mixed.id}/competencia`, {
      competencia: '2026-01',
    });
    assert.equal(confirmed.status, 202);
    const done = await app.waitJob('admin.ficticio', mixed.id);
    assert.equal(done.situacao, 'concluida', done.erro);
    const conference = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${done.importacao}`)).json();
    assert.deepEqual([conference.competencia, conference.resumo.trabalhadores], ['2026-01', 1]);
  });
});

test('CP-TC-033 MySQL (P-161, Bruno 23/11: PF_MASCARAR_SALARIO=sim vale só para o salário do cadastro): o custo de agosto continua REAL e cifrado — tabela, conferência e Excel com os valores do XML, sem aviso de sintético', async () => {
  await withApp(
    async (app) => {
      await completeLgpd(app);
      // agosto (2025-08: competência só deste teste, para não cruzar com as outras importações do arquivo)
      const people = [worker(531, { period: '2025-08' }), worker(532, { period: '2025-08' })];
      const job = (
        await app.importZip(
          'admin.ficticio',
          people.flatMap((person) => person.files),
        )
      ).body;
      assert.equal(job.situacao, 'concluida', job.erro);
      const rows = await query('SELECT `amounts`, `sealed` FROM `cost_rows` WHERE `import_id` = ?', job.importacao);
      assert.equal(rows.length, 2);
      assert.ok(
        rows.every((row) => row.amounts === null && row.sealed.startsWith('v1:')),
        'valores individuais cifrados, como sem a máscara (nada sintético)',
      );

      const [{ t }] = await query('SELECT CAST(`totals` AS CHAR) AS t FROM `cost_imports` WHERE `id` = ?', job.importacao);
      assert.equal(JSON.parse(t)[0].inssBase.rubrics, people[0].base + people[1].base, 'total real');
      const table = await (await app.call('dp.ficticio', 'GET', '/api/custo-pessoal/linhas?de=2025-08&ate=2025-08')).json();
      assert.equal(table.mascarado, false);
      assert.equal(table.itens.length, 2);
      for (const person of people) {
        const line = table.itens.find((item) => item.matriculaEsocial === person.registration);
        assert.equal(line.valores.base, person.items[0].cents / 100, 'salário-base do eSocial, real');
        assert.equal(line.valores.inss, person.discount / 100, 'INSS real');
      }
      const tableInss = table.itens.reduce((sum, item) => sum + Math.round(item.valores.inss * 100), 0);
      assert.equal(tableInss, people[0].discount + people[1].discount, 'total da tabela = total do XML');
      const conference = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${job.importacao}`)).json();
      assert.equal(conference.mascarado, false);
      assert.ok(
        conference.empresas[0].linhas.every((line) => line.destaque === false),
        'conferência sem diferença',
      );
      const xlsx = await app.call('dp.ficticio', 'GET', '/api/custo-pessoal/linhas.xlsx?de=2025-08&ate=2025-08');
      assert.equal(xlsx.status, 200);
      const sheet = XLSX.read(Buffer.from(await xlsx.arrayBuffer()), { type: 'buffer' }).Sheets['Custo eSocial'];
      assert.ok(!JSON.stringify(XLSX.utils.sheet_to_json(sheet, { header: 1 })).includes('SINTÉTICOS'), 'o Excel não fala em sintético');
    },
    { maskSalary: true },
  );
});

test('CP-TC-034 MySQL: "Complementar" soma pacotes novos à competência (união deduplicada pela versão vigente), exige reenviar os já importados (o XML não é guardado) e cancela a aprovação, com trilha', async () => {
  await withApp(async (app) => {
    await completeLgpd(app);
    const a = worker(541, { period: '2025-11' });
    const b = worker(542, { period: '2025-11' });
    const first = [...a.files, b.files[1], b.files[2]]; // o S-1200 do B não veio (só os retornos)
    const second = [b.files[0]];
    const imported = (await app.importZip('admin.ficticio', first, { name: 'agosto-1.zip' })).body;
    assert.equal(imported.situacao, 'concluida', imported.erro);
    const before = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${imported.importacao}`)).json();
    assert.deepEqual([before.resumo.trabalhadores, before.resumo.s1200.orphanReturns.s5001], [1, 1]);

    // só o pacote novo: recusado, dizendo quais faltam
    const alone = (await app.importZip('admin.ficticio', second, { name: 'agosto-2.zip', mode: 'complementar' })).body;
    assert.equal(alone.situacao, 'falhou');
    assert.match(alone.erro, /envie junto os pacotes já importados.*agosto-1.zip/);
    // os dois: a união
    const both = (
      await app.importZip('admin.ficticio', [], { mode: 'complementar', zips: [first, second], names: ['agosto-1.zip', 'agosto-2.zip'] })
    ).body;
    assert.equal(both.situacao, 'concluida', both.erro);
    const after = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${both.importacao}`)).json();
    assert.deepEqual([after.resumo.trabalhadores, after.resumo.s1200.orphanReturns.s5001, after.resumo.modo], [2, 0, 'complement']);
    const [{ status }] = await query('SELECT `status` FROM `approval_requests` WHERE `id` = ?', before.pedido);
    assert.equal(status, 'rejected', 'a aprovação pendente foi cancelada');
    const [trail] = await query(
      "SELECT CAST(`after` AS CHAR) AS a FROM `audit_entries` WHERE `entity_type` = 'cost-import' AND `entity_id` = ? AND `operation` = 'update'",
      imported.importacao,
    );
    assert.equal(JSON.parse(trail.a).mode, 'complement');
    // nada de novo: recusado
    const again = (
      await app.importZip('admin.ficticio', [], { mode: 'complementar', zips: [first, second], names: ['agosto-1.zip', 'agosto-2.zip'] })
    ).body;
    assert.equal(again.situacao, 'falhou');
    assert.match(again.erro, /Nenhum pacote novo/);
  });
});

test('CP-TC-035 MySQL (AA-18, Diretoria 12/11): a DIRETORIA consulta a tabela individual (200, só competência aprovada, com trilha LGPD) e recebe 403 em importar, aprovar e exportar; o ADMIN, 403 na tabela', async () => {
  await withApp(async (app) => {
    await completeLgpd(app);
    const job = (await app.importZip('admin.ficticio', worker(551, { period: '2025-10' }).files)).body;
    assert.equal(job.situacao, 'concluida', job.erro);
    const conference = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${job.importacao}`)).json();

    // antes da aprovação: a DIRETORIA não vê a competência (só quem importa ou aprova)
    const before = await app.call('diretoria.ficticio', 'GET', '/api/custo-pessoal/linhas?de=2025-10&ate=2025-10');
    assert.equal(before.status, 200);
    assert.equal((await before.json()).itens.length, 0);
    // a DIRETORIA não aprova; o DP aprova
    assert.equal((await app.decideWithVersionFrom('diretoria.ficticio', conference.pedido, 'dp.ficticio')).status, 403);
    assert.equal((await app.decide('dp.ficticio', conference.pedido)).status, 200);

    const table = await app.call('diretoria.ficticio', 'GET', '/api/custo-pessoal/linhas?de=2025-10&ate=2025-10');
    assert.equal(table.status, 200);
    assert.equal((await table.json()).itens.length, 1);
    const [trail] = await query(
      "SELECT CAST(`after` AS CHAR) AS a, CAST(`context` AS CHAR) AS c FROM `audit_entries` WHERE `entity_type` = 'restricted-access' AND CAST(`after` AS CHAR) LIKE '%tabela por funcionário%' AND CAST(`after` AS CHAR) LIKE '%2025-10%' AND CAST(`context` AS CHAR) LIKE '%diretoria.ficticio%' ORDER BY `occurred_at` DESC LIMIT 1",
    );
    assert.ok(trail && JSON.parse(trail.a).count === 1, 'abertura pela DIRETORIA na trilha de acessos (LGPD)');

    // sem importar, de/para nem exportar
    const imported = await app.importZip('diretoria.ficticio', worker(552, { period: '2025-10' }).files);
    assert.equal(imported.status, 403);
    assert.equal(
      (
        await app.call('diretoria.ficticio', 'PUT', '/api/custo-pessoal/rubricas', {
          chave: '12345678|TAB1|0001',
          classe: 'base',
          versao: 0,
        })
      ).status,
      403,
    );
    assert.equal((await app.call('diretoria.ficticio', 'GET', '/api/custo-pessoal/linhas.xlsx?de=2025-10&ate=2025-10')).status, 403);
    // conferência agregada: pode
    assert.equal((await app.call('diretoria.ficticio', 'GET', `/api/custo-pessoal/importacoes/${job.importacao}`)).status, 200);
    // ADMIN: sem visão individual
    assert.equal((await app.call('admin.ficticio', 'GET', '/api/custo-pessoal/linhas')).status, 403);
    assert.equal((await app.call('admin.ficticio', 'GET', '/api/custo-pessoal/linhas.xlsx')).status, 403);
  });
});

test('CP-TC-036 MySQL (1.2.1-tela-custo): motivo do bloqueio da aprovação decidido no servidor; histórico da competência pela trilha; busca e "só fora do cadastro" valem na tabela e no Excel', async () => {
  await withApp(async (app) => {
    await completeLgpd(app);
    const job = (
      await app.importZip('admin.ficticio', [...worker(561, { period: '2025-09' }).files, ...worker(562, { period: '2025-09' }).files])
    ).body;
    assert.equal(job.situacao, 'concluida', job.erro);
    const id = job.importacao;
    const blockOf = async (login) =>
      (await (await app.call(login, 'GET', `/api/custo-pessoal/importacoes/${id}`)).json()).aprovacao.bloqueio;
    assert.equal(await blockOf('admin.ficticio'), 'not-allowed'); // importa, mas não aprova
    assert.equal(await blockOf('dp.ficticio'), null); // pode aprovar
    const conference = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${id}`)).json();
    assert.equal((await app.decide('dp.ficticio', conference.pedido)).status, 200);
    assert.equal(await blockOf('dp.ficticio'), 'approved');

    const all = await (await app.call('dp.ficticio', 'GET', '/api/custo-pessoal/linhas?de=2025-09&ate=2025-09')).json();
    assert.equal(all.itens.length, 2);
    const outside = await (
      await app.call('dp.ficticio', 'GET', '/api/custo-pessoal/linhas?de=2025-09&ate=2025-09&foraDoCadastro=sim')
    ).json();
    assert.equal(outside.itens.length, 2, 'os dois sintéticos estão fora do cadastro');
    const search = await (
      await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/linhas?de=2025-09&ate=2025-09&busca=${encodeURIComponent('m0561')}`)
    ).json();
    assert.deepEqual(
      search.itens.map((row) => row.matriculaEsocial),
      ['M0561'],
      'busca pela matrícula, sem diferenciar maiúsculas',
    );
    const xlsx = await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/linhas.xlsx?de=2025-09&ate=2025-09&busca=M0562`);
    const sheet = XLSX.read(Buffer.from(await xlsx.arrayBuffer()), { type: 'buffer' }).Sheets['Custo eSocial'];
    assert.ok(XLSX.utils.sheet_to_json(sheet, { header: 1 }).some((line) => line[0] === 'Total' && String(line[4]).startsWith('1 linha')));

    const history = await app.call('admin.ficticio', 'GET', `/api/custo-pessoal/importacoes/${id}/historico`);
    assert.equal(history.status, 200);
    const actions = (await history.json()).itens.map((item) => `${item.quem}: ${item.acao}`);
    assert.ok(actions.includes('admin.ficticio: Importou 1 pacote (substituição, com rescisões): 2 trabalhadores'), actions.join(' | '));
    assert.ok(actions.includes('dp.ficticio: Aprovou e liberou a competência'), actions.join(' | '));
    assert.ok(
      actions.some((action) => action.startsWith('dp.ficticio: Exportou o Excel (1 linha)')),
      actions.join(' | '),
    );
    assert.equal((await app.call('rh.ficticio', 'GET', `/api/custo-pessoal/importacoes/${id}/historico`)).status, 403);
  });
});
