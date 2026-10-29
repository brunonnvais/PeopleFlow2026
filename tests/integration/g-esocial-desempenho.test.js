// 1.1-G — E-G-TC-060: desempenho da checagem eSocial com 600 XML numa só checagem, sobre a composição REAL, Prisma e MySQL 8.4
// (banco descartável pf_test_*; nunca Development). 300 colaboradores FICTÍCIOS (seed) e, para cada um, S-2200 e S-1200; 3
// divergências de propósito (função trocada). Duas formas de envio: XML soltos (JSON) e o .zip do portal (os mesmos 600 + 600
// eventos de outros tipos, ignorados). Mede tempo e memória (pico do processo); os números vão para o plano (seção 5).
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
import { FICTITIOUS_EMPLOYERS, s1200, s2200 } from '../../scripts/lib/esocial-samples.js';
import {
  FICTITIOUS_COMPANY_REGISTRY,
  fictitiousCollaborators,
  seedFictitiousCollaborators,
  seedFictitiousCompanies,
} from '../../scripts/lib/fictitious-collaborators.js';
import { seedFictitiousUsers } from '../../scripts/lib/fictitious-users.js';
import { buildZip } from '../../scripts/lib/zip-writer.js';

/** Limites do teste (plano 1.1-G, seção 3). */
const MAX_SECONDS = 60;
const MAX_EXTRA_MB = 512;
const PEOPLE = 300;
const DIVERGENT = 3;

let database;
let server;
let base;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const establishmentOf = Object.fromEntries(FICTITIOUS_COMPANY_REGISTRY.map((company) => [company.code, company.establishment]));

/** 300 pessoas ativas do seed (os desligados ficam de fora: dariam "desligado sem S-2299"). */
const people = fictitiousCollaborators(PEOPLE + 60)
  .filter(({ terminate }) => !terminate)
  .slice(0, PEOPLE)
  .map(({ input }) => input);

function eventsOf() {
  return people.flatMap((person, index) => {
    const key = {
      cpf: person.cpf,
      employer: FICTITIOUS_EMPLOYERS[person.companyCode],
      establishment: establishmentOf[person.companyCode],
    };
    const jobTitle = index < DIVERGENT ? `${person.jobFunction} (diferente)` : person.jobFunction;
    return [
      {
        name: `s2200-${person.registration}.xml`,
        bytes: Buffer.from(
          s2200({ id: `ID-G-A-${index}`, registration: person.registration, admissionDate: person.admissionDate, jobTitle, ...key }),
        ),
      },
      {
        name: `s1200-${person.registration}.xml`,
        bytes: Buffer.from(s1200({ id: `ID-G-R-${index}`, registration: person.registration, ...key })),
      },
    ];
  });
}

before(async () => {
  database = await createTestDatabase();
  const context = createPrismaContext(database.prisma);
  await seedFictitiousUsers({
    access: createPrismaAccessStore(context),
    credentials: createPrismaCredentialStore(context),
    password,
    newId: randomUUID,
  });
  await seedFictitiousCompanies({ prisma: database.prisma, environment: 'test' });
  const idOf = async (login) => (await database.prisma.user.findUnique({ where: { login } })).id;
  await seedFictitiousCollaborators({
    prisma: database.prisma,
    environment: 'test',
    rhUserId: await idOf('rh.ficticio'),
    dpUserId: await idOf('dp.ficticio'),
    count: PEOPLE + 60,
  });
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

async function session() {
  const response = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ login: 'dp.ficticio', password }),
  });
  return response.headers.getSetCookie()[0].split(';')[0];
}

/** Executa o envio medindo o tempo e o pico de memória (amostra a cada 20 ms). */
async function measure(run) {
  global.gc?.();
  const start = process.memoryUsage().rss;
  let peak = start;
  const sampler = setInterval(() => {
    peak = Math.max(peak, process.memoryUsage().rss);
  }, 20);
  const began = performance.now();
  try {
    const result = await run();
    return {
      result,
      seconds: (performance.now() - began) / 1000,
      extraMb: (Math.max(peak, process.memoryUsage().rss) - start) / 1024 / 1024,
    };
  } finally {
    clearInterval(sampler);
  }
}

async function divergencesOf(cookie, id) {
  const report = await (
    await fetch(`${base}/api/esocial/checagens/${id}/relatorio?filtro.tipo=divergencia&tamanho=25`, { headers: { cookie } })
  ).json();
  return report.itens.map((item) => item.ocorrencia);
}

test('E-G-TC-060 MySQL: 600 XML soltos numa só checagem — tempo e memória dentro do limite; as 3 divergências', async () => {
  const cookie = await session();
  const files = eventsOf();
  assert.equal(files.length, 600);
  const { result, seconds, extraMb } = await measure(async () => {
    const response = await fetch(`${base}/api/esocial/checagens`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base, cookie },
      body: JSON.stringify({ arquivos: files.map(({ name, bytes }) => ({ nome: name, conteudo: bytes.toString('base64') })) }),
    });
    return { status: response.status, body: await response.json() };
  });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.deepEqual(result.body.totais.eventos, { s2200: 300, s2299: 0, s1200: 300 });
  assert.equal(result.body.totais.divergencias, DIVERGENT);
  assert.equal((await divergencesOf(cookie, result.body.id)).length, DIVERGENT);
  console.log(`E-G-TC-060 soltos: 600 XML em ${seconds.toFixed(1)} s; memória +${extraMb.toFixed(0)} MB`);
  assert.ok(seconds <= MAX_SECONDS, `${seconds.toFixed(1)} s`);
  assert.ok(extraMb <= MAX_EXTRA_MB, `${extraMb.toFixed(0)} MB`);
});

test('E-G-TC-061 MySQL: o .zip com os 600 comparados + 600 de outros tipos — mesmo resultado; ignorados por tipo; dentro do limite', async () => {
  const cookie = await session();
  const other = (element, index) =>
    `<?xml version="1.0" encoding="UTF-8"?>\n<eSocial xmlns="http://www.esocial.gov.br/schema/evt/${element}/v_S_01_03_00"><${element} Id="ID-G-O-${element}-${index}"/></eSocial>\n`;
  const zip = buildZip([
    ...eventsOf().map(({ name, bytes }) => ({ name: `eventos/${name}`, content: bytes })),
    ...people.map((_, index) => ({ name: `eventos/s1210-${index}.xml`, content: other('evtPgtos', index) })),
    ...people.map((_, index) => ({ name: `eventos/s2206-${index}.xml`, content: other('evtAltContratual', index) })),
  ]);
  const { result, seconds, extraMb } = await measure(async () => {
    const response = await fetch(`${base}/api/esocial/checagens/pacote`, {
      method: 'POST',
      headers: { 'content-type': 'application/zip', origin: base, cookie, 'x-nome-arquivo': 'pacote-g.zip' },
      body: zip,
    });
    return { status: response.status, body: await response.json() };
  });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.totais.arquivos, 1200);
  assert.deepEqual(result.body.totais.eventos, { s2200: 300, s2299: 0, s1200: 300 });
  assert.deepEqual(result.body.totais.ignorados, { 'S-1210': 300, 'S-2206': 300 });
  assert.equal(result.body.totais.divergencias, DIVERGENT);
  console.log(
    `E-G-TC-061 .zip: 1.200 arquivos (${(zip.length / 1024).toFixed(0)} KB) em ${seconds.toFixed(1)} s; memória +${extraMb.toFixed(0)} MB`,
  );
  assert.ok(seconds <= MAX_SECONDS, `${seconds.toFixed(1)} s`);
  assert.ok(extraMb <= MAX_EXTRA_MB, `${extraMb.toFixed(0)} MB`);
});
