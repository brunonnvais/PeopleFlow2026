// Os 7 usuários fictícios do seed de desenvolvimento (um por grupo oficial, b6) entram, recebem o grupo certo em
// /api/usuarios/me e saem —
// sobre a MESMA composição do servidor (composition.js), Prisma e MySQL 8.4 real. Banco descartável pf_test_*
// (nunca Development); senha gerada no teste (o PF_DEV_USERS_PASSWORD do .env não é usado).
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
import { FICTITIOUS_USERS, seedFictitiousUsers } from '../../scripts/lib/fictitious-users.js';

let database;
let server;
let base;
const password = `Senha-${randomBytes(12).toString('base64url')}`;

before(async () => {
  database = await createTestDatabase();
  const context = createPrismaContext(database.prisma);
  const deps = {
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    password,
    newId: randomUUID,
  };
  await seedFictitiousUsers(deps);
  await seedFictitiousUsers(deps); // idempotente: rodar de novo não duplica usuários nem perfis

  const app = composeApp({
    prisma: database.prisma,
    logger: createLogger({ sink: () => {} }),
    config: {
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

const sessionCookie = (response) =>
  response.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith('__Host-pf_session='))
    ?.split(';')[0];

test('DEV-USERS-TC-001 o seed é idempotente: 9 grupos com identidade técnica (+ Visualiza salário, Segurança e Gestão de pessoas, Tadeu 10/12) + o grupo de teste de salário (F8-g) e 10 usuários (três do RH, P-125/P-132; o da Segurança; o da Gestão de pessoas); o rh2 e o rh3 também no de salário; o gestor também no Visualiza salário', async () => {
  const [profiles] = await database.prisma.$queryRawUnsafe('SELECT COUNT(*) AS n FROM profiles');
  const [users] = await database.prisma.$queryRawUnsafe('SELECT COUNT(*) AS n FROM users');
  const [links] = await database.prisma.$queryRawUnsafe('SELECT COUNT(*) AS n FROM user_profiles');
  assert.deepEqual([Number(profiles.n), Number(users.n), Number(links.n)], [10, 10, 13]);
});

for (const { login, profile, extraGroups = [] } of FICTITIOUS_USERS) {
  test(`DEV-USERS-TC-002 ${login}: login, perfil ${profile} em /api/usuarios/me, logout e sessão encerrada`, async () => {
    const loginResponse = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login, password }),
    });
    assert.equal(loginResponse.status, 204, 'login');
    const cookie = sessionCookie(loginResponse);
    assert.ok(cookie, 'cookie de sessão');

    const me = await fetch(`${base}/api/usuarios/me`, { headers: { cookie } });
    assert.equal(me.status, 200);
    const body = await me.json();
    assert.equal(body.login, login);
    assert.deepEqual(
      body.profiles.map((item) => item.code),
      [profile, ...extraGroups],
    );
    assert.equal(JSON.stringify(body).includes(password), false, 'a senha nunca volta na resposta');
    // P-51 (provisória): ADMIN, RH e DP veem a lista; DIRETORIA (P-85) e GESTOR DE ÁREA (P-86) também. T-13: RH e DP exportam.
    const viewers = ['ADMIN', 'RH', 'DP', 'DIRETORIA', 'GESTOR_AREA'];
    assert.equal(body.permissions.includes('collaborators:view'), viewers.includes(profile), 'ver colaboradores');
    // 1.1-S1 (Q-T4): "Salário × ver" (total) para RH, DP, Diretoria e Administrador; T-16: o Gestor, só da equipe.
    const salaryViewers = ['ADMIN', 'RH', 'DP', 'DIRETORIA'];
    assert.equal(
      body.permissions.includes('salary:view'),
      salaryViewers.includes(profile) || extraGroups.includes('SALARIO_TESTE'),
      'ver salário',
    );
    // AG-6 (Tadeu, 16/11 e 10/12): ver salário não vem do grupo Gestor; vem do grupo "Visualiza salário" (o gestor fictício está nos dois)
    assert.equal(body.permissions.includes('salary-team:view'), extraGroups.includes('VISUALIZA_SALARIO'), 'ver salário da equipe (AG-6)');
    // Tadeu, 10/12 (ON3-4): o grupo Segurança só vê e exporta "Presentes agora"
    if (profile === 'SEGURANCA') assert.deepEqual(body.permissions, ['presence-now:view', 'presence-now:export']);
    // Bruno, 14/12: Tadeu e AAV num grupo próprio, só com ponto, ausências e "Presentes agora" de todos
    if (profile === 'GESTAO_PESSOAS') {
      assert.deepEqual([...body.permissions].sort(), ['absences:view', 'presence-now:export', 'presence-now:view', 'time-records:view']);
    }
    assert.equal(body.permissions.includes('collaborators:export'), ['DP', 'RH'].includes(profile), 'exportar colaboradores (T-13)');

    const logout = await fetch(`${base}/api/logout`, { method: 'POST', headers: { cookie, origin: base } });
    assert.equal(logout.status, 204, 'logout');
    // O logout invalida a sessão no servidor: o mesmo cookie, reapresentado, não vale mais.
    const afterLogout = await fetch(`${base}/api/usuarios/me`, { headers: { cookie } });
    assert.equal(afterLogout.status, 401);
  });
}

test('DEV-USERS-TC-003 banco anterior ao b6: o seed cria DIRETORIA e GESTOR DE ÁREA e inativa (sem apagar) o COLABORADOR e o usuário dele', async () => {
  const old = await createTestDatabase();
  try {
    const context = createPrismaContext(old.prisma);
    const access = createPrismaAccessStore(context);
    const credentials = createPrismaCredentialStore(context);
    // Estado da fase A: os 5 grupos de antes, com o COLABORADOR e o colaborador.ficticio.
    const ids = {};
    for (const [key, code, name] of [
      ['system:admin', 'ADMIN', 'Administrador'],
      ['system:rh', 'RH', 'Recursos Humanos'],
      ['system:dp', 'DP', 'Departamento Pessoal'],
      ['system:gestor', 'GESTOR', 'Gestor'],
      ['system:colaborador', 'COLABORADOR', 'Colaborador'],
    ]) {
      ids[code] = randomUUID();
      await access.insertProfile({ id: ids[code], systemKey: key, code, name, active: true, version: 1 });
    }

    const oldUser = randomUUID();
    await access.saveUser({ id: oldUser, active: true, profileIds: [ids.COLABORADOR] });
    await credentials.setCredentials(oldUser, 'colaborador.ficticio', 'hash-ficticio-irrelevante');

    await seedFictitiousUsers({ access, credentials, password, newId: randomUUID });

    const profiles = await access.listProfiles();
    const byCode = Object.fromEntries(profiles.map((profile) => [profile.code, profile]));
    assert.deepEqual(Object.keys(byCode).sort(), [
      'ADMIN',
      'COLABORADOR',
      'DIRETORIA',
      'DP',
      'GESTAO_PESSOAS', // Bruno, 14/12
      'GESTOR',
      'GESTOR_AREA',
      'RH',
      'SALARIO_TESTE',
      'SEGURANCA', // Tadeu, 10/12: o seed cria os grupos oficiais que faltam no banco
      'VISUALIZA_SALARIO',
    ]);
    assert.deepEqual([byCode.COLABORADOR.active, byCode.COLABORADOR.id], [false, ids.COLABORADOR]); // inativado, não apagado
    assert.equal((await access.getUser(oldUser)).active, false);
    assert.equal(byCode.DIRETORIA.active, true);
    assert.equal(byCode.GESTOR_AREA.name, 'Gestor de área');
  } finally {
    await old.drop();
  }
});
