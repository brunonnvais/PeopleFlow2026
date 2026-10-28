// 1.1-E (AA-2) — dado real sem embaralhamento quando PF_EMBARALHAR_DADO_REAL=nao, sobre a composição REAL (composition.js),
// Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca Development). Planilha e XML FICTÍCIOS montados aqui (os CPFs são
// inventados), declarados com origem de dado real; o registro LGPD completo continua exigido e é confirmado pela fila.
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
import { s2200, FICTITIOUS_EMPLOYERS } from '../../scripts/lib/esocial-samples.js';
import { payrollFields } from '../helpers/collaborator-fixtures.js';
import { LGPD_TREATMENTS } from '../../src/server/core/lgpd/lgpd-catalog.js';
import { createScrambler } from '../../src/server/core/lgpd/scrambler.js';

let database;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const KEY = randomBytes(24).toString('base64url'); // 32 caracteres, só deste teste (configurada, mas sem uso quando "nao")

before(async () => {
  database = await createTestDatabase();
  await seedFictitiousRegimeTags({ prisma: database.prisma, environment: 'test' });
  await seedFictitiousCompanies({ prisma: database.prisma, environment: 'test' });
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

async function withApp(run, { scrambleRealData, scrambleKey = KEY } = {}) {
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
      scrambleKey,
      ...(scrambleRealData === undefined ? {} : { scrambleRealData }),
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
  const call = async (login, method, path, body, headers = {}) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: base, cookie: await cookieOf(login), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const upload = async (login, text) =>
    fetch(`${base}/api/importacoes/colaboradores/previa`, {
      method: 'POST',
      headers: {
        'content-type': 'text/csv',
        'x-nome-arquivo': encodeURIComponent('carga-e-dado-real.csv'),
        'x-origem': 'planilha-rh', // 1.1-E (AA-Q1): a origem da carga real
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
const digitsOf = (n) => payrollFields(n).cpf.replace(/\D/g, '');

let lgpdDone = false;
/** Registro LGPD completo pela fila (o ADMIN pede, a DIRETORIA confirma), só neste banco de teste e só uma vez. */
async function completeLgpdRegister(app) {
  if (lgpdDone) return;
  for (const { key } of LGPD_TREATMENTS) {
    const sent = await app.call('admin.ficticio', 'PUT', `/api/lgpd/tratamentos/${key}`, { basesLegais: ['art7-II'], versao: 0 });
    assert.equal(sent.status, 202, key);
    assert.equal((await app.decide('diretoria.ficticio', (await sent.json()).aprovacao)).status, 200, key);
  }

  lgpdDone = true;
}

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

test('E-DR-TC-060 MySQL: com "nao", a carga com dado real grava o CPF e o salário do arquivo, sem o aviso de embaralhamento (o registro LGPD continua exigido)', async () => {
  await withApp(
    async (app) => {
      const blocked = await app.upload('rh.ficticio', [HEADER, lineOf(501, 'EDR-501', '6.100,00')].join('\n'));
      assert.equal(blocked.status, 422, 'sem o registro LGPD, dado real continua recusado');
      await completeLgpdRegister(app);

      const preview = await (await app.upload('rh.ficticio', [HEADER, lineOf(501, 'EDR-501', '6.100,00')].join('\n'))).json();
      assert.equal(preview.embaralhado, false);
      const review = await sendAndApprove(app, preview.id);
      assert.equal(review.embaralhado, false);
      const [saved] = await query("SELECT `cpf`, `salary` FROM `collaborators` WHERE `registration` = 'EDR-501'");
      assert.equal(saved.cpf, digitsOf(501));
      assert.equal(Number(saved.salary), 6100);
    },
    { scrambleRealData: false },
  );
});

test('E-DR-TC-061 MySQL: com a configuração padrão (ou "sim"), o mesmo tipo de carga continua embaralhando CPF e salário (P-112)', async () => {
  for (const [scrambleRealData, n, registration] of [
    [undefined, 502, 'EDR-502'],
    [true, 503, 'EDR-503'],
  ]) {
    await withApp(
      async (app) => {
        await completeLgpdRegister(app);
        const preview = await (await app.upload('rh.ficticio', [HEADER, lineOf(n, registration, '6.100,00')].join('\n'))).json();
        assert.equal(preview.embaralhado, true);
        await sendAndApprove(app, preview.id);
        const [saved] = await query('SELECT `cpf`, `salary` FROM `collaborators` WHERE `registration` = ?', registration);
        assert.equal(saved.cpf, createScrambler(KEY).cpf(digitsOf(n)));
        assert.notEqual(saved.cpf, digitsOf(n));
        assert.notEqual(Number(saved.salary), 6100);
      },
      { scrambleRealData },
    );
  }
});

/** Checagem do eSocial com o S-2200 (XML "do portal") de quem foi carregado como EDR-504. */
async function checkAdmissionOf504(app) {
  const xml = s2200({
    id: `ID1${'9'.repeat(13)}${'4'.padStart(20, '0')}`,
    registration: 'EDR-504',
    admissionDate: '2024-03-01',
    jobTitle: 'Conferente',
    cpf: digitsOf(504),
    employer: FICTITIOUS_EMPLOYERS['FIC-01'],
  });
  const response = await app.call(
    'dp.ficticio',
    'POST',
    '/api/esocial/checagens',
    { arquivos: [{ nome: 'S-2200-EDR-504.xml', conteudo: Buffer.from(xml, 'utf8').toString('base64') }] },
    { 'x-origem': 'portal' },
  );
  assert.equal(response.status, 200, await response.clone().text());
  return response.json();
}

test('E-DR-TC-062 MySQL: com "nao", a checagem do eSocial com XML do portal casa pelo CPF real com o cadastro carregado sem embaralhar (controle: com a configuração padrão, não casa)', async () => {
  await withApp(
    async (app) => {
      await completeLgpdRegister(app);
      // o próprio colaborador do teste (não depende do TC-060)
      const preview = await (await app.upload('rh.ficticio', [HEADER, lineOf(504, 'EDR-504', '')].join('\n'))).json();
      assert.equal(preview.embaralhado, false);
      await sendAndApprove(app, preview.id);

      const body = await checkAdmissionOf504(app);
      assert.equal(body.embaralhado, false);
      assert.deepEqual(
        [body.totais.eventos.s2200, body.totais.recusados, body.totais.avisos, body.totais.divergencias],
        [1, 0, 0, 0],
        'o XML foi lido e casou com o cadastro pelo CPF real (sem "empresa ambígua", "não encontrado" nem divergência)',
      );
    },
    { scrambleRealData: false },
  );

  // controle: o mesmo XML com a configuração padrão é embaralhado na leitura e não acha o CPF real guardado (por isso a
  // configuração nunca muda com dados carregados — revisão M1)
  await withApp(async (app) => {
    const body = await checkAdmissionOf504(app);
    assert.equal(body.embaralhado, true);
    assert.deepEqual([body.totais.eventos.s2200, body.totais.avisos], [1, 1]);
  });
});

test('E-DR-TC-063 MySQL: o aviso só diz "dados reais aceitos" quando o envio passaria — sem a chave e embaralhando (P-112), não; com "nao", sim', async () => {
  await withApp(
    async (app) => {
      await completeLgpdRegister(app);
      const origins = await (await app.call('rh.ficticio', 'GET', '/api/importacoes/origens')).json();
      assert.equal(origins.dadoRealAceito, false);
      assert.ok(origins.falta.some((item) => item.includes('chave de embaralhamento')));
      const esocial = await (await app.call('dp.ficticio', 'GET', '/api/esocial/origens')).json();
      assert.equal(esocial.dadoRealAceito, false);
    },
    { scrambleKey: null },
  );
  await withApp(
    async (app) => {
      const origins = await (await app.call('rh.ficticio', 'GET', '/api/importacoes/origens')).json();
      assert.equal(origins.dadoRealAceito, true);
    },
    { scrambleKey: null, scrambleRealData: false },
  );
});
