// 1.1-C4.2 — Emenda de feriados sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca
// Development): o RH abre a campanha e outro RH aprova; um formulário por gestor (o registro de gestores) e o "sem gestor" do
// RH; envio → RH → Diretoria; devolução; resumo só com totais e o CSV; tudo gravado e lido de volta. Dados FICTÍCIOS.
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
import { FICTITIOUS_COST_CENTERS } from '../../scripts/lib/fictitious-cost-centers.js';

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
  await seedFictitiousCollaborators({ prisma: database.prisma, environment: 'test', rhUserId: rh.id, dpUserId: dp.id, count: 12 });
  // cópia dos centros de custo (fictícia): Local pelo 1º trecho do código, Atividade pelo 3º
  const now = new Date();
  for (const code of FICTITIOUS_COST_CENTERS) {
    const [company, , activity] = code.split('.');
    const location = {
      locationCode: company,
      locationName: `Local Fictício ${company}`,
      activityCode: activity,
      activityName: `Atividade Fictícia ${activity}`,
    };
    await database.prisma.costCenter.upsert({
      where: { code },
      update: { ...location, status: 'ATIVO' },
      create: {
        code,
        companyCode: company,
        companyName: 'Empresa Fictícia',
        branchCode: '001',
        branchName: 'Filial Fictícia',
        branchCnpj: '00000000000000',
        locationCode: company,
        locationName: `Local Fictício ${company}`,
        activityCode: activity,
        activityName: `Atividade Fictícia ${activity}`,
        status: 'ATIVO',
        sourceUpdatedAt: now,
        syncedAt: now,
      },
    });
  }

  // calendário (fictício): 17/11/2026 é terça; tipo de efeito com compensação
  const record = (id, register, name, data) =>
    database.prisma.hrRecord.create({ data: { id, register, name, uniqueKey: id, active: true, data, version: 1 } });
  await record('ht-it', 'holiday-types', 'Nacional (fictício)', {});
  await record('h-it', 'holidays', 'Feriado Fictício IT', { date: '2026-11-17', typeId: 'ht-it', scopeLevel: 'empresa', scopeCode: '01' });
  await record('et-it', 'effect-types', 'Compensa (fictício)', { description: '', requiresCompensation: true, compensationDays: 30 });
  await record('h-it2', 'holidays', 'Outro Feriado Fictício IT', {
    date: '2026-12-01',
    typeId: 'ht-it',
    scopeLevel: 'empresa',
    scopeCode: '01',
  });
  // QA da C4.2: uma pessoa sem centro de custo e outra com um código fora da cópia (como quem não casa no DE → PARA)
  for (const [id, costCenter] of [
    ['it-sem-cc', null],
    ['it-fora', 'FIC.99.999'],
  ]) {
    await database.prisma.collaborator.create({
      data: {
        id,
        functionalKey: `chave-${id}`,
        name: `Pessoa Fictícia ${id}`,
        registration: id.toUpperCase(),
        admissionDate: new Date('2024-03-01'),
        jobFunction: 'Conferente',
        costCenter,
        status: 'active',
        version: 1,
      },
    });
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
const approve = async (user, id, decisao = 'aprovar', motivo) => {
  const { versao } = await (await get(user, `/api/aprovacoes/${id}`)).json();
  const response = await send(user, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao, versao, ...(motivo ? { motivo } : {}) });
  assert.equal(response.status, 200, await response.clone().text());
};

/** Envia o formulário com todos marcados (o primeiro trabalha, os demais emendam). */
async function submitAll(user, formId) {
  const form = await (await get(user, `/api/emenda/formularios/${formId}`)).json();
  const respostas = Object.fromEntries(form.linhas.map((row, index) => [row.colaborador, index !== 0]));
  const response = await send(user, 'POST', `/api/emenda/formularios/${formId}/envio`, { respostas, versao: form.versao });
  assert.equal(response.status, 202, await response.clone().text());
  return { requestId: (await response.json()).aprovacao, form };
}

test('C4.2-TC-060 MySQL: campanha pela fila → formulários (gestor e "sem gestor") → RH → Diretoria (com uma devolução) → resumo só com totais e CSV', async () => {
  // o gestor.ficticio passa a gerir um centro de custo do Local 01 com colaboradores (o ADMIN pede, o RH aprova)
  const [{ managed }] = await database.prisma.$queryRawUnsafe(
    "SELECT `cost_center` AS managed FROM `collaborators` WHERE `status` <> 'terminated' AND `cost_center` LIKE '01.%' GROUP BY `cost_center` ORDER BY COUNT(*) DESC LIMIT 1",
  );
  const candidates = await (await get('admin.ficticio', '/api/gestores-centro-custo/candidatos')).json();
  const gestor = candidates.itens.find((item) => item.login === 'gestor.ficticio').usuario;
  const set = await send('admin.ficticio', 'PUT', '/api/gestores-centro-custo', {
    centroCusto: managed,
    usuario: gestor,
    versao: 0,
  });
  await approve('rh.ficticio', (await set.json()).aprovacao);

  // o gestor não abre campanha; o RH abre (Local 01) e quem abriu não aprova
  const input = { feriado: 'h-it', dataEmenda: '2026-11-16', tipoEfeito: 'et-it', local: '01', atividade: '', prazo: '2099-12-31' };
  assert.equal((await send('gestor.ficticio', 'POST', '/api/emenda/campanhas', input)).status, 403);
  const options = await (await get('rh.ficticio', '/api/emenda/opcoes')).json();
  assert.equal(options.feriados[0].sugestao, '2026-11-16');
  const opened = await send('rh.ficticio', 'POST', '/api/emenda/campanhas', input);
  assert.equal(opened.status, 202);
  const campaignRequest = (await opened.json()).aprovacao;
  assert.equal((await (await get('rh.ficticio', '/api/emenda/campanhas')).json()).itens.length, 0);
  await approve('rh2.ficticio', campaignRequest);
  const [campaign] = (await (await get('rh.ficticio', '/api/emenda/campanhas')).json()).itens;
  assert.equal((await send('rh.ficticio', 'POST', '/api/emenda/campanhas', input)).status, 400); // repetida

  const detail = await (await get('diretoria.ficticio', `/api/emenda/campanhas/${campaign.id}`)).json();
  const owners = detail.andamento.map((item) => item.gestor).sort();
  assert.deepEqual(owners, ['Sem gestor (RH preenche)', 'gestor.ficticio']);
  assert.equal(detail.resumo, null);
  // escopo restrito (Local 01): quem está sem centro de custo ativo da cópia fica fora, e a campanha diz quantos
  const [{ unplaced }] = await database.prisma.$queryRawUnsafe(
    "SELECT COUNT(*) AS unplaced FROM `collaborators` c LEFT JOIN `cost_centers` cc ON cc.`code` = c.`cost_center` AND cc.`status` = 'ATIVO' WHERE c.`status` <> 'terminated' AND cc.`code` IS NULL",
  );
  assert.ok(Number(unplaced) >= 2);
  assert.equal(detail.foraDaCampanha, Number(unplaced));

  // gestor: aba da Central e envio; o RH devolve; ele envia de novo; RH e Diretoria aprovam
  const mine = await (await get('gestor.ficticio', '/api/emenda/formularios')).json();
  assert.equal(mine.paraPreencher, 1);
  const gestorForm = mine.itens[0].id;
  const first = await submitAll('gestor.ficticio', gestorForm);
  await approve('rh.ficticio', first.requestId, 'revisar', 'Confira a lista.');
  const returned = await (await get('gestor.ficticio', `/api/emenda/formularios/${gestorForm}`)).json();
  assert.deepEqual([returned.situacao, returned.motivoDevolucao, returned.podeEnviar], ['devolvido', 'Confira a lista.', true]);
  const second = await submitAll('gestor.ficticio', gestorForm);
  await approve('rh.ficticio', second.requestId);
  await approve('diretoria.ficticio', second.requestId);

  // o "sem gestor": o RH preenche; outro RH e a Diretoria aprovam
  const rhForm = (await (await get('rh.ficticio', '/api/emenda/formularios')).json()).itens[0].id;
  const third = await submitAll('rh.ficticio', rhForm);
  await approve('rh2.ficticio', third.requestId);
  await approve('diretoria.ficticio', third.requestId);

  const done = await (await get('rh.ficticio', `/api/emenda/campanhas/${campaign.id}`)).json();
  assert.equal(done.concluida, true);
  const people = second.form.linhas.length + third.form.linhas.length;
  assert.equal(done.resumo.grupo.total, people);
  assert.equal(done.resumo.grupo.trabalharao, 2); // o primeiro de cada formulário
  assert.equal(done.diasEmendados, people - 2);
  assert.ok(!JSON.stringify(done.resumo).includes('Pessoa'), 'resumo sem nomes');
  const csv = await get('rh.ficticio', `/api/emenda/campanhas/${campaign.id}/resumo.csv`);
  assert.equal(csv.status, 200);
  const bytes = Buffer.from(await csv.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]); // BOM (abre direto no Excel, P-55)
  const text = bytes.subarray(3).toString('utf8');
  assert.match(text, /^Local;Atividade;Total;Trabalharão;% trabalharão;Emendarão;% emendarão\r\n/);
  assert.match(text, /Grupo \(total\);;/);
  assert.equal((await get('gestor.ficticio', `/api/emenda/campanhas/${campaign.id}/resumo.csv`)).status, 403);

  // lido de volta do MySQL
  const rows = await database.prisma.$queryRawUnsafe(
    'SELECT `status`, `owner_user_id` AS owner FROM `holiday_bridge_forms` WHERE `campaign_id` = ? ORDER BY `owner_user_id`',
    campaign.id,
  );
  assert.deepEqual(
    rows.map((row) => row.status),
    ['approved', 'approved'],
  );
  const [{ data }] = await database.prisma.$queryRawUnsafe('SELECT `data` FROM `holiday_bridge_forms` WHERE `id` = ?', gestorForm);
  const saved = typeof data === 'string' ? JSON.parse(data) : data;
  assert.ok(saved.rows.every((row) => row.bridge === true || row.bridge === false));
  const [{ n }] = await database.prisma.$queryRawUnsafe(
    "SELECT COUNT(*) AS n FROM `audit_entries` WHERE `entity_type` IN ('holiday-bridge-campaign', 'holiday-bridge-form')",
  );
  assert.equal(Number(n), 3); // a campanha e os dois formulários aprovados
});

test('C4.2-TC-061 MySQL (QA da C4.2): escopo Todos/Todas — quem está sem centro de custo entra no formulário do RH com a marca; o link do pedido aparece no andamento; E-Q6 no MySQL', async () => {
  const input = { feriado: 'h-it2', dataEmenda: '2026-12-02', tipoEfeito: 'et-it', local: '', atividade: '', prazo: '2099-12-31' };
  const opened = await send('rh.ficticio', 'POST', '/api/emenda/campanhas', input);
  assert.equal(opened.status, 202, await opened.clone().text());
  await approve('rh2.ficticio', (await opened.json()).aprovacao);
  const campaign = (await (await get('rh.ficticio', '/api/emenda/campanhas')).json()).itens.find(
    (item) => item.feriado === 'Outro Feriado Fictício IT',
  );
  const detail = await (await get('rh.ficticio', `/api/emenda/campanhas/${campaign.id}`)).json();
  assert.equal(detail.foraDaCampanha, 0);
  const rhRow = detail.andamento.find((item) => item.gestor === 'Sem gestor (RH preenche)');
  const form = await (await get('rh.ficticio', `/api/emenda/formularios/${rhRow.formulario}`)).json();
  const marked = Object.fromEntries(form.linhas.filter((row) => row.marcaCentroCusto).map((row) => [row.nome, row.marcaCentroCusto]));
  assert.equal(marked['Pessoa Fictícia it-sem-cc'], 'Sem centro de custo');
  assert.equal(marked['Pessoa Fictícia it-fora'], 'Sem centro de custo');

  // E-Q6 no MySQL: o RH com a permissão da Diretoria aprova o RH e não decide a Diretoria do mesmo pedido
  const [{ id: rhProfile }] = await database.prisma.$queryRawUnsafe("SELECT `id` FROM `profiles` WHERE `code` = 'RH'");
  await database.prisma.grant.create({ data: { profileId: rhProfile, module: 'approvals-board', action: 'approve' } });
  const sent = await submitAll('rh2.ficticio', rhRow.formulario);
  await approve('rh.ficticio', sent.requestId);
  const { versao } = await (await get('rh.ficticio', `/api/aprovacoes/${sent.requestId}`)).json();
  const second = await send('rh.ficticio', 'POST', `/api/aprovacoes/${sent.requestId}/decisao`, { decisao: 'aprovar', versao });
  assert.equal(second.status, 403);
  assert.equal((await second.json()).error, 'Você já decidiu outra etapa deste pedido.');
  await approve('diretoria.ficticio', sent.requestId);
  await database.prisma.grant.delete({
    where: { profileId_module_action: { profileId: rhProfile, module: 'approvals-board', action: 'approve' } },
  });

  // o andamento mostra o link do pedido também depois de aprovado
  const after = await (await get('rh.ficticio', `/api/emenda/campanhas/${campaign.id}`)).json();
  const approvedRow = after.andamento.find((item) => item.formulario === rhRow.formulario);
  assert.deepEqual([approvedRow.situacao, approvedRow.aprovacao], ['aprovado', sent.requestId]);
});
