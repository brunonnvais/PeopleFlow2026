// 1.1-G2 — E-G2-TC-060: medição pedida pelo Bruno (condição 4, 30/10) com um envio FICTÍCIO no limite: 3 .zip, 60.000 arquivos,
// cerca de 250 MB compactados, 10.000 eventos comparados (300 S-2200 e 9.700 S-1200 dos 300 colaboradores do seed) e 50.000 de
// outros tipos (ignorados), sobre a composição REAL, Prisma e MySQL 8.4 (banco descartável pf_test_*; nunca Development).
// Nunca usa os .zip reais. Mede o tempo e o pico de memória do processo (servidor e cliente no mesmo processo; os .zip são
// montados antes da medição) e, à parte, só a leitura dos .zip; os números vão para o plano (seção 6).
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
import { PACKAGE_LIMITS, readEsocialPackages } from '../../src/server/adapters/esocial-xml/esocial-package.js';
import { FICTITIOUS_EMPLOYERS, s1200, s2200 } from '../../scripts/lib/esocial-samples.js';
import {
  FICTITIOUS_COMPANY_REGISTRY,
  fictitiousCollaborators,
  seedFictitiousCollaborators,
  seedFictitiousCompanies,
} from '../../scripts/lib/fictitious-collaborators.js';
import { seedFictitiousUsers } from '../../scripts/lib/fictitious-users.js';
import { buildZip } from '../../scripts/lib/zip-writer.js';

/** Limites do teste (plano 1.1-G2, seção 6): folga sobre o medido, para pegar regressão grande. */
const MAX_SECONDS = 300;
const MAX_EXTRA_MB = 1536;
const PEOPLE = 300;
const ZIPS = 3;
const COMPARED = PACKAGE_LIMITS.comparedFiles; // 10.000
const TOTAL_FILES = PACKAGE_LIMITS.entries; // 60.000
const OTHER = TOTAL_FILES - COMPARED; // 50.000
const OTHER_TYPES = ['evtPgtos', 'evtBasesTrab', 'evtIrrfBenef', 'evtCS', 'evtExclusao'];

let database;
let server;
let base;
const password = `Senha-${randomBytes(12).toString('base64url')}`;
const establishmentOf = Object.fromEntries(FICTITIOUS_COMPANY_REGISTRY.map((company) => [company.code, company.establishment]));
const people = fictitiousCollaborators(PEOPLE + 60)
  .filter(({ terminate }) => !terminate)
  .slice(0, PEOPLE)
  .map(({ input }) => input);

/** Os 60.000 arquivos fictícios em 3 .zip; os de outros tipos levam um texto aleatório (não comprime) para chegar a ~250 MB. */
function buildPackages() {
  const keyOf = (person) => ({
    cpf: person.cpf,
    employer: FICTITIOUS_EMPLOYERS[person.companyCode],
    establishment: establishmentOf[person.companyCode],
  });
  const compared = [];
  people.forEach((person, index) => {
    compared.push({
      name: `s2200-${index}.xml`,
      content: s2200({
        id: `ID-G2-A-${index}`,
        registration: person.registration,
        admissionDate: person.admissionDate,
        jobTitle: person.jobFunction,
        ...keyOf(person),
      }),
    });
  });
  for (let index = 0; compared.length < COMPARED; index += 1) {
    const person = people[index % PEOPLE];
    compared.push({
      name: `s1200-${index}.xml`,
      content: s1200({ id: `ID-G2-R-${index}`, registration: person.registration, period: '2026-09', ...keyOf(person) }),
    });
  }

  const pool = randomBytes(8 * 1024 * 1024).toString('base64'); // texto aleatório: cada arquivo pega um trecho diferente
  const filler = 6400;
  const other = Array.from({ length: OTHER }, (_, index) => {
    const element = OTHER_TYPES[index % OTHER_TYPES.length];
    const start = (index * 7919) % (pool.length - filler);
    return {
      name: `outros-${index}.xml`,
      content: `<?xml version="1.0" encoding="UTF-8"?>\n<eSocial xmlns="http://www.esocial.gov.br/schema/evt/${element}/v_S_01_03_00"><${element} Id="ID-G2-O-${index}"><obs>${pool.slice(start, start + filler)}</obs></${element}></eSocial>\n`,
    };
  });
  const all = [...compared, ...other];
  const perZip = Math.ceil(all.length / ZIPS);
  return Array.from({ length: ZIPS }, (_, part) => buildZip(all.slice(part * perZip, (part + 1) * perZip)));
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
  server.requestTimeout = 15 * 60 * 1000; // como src/server/index.js
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
  await database?.drop();
});

/** Executa medindo o tempo e o pico de memória (amostra a cada 20 ms). */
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

test('E-G2-TC-060 MySQL: 3 .zip, 60.000 arquivos, ~250 MB, 10.000 comparados numa checagem — tempo e memória dentro do limite', async () => {
  const zips = buildPackages();
  const total = zips.reduce((sum, zip) => sum + zip.length, 0);
  assert.ok(
    zips.every((zip) => zip.length <= PACKAGE_LIMITS.zipBytes),
    'cada .zip dentro de 100 MB',
  );
  assert.ok(total <= PACKAGE_LIMITS.requestBytes && total > 200 * 1024 * 1024, `${(total / 1024 / 1024).toFixed(1)} MB`);

  // só a leitura dos .zip (descompactar, separar e contar), sem HTTP nem comparação
  const read = await measure(async () => readEsocialPackages(zips));
  assert.equal(read.result.files.length, COMPARED);
  console.log(`E-G2-TC-060 leitura dos .zip: ${read.seconds.toFixed(1)} s; memória +${read.extraMb.toFixed(0)} MB`);
  read.result.files.length = 0; // libera antes da medição completa

  const cookie = (
    await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login: 'dp.ficticio', password }),
    })
  ).headers
    .getSetCookie()[0]
    .split(';')[0];
  const body = Buffer.concat(zips);
  const { result, seconds, extraMb } = await measure(async () => {
    const response = await fetch(`${base}/api/esocial/checagens/pacote`, {
      method: 'POST',
      headers: {
        'content-type': 'application/zip',
        origin: base,
        cookie,
        'x-tamanhos': zips.map((zip) => zip.length).join(','),
      },
      body,
    });
    return { status: response.status, body: await response.json() };
  });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.totais.arquivos, TOTAL_FILES);
  assert.deepEqual(result.body.totais.eventos, { s2200: PEOPLE, s2299: 0, s1200: COMPARED - PEOPLE });
  assert.equal(
    Object.values(result.body.totais.ignorados).reduce((sum, count) => sum + count, 0),
    OTHER,
  );
  assert.equal(result.body.competencia, '2026-09');
  assert.equal(result.body.totais.divergencias, 0);
  console.log(
    `E-G2-TC-060 envio completo: ${ZIPS} .zip, ${TOTAL_FILES.toLocaleString('pt-BR')} arquivos, ${(total / 1024 / 1024).toFixed(1)} MB compactados, ` +
      `${COMPARED.toLocaleString('pt-BR')} comparados — ${seconds.toFixed(1)} s; memória +${extraMb.toFixed(0)} MB`,
  );
  assert.ok(seconds <= MAX_SECONDS, `${seconds.toFixed(1)} s`);
  assert.ok(extraMb <= MAX_EXTRA_MB, `${extraMb.toFixed(0)} MB`);
});
