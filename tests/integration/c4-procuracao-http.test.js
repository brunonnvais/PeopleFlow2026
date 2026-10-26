// 1.1-C4 parte 3 — Procuração de gestor sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca
// Development): o gestor pede para si e o RH aprova (P3-Q3); o pedido de desligamento passa ao procurador (P3-Q1) e a decisão
// fica gravada no pedido (P-7); P3-Q5 (regra da F8b): etapa do gestor com salário e procurador sem "Salário × ver" → o RH
// decide, com o aviso; encerrar antes. Usuários e colaboradores FICTÍCIOS do seed.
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
import { localDate } from '../../src/server/core/approvals/business-days.js';
import { DELEGATE_SALARY_NOTICE } from '../../src/server/core/approvals/approval-service.js';
import { salaryManagerStep } from '../../src/server/core/collaborators/salary-access.js';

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
const decide = async (user, id, decisao = 'aprovar') =>
  send(user, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao, versao: (await detail(user, id)).versao });
const userId = async (login) => (await database.prisma.$queryRawUnsafe('SELECT `id` FROM `users` WHERE `login` = ?', login))[0].id;
/** Decisão com uma versão qualquer (para conferir só a recusa: 403/404 vêm antes da versão). */
const decideBlind = async (user, id) => send(user, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao: 'aprovar', versao: 1 });
const stepsOf = async (id) => (await database.prisma.approvalRequest.findUnique({ where: { id } })).payload.steps;
const plusDays = (ymd, days) => new Date(Date.parse(`${ymd}T12:00:00.000Z`) + days * 86_400_000).toISOString().slice(0, 10);

test('C4.3-TC-060 MySQL: o gestor pede, o RH aprova; o desligamento aberto passa ao procurador; P3-Q5 com salário vai ao RH; encerrar antes', async () => {
  const [collaborator] = await database.prisma.$queryRawUnsafe(
    "SELECT `id`, `version`, `cost_center` AS costCenter FROM `collaborators` WHERE `status` = 'active' AND `cost_center` IS NOT NULL LIMIT 1",
  );
  const center = collaborator.costCenter;
  const gestor = await userId('gestor.ficticio');
  const delegateId = await userId('gestor-area.ficticio'); // sem "Salário × ver"
  // gestor do centro de custo (o ADMIN pede, o RH aprova)
  const set = await send('admin.ficticio', 'PUT', '/api/gestores-centro-custo', { centroCusto: center, usuario: gestor, versao: 0 });
  assert.equal(set.status, 202);
  assert.equal((await decide('rh.ficticio', (await set.json()).aprovacao)).status, 200);

  // desligamento aberto ANTES da procuração (o DP gera; 1ª etapa: o gestor)
  const terminated = await send('dp.ficticio', 'POST', `/api/colaboradores/${collaborator.id}/desligar`, { versao: collaborator.version });
  assert.equal(terminated.status, 202);
  const terminationId = (await terminated.json()).aprovacao;
  assert.equal((await detail('gestor.ficticio', terminationId)).podeDecidir, true);

  // P-1/P-2: o gestor pede para si; o próprio gestor não é aceito como procurador (P3-Q4)
  const options = await (await get('gestor.ficticio', '/api/procuracoes/opcoes')).json();
  assert.deepEqual(
    options.gestores.map((item) => item.login),
    ['gestor.ficticio'],
  );
  const today = localDate(new Date());
  const period = { gestor, inicio: today, fim: plusDays(today, 4) };
  const self = await send('gestor.ficticio', 'POST', '/api/procuracoes', { ...period, procurador: gestor });
  assert.deepEqual([self.status, (await self.json()).campo], [400, 'procurador']);
  assert.equal((await send('diretoria.ficticio', 'POST', '/api/procuracoes', { ...period, procurador: delegateId })).status, 403);
  const asked = await send('gestor.ficticio', 'POST', '/api/procuracoes', { ...period, procurador: delegateId });
  assert.equal(asked.status, 202);
  const askedId = (await asked.json()).aprovacao;
  assert.equal((await detail('gestor.ficticio', terminationId)).podeDecidir, true); // antes da aprovação, nada muda
  assert.equal((await decideBlind('dp.ficticio', askedId)).status, 403); // quem aprova é o RH (P3-Q3)
  assert.equal((await decide('rh.ficticio', askedId)).status, 200);
  const list = await (await get('gestor-area.ficticio', '/api/procuracoes')).json();
  assert.deepEqual([list.total, list.itens[0].gestor, list.itens[0].situacao], [1, 'gestor.ficticio', 'vigente']);
  assert.equal((await (await get('diretoria.ficticio', '/api/procuracoes')).json()).total, 0);
  const delegationId = list.itens[0].id;

  // P3-Q1: o pedido já aberto passa ao procurador; o gestor vê, com o aviso, e não decide
  const managerView = await detail('gestor.ficticio', terminationId);
  assert.equal(managerView.podeDecidir, false);
  assert.match(
    managerView.avisos[0],
    /^Você deu procuração a gestor-area\.ficticio até .*: durante o período, quem decide esta etapa é gestor-area\.ficticio\.$/,
  );
  assert.equal((await decideBlind('gestor.ficticio', terminationId)).status, 403);
  const delegateView = await detail('gestor-area.ficticio', terminationId);
  assert.equal(delegateView.podeDecidir, true);
  assert.match(
    delegateView.etapas[0].aprovador,
    new RegExp(`^Gestor do centro de custo ${center.replaceAll('.', '\\.')} — procuração para gestor-area\\.ficticio até `),
  );
  assert.equal((await decide('gestor-area.ficticio', terminationId)).status, 200);
  const [decided] = await stepsOf(terminationId);
  assert.deepEqual(
    [decided.approverUserId, decided.decidedByLogin, decided.decidedAs.delegation.managerLogin],
    [gestor, 'gestor-area.ficticio', 'gestor.ficticio'],
  ); // P-7: gravado e lido de volta do MySQL
  assert.equal((await detail('rh.ficticio', terminationId)).etapas[0].por, 'gestor-area.ficticio');

  // P3-Q5: etapa do gestor com salário (o formato dos fluxos de salário da S1; nenhuma tela usa ainda) — gravada no MySQL
  const salaryId = randomUUID();
  const undecided = {
    decision: null,
    decidedBy: null,
    decidedByLogin: null,
    decidedAt: null,
    seenBy: null,
    seenByLogin: null,
    seenAt: null,
  };
  const { kind, requires, fallback } = salaryManagerStep(center);
  await database.prisma.approvalRequest.create({
    data: {
      id: salaryId,
      module: 'collaborators',
      entityType: 'collaborator',
      entityId: collaborator.id,
      operation: 'update',
      lockKey: `teste-salario:${salaryId}`,
      pendingLock: `teste-salario:${salaryId}`,
      label: 'Mudança de salário (fictícia)',
      status: 'pending',
      requestedBy: await userId('dp.ficticio'),
      requestedByLogin: 'dp.ficticio',
      requestedAt: new Date(),
      correlationId: `teste-${salaryId}`,
      version: 1,
      payload: {
        before: null,
        after: null,
        replay: { action: 'update', args: {} },
        steps: [
          {
            kind,
            requires,
            costCenter: center,
            approverUserId: gestor,
            approverLogin: 'gestor.ficticio',
            label: `Gestor do centro de custo ${center}`,
            fallback,
            ...undecided,
          },
          { kind: 'hr', label: 'RH', ...undecided },
        ],
        result: null,
        questions: [],
        events: [],
        currentSince: new Date().toISOString(),
      },
    },
  });
  // o procurador sem "Salário × ver" nem vê o pedido (a etapa é do RH)
  assert.equal((await get('gestor-area.ficticio', `/api/aprovacoes/${salaryId}`)).status, 404);
  assert.equal((await decideBlind('gestor-area.ficticio', salaryId)).status, 403);
  const forHr = await detail('rh.ficticio', salaryId);
  assert.deepEqual([forHr.podeDecidir, forHr.avisos], [true, [DELEGATE_SALARY_NOTICE]]);
  assert.match(
    forHr.etapas[0].aprovador,
    /^RH \(Gestor do centro de custo .* — procuração para gestor-area\.ficticio até .*: envolve salário\)$/,
  );
  assert.deepEqual((await detail('gestor.ficticio', salaryId)).avisos[0], DELEGATE_SALARY_NOTICE);
  assert.equal((await decide('rh.ficticio', salaryId)).status, 200);
  const [salaryStep] = await stepsOf(salaryId);
  assert.deepEqual(
    [salaryStep.kind, salaryStep.decidedByLogin, salaryStep.decidedAs.delegation.notice],
    ['manager', 'rh.ficticio', DELEGATE_SALARY_NOTICE],
  );

  // encerrar antes (P-5): o procurador não pede; o gestor pede e o RH aprova → fim hoje, vale já
  assert.equal((await send('gestor-area.ficticio', 'POST', `/api/procuracoes/${delegationId}/encerrar`, { versao: 1 })).status, 403);
  const end = await send('gestor.ficticio', 'POST', `/api/procuracoes/${delegationId}/encerrar`, { versao: 1 });
  assert.equal(end.status, 202);
  assert.equal((await decide('rh.ficticio', (await end.json()).aprovacao)).status, 200);
  const ended = await (await get('gestor.ficticio', `/api/procuracoes/${delegationId}`)).json();
  assert.deepEqual(
    [ended.situacao, ended.encerradaAntes, ended.fim, ended.podeEncerrar],
    ['encerrada', true, today.split('-').reverse().join('/'), false],
  );
  const [row] = await database.prisma.$queryRawUnsafe(
    'SELECT `end_date` AS endDate, `cancelled`, `version` FROM `manager_delegations` WHERE `id` = ?',
    delegationId,
  );
  assert.deepEqual([row.endDate, Boolean(row.cancelled), row.version], [today, false, 2]);
});
