// b3 + b4 — Carga inicial sobre a composição REAL (composition.js), Prisma e MySQL 8.4 (banco descartável pf_test_*;
// nunca Development): planilha FICTÍCIA do npm run import:exemplos; o RH envia, o DP confere a amostra e aprova (1.1-A1, Q-T1); tudo numa
// transação (falha no meio → nada gravado, a carga segue em conferência); trilha com "Carga inicial", arquivo e aprovador.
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
import { importSamples } from '../../scripts/lib/import-samples.js';
import { buildXlsx } from '../helpers/xlsx-fixtures.js';
import { seedFictitiousRegimeTags } from '../../scripts/lib/fictitious-hr-registers.js';
import { fictitiousCpf } from '../helpers/collaborator-fixtures.js';

let database;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const VALID = importSamples().find((sample) => sample.name === '11-excel-valido-50-linhas.xlsx');

before(async () => {
  database = await createTestDatabase();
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

async function withApp(run) {
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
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
  const upload = async (login, bytes, fileName) =>
    fetch(`${base}/api/importacoes/colaboradores/previa`, {
      method: 'POST',
      headers: {
        'content-type': 'application/octet-stream',
        'x-nome-arquivo': encodeURIComponent(fileName),
        origin: base,
        cookie: await cookieOf(login),
      },
      body: bytes,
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
const count = async (sql, ...params) => Number((await query(sql, ...params))[0].n);

/** Envia a carga do RH e confere toda a amostra como DP (1.1-A1, Q-T1); devolve o pedido e a execução. */
async function submitAndReview({ call, upload }, fileName) {
  const preview = await (await upload('rh.ficticio', VALID.bytes, fileName)).json();
  const sent = await call('rh.ficticio', 'POST', `/api/importacoes/${preview.id}/enviar`);
  assert.equal(sent.status, 202);
  const { aprovacao } = await sent.json();
  const review = await (await call('dp.ficticio', 'GET', `/api/importacoes/${preview.id}/conferencia`)).json();
  for (const { linha } of review.linhas) {
    assert.equal((await call('dp.ficticio', 'PUT', `/api/importacoes/${preview.id}/conferencia/${linha}`, { correta: true })).status, 200);
  }

  return { executionId: preview.id, requestId: aprovacao };
}

test('B4-TC-050 MySQL: falha no meio da carga aprovada → nada gravado (nem trilha), a carga segue em conferência e o pedido pendente', async () => {
  await withApp(async (app) => {
    const { executionId, requestId } = await submitAndReview(app, 'falha.xlsx');
    // Falha forçada pelo banco na 25ª linha (gatilho só neste banco de teste).
    const sql = await database.sql(); // CREATE TRIGGER só pelo protocolo de texto
    await sql.query(
      "CREATE TRIGGER `pf_test_fail_load` BEFORE INSERT ON `collaborators` FOR EACH ROW BEGIN IF NEW.`registration` = 'FIC-X-0025' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'falha de teste'; END IF; END",
    );
    try {
      const response = await app.decide('dp.ficticio', requestId);
      assert.equal(response.status, 500);
    } finally {
      await sql.query('DROP TRIGGER `pf_test_fail_load`');
      await sql.end();
    }

    assert.equal(await count("SELECT COUNT(*) AS n FROM `collaborators` WHERE `registration` LIKE 'FIC-X-%'"), 0);
    assert.equal(await count("SELECT COUNT(*) AS n FROM `audit_entries` WHERE `entity_type` = 'collaborator'"), 0);
    assert.equal((await query('SELECT `status` FROM `import_executions` WHERE `id` = ?', executionId))[0].status, 'in-review');
    assert.equal((await query('SELECT `status` FROM `approval_requests` WHERE `id` = ?', requestId))[0].status, 'pending');

    // Sem a falha, a mesma carga aprovada grava tudo.
    assert.equal((await app.decide('dp.ficticio', requestId)).status, 200);
    assert.equal(await count("SELECT COUNT(*) AS n FROM `collaborators` WHERE `registration` LIKE 'FIC-X-%'"), 50);
  });
});

test('B4-TC-051 MySQL: trilha de cada colaborador com "Carga inicial", arquivo, quem gerou e quem aprovou; registro da carga (C8)', async () => {
  await withApp(async (app) => {
    const entries = await query("SELECT `context`, `after` FROM `audit_entries` WHERE `entity_type` = 'collaborator'");
    assert.equal(entries.length, 50);
    for (const { context } of entries) {
      assert.deepEqual(
        [context.origin, context.fileName, context.actorLogin, context.approvedBy],
        ['initial-load', 'falha.xlsx', 'rh.ficticio', 'dp.ficticio'],
      );
    }

    const [batch] = await query("SELECT `after` FROM `audit_entries` WHERE `entity_type` = 'import-execution'");
    assert.deepEqual([batch.after.created, batch.after.checkedBy, batch.after.fileName], [50, ['dp.ficticio'], 'falha.xlsx']);
    assert.ok(!JSON.stringify(batch.after).includes('Pessoa Fictícia')); // o registro do lote não leva os dados das linhas
    const [execution] = await query("SELECT `status`, `review` FROM `import_executions` WHERE `status` = 'committed'");
    assert.ok(Object.values(execution.review.checks).every((check) => check.byLogin === 'dp.ficticio' && check.correct === true));

    // Reenviar o mesmo arquivo: tudo "já cadastrado, igual"; nada a enviar.
    const again = await (await app.upload('rh.ficticio', VALID.bytes, 'de-novo.xlsx')).json();
    assert.deepEqual([again.totais.jaCadastradas, again.gravacao.disponivel], [50, false]);
    assert.equal(await count("SELECT COUNT(*) AS n FROM `collaborators` WHERE `registration` LIKE 'FIC-X-%'"), 50);
  });
});

test('B4-TC-052 MySQL: dois envios simultâneos da mesma prévia → um só pedido (o outro espera: 409 ou já enviada)', async () => {
  await withApp(async ({ call, upload }) => {
    // Planilha nova (as 50 do arquivo 11 já foram gravadas acima): o mesmo leiaute, outras chaves fictícias.
    const header = ['cpf', 'empresa', 'matrícula', 'nome', 'admissão', 'função', 'vínculo', 'centro de custo', 'departamento', 'turno'];
    const rows = [1, 2, 3].map((n) => [
      fictitiousCpf(72_000 + n),
      'FIC-01',
      `FIC-X-C${n}`,
      `Pessoa ${n}`,
      '01/04/2024',
      'Conferente',
      'CLT',
      'C',
      'D',
      'T',
    ]);
    const preview = await (await upload('rh.ficticio', buildXlsx([header, ...rows]), 'simultaneo.xlsx')).json();
    const results = await Promise.all([
      call('rh.ficticio', 'POST', `/api/importacoes/${preview.id}/enviar`),
      call('rh.ficticio', 'POST', `/api/importacoes/${preview.id}/enviar`),
    ]);
    const statuses = results.map((response) => response.status).sort();
    assert.equal(statuses[0], 202);
    assert.ok([400, 409].includes(statuses[1]), String(statuses[1]));
    assert.equal(await count("SELECT COUNT(*) AS n FROM `approval_requests` WHERE `module` = 'imports' AND `status` = 'pending'"), 1);
    assert.equal((await query('SELECT `status` FROM `import_executions` WHERE `id` = ?', preview.id))[0].status, 'in-review');
  });
});
