// F35 fase A sobre a composição REAL (composition.js), Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca Development).
// Os grupos do seed; efeito imediato; matriz e trilha na mesma transação; nunca sem administrador sob concorrência.
// b1: toda mudança vira pedido (em todo ambiente) e só vale depois de aprovada pelo RH. Usuários e dados FICTÍCIOS.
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
import { approveSent } from '../helpers/approval-http.js';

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
  /** Decide um pedido como `login` (versão lida na hora). */
  const decideAs = async (login, id) => {
    const { versao } = await (await get(`/api/aprovacoes/${id}`, login)).json();
    return fetch(`${base}/api/aprovacoes/${id}/decisao`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base, cookie: await cookieOf(login) },
      body: JSON.stringify({ decisao: 'aprovar', versao }),
    });
  };
  const approve = async (sent) => approveSent(base, sent, [await cookieOf('rh.ficticio')]);
  try {
    await run({ get, put, approve, decideAs });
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

test('F35-TC-050 MySQL: só o ADMIN administra grupos; tirar "exportar" do DP vale assim que aprovado (mesma sessão); matriz + trilha juntas', async () => {
  await withApp('test', async ({ get, put, approve }) => {
    assert.equal((await get('/api/grupos', 'admin.ficticio')).status, 200);
    for (const login of ['rh.ficticio', 'dp.ficticio', 'gestor.ficticio', 'diretoria.ficticio']) {
      assert.equal((await get('/api/grupos', login)).status, 403, login);
    }

    assert.equal((await get('/api/colaboradores/exportar.csv', 'dp.ficticio')).status, 200);
    const dp = await profileId('DP');
    const auditBefore = Number((await query('SELECT COUNT(*) AS n FROM `audit_entries` WHERE `entity_id` = ?', dp))[0].n);
    const withoutExport = (await matrixOf('DP')).filter((item) => !(item.modulo === 'collaborators' && item.acao === 'export'));
    const saved = await put(`/api/grupos/${dp}/permissoes`, 'admin.ficticio', { permissoes: withoutExport, versao: 1 });
    assert.equal((await get('/api/colaboradores/exportar.csv', 'dp.ficticio')).status, 200); // pedido: ainda não mudou
    await approve(saved);
    assert.equal((await get('/api/colaboradores/exportar.csv', 'dp.ficticio')).status, 403); // sem novo login
    assert.equal(Number((await query('SELECT COUNT(*) AS n FROM `audit_entries` WHERE `entity_id` = ?', dp))[0].n), auditBefore + 1);
    assert.equal(Number((await query('SELECT `version` AS v FROM `profiles` WHERE `id` = ?', dp))[0].v), 2);

    const restored = await put(`/api/grupos/${dp}/permissoes`, 'admin.ficticio', {
      permissoes: [...withoutExport, { modulo: 'collaborators', acao: 'export' }],
      versao: 2,
    });
    await approve(restored);
    assert.equal((await get('/api/colaboradores/exportar.csv', 'dp.ficticio')).status, 200);
  });
});

test('F35-TC-052 MySQL produção: a fila vale em todo ambiente — a matriz vira pedido (202) e nada muda até aprovar', async () => {
  await withApp('production', async ({ put }) => {
    const gestor = await profileId('GESTOR');
    const version = Number((await query('SELECT `version` AS v FROM `profiles` WHERE `id` = ?', gestor))[0].v);
    // Mantém o que o seed deu e acrescenta "auditoria × ver" (nada de salário: o pedido vai ao RH).
    const response = await put(`/api/grupos/${gestor}/permissoes`, 'admin.ficticio', {
      permissoes: [...(await matrixOf('GESTOR')), { modulo: 'audit', acao: 'view' }],
      versao: version,
    });
    assert.equal(response.status, 202);
    // Só o do seed (1.1-D, G10; 1.1-A1, Q-T2; sem salário da equipe desde a AG-6; ponto e ausências da equipe, Tadeu 10/12): nada mudou.
    assert.deepEqual(await matrixOf('GESTOR'), [
      { modulo: 'absences-team', acao: 'view' },
      { modulo: 'collaborators-team', acao: 'view' },
      { modulo: 'holiday-bridge-forms', acao: 'edit' }, // 1.1-C4.2 (45)
      { modulo: 'manager-delegations', acao: 'create' }, // 1.1-C4 parte 3 (47)
      { modulo: 'org-chart', acao: 'view' },
      { modulo: 'time-records-team', acao: 'view' },
    ]);
    const [{ n }] = await query("SELECT COUNT(*) AS n FROM `approval_requests` WHERE `status` = 'pending' AND `entity_id` = ?", gestor);
    assert.equal(Number(n), 1);
  });
});

test('F35-TC-053 MySQL: "Inativação"/"Ativação" é só o nome exibido; as linhas gravadas da trilha não mudam ao ler', async () => {
  await withApp('test', async ({ get, put, approve, decideAs }) => {
    const gestor = await profileId('GESTOR');
    // O pedido do teste anterior (produção) ainda está pendente no GESTOR: o RH decide antes (P-92: uma pendência por registro).
    const [pending] = await query("SELECT `id` FROM `approval_requests` WHERE `status` = 'pending' AND `entity_id` = ?", gestor);
    if (pending) assert.equal((await decideAs('rh.ficticio', pending.id)).status, 200);
    const version = Number((await query('SELECT `version` AS v FROM `profiles` WHERE `id` = ?', gestor))[0].v);
    await approve(await put(`/api/grupos/${gestor}/situacao`, 'admin.ficticio', { ativo: false, versao: version }));
    // AG-6 (Tadeu, 16/11): o GESTOR não tem mais salário no seed, então reativá-lo não é acesso sensível: o RH aprova.
    // (Reativar um grupo COM salário continua indo à Diretoria: S1-TC-006.)
    const reactivated = await put(`/api/grupos/${gestor}/situacao`, 'admin.ficticio', { ativo: true, versao: version + 1 });
    assert.equal(reactivated.status, 202);
    const { aprovacao } = await reactivated.json();
    assert.equal((await decideAs('rh.ficticio', aprovacao)).status, 200);
    const rows = () =>
      query(
        "SELECT `id`, `operation`, CAST(`before` AS CHAR) AS b, CAST(`after` AS CHAR) AS a FROM `audit_entries` WHERE `entity_type` = 'profile' AND `entity_id` = ? ORDER BY `seq`",
        gestor,
      );
    const recorded = await rows();
    const history = await (await get(`/api/grupos/${gestor}/historico`, 'admin.ficticio')).json();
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
test('F35-TC-051 MySQL: duas aprovações simultâneas não removem juntas os dois últimos administradores', async () => {
  await withApp('test', async ({ put, approve, decideAs }) => {
    // Segundo administrador: o perfil RH ganha ver+editar perfis e o rh.ficticio passa a administrar.
    const rh = await profileId('RH');
    const admin = await profileId('ADMIN');
    const rhVersion = Number((await query('SELECT `version` AS v FROM `profiles` WHERE `id` = ?', rh))[0].v);
    const rhMatrix = await matrixOf('RH');
    const rhAdmin = [...rhMatrix, { modulo: 'access-profiles', acao: 'view' }, { modulo: 'access-profiles', acao: 'edit' }];
    await approve(await put(`/api/grupos/${rh}/permissoes`, 'admin.ficticio', { permissoes: rhAdmin, versao: rhVersion }));

    const adminVersion = Number((await query('SELECT `version` AS v FROM `profiles` WHERE `id` = ?', admin))[0].v);
    const adminWithoutEdit = (await matrixOf('ADMIN')).filter((item) => !(item.modulo === 'access-profiles' && item.acao === 'edit'));
    // Dois pedidos do ADMIN (grupos diferentes: não se bloqueiam) e as duas aprovações do RH AO MESMO TEMPO.
    const one = await (
      await put(`/api/grupos/${admin}/permissoes`, 'admin.ficticio', { permissoes: adminWithoutEdit, versao: adminVersion })
    ).json();
    const two = await (await put(`/api/grupos/${rh}/permissoes`, 'admin.ficticio', { permissoes: rhMatrix, versao: rhVersion + 1 })).json();
    const [first, second] = await Promise.all([decideAs('rh.ficticio', one.aprovacao), decideAs('rh.ficticio', two.aprovacao)]);
    const statuses = [first.status, second.status].sort();
    assert.equal(statuses[0], 200);
    // Recusado pela regra do último administrador (400/409) ou, se o pedido que tira o "editar" do ADMIN aplicar primeiro, porque
    // o outro pedido é reexecutado como o ADMIN, que já não edita grupos (403) — a ordem depende de quem chega antes (CI, 22/10).
    assert.ok([400, 403, 409].includes(statuses[1]), `um dos dois é recusado (${statuses})`);
    const admins = await query(
      "SELECT COUNT(DISTINCT p.`id`) AS n FROM `profiles` p WHERE p.`active` = 1 AND EXISTS (SELECT 1 FROM `profile_grants` g WHERE g.`profile_id` = p.`id` AND g.`module` = 'access-profiles' AND g.`action` = 'view') AND EXISTS (SELECT 1 FROM `profile_grants` g WHERE g.`profile_id` = p.`id` AND g.`module` = 'access-profiles' AND g.`action` = 'edit')",
    );
    assert.ok(Number(admins[0].n) >= 1, 'sempre fica pelo menos um perfil administrando perfis');
  });
});
