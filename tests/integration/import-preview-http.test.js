// F40 fase A sobre a composição REAL (composition.js), Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca Development).
// Prévia sem gravação; a comparação da chave no arquivo segue a collation REAL da chave (contrato memória × MySQL);
// fora de dev/teste a importação responde 503. Arquivos e usuários FICTÍCIOS; senha gerada no teste.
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
import { caseInsensitiveKey } from '../../src/server/core/shared/values.js';
import { seedFictitiousUsers } from '../../scripts/lib/fictitious-users.js';
import { approveSent } from '../helpers/approval-http.js';
import { seedFictitiousRegimeTags } from '../../scripts/lib/fictitious-hr-registers.js';
import { seedFictitiousCostCenterCopy } from '../../scripts/lib/fictitious-collaborators.js';
import { payrollFields } from '../helpers/collaborator-fixtures.js';

let database;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const HEADER = 'cpf;código da empresa;nome;centro de custo;departamento;turno;matrícula;admissão;função;vínculo;unidade;situação';
// Colunas da folha (b2) pela matrícula: mesma matrícula (sem diferenciar maiúsculas) → mesmo CPF fictício. Uma linha
// [texto, empresa] troca o código da empresa.
const cpfByRegistration = new Map();
const payrollOf = (registration) => {
  const folded = registration.trim().toLowerCase();
  if (!cpfByRegistration.has(folded)) cpfByRegistration.set(folded, 600 + cpfByRegistration.size);
  return payrollFields(cpfByRegistration.get(folded), { name: 'Pessoa Fictícia' });
};
const withPayroll = (line, companyCode = 'FIC-01') => {
  const fields = payrollOf(line.split(';')[0]);
  return [fields.cpf, companyCode, fields.name, fields.costCenter, fields.department, fields.shift, line].join(';');
};
const file = (...lines) =>
  Buffer.from([HEADER, ...lines.map((line) => (Array.isArray(line) ? withPayroll(...line) : withPayroll(line)))].join('\r\n'), 'utf8');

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
  const upload = async (login, bytes) =>
    fetch(`${base}/api/importacoes/colaboradores/previa`, {
      method: 'POST',
      headers: {
        'content-type': 'text/csv',
        origin: base,
        'x-nome-arquivo': encodeURIComponent('ficticio.csv'),
        cookie: await cookieOf(login),
      },
      body: bytes,
    });
  try {
    await run({ get, send, upload, approve: async (sent) => approveSent(base, sent, [await cookieOf('dp.ficticio')]) });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const count = async (table) => Number((await database.prisma.$queryRawUnsafe(`SELECT COUNT(*) AS n FROM \`${table}\``))[0].n);

test('F40-TC-060 contrato: a regra da chave do importador (memória) é a mesma da collation real da chave (MySQL)', async () => {
  const pairs = [
    ['FIC-1', 'fic-1'],
    ['FIC-Á', 'fic-á'],
    ['FIC-A', 'FIC-Á'],
    ['FIC-Ç', 'FIC-C'],
    ['FIC-ÿ', 'FIC-Ÿ'],
    ['abc', 'ABC'],
    ['FIC-1', 'FIC-1 '],
  ];
  for (const [left, right] of pairs) {
    const [{ same }] = await database.prisma.$queryRawUnsafe(
      'SELECT (CAST(? AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_0900_as_ci = CAST(? AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_0900_as_ci) AS same',
      left,
      right,
    );
    // Espaços nas pontas são removidos antes (normalização do cadastro): o par com espaço não chega a ser comparado assim.
    if (left.trim() !== left || right.trim() !== right) continue;
    assert.equal(caseInsensitiveKey(left) === caseInsensitiveKey(right), Number(same) === 1, `${left} × ${right}`);
  }
});

test('F40-TC-061 MySQL: prévia do RH (1.1-A1, Q-T1) não grava; repetição no arquivo e outra grafia contra o banco viram erro; igual vira aviso', async () => {
  await withApp('test', async ({ get, send, upload, approve }) => {
    const banco = payrollOf('FIC-BANCO');
    const created = await send('POST', '/api/colaboradores', 'rh.ficticio', {
      cpf: banco.cpf,
      empresa: 'FIC-01',
      nome: banco.name,
      centroCusto: banco.costCenter,
      departamento: banco.department,
      turno: banco.shift,
      matricula: 'FIC-BANCO',
      admissao: '2024-01-10',
      funcao: 'Conferente',
      vinculo: 'CLT',
      unidade: 'Unidade Fictícia',
      situacao: 'ativo',
    });
    await approve(created); // b1: o cadastro vira pedido; 1.1-A1 (T-11): o RH gera, o DP aprova
    const collaborators = await count('collaborators');
    const audit = await count('audit_entries');

    const response = await upload(
      'rh.ficticio',
      file(
        'FIC-BANCO;10/01/2024;Conferente;CLT;Unidade Fictícia;ativo',
        'FIC-N1;10/01/2024;Porteiro;CLT;;ativo',
        ['FIC-N1;11/01/2024;Porteiro;CLT;;ativo', 'fic-01'],
        'FIC-N2;12/01/2024;Porteiro;PJ;;afastado',
      ),
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.totais, { linhas: 4, novas: 1, jaCadastradas: 1, comErro: 2, linhasEmBranco: 0, colunasIgnoradas: 0 });
    const report = await (await get(`/api/importacoes/${body.id}/relatorio`, 'rh.ficticio')).json();
    assert.deepEqual(
      report.itens.map((item) => [item.linha, item.tipo, item.motivo.split(' (')[0]]),
      [
        [2, 'aviso', 'Já cadastrado, igual: não será importado de novo.'],
        [3, 'erro', 'Chave'],
        [4, 'erro', 'Chave'],
      ],
    );
    // Contra o banco (busca pela collation real da chave): só a grafia diferente → erro próprio.
    const spelling = await (
      await upload('rh.ficticio', file(['FIC-BANCO;10/01/2024;Conferente;CLT;Unidade Fictícia;ativo', 'fic-01']))
    ).json();
    const spellingReport = await (await get(`/api/importacoes/${spelling.id}/relatorio`, 'rh.ficticio')).json();
    assert.equal(spellingReport.itens[0].motivo, 'Chave (CPF + empresa) já cadastrada com outra grafia (maiúsculas/minúsculas).');
    assert.equal(await count('collaborators'), collaborators); // nada gravado
    assert.equal(await count('audit_entries'), audit); // prévia não é alteração de dado
    // 1.1-A1 (Q-T1): só o RH gera a carga; os demais (inclusive o DP, que aprova o lote) não importam.
    for (const login of ['admin.ficticio', 'dp.ficticio', 'gestor.ficticio', 'diretoria.ficticio']) {
      assert.equal((await upload(login, file('FIC-X;10/01/2024;Porteiro;CLT;;ativo'))).status, 403, login);
    }
  });
});

test('F40-TC-062 MySQL produção: a importação responde 503 (registro LGPD pendente) e nada é lido nem guardado', async () => {
  await withApp('production', async ({ upload }) => {
    const executions = await count('import_executions');
    const response = await upload('rh.ficticio', file('FIC-P;10/01/2024;Porteiro;CLT;;ativo'));
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /registro LGPD da carga ainda não existe/);
    assert.equal(await count('import_executions'), executions);
  });
});
