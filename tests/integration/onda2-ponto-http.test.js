// Onda 2 / B5 — Ponto sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca Development): o RH
// envia um AFD FICTÍCIO (prévia → Central → DP aprova); arquivo real é recusado (P-151); linha do tempo e ocorrências pelo
// escopo; a jornada (ON2-12) pela tela Parâmetros; justificativa com motivo do cadastro do RH → DP aprova. Dados FICTÍCIOS.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { createTestDatabase } from '../helpers/test-database.js';
import { buildAej } from '../helpers/punch-files.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaCredentialStore } from '../../src/server/adapters/prisma/prisma-credential-store.js';
import { composeApp } from '../../src/server/composition.js';
import { createLogger } from '../../src/server/logger.js';
import { seedFictitiousUsers } from '../../scripts/lib/fictitious-users.js';
import { seedFictitiousCollaborators, seedFictitiousCompanies } from '../../scripts/lib/fictitious-collaborators.js';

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
  await seedFictitiousCollaborators({ prisma: database.prisma, environment: 'test', rhUserId: rh.id, dpUserId: dp.id, count: 6 });
  await seedFictitiousCompanies({ prisma: database.prisma, environment: 'test' });
  const profiles = Object.fromEntries((await database.prisma.profile.findMany()).map((profile) => [profile.code, profile.id]));
  const grants = [
    ['RH', 'time-punches', ['create']],
    ['RH', 'time-records', ['view', 'create']],
    ['RH', 'justification-reasons', ['view', 'edit']],
    ['DP', 'time-records', ['view']],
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
const raw = async (user, path, type, text) =>
  fetch(`${base}${path}`, { method: 'POST', headers: { cookie: await login(user), 'content-type': type, origin: base }, body: text });
const approve = async (user, id) => {
  const { versao } = await (await get(user, `/api/aprovacoes/${id}`)).json();
  const response = await send(user, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao: 'aprovar', versao });
  assert.equal(response.status, 200, await response.clone().text());
};
const accepted = async (response) => {
  assert.equal(response.status, 202, await response.clone().text());
  return (await response.json()).aprovacao;
};

async function setParameter(key, valor) {
  const { itens } = await (await get('rh.ficticio', '/api/parametros')).json();
  const current = itens.find((item) => item.chave === key);
  await approve(
    'rh2.ficticio',
    await accepted(await send('rh.ficticio', 'PUT', `/api/parametros/${key}`, { valor, versao: current.versao })),
  );
}

test('PTO-TC-060 MySQL: AEJ fictício → DP aprova → linha do tempo e ocorrências; jornada e faltas do AEJ (P-150); justificativa → DP', async () => {
  // a empresa FIC-01 (estabelecimento CNPJ fictício) e dois colaboradores dela
  const [{ registry }] = await database.prisma.$queryRawUnsafe(
    "SELECT `value` AS registry FROM `parameter_values` WHERE `key` = 'companies.registry'",
  );
  const company = (typeof registry === 'string' ? JSON.parse(registry) : registry).companies.find((item) => item.code === 'FIC-01');
  const people = await database.prisma.$queryRawUnsafe(
    "SELECT `id`, `cpf` FROM `collaborators` WHERE `company_code` = 'FIC-01' AND `status` <> 'terminated' ORDER BY `id` LIMIT 2",
  );
  assert.equal(people.length, 2);
  const [first, second] = people;
  // 2026-11-09 (segunda): o primeiro chega às 08:20 (horário H1, 08:00) e só tem 3 marcações; o segundo só marca no dia 10 e
  // o AEJ aponta a falta dele no dia 09 (registro 07, código 2)
  const punches = [
    ['1', '2026-11-09T08:20:00-0300', 'E', 1, 'H1'],
    ['1', '2026-11-09T12:00:00-0300', 'S', 1],
    ['1', '2026-11-09T13:00:00-0300', 'E', 2],
    ['1', '2026-11-10T08:00:00-0300', 'E', 1, 'H1'],
    ['1', '2026-11-10T17:00:00-0300', 'S', 1],
    ['2', '2026-11-10T08:00:00-0300', 'E', 1, 'H1'],
    ['2', '2026-11-10T17:00:00-0300', 'S', 1],
  ].map(([bond, at, kind, seq, schedule = '']) => ({ bond, at, kind, seq, schedule }));
  const aej = buildAej({
    employer: company.establishment,
    bonds: [
      { id: '1', cpf: first.cpf },
      { id: '2', cpf: second.cpf },
    ],
    punches,
    absences: [{ bond: '2', code: '2', date: '2026-11-09' }],
  });

  // arquivo real: recusado até o registro LGPD do ponto; fictício: prévia sem CPF inteiro → Central → DP
  const real = await raw('rh.ficticio', '/api/ponto/arquivos?origem=rhid', 'text/plain', aej);
  assert.equal(real.status, 422);
  assert.doesNotMatch(JSON.stringify(await real.json()), /P-151/); // sem código de pergunta na tela
  assert.equal((await raw('dp.ficticio', '/api/ponto/arquivos?origem=ficticio', 'text/plain', aej)).status, 403);
  const preview = await (await raw('rh.ficticio', '/api/ponto/arquivos?origem=ficticio', 'text/plain', aej)).json();
  assert.deepEqual([preview.ok, preview.empresa, preview.totais.new, preview.totais.linked], [true, 'FIC-01', 7, 7]);
  assert.deepEqual([preview.totais.scheduleDays, preview.totais.missedDays], [3, 1]); // P-150: horário de 3 dias, 1 falta
  assert.ok(!JSON.stringify(preview).includes(first.cpf));
  const fileRequest = await accepted(await raw('rh.ficticio', '/api/ponto/arquivos?origem=ficticio&enviar=1', 'text/plain', aej));
  const fileDetail = await (await get('dp.ficticio', `/api/aprovacoes/${fileRequest}`)).json();
  assert.ok(fileDetail.mudancas.some((item) => item.campo === 'Marcações novas' && item.depois === '7'));
  assert.ok(fileDetail.mudancas.some((item) => item.campo === 'Faltas apontadas no AEJ' && item.depois === '1'));
  await approve('dp.ficticio', fileRequest);
  const [{ total }] = await database.prisma.$queryRawUnsafe('SELECT COUNT(*) AS total FROM `time_punches`');
  assert.equal(Number(total), 7);
  const [{ days, missed }] = await database.prisma.$queryRawUnsafe(
    "SELECT (SELECT COUNT(*) FROM `time_journal_days`) AS days, (SELECT COUNT(*) FROM `time_aej_absences` WHERE `code` = '2') AS missed",
  );
  assert.deepEqual([Number(days), Number(missed)], [3, 1]);

  // a jornada vem do AEJ e a tolerância tem valor inicial (5 min por marcação, 10 por dia): atraso e falta já aparecem
  const before = await (await get('dp.ficticio', `/api/ponto/colaboradores/${first.id}?de=2026-11-09&ate=2026-11-10`)).json();
  assert.deepEqual(before.dias[0].marcacoes, ['08:20', '12:00', '13:00']);
  assert.deepEqual(before.dias[0].horario, ['08:00–12:00', '13:00–17:00']);
  assert.deepEqual(
    before.dias[0].ocorrencias.map((item) => item.tipo),
    ['marcacoes-impares', 'atraso'],
  );
  assert.deepEqual([before.regras.faltas, before.regras.atrasos], [true, true]);
  const grid = await (await get('rh.ficticio', '/api/ponto/ocorrencias?de=2026-11-09&ate=2026-11-10')).json();
  assert.deepEqual(
    grid.itens
      .filter((item) => [first.id, second.id].includes(item.id.split('|')[0]))
      .map((item) => [item.id.split('|')[0] === first.id, item.data, item.ocorrencia])
      .sort(),
    [
      [false, '2026-11-09', 'falta'],
      [true, '2026-11-09', 'atraso'],
      [true, '2026-11-09', 'marcacoes-impares'],
    ],
  );
  assert.equal(grid.podeExportar, false);
  assert.equal((await get('rh.ficticio', '/api/ponto/ocorrencias?filtro.cpf=1')).status, 400);

  // motivo pelo cadastro do RH (outro RH aprova) → justificativa → DP
  await approve(
    'rh2.ficticio',
    await accepted(await send('rh.ficticio', 'POST', '/api/cadastros-rh/motivos-justificativa', { nome: 'Motivo fictício' })),
  );
  const { motivos } = await (await get('rh.ficticio', '/api/ponto/motivos')).json();
  assert.deepEqual(
    motivos.map((item) => item.nome),
    ['Motivo fictício'],
  );
  const ask = { colaborador: first.id, dia: '2026-11-09', ocorrencia: 'atraso', motivo: motivos[0].id };
  assert.equal((await send('dp.ficticio', 'POST', '/api/ponto/justificativas', ask)).status, 403);
  const justification = await accepted(await send('rh.ficticio', 'POST', '/api/ponto/justificativas', ask));
  const detail = await (await get('dp.ficticio', `/api/aprovacoes/${justification}`)).json();
  assert.ok(detail.mudancas.some((item) => item.campo === 'Marcações do dia' && item.depois === '08:20, 12:00, 13:00'));
  await approve('dp.ficticio', justification);
  const done = await (await get('rh.ficticio', '/api/ponto/ocorrencias?de=2026-11-09&ate=2026-11-10&filtro.situacao=justificada')).json();
  assert.deepEqual([done.total, done.itens[0].ocorrencia], [1, 'atraso']);

  // a tolerância continua parâmetro (com aprovação): com 30 min, 08:20 deixa de ser atraso
  await setParameter('ponto.tolerancia-atraso-minutos', 30);
  await setParameter('ponto.tolerancia-atraso-diaria-minutos', 30);
  const relaxed = await (await get('dp.ficticio', `/api/ponto/colaboradores/${first.id}?de=2026-11-09&ate=2026-11-09`)).json();
  assert.deepEqual(
    relaxed.dias[0].ocorrencias.map((item) => item.tipo),
    ['marcacoes-impares'],
  );
});

test('PTO-TC-062 MySQL: CSV fictício da ponte do FLIT (empresa escolhida) → DP aprova; relatório VA/VT × presença com a regra como parâmetro', async () => {
  const people = await database.prisma.$queryRawUnsafe(
    "SELECT `id`, `cpf` FROM `collaborators` WHERE `company_code` = 'FIC-01' AND `status` <> 'terminated' ORDER BY `id` LIMIT 2",
  );
  const [first, second] = people;
  // 2026-11-11 (quarta): os dois marcam entrada e saída
  const content = [
    'cpf;data;hora',
    `${first.cpf};11/11/2026;08:00`,
    `${first.cpf};11/11/2026;17:00`,
    `${second.cpf};11/11/2026;08:00`,
    `${second.cpf};11/11/2026;17:00`,
  ].join('\r\n');
  const noCompany = await (await raw('rh.ficticio', '/api/ponto/arquivos?origem=ficticio', 'text/csv', content)).json();
  assert.deepEqual([noCompany.tipo, noCompany.ok, noCompany.erros[0].codigo], ['FLIT', false, 'company-required']);
  assert.equal((await raw('rh.ficticio', '/api/ponto/arquivos?origem=flit&empresa=FIC-01', 'text/csv', content)).status, 422);
  const preview = await (await raw('rh.ficticio', '/api/ponto/arquivos?origem=ficticio&empresa=FIC-01', 'text/csv', content)).json();
  assert.deepEqual([preview.ok, preview.empresa, preview.totais.new, preview.totais.linked], [true, 'FIC-01', 4, 4]);
  await approve(
    'dp.ficticio',
    await accepted(await raw('rh.ficticio', '/api/ponto/arquivos?origem=ficticio&empresa=FIC-01&enviar=1', 'text/csv', content)),
  );
  const [{ total }] = await database.prisma.$queryRawUnsafe("SELECT COUNT(*) AS total FROM `time_punches` WHERE `source_kind` = 'flit'");
  assert.equal(Number(total), 4);

  // relatório × presença: só com a permissão própria; sem a regra (ON2-14), sem coluna de benefício
  assert.equal((await get('dp.ficticio', '/api/beneficios/presenca?mes=2026-11')).status, 403);
  const profiles = Object.fromEntries((await database.prisma.profile.findMany()).map((profile) => [profile.code, profile.id]));
  await database.prisma.grant.create({ data: { profileId: profiles.DP, module: 'benefit-presence', action: 'view' } });
  const report = await (await get('dp.ficticio', '/api/beneficios/presenca?mes=2026-11')).json();
  assert.equal(report.mes, '2026-11');
  assert.equal(report.podeExportar, false);
  assert.ok(report.colunas.every((column) => !['va', 'refeicao', 'vt'].includes(column.chave)));
  assert.match(report.regras.nota, /VA/);
  assert.equal(report.itens.find((item) => item.id === first.id).marcacao, 3); // 09, 10 e 11 de novembro
  assert.equal((await get('dp.ficticio', '/api/beneficios/presenca.csv?mes=2026-11')).status, 403);

  await setParameter('beneficios.va-dias', 'Dias com marcação');
  const withRule = await (await get('dp.ficticio', '/api/beneficios/presenca?mes=2026-11')).json();
  assert.ok(withRule.colunas.some((column) => column.chave === 'va'));
  assert.equal(withRule.itens.find((item) => item.id === first.id).va, 3);
  assert.equal((await get('dp.ficticio', '/api/beneficios/presenca?mes=2026-13')).status, 400);
});

test('PTO-TC-061 sem colunas proibidas nas tabelas do ponto (P4/LGPD: sem nome, foto, biometria nem texto livre)', async () => {
  const rows = await database.prisma.$queryRawUnsafe(
    "SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('time_justifications')",
  );
  assert.ok(rows.length > 0);
  for (const { c } of rows) assert.doesNotMatch(String(c), /name|nome|photo|foto|template|biometr|note|texto|cpf/i);
});
