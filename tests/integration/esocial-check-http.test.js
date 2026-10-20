// F41 fase A sobre a composição REAL (composition.js), Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca Development).
// Checagem só na leitura: nada gravado no cadastro, nos eventos nem na auditoria; nenhum valor do S-1200 guardado (P-72);
// fora de dev/teste responde 503. XML e usuários FICTÍCIOS; senha gerada no teste.
import { cnpjCheckDigits } from '../../src/server/core/companies/inscriptions.js';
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
import { esocialSamples } from '../../scripts/lib/esocial-samples.js';
import {
  seedFictitiousCostCenterCopy,
  fictitiousCollaborators,
  seedFictitiousCompanies,
} from '../../scripts/lib/fictitious-collaborators.js';
import { seedFictitiousUsers } from '../../scripts/lib/fictitious-users.js';
import { seedFictitiousRegimeTags } from '../../scripts/lib/fictitious-hr-registers.js';
import { approveSent } from '../helpers/approval-http.js';

let database;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const samples = Object.fromEntries(esocialSamples().map((sample) => [sample.folder, sample]));
const payload = (folder) => ({
  arquivos: samples[folder].files.map(({ name, bytes }) => ({ nome: name, conteudo: bytes.toString('base64') })),
});

before(async () => {
  database = await createTestDatabase();
  await seedFictitiousCostCenterCopy({ prisma: database.prisma, environment: 'test' }); // QA da C: o cadastro escolhe da cópia
  await seedFictitiousRegimeTags({ prisma: database.prisma, environment: 'test' }); // 1.1-B (46): PJ e Terceiro
  const context = createPrismaContext(database.prisma);
  await seedFictitiousUsers({
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    password,
    newId: randomUUID,
  });
  await seedFictitiousCompanies({ prisma: database.prisma, environment: 'test' }); // b8: FIC-01/FIC-02 × raízes de CNPJ fictícias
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
  const send = async (method, path, login, body) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: base, cookie: await cookieOf(login) },
      body: JSON.stringify(body),
    });
  try {
    // Cada sessão decide só as etapas que pode: o DP aprova o cadastro do RH (1.1-A1, T-11); o RH, as empresas do DP (D51).
    const approvers = async () => [await cookieOf('dp.ficticio'), await cookieOf('rh.ficticio')];
    await run({ get, send, approve: async (sent) => approveSent(base, sent, await approvers()) });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const count = async (table) => Number((await database.prisma.$queryRawUnsafe(`SELECT COUNT(*) AS n FROM \`${table}\``))[0].n);
const counts = async () => ({
  collaborators: await count('collaborators'),
  events: await count('esocial_events'),
  audit: await count('audit_entries'),
});

test('F41-TC-060 MySQL: checagem do DP aponta a divergência e NÃO grava cadastro, eventos nem auditoria; sem valores guardados', async () => {
  await withApp('test', async ({ get, send, approve }) => {
    const { input } = fictitiousCollaborators(4)[3]; // F-0004, como no seed fictício
    const created = await send('POST', '/api/colaboradores', 'rh.ficticio', {
      cpf: input.cpf,
      empresa: input.companyCode,
      nome: input.name,
      centroCusto: input.costCenter,
      departamento: input.department,
      turno: input.shift,
      matricula: input.registration,
      admissao: input.admissionDate,
      funcao: input.jobFunction,
      vinculo: input.employmentType,
      unidade: input.unit,
      situacao: 'ativo',
    });
    await approve(created); // b1: o cadastro vira pedido; 1.1-A1 (T-11): o RH gera, o DP aprova
    const before = await counts();

    const response = await send('POST', '/api/esocial/checagens', 'dp.ficticio', payload('04-funcao-diferente'));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.totais.divergencias, 1);
    const report = await (await get(`/api/esocial/checagens/${body.id}/relatorio`, 'dp.ficticio')).json();
    assert.deepEqual(
      report.itens.map((item) => [item.tipo, item.matricula]),
      [['divergencia', 'F-0004']],
    );
    assert.deepEqual(await counts(), before); // nada gravado

    await send('POST', '/api/esocial/checagens', 'dp.ficticio', payload('06-salario-pendente-p28'));
    const stored = JSON.stringify(
      await database.prisma.$queryRawUnsafe(
        "SELECT CAST(`rows` AS CHAR) AS r, CAST(`totals` AS CHAR) AS t FROM `import_executions` WHERE `layout` = 'esocial-checagem'",
      ),
    );
    for (const forbidden of ['1234.56', '2345.67', '321.09', '12345678900', 'Pessoa Fictícia']) {
      assert.ok(!stored.includes(forbidden), forbidden);
    }

    for (const login of ['admin.ficticio', 'rh.ficticio', 'gestor.ficticio', 'diretoria.ficticio']) {
      assert.equal((await send('POST', '/api/esocial/checagens', login, payload('04-funcao-diferente'))).status, 403, login);
    }
  });
});

test('F41-TC-061 MySQL produção: a checagem responde 503 (registro LGPD pendente) e nada é guardado', async () => {
  await withApp('production', async ({ send }) => {
    const checks = await count('import_executions');
    const response = await send('POST', '/api/esocial/checagens', 'dp.ficticio', payload('04-funcao-diferente'));
    assert.equal(response.status, 503);
    assert.equal(await count('import_executions'), checks);
  });
});

test('B8-TC-050 MySQL: empresa do grupo pedida pelo DP e aprovada pelo RH fica no banco; a checagem passa a usá-la', async () => {
  await withApp('test', async ({ get, send, approve }) => {
    const { versao } = await (await get('/api/empresas', 'dp.ficticio')).json();
    // 1.1-A14: pelo CNPJ completo do estabelecimento (fictício, dígitos corretos).
    const base = '999999980001';
    const sent = await send('PUT', '/api/empresas', 'dp.ficticio', {
      codigo: 'FIC-08',
      nome: 'Empresa Fictícia 08',
      tipoEmpregador: 'cnpj',
      cnpj: `${base}${cnpjCheckDigits(base)}`,
      versao,
    });
    assert.equal(sent.status, 202);
    await approve(sent);
    const [stored] = await database.prisma.$queryRawUnsafe("SELECT `value` FROM `parameter_values` WHERE `key` = 'companies.registry'");
    assert.deepEqual(
      stored.value.companies.map((company) => company.code),
      ['FIC-01', 'FIC-02', 'FIC-03', 'FIC-04', 'FIC-05', 'FIC-06', 'FIC-07', 'FIC-08'],
    );
    const added = stored.value.companies.find((company) => company.code === 'FIC-08');
    assert.deepEqual(
      [added.cnpjRoot, added.establishmentType, added.establishment],
      ['99999998', 'cnpj', `${base}${cnpjCheckDigits(base)}`],
    );
    // Matriz e filial com a mesma raiz e o XML sem estabelecimento: "empresa ambígua" (aviso, não comparado).
    const ambiguous = await send('POST', '/api/esocial/checagens', 'dp.ficticio', payload('18-raiz-com-dois-codigos-sem-estabelecimento'));
    assert.deepEqual([(await ambiguous.json()).totais.avisos], [1]);
    const unknown = await send('POST', '/api/esocial/checagens', 'dp.ficticio', payload('12-empresa-sem-codigo'));
    assert.equal((await unknown.json()).totais.recusados, 1); // 99999999 continua sem código
  });
});

test('B8-TC-051 MySQL (QA da A14): matriz e filial pedidas em sequência, antes de qualquer aprovação; aprovadas fora de ordem; as duas ficam', async () => {
  await withApp('test', async ({ get, send, approve }) => {
    const { versao } = await (await get('/api/empresas', 'dp.ficticio')).json();
    const cnpjOf = (base) => `${base}${cnpjCheckDigits(base)}`;
    // Raiz fictícia nova (99999997): a matriz e a filial vão para a fila uma atrás da outra.
    const matriz = await send('PUT', '/api/empresas', 'dp.ficticio', {
      codigo: 'FIC-09',
      nome: 'Fictícia 09 (matriz)',
      tipoEmpregador: 'cnpj',
      cnpj: cnpjOf('999999970001'),
      versao,
    });
    assert.equal(matriz.status, 202);
    const filial = await send('PUT', '/api/empresas', 'dp.ficticio', {
      codigo: 'FIC-10',
      nome: 'Fictícia 09 (filial)',
      tipoEmpregador: 'cnpj',
      cnpj: cnpjOf('999999970002'),
      versao,
    });
    assert.equal(filial.status, 202, 'a trava é por código: a filial não espera a matriz');
    // O mesmo código de novo, com o primeiro pedido pendente: esse sim espera (P-92).
    const again = await send('PUT', '/api/empresas', 'dp.ficticio', {
      codigo: 'FIC-09',
      nome: 'Fictícia 09 (outra)',
      tipoEmpregador: 'cnpj',
      cnpj: cnpjOf('999999970003'),
      versao,
    });
    assert.equal(again.status, 409);
    // Aprovadas fora de ordem (a filial antes): cada pedido aplica só o próprio código sobre a lista atual.
    await approve(filial);
    await approve(matriz);
    const [stored] = await database.prisma.$queryRawUnsafe("SELECT `value` FROM `parameter_values` WHERE `key` = 'companies.registry'");
    const byCode = Object.fromEntries(stored.value.companies.map((company) => [company.code, company]));
    assert.deepEqual([byCode['FIC-09']?.establishment, byCode['FIC-10']?.establishment], [cnpjOf('999999970001'), cnpjOf('999999970002')]);
    assert.equal(byCode['FIC-09'].cnpjRoot, byCode['FIC-10'].cnpjRoot);
  });
});
