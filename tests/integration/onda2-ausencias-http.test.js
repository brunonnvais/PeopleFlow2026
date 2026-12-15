// Onda 2 / B3-B4 — Férias e ausências sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca
// Development): o RH cadastra os tipos (outro RH aprova); o gestor pede pela equipe e o pedido passa pela Central (RH → DP);
// a planilha de saldos vai ao DP; férias só com saldo; anexo (PDF fictício) baixado só por quem pode. Dados FICTÍCIOS.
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
import { seedFictitiousCollaborators } from '../../scripts/lib/fictitious-collaborators.js';

let database;
let server;
let base;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const PDF = Buffer.from('%PDF-1.4 MARCA-ANEXO-IT');

before(async () => {
  database = await createTestDatabase();
  const context = createPrismaContext(database.prisma);
  await seedFictitiousUsers({
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    password,
    newId: randomUUID,
  });
  const [dp] = await database.prisma.$queryRawUnsafe("SELECT `id` FROM `users` WHERE `login` = 'dp.ficticio'");
  const [rh] = await database.prisma.$queryRawUnsafe("SELECT `id` FROM `users` WHERE `login` = 'rh.ficticio'");
  await seedFictitiousCollaborators({ prisma: database.prisma, environment: 'test', rhUserId: rh.id, dpUserId: dp.id, count: 6 });
  const profiles = Object.fromEntries((await database.prisma.profile.findMany()).map((profile) => [profile.code, profile.id]));
  const grants = [
    ['RH', 'absence-types', ['view', 'edit']],
    ['RH', 'absences', ['view', 'create']],
    ['RH', 'vacation-balances', ['view', 'create']],
    ['DP', 'absences', ['view']],
    ['DP', 'vacation-balances', ['view']],
    ['GESTOR', 'absences-team', ['view', 'create']],
  ];
  for (const [code, module, actions] of grants) {
    // skipDuplicates: parte destas permissões já vem das sementes (Tadeu, 10/12)
    for (const action of actions)
      await database.prisma.grant.createMany({ data: [{ profileId: profiles[code], module, action }], skipDuplicates: true });
  }

  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
    },
  });
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
  await database?.drop();
});

const cookies = new Map();
async function login(user) {
  if (!cookies.has(user)) {
    const response = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login: user, password }),
    });
    cookies.set(user, response.headers.getSetCookie()[0].split(';')[0]);
  }

  return cookies.get(user);
}

const get = async (user, path) => fetch(`${base}${path}`, { headers: { cookie: await login(user) } });
const send = async (user, method, path, body) =>
  fetch(`${base}${path}`, {
    method,
    headers: { cookie: await login(user), 'content-type': 'application/json', origin: base },
    body: JSON.stringify(body),
  });
const raw = async (user, path, type, bytes, extra = {}) =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: { cookie: await login(user), 'content-type': type, origin: base, ...extra },
    body: bytes,
  });
const approve = async (user, id) => {
  const { versao } = await (await get(user, `/api/aprovacoes/${id}`)).json();
  const response = await send(user, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao: 'aprovar', versao });
  assert.equal(response.status, 200, await response.clone().text());
};
const accepted = async (response) => {
  assert.equal(response.status, 202, await response.clone().text());
  return (await response.json()).aprovacao;
};

async function createType(nome, fields) {
  await approve(
    'rh2.ficticio',
    await accepted(await send('rh.ficticio', 'POST', '/api/cadastros-rh/tipos-ausencia', { nome, descricao: '', ...fields })),
  );
  const [row] = await database.prisma.$queryRawUnsafe(
    "SELECT `id` FROM `hr_records` WHERE `register` = 'absence-types' AND `name` = ?",
    nome,
  );
  return row.id;
}

test('AUS-TC-060 MySQL: tipos pelo cadastro do RH → pedido do gestor (RH → DP) com anexo → ausência aprovada; saldos pela planilha (DP) → férias só com saldo', async () => {
  // o gestor.ficticio passa a gerir o centro de custo com mais colaboradores (o ADMIN pede, o RH aprova)
  const [{ managed }] = await database.prisma.$queryRawUnsafe(
    "SELECT `cost_center` AS managed FROM `collaborators` WHERE `status` <> 'terminated' GROUP BY `cost_center` ORDER BY COUNT(*) DESC, `cost_center` LIMIT 1",
  );
  const candidates = await (await get('admin.ficticio', '/api/gestores-centro-custo/candidatos')).json();
  const gestor = candidates.itens.find((item) => item.login === 'gestor.ficticio').usuario;
  await approve(
    'rh.ficticio',
    await accepted(await send('admin.ficticio', 'PUT', '/api/gestores-centro-custo', { centroCusto: managed, usuario: gestor, versao: 0 })),
  );

  // tipos (sem valor padrão: faltando uma escolha, 400)
  const incomplete = await send('rh.ficticio', 'POST', '/api/cadastros-rh/tipos-ausencia', {
    nome: 'Incompleto',
    exigeAnexo: 'sim',
    usaSaldoFerias: 'nao',
    contagem: 'corridos',
  });
  assert.equal(incomplete.status, 400);
  const sickLeave = await createType('Afastamento fictício', {
    exigeAnexo: 'sim',
    usaSaldoFerias: 'nao',
    contagem: 'corridos',
    primeiraAprovacao: 'rh',
  });
  const vacation = await createType('Férias fictícias', {
    exigeAnexo: 'nao',
    usaSaldoFerias: 'sim',
    contagem: 'corridos',
    primeiraAprovacao: 'rh',
  });

  const options = await (await get('gestor.ficticio', '/api/ausencias/opcoes')).json();
  assert.ok(options.colaboradores.length > 0 && options.colaboradores.every((item) => item.centroCusto === managed));
  const person = options.colaboradores[0].id;

  // anexo: tipo errado 415; PDF fictício → 201; pedido → Central (RH → DP)
  assert.equal((await raw('gestor.ficticio', '/api/ausencias/anexos', 'text/plain', PDF)).status, 415);
  const upload = await raw('gestor.ficticio', '/api/ausencias/anexos', 'application/pdf', PDF);
  assert.equal(upload.status, 201);
  const attachment = (await upload.json()).id;
  const ask = { colaborador: person, tipo: sickLeave, inicio: '2027-03-15', fim: '2027-03-17', anexo: attachment };
  const preview = await (await send('gestor.ficticio', 'POST', '/api/ausencias/previa', ask)).json();
  assert.deepEqual([preview.ok, preview.dias], [true, 3]);
  const requestId = await accepted(await send('gestor.ficticio', 'POST', '/api/ausencias', ask));
  const detail = await (await get('rh.ficticio', `/api/aprovacoes/${requestId}`)).json();
  assert.deepEqual(detail.etapas.map((step) => step.tipo ?? step.kind ?? step.rotulo).length, 2);
  assert.ok(detail.mudancas.some((item) => item.campo === 'Anexo' && item.depois === 'PDF, 1 KB'));
  assert.equal((await get('admin.ficticio', `/api/ausencias/anexos/${attachment}`)).status, 404);
  const asApprover = await get('rh.ficticio', `/api/ausencias/anexos/${attachment}`);
  assert.equal(asApprover.status, 200);
  assert.equal(asApprover.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await asApprover.arrayBuffer()), PDF);
  await approve('rh.ficticio', requestId);
  await approve('dp.ficticio', requestId);
  const list = await (await get('gestor.ficticio', '/api/ausencias')).json();
  assert.deepEqual([list.total, list.itens[0].situacao, list.itens[0].dias, list.itens[0].id], [1, 'aprovada', 3, requestId]); // grid F38
  assert.equal(list.podeExportar, false);
  // calendário do mês (C3): a ausência aprovada aparece para o gestor; mês inválido = 400
  const month = await (await get('gestor.ficticio', '/api/ausencias/calendario?mes=2027-03')).json();
  assert.deepEqual(
    month.pessoas.map((item) => [item.id, item.itens[0].de, item.itens[0].ate, item.itens[0].tipo]),
    [[person, '2027-03-15', '2027-03-17', 'ausencia']],
  );
  assert.equal((await get('gestor.ficticio', '/api/ausencias/calendario?mes=2027-3')).status, 400);
  const [{ total }] = await database.prisma.$queryRawUnsafe('SELECT COUNT(*) AS total FROM `absences`');
  assert.equal(Number(total), 1);

  // férias: sem saldo → 400; a planilha do RH vai ao DP; depois, o pedido cabe no saldo
  const vacationAsk = { colaborador: person, tipo: vacation, inicio: '2027-05-03', fim: '2027-05-12' };
  const noBalance = await send('gestor.ficticio', 'POST', '/api/ausencias', vacationAsk);
  assert.deepEqual([noBalance.status, (await noBalance.json()).codigo], [400, 'no-vacation-balance']);
  const [row] = await database.prisma.$queryRawUnsafe(
    'SELECT `cpf`, `company_code` AS company FROM `collaborators` WHERE `id` = ?',
    person,
  );
  const sheet = Buffer.from(`CPF;Empresa;Saldo (dias);Data de referência\n${row.cpf};${row.company};30;01/01/2027\n`);
  const previewSheet = await (await raw('rh.ficticio', '/api/saldos-ferias/planilha', 'text/csv', sheet)).json();
  assert.deepEqual(previewSheet.totais, { linhas: 1, novas: 1, alteradas: 0, iguais: 0, erros: 0 });
  assert.ok(!JSON.stringify(previewSheet).includes(row.cpf), 'o CPF só sai mascarado');
  assert.equal((await raw('dp.ficticio', '/api/saldos-ferias/planilha', 'text/csv', sheet)).status, 403);
  await approve(
    'dp.ficticio',
    await accepted(await raw('rh.ficticio', '/api/saldos-ferias/planilha?enviar=1', 'text/csv', sheet, { 'x-nome-arquivo': 'saldos.csv' })),
  );
  await accepted(await send('gestor.ficticio', 'POST', '/api/ausencias', vacationAsk));
  const balances = await (await get('rh.ficticio', '/api/saldos-ferias')).json();
  assert.equal(balances.limite, null); // ON2-5: sem valor
  assert.equal(balances.itens.find((item) => item.saldoreferencia === 30).disponivel, 20);
  const loaded = await (await get('rh.ficticio', '/api/saldos-ferias?filtro.saldo=carregado')).json();
  assert.deepEqual([loaded.total, loaded.itens[0].saldo], [1, 'carregado']); // F38: filtro pela situação do saldo
  assert.equal((await get('rh.ficticio', '/api/saldos-ferias?filtro.cpf=1')).status, 400); // coluna desconhecida
});

test('AUS-TC-061 sem colunas proibidas nas tabelas de ausência (P4/LGPD: sem nome do arquivo, sem texto livre, sem CPF)', async () => {
  const rows = await database.prisma.$queryRawUnsafe(
    "SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('absences', 'absence_attachments', 'vacation_balances')",
  );
  assert.ok(rows.length > 0);
  for (const { c } of rows) assert.doesNotMatch(String(c), /name|nome|file_?name|reason|motivo|note|cpf|diagn/i);
});
