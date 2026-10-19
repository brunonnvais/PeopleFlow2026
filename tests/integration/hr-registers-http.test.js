// 1.1-B (36; 46; 43) — Cadastros do RH e o regime do colaborador sobre a composição REAL, Prisma e MySQL 8.4 (banco
// descartável pf_test_*; nunca Development): pedido do RH aprovado por outro RH grava na tabela genérica com a trilha;
// repetição barrada pelo índice; feriado com a abrangência da cópia dos centros de custo; regime pela etiqueta (a lista lê
// o nome pela visão, filtra e ordena no banco). Dados FICTÍCIOS.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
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
  const sent = await call(rh, 'POST', '/api/cadastros-rh/tipos-feriado', { nome: 'Nacional (teste)' });
  assert.equal(sent.status, 202);
  const { aprovacao } = await sent.json();
  assert.equal(Number((await query("SELECT COUNT(*) AS n FROM `hr_records` WHERE `register` = 'holiday-types'"))[0].n), 0);
  assert.equal((await approve(rh, aprovacao)).status, 403); // quem pediu não aprova
  assert.equal((await approve(rh2, aprovacao)).status, 200);
  const [type] = await query("SELECT `id`, `name`, `unique_key` AS k, `active` FROM `hr_records` WHERE `register` = 'holiday-types'");
  assert.deepEqual([type.name, type.k, Number(type.active)], ['Nacional (teste)', 'NACIONAL (TESTE)', 1]);

  const options = await (await call(rh, 'GET', '/api/cadastros-rh/feriados/opcoes')).json();
  assert.deepEqual(options.tipos, [{ id: type.id, nome: 'Nacional (teste)' }]);
  assert.ok(options.abrangencias.empresa.some((option) => option.codigo === '01'));
  const holiday = await call(rh, 'POST', '/api/cadastros-rh/feriados', {
    nome: 'Feriado simulado (teste)',
    data: '2026-12-08',
    tipo: type.id,
    abrangencia: 'empresa',
    abrangenciaCodigo: '01',
  });
  assert.equal(holiday.status, 202);
  assert.equal((await approve(rh2, (await holiday.json()).aprovacao)).status, 200);
  const list = await (await call(await login('dp.ficticio'), 'GET', '/api/cadastros-rh/feriados')).json();
  assert.deepEqual(
    [list.total, list.itens[0].data, list.itens[0].diadasemana, list.itens[0].abrangencia, list.podeEditar, list.podeExportar],
    [1, '2026-12-08', 'terça-feira', 'Empresa 01 — Empresa Fictícia Alfa', false, true],
  );
  const again = await call(rh, 'POST', '/api/cadastros-rh/tipos-feriado', { nome: ' nacional (TESTE) ' });
  assert.equal(again.status, 400);
  assert.equal((await again.json()).codigo, 'duplicate-hr-record');
  assert.equal((await call(await login('admin.ficticio'), 'GET', '/api/cadastros-rh/feriados')).status, 403);

  // Histórico do item (F37): quem tem "Auditoria × ver" (DP) e, P-125 (17/10), quem mantém o cadastro (RH); o Gestor de área vê pela auditoria.
  const historyPath = `/api/cadastros-rh/tipos-feriado/${type.id}/historico`;
  const history = await (await call(await login('dp.ficticio'), 'GET', historyPath)).json();
  assert.deepEqual(
    [history.total, history.itens[0].operacao, history.itens[0].quem, history.itens[0].aprovadoPor],
    [1, 'Cadastro', 'rh.ficticio', 'rh2.ficticio'],
  );
  const asRh = await call(rh, 'GET', historyPath);
  assert.equal(asRh.status, 200);
  assert.equal((await asRh.json()).itens[0].operacao, 'Cadastro');
  const detail = await (await call(rh, 'GET', `/api/cadastros-rh/tipos-feriado/${type.id}`)).json();
  assert.equal(detail.podeVerHistorico, true);
  assert.equal((await call(rh, 'GET', '/api/cadastros-rh/holiday-types')).status, 404); // QA da B: endereços em português
});

test('B-TC-052 MySQL: etiqueta sem trilha (criada pela migração do vínculo) ganha a linha "Criado pela migração do vínculo" (QA da B)', async () => {
  const id = randomUUID();
  await query(
    "INSERT INTO `hr_records` (`id`, `register`, `name`, `unique_key`, `active`, `data`, `version`) VALUES (?, 'regime-tags', 'Avulso (teste)', 'AVULSO (TESTE)', false, JSON_OBJECT(), 1)",
    id,
  );
  const sql = readFileSync(new URL('../../prisma/migrations/20261018110000_regime_tags_history/migration.sql', import.meta.url), 'utf8');
  const statement = sql
    .split('\n')
    .filter((line) => !line.startsWith('--'))
    .join('\n')
    .trim()
    .replace(/;$/, '');
  await database.prisma.$executeRawUnsafe(statement);
  await database.prisma.$executeRawUnsafe(statement); // de novo: não duplica (só etiqueta sem nenhuma linha)
  const history = await (await call(await login('rh.ficticio'), 'GET', `/api/cadastros-rh/etiquetas-regime/${id}/historico`)).json();
  assert.deepEqual(
    [history.total, history.itens[0].operacao, history.itens[0].quem, history.itens[0].aplicadaPelaMigracao],
    [1, 'Criado pela migração do vínculo', 'migração do vínculo (1.1-B)', true],
  );
  assert.deepEqual(
    history.itens[0].mudancas.map((change) => [change.campo, change.depois]),
    [
      ['Nome', 'Avulso (teste)'],
      ['Situação', 'Inativo'], // inativa: não entra no regime oferecido (o teste seguinte confere a lista)
    ],
  );
});

test('B-TC-051 MySQL: regime do colaborador pela etiqueta — gravado como referência; a lista mostra, filtra e ordena pelo nome (visão)', async () => {
  // 1.1-A1 (T-11): o RH cadastra; o DP (e o gestor do centro de custo, se houver) aprova.
  const rh = await login('rh.ficticio');
  const dp = await login('dp.ficticio');
  const [pj] = await query("SELECT `id` FROM `hr_records` WHERE `register` = 'regime-tags' AND `name` = 'PJ'");
  const create = async (n, regime) => {
    const body = {
      ...payrollFields(n, { costCenter: '01.001.001.001' }),
      matricula: `RG-${n}`,
      admissao: '2025-02-03',
      funcao: 'Conferente',
      vinculo: regime,
    };
    const { cpf, companyCode, name, costCenter, department, shift } = body;
    return call(rh, 'POST', '/api/colaboradores', {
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
    for (const who of [await login('gestor.ficticio'), dp]) await approve(who, aprovacao).catch(() => null);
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
  const filtered = await (await call(dp, 'GET', '/api/colaboradores?filtro.regime=PJ&busca=RG-')).json();
  assert.deepEqual(
    filtered.itens.map((item) => [item.matricula, item.regime]),
    [['RG-901', 'PJ']],
  );
  // QA da B: o filtro Regime é uma lista com CLT e TODAS as etiquetas (a inativa do teste anterior também).
  const regimeColumn = filtered.colunas.find((column) => column.chave === 'regime');
  assert.deepEqual(
    [regimeColumn.tipo, regimeColumn.opcoes.map((option) => option.valor)],
    ['lista', ['CLT', 'Avulso (teste)', 'PJ', 'Terceiro']],
  );
  const clt = await (await call(dp, 'GET', '/api/colaboradores?busca=RG-902')).json();
  assert.equal(clt.itens[0].regime, 'CLT');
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
  assert.equal(renamed.itens[0].regime, 'PJ (renomeada)');
});
