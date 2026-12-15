// 1.1-C4.1 — Ações da Central provisória sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca
// Development): pedido de desligamento em duas etapas (gestor do centro de custo → RH) com "visto", pergunta e resposta,
// volta à etapa do gestor e devolução para revisão, gravados e lidos de volta; a lista com as situações e o prazo; o prazo
// da Central pela tela de parâmetros. Usuários e colaboradores FICTÍCIOS do seed.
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
  await seedFictitiousCollaborators({ prisma: database.prisma, environment: 'test', rhUserId: rh.id, dpUserId: dp.id, count: 5 });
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
const detail = async (user, id) => (await get(user, `/api/aprovacoes/${id}`)).json();

test('C4.1-TC-060 MySQL: duas etapas em sequência, visto, pergunta/resposta, volta ao gestor e devolução — gravados e lidos de volta; lista e prazo', async () => {
  const [collaborator] = await database.prisma.$queryRawUnsafe(
    "SELECT `id`, `version`, `cost_center` AS costCenter FROM `collaborators` WHERE `status` = 'active' AND `cost_center` IS NOT NULL LIMIT 1",
  );
  // gestor do centro de custo (o ADMIN pede, o RH aprova)
  const candidates = await (await get('admin.ficticio', '/api/gestores-centro-custo/candidatos')).json();
  const gestor = candidates.itens.find((item) => item.login === 'gestor.ficticio').usuario;
  const set = await send('admin.ficticio', 'PUT', '/api/gestores-centro-custo', {
    centroCusto: collaborator.costCenter,
    usuario: gestor,
    versao: 0,
  });
  assert.equal(set.status, 202);
  const setId = (await set.json()).aprovacao;
  assert.equal(
    (
      await send('rh.ficticio', 'POST', `/api/aprovacoes/${setId}/decisao`, {
        decisao: 'aprovar',
        versao: (await detail('rh.ficticio', setId)).versao,
      })
    ).status,
    200,
  );

  const terminated = await send('dp.ficticio', 'POST', `/api/colaboradores/${collaborator.id}/desligar`, { versao: collaborator.version });
  assert.equal(terminated.status, 202);
  const id = (await terminated.json()).aprovacao;

  // em sequência: o RH ainda não decide; o gestor abre (visto)
  assert.equal((await (await get('rh.ficticio', '/api/aprovacoes/decidir')).json()).total, 0);
  const opened = await detail('gestor.ficticio', id);
  assert.deepEqual(
    opened.etapas.map((etapa) => etapa.situacao),
    ['vista', 'aguardando'],
  );
  assert.equal(opened.prazo.dias, 2);
  const mine = await (await get('dp.ficticio', '/api/aprovacoes/minhas?filtro.situacao=visto')).json();
  assert.deepEqual([mine.total, mine.itens[0].prazo], [1, 'no-prazo']);

  // P-169: pergunta só a quem participa ou decide alguma etapa (o ADMIN, não); pergunta ao RH da 2ª etapa e resposta
  assert.ok(!opened.paraQuemPerguntar.some((user) => user.login === 'admin.ficticio'));
  const rhUser = opened.paraQuemPerguntar.find((user) => user.login === 'rh.ficticio').usuario;
  const asked = await send('gestor.ficticio', 'POST', `/api/aprovacoes/${id}/perguntas`, {
    para: rhUser,
    texto: 'Há pendência de equipamento?',
    versao: opened.versao,
  });
  assert.equal(asked.status, 200);
  const forRh = await detail('rh.ficticio', id);
  const answered = await send('rh.ficticio', 'POST', `/api/aprovacoes/${id}/perguntas/${forRh.perguntas[0].id}/resposta`, {
    texto: 'Não.',
    versao: forRh.versao,
  });
  assert.equal(answered.status, 200);

  // gestor aprova; RH reprova voltando ao gestor; gestor devolve para revisão
  assert.equal(
    (
      await send('gestor.ficticio', 'POST', `/api/aprovacoes/${id}/decisao`, {
        decisao: 'aprovar',
        versao: (await detail('gestor.ficticio', id)).versao,
      })
    ).status,
    200,
  );
  const back = await send('rh.ficticio', 'POST', `/api/aprovacoes/${id}/decisao`, {
    decisao: 'reprovar',
    motivo: 'Rever a data.',
    voltarPara: 0,
    versao: (await detail('rh.ficticio', id)).versao,
  });
  assert.equal(back.status, 200);
  const returned = await send('gestor.ficticio', 'POST', `/api/aprovacoes/${id}/decisao`, {
    decisao: 'revisar',
    motivo: 'Falta o aviso.',
    versao: (await detail('gestor.ficticio', id)).versao,
  });
  assert.equal(returned.status, 200);

  // lido de volta do MySQL
  const [row] = await database.prisma.$queryRawUnsafe(
    'SELECT `status`, `pending_lock` AS pendingLock, `reason`, `payload` FROM `approval_requests` WHERE `id` = ?',
    id,
  );
  const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
  assert.deepEqual([row.status, row.pendingLock, row.reason], ['returned', null, 'Falta o aviso.']);
  assert.deepEqual(
    payload.questions.map((question) => [question.askedByLogin, question.toLogin, question.text, question.answer]),
    [['gestor.ficticio', 'rh.ficticio', 'Há pendência de equipamento?', 'Não.']],
  );
  assert.deepEqual(
    payload.events.map((event) => event.type),
    ['approve', 'back-to-step', 'return'],
  );
  assert.deepEqual(
    payload.steps.map((step) => step.decision),
    ['returned', null],
  );

  const list = await (await get('dp.ficticio', '/api/aprovacoes/minhas?filtro.situacao=devolvida')).json();
  assert.deepEqual([list.total, list.itens[0].prazo], [1, 'encerrado']);
  const [{ status }] = await database.prisma.$queryRawUnsafe('SELECT `status` FROM `collaborators` WHERE `id` = ?', collaborator.id);
  assert.equal(status, 'active'); // nada aplicado
  // o registro ficou livre: o DP envia de novo
  assert.equal(
    (await send('dp.ficticio', 'POST', `/api/colaboradores/${collaborator.id}/desligar`, { versao: collaborator.version })).status,
    202,
  );
});

test('C4.1-TC-061 MySQL: parâmetro do prazo da Central pela tela — o RH pede 5, outro RH aprova, os pedidos passam a mostrar 5 dias úteis', async () => {
  const list = await (await get('rh.ficticio', '/api/parametros')).json();
  const item = list.itens.find((entry) => entry.chave === 'central.prazo-dias-uteis');
  assert.deepEqual([item.valor, item.versao], [2, 0]);
  const sent = await send('rh.ficticio', 'PUT', '/api/parametros/central.prazo-dias-uteis', { valor: 5, versao: 0 });
  assert.equal(sent.status, 202);
  const id = (await sent.json()).aprovacao;
  const approved = await send('rh2.ficticio', 'POST', `/api/aprovacoes/${id}/decisao`, {
    decisao: 'aprovar',
    versao: (await detail('rh2.ficticio', id)).versao,
  });
  assert.equal(approved.status, 200);
  const after = (await (await get('rh.ficticio', '/api/parametros')).json()).itens.find(
    (entry) => entry.chave === 'central.prazo-dias-uteis',
  );
  assert.deepEqual([after.valor, after.versao], [5, 1]);
  const again = await send('rh.ficticio', 'PUT', '/api/parametros/central.prazo-dias-uteis', { valor: 6, versao: 1 });
  assert.equal((await detail('rh2.ficticio', (await again.json()).aprovacao)).prazo.dias, 5);
});
