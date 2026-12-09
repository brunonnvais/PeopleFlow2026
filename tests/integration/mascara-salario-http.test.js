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

let database;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const KEY = randomBytes(24).toString('base64url'); // 32 caracteres, só deste teste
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
  try {
    await run({ call, upload, decide });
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
