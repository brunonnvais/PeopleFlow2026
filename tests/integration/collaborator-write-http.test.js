// F39 sobre a composição REAL (composition.js), Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca Development).
// - ambiente de teste: DP cadastra pela API → cadastro E trilha de auditoria gravados; /me informa a D10 como NÃO cumprida;
// - outro ambiente (ex.: produção): escrita indisponível (políticas P-24/P-34 ausentes) e nada é gravado.
// Usuários e dados FICTÍCIOS; senha gerada no teste.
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
import { fictitiousCpf, payrollApiFields } from '../helpers/collaborator-fixtures.js';
import { formatCpf } from '../../src/server/core/shared/values.js';

let database;
const password = `Senha-${randomBytes(12).toString('base64url')}`;

before(async () => {
  database = await createTestDatabase();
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

async function withApp(environment, run) {
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment,
      trustProxy: 'loopback',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
    },
  });
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ login: 'dp.ficticio', password }),
  });
  const cookie = login.headers.getSetCookie()[0].split(';')[0];
  const send = (method, path, body) =>
    fetch(`${base}${path}`, { method, headers: { 'content-type': 'application/json', origin: base, cookie }, body: JSON.stringify(body) });
  try {
    await run({ base, cookie, send });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const count = async (table, where = '') =>
  Number((await database.prisma.$queryRawUnsafe(`SELECT COUNT(*) AS n FROM \`${table}\` ${where}`))[0].n);

test('F39-TC-060 teste: cadastrar, editar e desligar gravam o cadastro e a trilha; /me diz que a D10 NÃO está cumprida', async () => {
  await withApp('test', async ({ base, cookie, send }) => {
    const me = await (await fetch(`${base}/api/usuarios/me`, { headers: { cookie } })).json();
    assert.deepEqual(me.d10, { cumprida: false, modo: 'aplica-direto-desenvolvimento' });

    const auditBefore = await count('audit_entries');
    const created = await send('POST', '/api/colaboradores', {
      ...payrollApiFields(501),
      matricula: 'I-0001',
      admissao: '2025-01-15',
      funcao: 'Conferente',
      vinculo: 'CLT',
      unidade: null,
      situacao: 'ativo',
    });
    assert.equal(created.status, 201);
    const { id } = await created.json();
    assert.equal((await send('PUT', `/api/colaboradores/${id}`, { funcao: 'Operador', versao: 1 })).status, 200);
    assert.equal((await send('POST', `/api/colaboradores/${id}/desligar`, { versao: 2 })).status, 200);

    assert.equal(await count('collaborators', `WHERE id = '${id}' AND status = 'terminated' AND version = 3`), 1);
    assert.equal((await count('audit_entries')) - auditBefore, 3); // create, update, terminate — na mesma transação de cada gravação
  });
});

test('F39-TC-061 produção: escrita indisponível (P-24/P-34) e nada é gravado; /me informa que o servidor recusa', async () => {
  await withApp('production', async ({ base, cookie, send }) => {
    const me = await (await fetch(`${base}/api/usuarios/me`, { headers: { cookie } })).json();
    assert.deepEqual(me.d10, { cumprida: false, modo: 'recusa' });
    const before = await count('collaborators');
    const response = await send('POST', '/api/colaboradores', { matricula: 'I-0002', admissao: '2025-01-15', funcao: 'X', vinculo: 'CLT' });
    assert.equal(response.status, 503);
    assert.equal(await count('collaborators'), before);
  });
});

test('F39-TC-062 chave CPF + empresa única (D55) SEM diferenciar maiúsculas na empresa nem a pontuação do CPF', async () => {
  await withApp('test', async ({ send }) => {
    const base = { admissao: '2025-01-15', funcao: 'Conferente', vinculo: 'CLT', situacao: 'ativo' };
    const first = { ...base, ...payrollApiFields(511, { cpf: formatCpf(fictitiousCpf(511)) }), matricula: 'QA-CASE-01' };
    assert.equal((await send('POST', '/api/colaboradores', first)).status, 201);
    const duplicate = await send('POST', '/api/colaboradores', {
      ...first,
      cpf: fictitiousCpf(511),
      empresa: '  fic-01 ',
      matricula: 'QA-CASE-09',
    });
    assert.equal(duplicate.status, 409);
    assert.equal((await duplicate.json()).campo, 'cpf');
    // O mesmo CPF em outra empresa é outro vínculo.
    assert.equal((await send('POST', '/api/colaboradores', { ...first, empresa: 'FIC-02', matricula: 'QA-CASE-03' })).status, 201);

    const other = await send('POST', '/api/colaboradores', { ...base, ...payrollApiFields(512), matricula: 'QA-CASE-02' });
    const { id } = await other.json();
    const edit = await send('PUT', `/api/colaboradores/${id}`, { cpf: fictitiousCpf(511), empresa: 'Fic-01', versao: 1 });
    assert.equal(edit.status, 409);
    assert.equal((await edit.json()).campo, 'cpf');

    // A empresa aparece como foi digitada; mudar só as maiúsculas da PRÓPRIA empresa é permitido.
    const own = await send('PUT', `/api/colaboradores/${id}`, { empresa: 'fic-01', versao: 1 });
    assert.equal(own.status, 200);
    assert.equal((await own.json()).empresa, 'fic-01');
  });
});
