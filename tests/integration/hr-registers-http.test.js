// 1.1-B (36; 46; 43) — Cadastros do RH e o regime do colaborador sobre a composição REAL, Prisma e MySQL 8.4 (banco
// descartável pf_test_*; nunca Development): pedido do RH aprovado por outro RH grava na tabela genérica com a trilha;
// repetição barrada pelo índice; feriado com a abrangência da cópia dos centros de custo; regime pela etiqueta (a lista lê
// o nome pela visão, filtra e ordena no banco). Dados FICTÍCIOS.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { createTestDatabase } from '../helpers/test-database.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from '../../src/server/adapters/prisma/prisma-credential-store.js';
import { createPrismaHrRecordStore } from '../../src/server/adapters/prisma/prisma-hr-record-store.js';
import { composeApp } from '../../src/server/composition.js';
import { createLogger } from '../../src/server/logger.js';
import { seedFictitiousUsers } from '../../scripts/lib/fictitious-users.js';
import { seedFictitiousRegimeTags } from '../../scripts/lib/fictitious-hr-registers.js';
import { payrollFields } from '../helpers/collaborator-fixtures.js';

let database;
let server;
let base;
let app;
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
  await seedFictitiousRegimeTags({ prisma: database.prisma, environment: 'test' });
  app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      costCenterSource: 'simulador',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
    },
  });
  await app.locals.costCenterSync.runScheduled(); // a abrangência do feriado vem da cópia dos centros de custo
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
  await database?.drop();
});

const query = (sql, ...params) => database.prisma.$queryRawUnsafe(sql, ...params);
const call = (cookie, method, path, body) =>
  fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', origin: base, ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const login = async (user) => (await call(null, 'POST', '/api/login', { login: user, password })).headers.getSetCookie()[0].split(';')[0];
const approve = async (cookie, id) => {
  const { versao } = await (await call(cookie, 'GET', `/api/aprovacoes/${id}`)).json();
  return call(cookie, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao: 'aprovar', versao });
};

test('B-TC-050 MySQL: RH pede tipo e feriado, outro RH aprova; gravado na tabela genérica com a trilha; repetição recusada; histórico', async () => {
  const rh = await login('rh.ficticio');
  const rh2 = await login('rh2.ficticio');
  const sent = await call(rh, 'POST', '/api/cadastros-rh/holiday-types', { nome: 'Nacional (teste)' });
  assert.equal(sent.status, 202);
  const { aprovacao } = await sent.json();
  assert.equal(Number((await query("SELECT COUNT(*) AS n FROM `hr_records` WHERE `register` = 'holiday-types'"))[0].n), 0);
  assert.equal((await approve(rh, aprovacao)).status, 403); // quem pediu não aprova
  assert.equal((await approve(rh2, aprovacao)).status, 200);
  const [type] = await query("SELECT `id`, `name`, `unique_key` AS k, `active` FROM `hr_records` WHERE `register` = 'holiday-types'");
  assert.deepEqual([type.name, type.k, Number(type.active)], ['Nacional (teste)', 'NACIONAL (TESTE)', 1]);

  const options = await (await call(rh, 'GET', '/api/cadastros-rh/holidays/opcoes')).json();
  assert.deepEqual(options.tipos, [{ id: type.id, nome: 'Nacional (teste)' }]);
  assert.ok(options.abrangencias.empresa.some((option) => option.codigo === '01'));
  const holiday = await call(rh, 'POST', '/api/cadastros-rh/holidays', {
    nome: 'Feriado simulado (teste)',
    data: '2026-12-08',
    tipo: type.id,
    abrangencia: 'empresa',
    abrangenciaCodigo: '01',
  });
  assert.equal(holiday.status, 202);
  assert.equal((await approve(rh2, (await holiday.json()).aprovacao)).status, 200);
  const list = await (await call(await login('dp.ficticio'), 'GET', '/api/cadastros-rh/holidays')).json();
  assert.deepEqual(
    [list.total, list.itens[0].data, list.itens[0].diadasemana, list.itens[0].abrangencia, list.podeEditar, list.podeExportar],
    [1, '2026-12-08', 'terça-feira', 'Empresa 01 — Empresa Fictícia Alfa', false, true],
  );
  const again = await call(rh, 'POST', '/api/cadastros-rh/holiday-types', { nome: ' nacional (TESTE) ' });
  assert.equal(again.status, 400);
  assert.equal((await again.json()).codigo, 'duplicate-hr-record');
  assert.equal((await call(await login('admin.ficticio'), 'GET', '/api/cadastros-rh/holidays')).status, 403);

  // Histórico do item (F37): quem tem "Auditoria × ver" (DP); o RH não (P-40/P-111).
  const historyPath = `/api/cadastros-rh/holiday-types/${type.id}/historico`;
  const history = await (await call(await login('dp.ficticio'), 'GET', historyPath)).json();
  assert.deepEqual(
    [history.total, history.itens[0].operacao, history.itens[0].quem, history.itens[0].aprovadoPor],
    [1, 'Cadastro', 'rh.ficticio', 'rh2.ficticio'],
  );
  assert.equal((await call(rh, 'GET', historyPath)).status, 403);
});

test('B-TC-051 MySQL: regime do colaborador pela etiqueta — gravado como referência; a lista mostra, filtra e ordena pelo nome (visão)', async () => {
  const dp = await login('dp.ficticio');
  const rh2 = await login('rh2.ficticio');
  const [pj] = await query("SELECT `id` FROM `hr_records` WHERE `register` = 'regime-tags' AND `name` = 'PJ'");
  const create = async (n, regime) => {
    const body = {
      ...payrollFields(n, { costCenter: 'FIC.01.001' }),
      matricula: `RG-${n}`,
      admissao: '2025-02-03',
      funcao: 'Conferente',
      vinculo: regime,
    };
    const { cpf, companyCode, name, costCenter, department, shift } = body;
    return call(dp, 'POST', '/api/colaboradores', {
      cpf,
      empresa: companyCode,
      nome: name,
      matricula: body.matricula,
      admissao: body.admissao,
      funcao: body.funcao,
      vinculo: regime,
      centroCusto: costCenter,
      departamento: department,
      turno: shift,
    });
  };
  for (const [n, regime] of [
    [901, 'pj'],
    [902, ''],
  ]) {
    const sent = await create(n, regime);
    assert.equal(sent.status, 202, `cadastro ${n}`);
    const { aprovacao } = await sent.json();
    for (const who of [await login('gestor.ficticio'), rh2]) await approve(who, aprovacao).catch(() => null);
  }

  const rows = await query(
    "SELECT `registration`, `regime_tag_id` AS tag FROM `collaborators` WHERE `registration` LIKE 'RG-%' ORDER BY `registration`",
  );
  assert.deepEqual(
    rows.map((row) => [row.registration, row.tag]),
    [
      ['RG-901', pj.id],
      ['RG-902', null],
    ],
  );
  const filtered = await (await call(dp, 'GET', '/api/colaboradores?filtro.vinculo=PJ&busca=RG-')).json();
  assert.deepEqual(
    filtered.itens.map((item) => [item.matricula, item.vinculo]),
    [['RG-901', 'PJ']],
  );
  const clt = await (await call(dp, 'GET', '/api/colaboradores?busca=RG-902')).json();
  assert.equal(clt.itens[0].vinculo, 'CLT');
  const regimes = await (await call(dp, 'GET', '/api/colaboradores/regimes')).json();
  assert.deepEqual(regimes.regimes, ['CLT', 'PJ', 'Terceiro']);
  const unknown = await create(903, 'Freelancer');
  assert.equal(unknown.status, 400);
  assert.equal((await unknown.json()).campo, 'vinculo');

  // Renomear a etiqueta muda o regime de todos (uma fonte só).
  await createPrismaHrRecordStore(createPrismaContext(database.prisma)).save(
    { id: pj.id, register: 'regime-tags', name: 'PJ (renomeada)', uniqueKey: 'PJ (RENOMEADA)', active: true, data: {}, version: 2 },
    1,
  );
  const renamed = await (await call(dp, 'GET', '/api/colaboradores?busca=RG-901')).json();
  assert.equal(renamed.itens[0].vinculo, 'PJ (renomeada)');
});
