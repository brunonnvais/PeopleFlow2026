// 1.1-mascara-salario (AA-17, Bruno, 10/11) — na homologação, só o SALÁRIO é mascarado na leitura da carga; CPF e nome
// continuam os do arquivo (AA-2). Sobre a composição REAL (composition.js) no ambiente `homologacao`, Prisma e MySQL 8.4
// (banco descartável pf_test_*; nunca Development). Planilhas FICTÍCIAS montadas aqui (CPFs inventados), declaradas com
// origem de dado real; o registro LGPD completo continua exigido e é confirmado pela fila.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { createTestDatabase } from '../helpers/test-database.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from '../../src/server/adapters/prisma/prisma-credential-store.js';
import { composeApp } from '../../src/server/composition.js';
import { createLogger } from '../../src/server/logger.js';
import { seedFictitiousUsers } from '../../scripts/lib/fictitious-users.js';
import { seedFictitiousRegimeTags } from '../../scripts/lib/fictitious-hr-registers.js';
import { seedFictitiousCompanies } from '../../scripts/lib/fictitious-collaborators.js';
import { payrollFields } from '../helpers/collaborator-fixtures.js';
import { LGPD_TREATMENTS } from '../../src/server/core/lgpd/lgpd-catalog.js';
import { SALARY_MASKED_NOTICE, createScrambler } from '../../src/server/core/lgpd/scrambler.js';
import { formatMoney } from '../../src/server/core/job-titles/job-title-definitions.js';
import { FICTITIOUS_COMPANY_REGISTRY } from '../../scripts/lib/fictitious-collaborators.js';
import { worker, zipOf } from '../helpers/esocial-cost-samples.js';

let database;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const KEY = randomBytes(24).toString('base64url'); // 32 caracteres, só deste teste
const COST_KEY = randomBytes(24).toString('base64url'); // a chave do custo (P-161: o custo continua cifrado com a máscara)
const logLines = [];

before(async () => {
  database = await createTestDatabase();
  await seedFictitiousRegimeTags({ prisma: database.prisma, environment: 'test' });
  await seedFictitiousCompanies({ prisma: database.prisma, environment: 'test' }); // o banco deste teste é de teste
  const context = createPrismaContext(database.prisma);
  await seedFictitiousUsers({
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    password,
    newId: randomUUID,
  });
});

after(async () => {
  await database?.drop();
});

async function withApp(run, { maskSalary }) {
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: (line) => logLines.push(line) }),
    config: {
      environment: 'homologacao',
      trustProxy: 'loopback',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
      scrambleKey: KEY,
      scrambleRealData: false, // AA-2: CPF e nome reais
      maskSalary,
      costKey: COST_KEY,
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
  const upload = async (login, text) =>
    fetch(`${base}/api/importacoes/colaboradores/previa`, {
      method: 'POST',
      headers: {
        'content-type': 'text/csv',
        'x-nome-arquivo': encodeURIComponent('folha-mascara.csv'),
        'x-origem': 'planilha-rh',
        origin: base,
        cookie: await cookieOf(login),
      },
      body: Buffer.from(text, 'utf8'),
    });
  const decide = async (login, id) => {
    const { versao } = await (await call(login, 'GET', `/api/aprovacoes/${id}`)).json();
    return call(login, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao: 'aprovar', versao });
  };
  /** P-161: envia o pacote do eSocial (sintético) do custo de pessoal e espera a tarefa. */
  const importCost = async (login, files) => {
    const zip = zipOf(files);
    const sent = await fetch(`${base}/api/custo-pessoal/importacoes`, {
      method: 'POST',
      headers: {
        'content-type': 'application/zip',
        'x-tamanhos': String(zip.length),
        'x-nomes-arquivos': encodeURIComponent(JSON.stringify(['pacote-agosto.zip'])),
        origin: base,
        cookie: await cookieOf(login),
      },
      body: zip,
    });
    assert.equal(sent.status, 202);
    const { id } = await sent.json();
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const job = await (await call(login, 'GET', `/api/custo-pessoal/tarefas/${id}`)).json();
      if (!['lendo', 'gravando'].includes(job.situacao)) return job;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    throw new Error('a tarefa do custo não terminou');
  };
  try {
    await run({ call, upload, decide, importCost });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const query = async (sql, ...params) => database.prisma.$queryRawUnsafe(sql, ...params);
const HEADER = 'cpf;código da empresa;nome;centro de custo;departamento;turno;matrícula;admissão;função;vínculo;unidade';
const lineOf = (n, registration, salary) => {
  const fields = payrollFields(n, { name: `Pessoa Fictícia ${n}` });
  return [
    fields.cpf,
    'FIC-01',
    fields.name,
    '', // sem centro de custo (como os 494 do 8443)
    fields.department,
    fields.shift,
    registration,
    '01/03/2024',
    'Conferente',
    'CLT',
    'U',
    ...(salary === undefined ? [] : [salary]),
  ].join(';');
};
const digitsOf = (n) => payrollFields(n).cpf.replace(/\D/g, '');
/** O salário real do MS-TC-050 (8.765,43) em qualquer forma: 8765.43, 8765,43, 8.765,43, 8765.430… Nunca só "8765". */
const REAL_SALARY = /(?<![0-9.,])8\.?765[.,]430*(?![0-9])/;

test('MS-TC-049 a busca do salário real acha toda forma dele e não acha "8765" por acaso (id aleatório, horário, duração)', () => {
  for (const text of ['8765.43', '"salary":8765.43,', '8.765,43', 'R$ 8765,43', '8765.4300', '{"s":"8765.430"}']) {
    assert.ok(REAL_SALARY.test(text), text);
  }

  for (const text of ['a1b28765-43cd-4e8f-9a0b-1c2d3e4f5a6b', '18765.43', '8765.431', '8765', '2026-12-09T18:76:54.3Z', '"ms":28765']) {
    assert.ok(!REAL_SALARY.test(text), text);
  }
});

let lgpdDone = false;
async function completeLgpdRegister(app) {
  if (lgpdDone) return;
  for (const { key } of LGPD_TREATMENTS) {
    const sent = await app.call('admin.ficticio', 'PUT', `/api/lgpd/tratamentos/${key}`, { basesLegais: ['art7-II'], versao: 0 });
    assert.equal(sent.status, 202, key);
    assert.equal((await app.decide('diretoria.ficticio', (await sent.json()).aprovacao)).status, 200, key);
  }

  lgpdDone = true;
}

/** O RH envia, o DP confere a amostra e aprova (1.1-A1, Q-T1). Devolve a conferência e o pedido como a tela os vê. */
async function sendAndApprove(app, executionId) {
  const sent = await app.call('rh.ficticio', 'POST', `/api/importacoes/${executionId}/enviar`);
  assert.equal(sent.status, 202);
  const { aprovacao } = await sent.json();
  const review = await (await app.call('dp.ficticio', 'GET', `/api/importacoes/${executionId}/conferencia`)).json();
  for (const { linha } of review.linhas) {
    assert.equal(
      (await app.call('dp.ficticio', 'PUT', `/api/importacoes/${executionId}/conferencia/${linha}`, { correta: true })).status,
      200,
    );
  }

  const request = await (await app.call('dp.ficticio', 'GET', `/api/aprovacoes/${aprovacao}`)).json();
  assert.equal((await app.decide('dp.ficticio', aprovacao)).status, 200);
  return { review, request };
}

test('MS-TC-050 MySQL (homologação, AA-17): cadastrado sem salário + folha com salário — preenche o MASCARADO (P-139), CPF e nome reais; o real nunca no banco, na prévia, na trilha nem no log; ficha e pedido avisam', async () => {
  const scrambler = createScrambler(KEY);
  await withApp(
    async (app) => {
      await completeLgpdRegister(app);
      // Como no 8443 (28/10): a primeira carga entrou sem salário.
      const first = await (await app.upload('rh.ficticio', [HEADER, lineOf(701, 'MS-701')].join('\n'))).json();
      await sendAndApprove(app, first.id);

      // 16/11: a folha com salário. Só o salário é trocado; o real (8.765,43) nunca entra.
      const preview = await (await app.upload('rh.ficticio', [`${HEADER};salário`, lineOf(701, 'MS-701', '8.765,43')].join('\n'))).json();
      assert.deepEqual([preview.embaralhado, preview.salarioMascarado], [false, true]);
      const { review, request } = await sendAndApprove(app, preview.id);
      assert.equal(review.salarioMascarado, true);
      assert.ok(request.mudancas.some((change) => change.campo === 'Salário mascarado' && change.depois === SALARY_MASKED_NOTICE));

      const [saved] = await query("SELECT `id`, `cpf`, `name`, `salary` FROM `collaborators` WHERE `registration` = 'MS-701'");
      assert.equal(saved.cpf, digitsOf(701), 'CPF real (AA-2)');
      assert.equal(saved.name, 'Pessoa Fictícia 701', 'nome real');
      assert.equal(Number(saved.salary), scrambler.salary(digitsOf(701)));
      assert.notEqual(Number(saved.salary), 8765.43);

      // O salário real procurado nas formas que ele pode ter (8765.43, 8765,43, 8.765,43, com zeros a mais), com limite de
      // número dos dois lados. Antes a busca era só "8765", que aparece por acaso em ids aleatórios (UUID), horários e
      // durações do log: ~140 ids por execução × 0,03% cada ≈ 5% de falha falsa (09/12). A busca larga não protegia mais.
      const leaked = (text) => REAL_SALARY.test(text);
      const audit = await query('SELECT CAST(`before` AS CHAR) AS b, CAST(`after` AS CHAR) AS a FROM `audit_entries`');
      assert.ok(audit.length > 0 && !leaked(JSON.stringify(audit)), 'nem na trilha');
      const executions = await query(
        'SELECT CAST(`rows` AS CHAR) AS r, CAST(`totals` AS CHAR) AS t, CAST(`review` AS CHAR) AS v, CAST(`result` AS CHAR) AS s FROM `import_executions`',
      );
      assert.ok(executions.length >= 2 && !leaked(JSON.stringify(executions)), 'nem na prévia guardada');
      const requests = await query('SELECT CAST(`payload` AS CHAR) AS p FROM `approval_requests`');
      assert.ok(requests.length > 0 && !leaked(JSON.stringify(requests)), 'nem no pedido');
      assert.ok(!leaked(logLines.join('\n')), 'nem no log');

      const detail = await (await app.call('rh.ficticio', 'GET', `/api/colaboradores/${saved.id}`)).json();
      assert.equal(detail.salarioMascarado, true, 'a ficha avisa');
    },
    { maskSalary: true },
  );
});

test('MS-TC-051 MySQL (homologação, controle): com a máscara desligada, o salário entra como está no arquivo e a ficha não fala em máscara', async () => {
  await withApp(
    async (app) => {
      await completeLgpdRegister(app);
      const preview = await (await app.upload('rh.ficticio', [`${HEADER};salário`, lineOf(702, 'MS-702', '6.100,00')].join('\n'))).json();
      assert.equal(preview.salarioMascarado, false);
      await sendAndApprove(app, preview.id);
      const [saved] = await query("SELECT `id`, `salary` FROM `collaborators` WHERE `registration` = 'MS-702'");
      assert.equal(Number(saved.salary), 6100);
      const detail = await (await app.call('rh.ficticio', 'GET', `/api/colaboradores/${saved.id}`)).json();
      assert.equal(detail.salarioMascarado, undefined);
    },
    { maskSalary: false },
  );
});

test('MS-TC-052 MySQL (P-161, Bruno 23/11): com a máscara ligada, a FICHA mostra o salário mascarado e o custo de agosto (eSocial) da mesma pessoa continua com os valores e totais REAIS, cifrados', async () => {
  const scrambler = createScrambler(KEY);
  // a pessoa do pacote do eSocial sintético é a mesma do cadastro (CPF + empresa FIC-01, D55)
  const company = FICTITIOUS_COMPANY_REGISTRY.find((entry) => entry.code === 'FIC-01');
  const person = worker(703, { root: company.cnpjRoot, establishment: company.establishment, period: '2026-08' });
  const formatted = `${person.cpf.slice(0, 3)}.${person.cpf.slice(3, 6)}.${person.cpf.slice(6, 9)}-${person.cpf.slice(9)}`;
  const line = lineOf(703, 'MS-703', '7.654,32').replace(payrollFields(703).cpf, formatted);
  await withApp(
    async (app) => {
      await completeLgpdRegister(app);
      // cadastro: a folha com salário entra MASCARADA
      const preview = await (await app.upload('rh.ficticio', [`${HEADER};salário`, line].join('\n'))).json();
      assert.equal(preview.salarioMascarado, true);
      await sendAndApprove(app, preview.id);
      const [saved] = await query("SELECT `id`, `salary` FROM `collaborators` WHERE `registration` = 'MS-703'");
      const masked = scrambler.salary(person.cpf);
      assert.equal(Number(saved.salary), masked);
      assert.notEqual(Number(saved.salary), 7654.32);
      const detail = await (await app.call('rh.ficticio', 'GET', `/api/colaboradores/${saved.id}`)).json();
      assert.deepEqual([detail.salario, detail.salarioMascarado], [formatMoney(masked), true], 'a ficha mostra o mascarado e avisa');

      // custo de agosto: valores reais, cifrados; nada sintético
      const job = await app.importCost('admin.ficticio', person.files);
      assert.equal(job.situacao, 'concluida', job.erro);
      const rows = await query(
        'SELECT `amounts`, `sealed`, `in_registry` AS inRegistry FROM `cost_rows` WHERE `import_id` = ?',
        job.importacao,
      );
      assert.equal(rows.length, 1);
      assert.ok(rows[0].amounts === null && rows[0].sealed.startsWith('v1:'), 'cifrado, não sintético');
      assert.equal(Number(rows[0].inRegistry), 1, 'casou com o cadastro (CPF + empresa)');
      const table = await (await app.call('dp.ficticio', 'GET', '/api/custo-pessoal/linhas?de=2026-08&ate=2026-08')).json();
      assert.equal(table.mascarado, false);
      const [costLine] = table.itens;
      assert.equal(costLine.valores.base, person.items[0].cents / 100, 'salário-base do eSocial, real (não o mascarado da ficha)');
      assert.notEqual(costLine.valores.base, masked);
      assert.equal(costLine.valores.inss, person.discount / 100);
      const conference = await (await app.call('dp.ficticio', 'GET', `/api/custo-pessoal/importacoes/${job.importacao}`)).json();
      assert.equal(conference.mascarado, false);
      assert.equal(conference.resumo.trabalhadores, 1);
      assert.ok(
        conference.empresas[0].linhas.every((entry) => entry.destaque === false),
        'totais reais: a conferência fecha',
      );
    },
    { maskSalary: true },
  );
});

test('MS-TC-053 MySQL (1.2.8, Bruno 24/11): salário gravado REAL antes da máscara (como no 8443 em 28/10) sai MASCARADO na leitura — ficha, histórico, conferência da carga antiga, pedido e Cargos e salários —, sem gravar nada; editar o cargo devolvendo o mascarado não troca o salário', async () => {
  const scrambler = createScrambler(KEY);
  const real = '5.432,10';
  let collaboratorId;
  let loadId;
  let loadRequest;
  let jobTitleId;
  let jobTitleRequest;
  // 1) máscara desligada: o salário entra real (como antes de 23/11)
  await withApp(
    async (app) => {
      await completeLgpdRegister(app);
      const preview = await (await app.upload('rh.ficticio', [`${HEADER};salário`, lineOf(704, 'MS-704', real)].join('\n'))).json();
      assert.equal(preview.salarioMascarado, false);
      loadId = preview.id;
      loadRequest = (await sendAndApprove(app, preview.id)).request.id;
      const sent = await app.call('rh2.ficticio', 'POST', '/api/cargos', {
        departamento: 'Logística',
        cargo: 'Conferente MS-704',
        nivel: 'Pleno',
        salario: '4.321,00',
      });
      assert.equal(sent.status, 202);
      jobTitleRequest = (await sent.json()).aprovacao;
      assert.equal((await app.decide('rh3.ficticio', jobTitleRequest)).status, 200);
    },
    { maskSalary: false },
  );
  const [stored] = await query("SELECT `id`, `cpf`, `salary` FROM `collaborators` WHERE `registration` = 'MS-704'");
  collaboratorId = stored.id;
  assert.equal(Number(stored.salary), 5432.1, 'gravado real (o cenário de antes de 23/11)');
  [{ id: jobTitleId }] = await query("SELECT `id` FROM `hr_records` WHERE `register` = 'job-titles' AND `name` = 'Conferente MS-704'");

  // 2) máscara ligada: tudo o que sai do servidor é mascarado; o banco não muda
  await withApp(
    async (app) => {
      const masked = scrambler.salary(digitsOf(704));
      const leaks = (body) => JSON.stringify(body).includes('5.432,10') || JSON.stringify(body).includes('5432.1');

      const detail = await (await app.call('rh.ficticio', 'GET', `/api/colaboradores/${collaboratorId}`)).json();
      assert.deepEqual([detail.salario, detail.salarioMascarado], [formatMoney(masked), true], 'ficha: o mascarado, com o aviso');

      const history = await (await app.call('rh.ficticio', 'GET', `/api/colaboradores/${collaboratorId}/historico`)).json();
      const salaryChange = history.itens.flatMap((item) => item.mudancas).find((change) => change.campo === 'Salário');
      assert.equal(salaryChange.depois, formatMoney(masked), 'histórico: o mascarado');
      assert.ok(!leaks(history), 'histórico sem o real');

      const review = await (await app.call('dp.ficticio', 'GET', `/api/importacoes/${loadId}/conferencia`)).json();
      assert.equal(review.salarioMascarado, true);
      assert.ok(!leaks(review), 'conferência da carga antiga sem o real');
      const summary = await (await app.call('rh.ficticio', 'GET', `/api/importacoes/${loadId}`)).json();
      assert.ok(!leaks(summary), 'prévia da carga antiga sem o real');
      assert.ok(!leaks(await (await app.call('dp.ficticio', 'GET', `/api/aprovacoes/${loadRequest}`)).json()), 'pedido da carga');

      const maskedTitle = scrambler.jobTitleSalary(jobTitleId);
      assert.notEqual(maskedTitle, 4321);
      const list = await (await app.call('rh2.ficticio', 'GET', '/api/cargos')).json();
      assert.equal(list.itens.find((item) => item.id === jobTitleId).salario, maskedTitle, 'Cargos e salários: lista');
      const titleDetail = await (await app.call('rh2.ficticio', 'GET', `/api/cargos/${jobTitleId}`)).json();
      assert.equal(titleDetail.salario, maskedTitle, 'Cargos e salários: detalhe');
      const titleRequest = await (await app.call('rh3.ficticio', 'GET', `/api/aprovacoes/${jobTitleRequest}`)).json();
      assert.equal(titleRequest.mudancas.find((change) => change.campo === 'Salário praticado').depois, formatMoney(maskedTitle));
      const titleHistory = await (await app.call('rh2.ficticio', 'GET', `/api/cargos/${jobTitleId}/historico`)).json();
      assert.ok(!JSON.stringify([list, titleDetail, titleRequest, titleHistory]).match(/4\.321,00|4321/), 'cargo sem o real');

      // a tela devolve o mascarado ao trocar só o nível: o salário gravado continua, e o pedido não fala em salário
      const edited = await app.call('rh2.ficticio', 'PUT', `/api/cargos/${jobTitleId}`, {
        departamento: 'Logística',
        cargo: 'Conferente MS-704',
        nivel: 'Sênior',
        salario: titleDetail.salario,
        versao: titleDetail.versao,
      });
      assert.equal(edited.status, 202);
      const { aprovacao } = await edited.json();
      const editRequest = await (await app.call('rh3.ficticio', 'GET', `/api/aprovacoes/${aprovacao}`)).json();
      assert.ok(!editRequest.mudancas.some((change) => change.campo === 'Salário praticado'), 'o salário não mudou');
      assert.equal((await app.decide('rh3.ficticio', aprovacao)).status, 200);
    },
    { maskSalary: true },
  );
  const [after] = await query('SELECT `salary` FROM `collaborators` WHERE `id` = ?', collaboratorId);
  assert.equal(Number(after.salary), 5432.1, 'a leitura mascarada não grava nada');
  const [title] = await query('SELECT `data` FROM `hr_records` WHERE `id` = ?', jobTitleId);
  const data = typeof title.data === 'string' ? JSON.parse(title.data) : title.data;
  assert.deepEqual([data.level, data.salary], ['Sênior', 4321], 'o nível mudou; o salário do cargo continua o gravado');
});
