// F39 sobre a composição REAL (composition.js), Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca Development).
// - ambiente de teste: RH cadastra pela API (1.1-A1, T-11; o DP aprova e desliga) → cadastro E trilha de auditoria gravados; /me informa a D10 como NÃO cumprida;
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
import { seedFictitiousRegimeTags } from '../../scripts/lib/fictitious-hr-registers.js';
import { seedFictitiousCostCenterCopy } from '../../scripts/lib/fictitious-collaborators.js';
import { approveSent, loginCookie } from '../helpers/approval-http.js';

/**
 * 1.1-ajustes-rh: na edição, função e turno só aceitam o que já está no cadastro. Põe direto no banco de TESTE um colaborador
 * FICTÍCIO desligado com o valor que o teste usa (sem pedido nem trilha, para não mexer nas contagens).
 */
async function insertReference(prisma, n, { jobFunction = 'Conferente', shift = '1º turno' } = {}) {
  await prisma.collaborator.create({
    data: {
      id: `ref-${n}`,
      functionalKey: `ref-${n}`,
      registration: `REF-${n}`,
      admissionDate: new Date('2020-01-01T00:00:00.000Z'),
      jobFunction,
      shift,
      status: 'terminated',
      version: 1,
    },
  });
}

let database;
const password = `Senha-${randomBytes(12).toString('base64url')}`;

before(async () => {
  database = await createTestDatabase();
  await seedFictitiousCostCenterCopy({ prisma: database.prisma, environment: 'test' }); // QA da C: o cadastro escolhe da cópia
  await seedFictitiousRegimeTags({ prisma: database.prisma, environment: 'test' }); // 1.1-B (46): PJ e Terceiro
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
    body: JSON.stringify({ login: 'rh.ficticio', password }), // 1.1-A1 (T-11): o RH cadastra e altera
  });
  const cookie = login.headers.getSetCookie()[0].split(';')[0];
  const send = (method, path, body) =>
    fetch(`${base}${path}`, { method, headers: { 'content-type': 'application/json', origin: base, cookie }, body: JSON.stringify(body) });
  // b1: toda gravação vira pedido. 1.1-A1 (T-11, Q-T1): o DP aprova o cadastro do RH (sem gestor de centro de custo, a gestão
  // também vai ao DP — P-134) e gera o desligamento, que o RH aprova. Cada sessão decide só as etapas que pode.
  const dp = await loginCookie(base, 'dp.ficticio', password);
  const sendAsDp = (method, path, body) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: base, cookie: dp },
      body: JSON.stringify(body),
    });
  const approve = (sent) => approveSent(base, sent, [dp, cookie]);
  try {
    await run({ base, cookie, send, sendAsDp, approve });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const count = async (table, where = '') =>
  Number((await database.prisma.$queryRawUnsafe(`SELECT COUNT(*) AS n FROM \`${table}\` ${where}`))[0].n);

test('F39-TC-060 MySQL: cadastrar, editar e desligar viram pedidos; aprovados (DP / RH), gravam o cadastro e a trilha com os dois', async () => {
  await withApp('test', async ({ base, cookie, send, sendAsDp, approve }) => {
    const me = await (await fetch(`${base}/api/usuarios/me`, { headers: { cookie } })).json();
    assert.deepEqual(me.d10, { cumprida: true, modo: 'fila-de-aprovacao' });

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
    const before = await count('collaborators');
    const id = (await approve(created)).registro;
    assert.equal(await count('collaborators'), before + 1);
    await insertReference(database.prisma, 9501, { jobFunction: 'Operador' });
    const update = await send('PUT', `/api/colaboradores/${id}`, { funcao: 'Operador', versao: 1 });
    assert.equal(await count('collaborators', `WHERE id = '${id}' AND version = 1`), 1); // ainda não mudou
    await approve(update);
    await approve(await sendAsDp('POST', `/api/colaboradores/${id}/desligar`, { versao: 2 })); // 1.1-A1 (Q-T1): o DP desliga

    assert.equal(await count('collaborators', `WHERE id = '${id}' AND status = 'terminated' AND version = 3`), 1);
    // create, update e terminate do colaborador, cada um na mesma transação da aprovação; e 2 itens por pedido (envio e decisão).
    assert.equal(await count('audit_entries', "WHERE entity_type = 'collaborator'"), 3);
    // b7: visualizações do CPF sem máscara (quem aprova abrindo o pedido) entram na trilha à parte (restricted-access, P-105).
    const views = await count('audit_entries', "WHERE entity_type = 'restricted-access'");
    // 1.1-C4.1: quem aprova abriu cada pedido antes de decidir — um "visto" na trilha por pedido.
    const seen = await count('audit_entries', "WHERE entity_type = 'approval-request' AND JSON_EXTRACT(context, '$.action') = 'seen'");
    assert.equal(seen, 3);
    assert.equal((await count('audit_entries')) - auditBefore - views - seen, 9);
    const [entry] = await database.prisma.$queryRawUnsafe(
      "SELECT CAST(context AS CHAR) AS c, actor_user_id AS a FROM audit_entries WHERE entity_type = 'collaborator' AND operation = 'terminate'",
    );
    const context = JSON.parse(entry.c);
    assert.deepEqual([context.actorLogin, context.approvedBy, context.gate], ['dp.ficticio', 'rh.ficticio', 'approval-queue']);
    assert.ok(context.approvalRef);
  });
});

test('F39-TC-061 produção: escrita indisponível (P-24/P-34) e nada é gravado; /me informa que o servidor recusa', async () => {
  await withApp('production', async ({ base, cookie, send }) => {
    const me = await (await fetch(`${base}/api/usuarios/me`, { headers: { cookie } })).json();
    assert.deepEqual(me.d10, { cumprida: true, modo: 'fila-de-aprovacao' });
    const before = await count('collaborators');
    const response = await send('POST', '/api/colaboradores', { matricula: 'I-0002', admissao: '2025-01-15', funcao: 'X', vinculo: 'CLT' });
    assert.equal(response.status, 503);
    assert.equal(await count('collaborators'), before);
  });
});

test('F39-TC-062 chave CPF + empresa única (D55) SEM diferenciar maiúsculas na empresa nem a pontuação do CPF', async () => {
  await withApp('test', async ({ send, approve }) => {
    const base = { admissao: '2025-01-15', funcao: 'Conferente', vinculo: 'CLT', situacao: 'ativo' };
    const first = { ...base, ...payrollApiFields(511, { cpf: formatCpf(fictitiousCpf(511)) }), matricula: 'QA-CASE-01' };
    await approve(await send('POST', '/api/colaboradores', first));
    const duplicate = await send('POST', '/api/colaboradores', {
      ...first,
      cpf: fictitiousCpf(511),
      empresa: '  fic-01 ',
      matricula: 'QA-CASE-09',
    });
    assert.equal(duplicate.status, 409);
    assert.equal((await duplicate.json()).campo, 'cpf');
    // O mesmo CPF em outra empresa é outro vínculo.
    await approve(await send('POST', '/api/colaboradores', { ...first, empresa: 'FIC-02', matricula: 'QA-CASE-03' }));

    const other = await send('POST', '/api/colaboradores', { ...base, ...payrollApiFields(512), matricula: 'QA-CASE-02' });
    const id = (await approve(other)).registro;
    const edit = await send('PUT', `/api/colaboradores/${id}`, { cpf: fictitiousCpf(511), empresa: 'Fic-01', versao: 1 });
    assert.equal(edit.status, 409);
    assert.equal((await edit.json()).campo, 'cpf');

    // A empresa aparece como foi digitada; mudar só as maiúsculas da PRÓPRIA empresa é permitido.
    await approve(await send('PUT', `/api/colaboradores/${id}`, { empresa: 'fic-01', versao: 1 }));
    const [{ company }] = await database.prisma.$queryRawUnsafe('SELECT company_code AS company FROM collaborators WHERE id = ?', id);
    assert.equal(company, 'fic-01');
  });
});

test('B1-TC-060 MySQL: dois envios simultâneos para o mesmo colaborador → um pedido (202) e um 409 "pendente" (índice único, P-92)', async () => {
  await withApp('test', async ({ send, approve }) => {
    const base = { admissao: '2025-01-15', funcao: 'Conferente', vinculo: 'CLT', situacao: 'ativo' };
    const id = (await approve(await send('POST', '/api/colaboradores', { ...base, ...payrollApiFields(521), matricula: 'RACE-01' })))
      .registro;
    await insertReference(database.prisma, 9521, { shift: '2º turno' });
    await insertReference(database.prisma, 9522, { shift: '3º turno' });
    const [a, b] = await Promise.all([
      send('PUT', `/api/colaboradores/${id}`, { turno: '2º turno', versao: 1 }),
      send('PUT', `/api/colaboradores/${id}`, { turno: '3º turno', versao: 1 }),
    ]);
    assert.deepEqual([a.status, b.status].sort(), [202, 409]);
    const loser = a.status === 409 ? a : b;
    assert.equal((await loser.json()).codigo, 'pendente');
    const [{ n }] = await database.prisma.$queryRawUnsafe(
      "SELECT COUNT(*) AS n FROM approval_requests WHERE status = 'pending' AND pending_lock = ?",
      `collaborator:${id}`,
    );
    assert.equal(Number(n), 1);
  });
});
