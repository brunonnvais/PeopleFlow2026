// 1.2.10 (Bruno, 07/12) — quadro "Gestores" sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca
// Development): a migração só acrescenta a tabela; o CHECK do banco garante ficha OU nome; definir pela fila (outra pessoa
// do RH aprova); trocar o nome pela ficha também vai à fila; a planilha (prévia e UM pedido) grava tudo ao aprovar.
// Centros de custo do simulador e colaborador FICTÍCIOS.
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

let database;
let server;
let base;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const PERSON = { id: randomUUID(), companyCode: 'FIC-01', registration: 'GP-0001', name: 'Pessoa Fictícia Gestora' };

before(async () => {
  database = await createTestDatabase();
  const context = createPrismaContext(database.prisma);
  await seedFictitiousUsers({
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    password,
    newId: randomUUID,
  });
  await database.prisma.collaborator.create({
    data: {
      ...PERSON,
      functionalKey: `00000000191|${PERSON.companyCode}`,
      cpf: '00000000191',
      admissionDate: new Date('2024-03-01'),
      jobFunction: 'Coordenador',
      costCenter: '01.01.01.01',
      status: 'active',
      version: 1,
    },
  });
  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      costCenterSource: 'simulador',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
    },
  });
  await app.locals.costCenterSync.runScheduled(); // a cópia dos centros de custo (simulador fictício)
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
  await database?.drop();
});

const query = (sql, ...params) => database.prisma.$queryRawUnsafe(sql, ...params);
const call = (cookie, method, path, body, headers = {}) =>
  fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', origin: base, ...(cookie ? { cookie } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
const login = async (user) => (await call(null, 'POST', '/api/login', { login: user, password })).headers.getSetCookie()[0].split(';')[0];
const approve = async (cookie, id) => {
  const { versao } = await (await call(cookie, 'GET', `/api/aprovacoes/${id}`)).json();
  return call(cookie, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao: 'aprovar', versao });
};
const rowOf = (board, code) => board.linhas.find((row) => row.centroCusto === code);

test('GP-TC-060 MySQL: o CHECK do banco recusa ficha e nome juntos (e nenhum dos dois); a ficha tem FK (RESTRICT)', async () => {
  await assert.rejects(
    query(
      'INSERT INTO `cost_center_manager_people` (`cost_center_key`,`cost_center`,`collaborator_id`,`provisional_name`,`version`) VALUES (?,?,?,?,1)',
      'x-1',
      'X-1',
      PERSON.id,
      'Nome Fictício',
    ),
  );
  await assert.rejects(
    query('INSERT INTO `cost_center_manager_people` (`cost_center_key`,`cost_center`,`version`) VALUES (?,?,1)', 'x-2', 'X-2'),
  );
  await assert.rejects(
    query(
      'INSERT INTO `cost_center_manager_people` (`cost_center_key`,`cost_center`,`collaborator_id`,`version`) VALUES (?,?,?,1)',
      'x-3',
      'X-3',
      randomUUID(),
    ),
  );
  assert.equal(Number((await query('SELECT COUNT(*) AS n FROM `cost_center_manager_people`'))[0].n), 0);
});

test('GP-TC-061 MySQL: nome provisório pela fila; quadro com a faixa; trocar pela ficha (Empresa + Matrícula) também pela fila', async () => {
  const admin = await login('admin.ficticio');
  const rh = await login('rh.ficticio');
  let board = await (await call(rh, 'GET', '/api/organograma/gestores')).json();
  const [active] = await query("SELECT COUNT(*) AS n FROM `cost_centers` WHERE `status` = 'ATIVO'");
  assert.equal(board.linhas.length, Number(active.n));
  assert.equal(board.faixa, null);
  assert.equal(board.totais.semGestor, Number(active.n));

  const sent = await call(admin, 'PUT', '/api/organograma/gestores/pessoa', {
    centroCusto: '01.01.01.01',
    nomeProvisorio: 'Gestor PJ Fictício',
    versao: 0,
  });
  assert.equal(sent.status, 202);
  assert.equal(Number((await query('SELECT COUNT(*) AS n FROM `cost_center_manager_people`'))[0].n), 0); // só depois de aprovar
  assert.equal((await approve(rh, (await sent.json()).aprovacao)).status, 200);
  board = await (await call(rh, 'GET', '/api/organograma/gestores')).json();
  assert.equal(board.faixa, 'Provisório — até a Meire mandar os dados');
  assert.deepEqual(rowOf(board, '01.01.01.01').gestor, { forma: 'provisorio', nome: 'Gestor PJ Fictício', colaborador: null });

  const swap = await call(admin, 'PUT', '/api/organograma/gestores/pessoa', {
    centroCusto: '01.01.01.01',
    empresa: PERSON.companyCode,
    matricula: PERSON.registration,
    versao: 1,
  });
  assert.equal(swap.status, 202);
  const swapId = (await swap.json()).aprovacao;
  const detail = await (await call(rh, 'GET', `/api/aprovacoes/${swapId}`)).json();
  assert.ok(!JSON.stringify(detail).includes('00000000191')); // o pedido não mostra CPF
  assert.equal((await approve(rh, swapId)).status, 200);
  board = await (await call(rh, 'GET', '/api/organograma/gestores')).json();
  assert.equal(board.faixa, null);
  assert.deepEqual(rowOf(board, '01.01.01.01').gestor, { forma: 'ficha', nome: PERSON.name, colaborador: PERSON.id });
  const rows = await query('SELECT `collaborator_id` AS c, `provisional_name` AS p, `version` AS v FROM `cost_center_manager_people`');
  assert.deepEqual(
    rows.map((row) => [row.c, row.p, Number(row.v)]),
    [[PERSON.id, null, 2]],
  );
  const trail = await query(
    "SELECT `operation` FROM `audit_entries` WHERE `entity_type` = 'cost-center-manager-person' AND `entity_id` = '01.01.01.01' ORDER BY `occurred_at`",
  );
  assert.deepEqual(
    trail.map((row) => row.operation),
    ['create', 'update'],
  );
});

test('GP-TC-062 MySQL: planilha CSV — prévia com totais; com erro nada é enviado; sem erro, UM pedido; aprovado, grava', async () => {
  const admin = await login('admin.ficticio');
  const rh = await login('rh.ficticio');
  const [second] = await query(
    "SELECT `code` FROM `cost_centers` WHERE `status` = 'ATIVO' AND `code` <> '01.01.01.01' ORDER BY `code` LIMIT 1",
  );
  const csv = (lines) => ['Centro de custo;Gestor;Empresa;Matrícula', ...lines].join('\n');
  const upload = (body, send = false) =>
    call(admin, 'POST', `/api/organograma/gestores/planilha${send ? '?enviar=1' : ''}`, body, {
      'content-type': 'text/csv',
      'x-nome-arquivo': encodeURIComponent('gestor-por-centro-de-custo.csv'),
    });

  const bad = await (await upload(csv(['NAO.EXISTE;Alguém Fictício;;']))).json();
  assert.equal(bad.totais.erros, 1);
  assert.equal((await upload(csv(['NAO.EXISTE;Alguém Fictício;;']), true)).status, 400);

  const good = csv([`${second.code} — descrição qualquer;Diretor Provisório Fictício;;`]);
  const preview = await (await upload(good)).json();
  assert.deepEqual([preview.totais.provisorio, preview.totais.ficha, preview.totais.erros], [1, 0, 0]);
  const sent = await upload(good, true);
  assert.equal(sent.status, 202);
  assert.equal((await approve(rh, (await sent.json()).aprovacao)).status, 200);
  const board = await (await call(rh, 'GET', '/api/organograma/gestores')).json();
  assert.deepEqual(rowOf(board, second.code).gestor, { forma: 'provisorio', nome: 'Diretor Provisório Fictício', colaborador: null });
  assert.equal(board.faixa, 'Provisório — até a Meire mandar os dados');
});
