// F35 fase A sobre a composição REAL (composition.js), Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca Development).
// Os 5 perfis do seed; efeito imediato; matriz e trilha na mesma transação; nunca sem administrador sob concorrência;
// D10 recusada fora de dev/teste. Usuários e dados FICTÍCIOS; senha gerada no teste.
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
  const sessions = new Map();
  const cookieOf = async (login) => {
    if (!sessions.has(login)) {
      const response = await fetch(`${base}/api/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: base },
        body: JSON.stringify({ login, password }),
      });
      assert.equal(response.status, 204, login);
      sessions.set(login, response.headers.getSetCookie()[0].split(';')[0]);
    }

    return sessions.get(login);
  };
  const get = async (path, login) => fetch(`${base}${path}`, { headers: { cookie: await cookieOf(login) } });
  const put = async (path, login, body) =>
    fetch(`${base}${path}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', origin: base, cookie: await cookieOf(login) },
      body: JSON.stringify(body),
    });
  try {
    await run({ get, put });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const query = async (sql, ...params) => database.prisma.$queryRawUnsafe(sql, ...params);
const profileId = async (code) => (await query('SELECT `id` FROM `profiles` WHERE `code` = ?', code))[0].id;
const matrixOf = async (code) =>
  (
    await query(
      'SELECT g.`module`, g.`action` FROM `profile_grants` g JOIN `profiles` p ON p.`id` = g.`profile_id` WHERE p.`code` = ?',
      code,
    )
  ).map((row) => ({ modulo: row.module, acao: row.action }));

test('F35-TC-050 MySQL: os 5 perfis; tirar "exportar" do DP vale na próxima requisição (mesma sessão); matriz + trilha juntas', async () => {
  await withApp('test', async ({ get, put }) => {
    assert.equal((await get('/api/perfis', 'admin.ficticio')).status, 200);
    for (const login of ['rh.ficticio', 'dp.ficticio', 'gestor.ficticio', 'colaborador.ficticio']) {
      assert.equal((await get('/api/perfis', login)).status, 403, login);
    }

    assert.equal((await get('/api/colaboradores/exportar.csv', 'dp.ficticio')).status, 200);
    const dp = await profileId('DP');
    const auditBefore = Number((await query('SELECT COUNT(*) AS n FROM `audit_entries` WHERE `entity_id` = ?', dp))[0].n);
    const withoutExport = (await matrixOf('DP')).filter((item) => !(item.modulo === 'collaborators' && item.acao === 'export'));
    const saved = await put(`/api/perfis/${dp}/permissoes`, 'admin.ficticio', { permissoes: withoutExport, versao: 1 });
    assert.equal(saved.status, 200);
    assert.equal((await get('/api/colaboradores/exportar.csv', 'dp.ficticio')).status, 403); // sem novo login
    assert.equal(Number((await query('SELECT COUNT(*) AS n FROM `audit_entries` WHERE `entity_id` = ?', dp))[0].n), auditBefore + 1);
    assert.equal(Number((await query('SELECT `version` AS v FROM `profiles` WHERE `id` = ?', dp))[0].v), 2);

    const restored = await put(`/api/perfis/${dp}/permissoes`, 'admin.ficticio', {
      permissoes: [...withoutExport, { modulo: 'collaborators', acao: 'export' }],
      versao: 2,
    });
    assert.equal(restored.status, 200);
    assert.equal((await get('/api/colaboradores/exportar.csv', 'dp.ficticio')).status, 200);
  });
});

test('F35-TC-052 MySQL produção: D10 recusa a gravação da matriz; nada muda', async () => {
  await withApp('production', async ({ put }) => {
    const gestor = await profileId('GESTOR');
    const version = Number((await query('SELECT `version` AS v FROM `profiles` WHERE `id` = ?', gestor))[0].v);
    const response = await put(`/api/perfis/${gestor}/permissoes`, 'admin.ficticio', {
      permissoes: [{ modulo: 'audit', acao: 'view' }],
      versao: version,
    });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).codigo, 'd10');
    assert.deepEqual(await matrixOf('GESTOR'), []);
  });
});

test('F35-TC-053 MySQL: "Inativação"/"Ativação" é só o nome exibido; as linhas gravadas da trilha não mudam ao ler', async () => {
  await withApp('test', async ({ get, put }) => {
    const gestor = await profileId('GESTOR');
    const version = Number((await query('SELECT `version` AS v FROM `profiles` WHERE `id` = ?', gestor))[0].v);
    assert.equal((await put(`/api/perfis/${gestor}/situacao`, 'admin.ficticio', { ativo: false, versao: version })).status, 200);
    assert.equal((await put(`/api/perfis/${gestor}/situacao`, 'admin.ficticio', { ativo: true, versao: version + 1 })).status, 200);
    const rows = () =>
      query(
        "SELECT `id`, `operation`, CAST(`before` AS CHAR) AS b, CAST(`after` AS CHAR) AS a FROM `audit_entries` WHERE `entity_type` = 'profile' AND `entity_id` = ? ORDER BY `seq`",
        gestor,
      );
    const recorded = await rows();
    const history = await (await get(`/api/perfis/${gestor}/historico`, 'admin.ficticio')).json();
    assert.deepEqual(
      history.itens.slice(0, 2).map((item) => item.operacao),
      ['Ativação', 'Inativação'],
    );
    assert.deepEqual(
      recorded.slice(-2).map((row) => row.operation),
      ['update', 'update'],
    );
    assert.deepEqual(await rows(), recorded); // a leitura não reescreve a trilha
  });
});

// Por último: depois dele, o ADMIN pode ter perdido "editar perfis" (o RH passa a administrar).
test('F35-TC-051 MySQL: duas gravações simultâneas não removem juntas os dois últimos administradores', async () => {
  await withApp('test', async ({ put }) => {
    // Segundo administrador: o perfil RH ganha ver+editar perfis e o rh.ficticio passa a administrar.
    const rh = await profileId('RH');
    const admin = await profileId('ADMIN');
    const rhVersion = Number((await query('SELECT `version` AS v FROM `profiles` WHERE `id` = ?', rh))[0].v);
    const rhMatrix = await matrixOf('RH');
    const rhAdmin = [...rhMatrix, { modulo: 'access-profiles', acao: 'view' }, { modulo: 'access-profiles', acao: 'edit' }];
    assert.equal((await put(`/api/perfis/${rh}/permissoes`, 'admin.ficticio', { permissoes: rhAdmin, versao: rhVersion })).status, 200);

    const adminVersion = Number((await query('SELECT `version` AS v FROM `profiles` WHERE `id` = ?', admin))[0].v);
    const adminWithoutEdit = (await matrixOf('ADMIN')).filter((item) => !(item.modulo === 'access-profiles' && item.acao === 'edit'));
    const [first, second] = await Promise.all([
      put(`/api/perfis/${admin}/permissoes`, 'admin.ficticio', { permissoes: adminWithoutEdit, versao: adminVersion }),
      put(`/api/perfis/${rh}/permissoes`, 'rh.ficticio', { permissoes: rhMatrix, versao: rhVersion + 1 }),
    ]);
    const statuses = [first.status, second.status].sort();
    assert.equal(statuses[0], 200);
    assert.ok([400, 409].includes(statuses[1]), `um dos dois é recusado (${statuses})`);
    const admins = await query(
      "SELECT COUNT(DISTINCT p.`id`) AS n FROM `profiles` p WHERE p.`active` = 1 AND EXISTS (SELECT 1 FROM `profile_grants` g WHERE g.`profile_id` = p.`id` AND g.`module` = 'access-profiles' AND g.`action` = 'view') AND EXISTS (SELECT 1 FROM `profile_grants` g WHERE g.`profile_id` = p.`id` AND g.`module` = 'access-profiles' AND g.`action` = 'edit')",
    );
    assert.ok(Number(admins[0].n) >= 1, 'sempre fica pelo menos um perfil administrando perfis');
  });
});
