// 1.1-A5 + A6 — salário na carga (Q-T3) e embaralhamento irreversível do CPF e do salário com dado real (P-112, variante
// A) sobre a composição REAL (composition.js), Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca Development).
// Planilha FICTÍCIA montada aqui (os CPFs são inventados); a origem "Alterdata convertido por IA" só entra com o registro
// LGPD completo, que o teste confirma pela fila no banco de teste.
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
import { payrollFields } from '../helpers/collaborator-fixtures.js';
import { LGPD_TREATMENTS } from '../../src/server/core/lgpd/lgpd-catalog.js';
import { createScrambler, SCRAMBLE_KEY_MISSING } from '../../src/server/core/lgpd/scrambler.js';

let database;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const KEY = randomBytes(24).toString('base64url'); // 32 caracteres, só deste teste

before(async () => {
  database = await createTestDatabase();
  await seedFictitiousRegimeTags({ prisma: database.prisma, environment: 'test' });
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

async function withApp(run, { scrambleKey = null } = {}) {
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
      scrambleKey,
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
  const upload = async (login, text, { origin = 'ficticio' } = {}) =>
    fetch(`${base}/api/importacoes/colaboradores/previa`, {
      method: 'POST',
      headers: {
        'content-type': 'text/csv',
        'x-nome-arquivo': encodeURIComponent('carga-a5a6.csv'),
        'x-origem': origin,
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
const HEADER = 'cpf;código da empresa;nome;centro de custo;departamento;turno;matrícula;admissão;função;vínculo;unidade;salário';
const lineOf = (n, registration, salary) => {
  const fields = payrollFields(n, { name: `Pessoa Fictícia ${n}` });
  return [
    fields.cpf,
    'FIC-01',
    fields.name,
    fields.costCenter,
    fields.department,
    fields.shift,
    registration,
    '01/03/2024',
    'Conferente',
    'CLT',
    'U',
    salary,
  ].join(';');
};

/** O RH envia, o DP confere a amostra e aprova (1.1-A1, Q-T1). */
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

  assert.equal((await app.decide('dp.ficticio', aprovacao)).status, 200);
  return review;
}

test('A6-TC-050 MySQL: carga fictícia com salário gravada pela fila; o valor só para quem tem "Salário × ver", na trilha', async () => {
  await withApp(async (app) => {
    const preview = await (
      await app.upload('rh.ficticio', [HEADER, lineOf(301, 'A6-301', '4.500,00'), lineOf(302, 'A6-302', '')].join('\n'))
    ).json();
    assert.equal(preview.embaralhado, false);
    await sendAndApprove(app, preview.id);
    const rows = await query(
      "SELECT `registration`, `salary` FROM `collaborators` WHERE `registration` LIKE 'A6-%' ORDER BY `registration`",
    );
    assert.deepEqual(
      rows.map((row) => [row.registration, row.salary === null ? null : Number(row.salary)]),
      [
        ['A6-301', 4500],
        ['A6-302', null],
      ],
    );

    const [{ id }] = await query("SELECT `id` FROM `collaborators` WHERE `registration` = 'A6-301'");
    // 1.1-S1 (Q-T4): o RH passou a ver salário; quem vê o cadastro sem salário é o Gestor de área (S7/S8).
    assert.equal('salario' in (await (await app.call('gestor-area.ficticio', 'GET', `/api/colaboradores/${id}`)).json()), false);
    assert.equal((await (await app.call('rh2.ficticio', 'GET', `/api/colaboradores/${id}`)).json()).salario, 'R$ 4.500,00');
    const views = await query(
      "SELECT `after` FROM `audit_entries` WHERE `entity_type` = 'restricted-access' AND JSON_EXTRACT(`after`, '$.data') = 'salary'",
    );
    assert.ok(views.some(({ after }) => after.where === 'Detalhe do colaborador' && after.record === id));
    // Na trilha de auditoria do colaborador, o salário é campo sensível (mascarado para quem não vê salário).
    const [entry] = await query(
      "SELECT `sensitive_fields` AS sf FROM `audit_entries` WHERE `entity_type` = 'collaborator' AND `entity_id` = ?",
      id,
    );
    assert.deepEqual(entry.sf, ['salary']);
  });
});

/** Registro LGPD completo pela fila (o ADMIN pede, a DIRETORIA confirma), só neste banco de teste. */
async function completeLgpdRegister(app) {
  for (const { key } of LGPD_TREATMENTS) {
    const sent = await app.call('admin.ficticio', 'PUT', `/api/lgpd/tratamentos/${key}`, { basesLegais: ['art7-II'], versao: 0 });
    assert.equal(sent.status, 202, key);
    assert.equal((await app.decide('diretoria.ficticio', (await sent.json()).aprovacao)).status, 200, key);
  }
}

/**
 * O salário real do A5-TC-050 (7.250,00) em qualquer forma: 7250, 7250.00, 7.250,00, 7250,0… Só como número inteiro: nunca
 * colado a letra, dígito ou hífen (id aleatório), nem com centavos diferentes de zero (o embaralhado, que vem de uma chave
 * aleatória a cada execução, pode ser 17250,13 ou 7250,41). Antes era includes('7250'): falha falsa ocasional (09/12).
 */
const REAL_SALARY = /(?<![0-9A-Za-z.,-])7\.?250(?:[.,]0+)?(?![0-9A-Za-z-]|[.,][0-9])/;

test('A5-TC-049 a busca do salário real acha toda forma dele e não acha "7250" por acaso (id, outro valor, horário)', () => {
  for (const text of ['7250', '"salary":7250,', '7250.00', '7.250,00', '"7250.0"', 'R$ 7250,00']) assert.ok(REAL_SALARY.test(text), text);
  for (const text of ['a1b2c3d4-7250-4e8f-9a0b-1c2d3e4f5a6b', '17250', '7250.41', '72501', 'x7250', '"ms":17250.00']) {
    assert.ok(!REAL_SALARY.test(text), text);
  }
});

test('A5-TC-050 MySQL: dado real sem a chave é recusado (P-112); com a chave, CPF e salário embaralhados antes de guardar; o cadastro só tem os embaralhados', async () => {
  const realLines = [HEADER, lineOf(401, 'A5-401', '7.250,00'), lineOf(402, 'A5-402', '')].join('\n');
  await withApp(async (app) => {
    await completeLgpdRegister(app);
    const refused = await app.upload('rh.ficticio', realLines, { origin: 'alterdata-ia' });
    assert.equal(refused.status, 422);
    assert.equal((await refused.json()).error, SCRAMBLE_KEY_MISSING);
  });

  await withApp(
    async (app) => {
      const preview = await (await app.upload('rh.ficticio', realLines, { origin: 'alterdata-ia' })).json();
      assert.equal(preview.embaralhado, true);
      const original = payrollFields(401).cpf.replace(/\D/g, '');
      const scrambler = createScrambler(KEY);
      const [stored] = await query('SELECT `rows` FROM `import_executions` WHERE `id` = ?', preview.id);
      const text = JSON.stringify(stored.rows);
      assert.ok(!text.includes(original), 'CPF real fora da prévia guardada');
      assert.ok(!REAL_SALARY.test(text), 'salário real fora da prévia guardada');

      const review = await sendAndApprove(app, preview.id);
      assert.equal(review.embaralhado, true);
      const [saved] = await query("SELECT `cpf`, `salary` FROM `collaborators` WHERE `registration` = 'A5-401'");
      assert.equal(saved.cpf, scrambler.cpf(original));
      assert.equal(Number(saved.salary), scrambler.salary(original));
      const audit = JSON.stringify(await query("SELECT `after` FROM `audit_entries` WHERE `entity_type` = 'collaborator'"));
      assert.ok(!audit.includes(original) && !REAL_SALARY.test(audit), 'a trilha também só tem os embaralhados');
    },
    { scrambleKey: KEY },
  );
});
