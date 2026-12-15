// Respostas do Tadeu de 10/12 sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca Development),
// só com dados FICTÍCIOS:
// - ponto e atestado: o gestor vê o próprio departamento (centros de custo de que é gestor); RH, DP e Diretoria (Tadeu e AAV)
//   veem todos; o gestor de OUTRO departamento não vê;
// - CID e anexo do atestado: só RH e DP ("Ver CID e anexo do atestado", exceção provisória [A CONFIRMAR COM O TADEU]);
// - "Presentes agora": o grupo Segurança só vê e exporta essa lista, com registro na auditoria; não vê salário nem atestado;
// - aprovação conforme o grupo; quem pede não aprova (D51).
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
import { hashPassword } from '../../src/server/core/auth/password.js';
import { seedFictitiousUsers } from '../../scripts/lib/fictitious-users.js';
import { seedFictitiousCollaborators } from '../../scripts/lib/fictitious-collaborators.js';

let database;
let server;
let base;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const PDF = Buffer.from('%PDF-1.4 ATESTADO-FICTICIO-IT');

before(async () => {
  database = await createTestDatabase();
  const context = createPrismaContext(database.prisma);
  const access = createPrismaAccessStore(context);
  const credentials = createPrismaCredentialStore(context);
  await seedFictitiousUsers({ access, credentials, password, newId: randomUUID });
  // um segundo gestor (fictício), de outro departamento
  const gestorProfile = (await access.listProfiles()).find((profile) => profile.code === 'GESTOR').id;
  const otherManager = randomUUID();
  await access.saveUser({ id: otherManager, active: true, profileIds: [gestorProfile] });
  await credentials.setCredentials(otherManager, 'gestor2.ficticio', await hashPassword(password));
  const [dp] = await database.prisma.$queryRawUnsafe("SELECT `id` FROM `users` WHERE `login` = 'dp.ficticio'");
  const [rh] = await database.prisma.$queryRawUnsafe("SELECT `id` FROM `users` WHERE `login` = 'rh.ficticio'");
  await seedFictitiousCollaborators({ prisma: database.prisma, environment: 'test', rhUserId: rh.id, dpUserId: dp.id, count: 12 });
  // só o que as sementes ainda não dão: cadastrar o tipo de ausência e pedir a ausência (ON2-11 em aberto)
  const profiles = Object.fromEntries((await database.prisma.profile.findMany()).map((profile) => [profile.code, profile.id]));
  for (const [code, module, action] of [
    ['RH', 'absence-types', 'view'],
    ['RH', 'absence-types', 'edit'],
    ['RH', 'absences', 'create'],
  ]) {
    await database.prisma.grant.createMany({ data: [{ profileId: profiles[code], module, action }], skipDuplicates: true });
  }

  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
      environment: 'test',
      trustProxy: 'loopback',
      auth: { jwtSecret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10, publicOrigin: null },
      p2p: { source: 'simulador', baseUrl: null, token: null, unitId: null, intervalMinutes: 10, initialDays: 7 },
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
    assert.equal(response.status, 204, user);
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
const decide = async (user, id) => {
  const { versao } = await (await get(user, `/api/aprovacoes/${id}`)).json();
  return send(user, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao: 'aprovar', versao });
};
const approve = async (user, id) => {
  const response = await decide(user, id);
  assert.equal(response.status, 200, await response.clone().text());
};
const accepted = async (response) => {
  assert.equal(response.status, 202, await response.clone().text());
  return (await response.json()).aprovacao;
};

let centers;
let person;
let attachment;

async function setManager(login, costCenter) {
  const candidates = await (await get('admin.ficticio', '/api/gestores-centro-custo/candidatos')).json();
  const user = candidates.itens.find((item) => item.login === login).usuario;
  await approve(
    'rh.ficticio',
    await accepted(
      await send('admin.ficticio', 'PUT', '/api/gestores-centro-custo', { centroCusto: costCenter, usuario: user, versao: 0 }),
    ),
  );
}

test('TD-TC-060 MySQL: ausência com atestado — quem pede não aprova; o gestor vê só o próprio departamento; o CID e o anexo só RH e DP', async () => {
  centers = (
    await database.prisma.$queryRawUnsafe(
      "SELECT `cost_center` AS code FROM `collaborators` WHERE `status` <> 'terminated' GROUP BY `cost_center` ORDER BY COUNT(*) DESC, `cost_center` LIMIT 2",
    )
  ).map((row) => row.code);
  assert.equal(centers.length, 2);
  await setManager('gestor.ficticio', centers[0]);
  await setManager('gestor2.ficticio', centers[1]);

  // ponto: cada gestor alcança só o próprio departamento; RH, DP e Gestão de pessoas (Tadeu e AAV, Bruno 14/12), todos; a
  // Diretoria voltou ao que era (sem ponto)
  const reach = async (user) => (await (await get(user, '/api/ponto/colaboradores')).json()).colaboradores;
  const mine = await reach('gestor.ficticio');
  const theirs = await reach('gestor2.ficticio');
  assert.ok(mine.length > 0 && mine.every((item) => item.centroCusto === centers[0]));
  assert.ok(theirs.length > 0 && theirs.every((item) => item.centroCusto === centers[1]));
  const everyone = await reach('gestaopessoas.ficticio');
  assert.equal((await get('diretoria.ficticio', '/api/ponto/colaboradores')).status, 403);
  for (const user of ['rh.ficticio', 'dp.ficticio']) assert.equal((await reach(user)).length, everyone.length, user);
  assert.ok(everyone.length >= mine.length + theirs.length);
  person = mine[0].id;
  assert.equal((await get('gestor2.ficticio', `/api/ponto/colaboradores/${person}`)).status, 404); // outro departamento

  // tipo com anexo (o RH cadastra, outro RH aprova)
  await approve(
    'rh2.ficticio',
    await accepted(
      await send('rh.ficticio', 'POST', '/api/cadastros-rh/tipos-ausencia', {
        nome: 'Atestado fictício',
        descricao: '',
        exigeAnexo: 'sim',
        usaSaldoFerias: 'nao',
        contagem: 'corridos',
        primeiraAprovacao: 'rh',
      }),
    ),
  );
  const [type] = await database.prisma.$queryRawUnsafe(
    "SELECT `id` FROM `hr_records` WHERE `register` = 'absence-types' AND `name` = 'Atestado fictício'",
  );

  const upload = await fetch(`${base}/api/ausencias/anexos`, {
    method: 'POST',
    headers: { cookie: await login('rh.ficticio'), 'content-type': 'application/pdf', origin: base },
    body: PDF,
  });
  assert.equal(upload.status, 201);
  attachment = (await upload.json()).id;
  const requestId = await accepted(
    await send('rh.ficticio', 'POST', '/api/ausencias', {
      colaborador: person,
      tipo: type.id,
      inicio: '2027-04-05',
      fim: '2027-04-06',
      anexo: attachment,
    }),
  );

  // D51: quem pediu não aprova (nem pela API); outro RH aprova a etapa do RH e o DP, a dele
  assert.notEqual((await decide('rh.ficticio', requestId)).status, 200);
  const [pending] = await database.prisma.$queryRawUnsafe('SELECT `status` FROM `approval_requests` WHERE `id` = ?', requestId);
  assert.equal(pending.status, 'pending');
  await approve('rh2.ficticio', requestId);
  await approve('dp.ficticio', requestId);

  // a ausência: o gestor do departamento vê; o de outro departamento, não; RH, DP e Gestão de pessoas veem; a Diretoria, não
  const absences = async (user) => (await (await get(user, '/api/ausencias')).json()).total;
  assert.equal(await absences('gestor.ficticio'), 1);
  assert.equal(await absences('gestor2.ficticio'), 0);
  for (const user of ['rh.ficticio', 'dp.ficticio', 'gestaopessoas.ficticio']) assert.equal(await absences(user), 1, user);
  assert.equal((await get('diretoria.ficticio', '/api/ausencias')).status, 403);
  const calendar = await (await get('gestor2.ficticio', '/api/ausencias/calendario?mes=2027-04')).json();
  assert.deepEqual(calendar.pessoas, []);

  // o anexo (onde está o CID): só RH e DP (e o titular, AUS-TC-026); o gestor (mesmo o do departamento), a Gestão de pessoas e a
  // Diretoria, não — 404, sem revelar. Cada abertura fica na trilha de acesso a dado restrito (Bruno, 14/12)
  for (const user of ['rh.ficticio', 'rh2.ficticio', 'dp.ficticio']) {
    const file = await get(user, `/api/ausencias/anexos/${attachment}`);
    assert.equal(file.status, 200, user);
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), PDF);
  }
  for (const user of [
    'gestor.ficticio',
    'gestor2.ficticio',
    'gestaopessoas.ficticio',
    'diretoria.ficticio',
    'seguranca.ficticio',
    'admin.ficticio',
  ]) {
    assert.equal((await get(user, `/api/ausencias/anexos/${attachment}`)).status, 404, user);
  }

  const opened = await database.prisma.$queryRawUnsafe(
    "SELECT u.`login` AS login, a.`after` AS depois FROM `audit_entries` a JOIN `users` u ON u.`id` = a.`actor_user_id` WHERE a.`operation` = 'view' AND a.`entity_type` = 'restricted-access' ORDER BY a.`occurred_at`, a.`id`",
  );
  const medical = opened
    .map((row) => ({ login: row.login, after: typeof row.depois === 'string' ? JSON.parse(row.depois) : row.depois }))
    .filter((row) => row.after.data === 'medical');
  assert.deepEqual(medical.map((row) => row.login).sort(), ['dp.ficticio', 'rh.ficticio', 'rh2.ficticio']);
  assert.ok(medical.every((row) => row.after.where === 'Ausências — anexo'));

  // não há campo de CID em nenhuma resposta da ausência (o CID só existe dentro do anexo)
  const seen = JSON.stringify(await (await get('gestor.ficticio', '/api/ausencias')).json());
  assert.doesNotMatch(seen, /"cid"|ATESTADO-FICTICIO/i);
});

test('TD-TC-061 MySQL: o grupo Segurança vê e exporta "Presentes agora" (com auditoria); não vê salário, ponto nem atestado', async () => {
  const me = await (await get('seguranca.ficticio', '/api/usuarios/me')).json();
  assert.deepEqual(me.permissions, ['presence-now:view', 'presence-now:export']);

  const now = await get('seguranca.ficticio', '/api/presenca/agora');
  assert.equal(now.status, 200);
  assert.equal((await now.json()).podeExportar, true);
  const csv = await get('seguranca.ficticio', '/api/presenca/agora.csv');
  assert.equal(csv.status, 200);
  assert.match(await csv.text(), /Pessoa/);
  const trail = await database.prisma.$queryRawUnsafe(
    "SELECT a.`occurred_at` AS em, a.`after` AS depois FROM `audit_entries` a JOIN `users` u ON u.`id` = a.`actor_user_id` WHERE a.`operation` = 'export' AND a.`entity_type` = 'presence-export' AND u.`login` = 'seguranca.ficticio'",
  );
  assert.equal(trail.length, 1);
  assert.ok(trail[0].em instanceof Date);
  const after = typeof trail[0].depois === 'string' ? JSON.parse(trail[0].depois) : trail[0].depois;
  assert.deepEqual(Object.keys(after).sort(), ['linhas', 'lista']);

  // salário, cadastro, ponto, ausências e atestado: nada
  for (const path of [
    '/api/colaboradores',
    `/api/colaboradores/${person}`,
    '/api/ponto/colaboradores',
    '/api/ausencias',
    '/api/presenca/ponto',
  ]) {
    assert.equal((await get('seguranca.ficticio', path)).status, 403, path);
  }

  assert.equal((await get('seguranca.ficticio', `/api/ausencias/anexos/${attachment}`)).status, 404);

  // exportam também RH, DP e Gestão de pessoas (Tadeu e AAV); o gestor e a Diretoria não (Bruno, 14/12)
  for (const user of ['rh.ficticio', 'dp.ficticio', 'gestaopessoas.ficticio']) {
    assert.equal((await get(user, '/api/presenca/agora.csv')).status, 200, user);
  }

  for (const user of ['gestor.ficticio', 'diretoria.ficticio']) {
    assert.equal((await get(user, '/api/presenca/agora.csv')).status, 403, user);
  }

  // Gestão de pessoas: só ponto, ausências e "Presentes agora" — sem salário, cadastro nem atestado
  const gp = await (await get('gestaopessoas.ficticio', '/api/usuarios/me')).json();
  assert.deepEqual(gp.permissions.sort(), ['absences:view', 'presence-now:export', 'presence-now:view', 'time-records:view']);
});
