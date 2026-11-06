// 1.1-B2 (D26 respondida, 22/10) — Adaptador da API do Vértice contra um Vértice FICTÍCIO (servidor HTTP local), conversão do
// formato real (fuso de São Paulo, data vazia, situação), configuração. Credenciais geradas no teste (nada no Git).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { createVerticeCostCenterSource } from '../../src/server/adapters/cost-centers/vertice-cost-center-source.js';
import { instantToLocal, localToInstant, toContractItem } from '../../src/server/adapters/cost-centers/vertice-format.js';
import { parseCostCenter, SourceUnavailableError } from '../../src/server/core/cost-centers/cost-center-contract.js';
import { createSimulatedCostCenterSource } from '../../src/server/adapters/cost-centers/simulated-cost-center-source.js';
import { loadConfig } from '../../src/server/config.js';
import { createCostCenterSync } from '../../src/server/core/cost-centers/cost-center-sync.js';
import { createMemoryCostCenterStore } from '../../src/server/adapters/memory/memory-cost-center-store.js';
import { createAccessWorld } from '../helpers/access-world.js';

const USER = 'leitura.ficticia';
const SECRET = `Senha-${randomBytes(9).toString('base64url')}`;

const realItem = (overrides = {}) => ({
  codigo: '01.02.03.04',
  empresaCodigo: '01',
  empresaNome: 'Empresa Fictícia',
  filialCodigo: '02',
  filialNome: 'Filial Fictícia',
  filialCnpj: '00000001000100',
  localCodigo: '03',
  localNome: 'Local Fictício',
  atividadeCodigo: '04',
  atividadeNome: 'Atividade Fictícia',
  situacao: 'ativo',
  ultimaAlteracao: '2026-10-22T09:30:00',
  ...overrides,
});

/** Vértice fictício: guarda as chamadas; o comportamento de cada rodada é configurável. */
async function fakeVertice(behavior = {}) {
  const calls = [];
  let tokens = 0;
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    calls.push({ method: request.method, url: request.url, auth: request.headers.authorization ?? null, body });
    const reply = (status, json) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(json));
    if (request.url === '/api/generate-token' && request.method === 'POST') {
      const credentials = JSON.parse(body || '{}');
      if (credentials.name !== USER || credentials.password !== SECRET) return reply(401, { message: 'credencial inválida' });
      tokens += 1;
      return reply(200, { token: `token-ficticio-${tokens}` });
    }

    if (request.url.startsWith('/api/cost-centers/leitura') && request.method === 'GET') {
      const custom = behavior.read?.(request, calls);
      if (custom) return reply(custom.status, custom.json);
      if (request.headers.authorization !== `Bearer token-ficticio-${tokens}`) return reply(401, { message: 'token inválido' });
      return reply(200, { code: 200, message: 'ok', data: behavior.data ?? [realItem()] });
    }

    return reply(404, {});
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  return { baseUrl, calls, close: () => new Promise((resolve) => server.close(resolve)) };
}

test('B2-TC-001 horário de São Paulo: local → instante (−3 h) e volta; data inexistente ou formato errado → null', () => {
  assert.equal(localToInstant('2026-10-22T09:30:00').toISOString(), '2026-10-22T12:30:00.000Z');
  assert.equal(localToInstant('2026-10-22T09:30:00.5').toISOString(), '2026-10-22T12:30:00.500Z');
  assert.equal(instantToLocal('2026-10-22T12:30:00.999Z'), '2026-10-22T09:30:00');
  assert.equal(instantToLocal('2026-01-01T02:00:00.000Z'), '2025-12-31T23:00:00'); // virada do dia
  for (const bad of ['2026-02-31T10:00:00', '22/10/2026 09:30', '2026-10-22 09:30:00', '', null]) assert.equal(localToInstant(bad), null);
});

test('B2-TC-002 item real → contrato: campos, situação em minúsculas, data local; sem data aceita (só na completa); código só com dígitos', () => {
  const parsed = parseCostCenter(toContractItem(realItem()));
  assert.equal(parsed.ok, true);
  assert.deepEqual(
    [parsed.record.code, parsed.record.branchCode, parsed.record.locationName, parsed.record.status, parsed.record.sourceUpdatedAt],
    ['01.02.03.04', '02', 'Local Fictício', 'ATIVO', '2026-10-22T12:30:00.000Z'],
  );
  assert.equal(parseCostCenter(toContractItem(realItem({ situacao: 'inativo' }))).record.status, 'INATIVO');
  assert.equal(parseCostCenter(toContractItem(realItem({ ultimaAlteracao: null }))).record.sourceUpdatedAt, null);
  assert.equal(
    parseCostCenter(
      toContractItem(realItem({ codigo: '1.2.3.4', empresaCodigo: '1', filialCodigo: '2', localCodigo: '3', atividadeCodigo: '4' })),
    ).ok,
    true,
  );
  assert.match(parseCostCenter(toContractItem(realItem({ situacao: 'suspenso' }))).reason, /ativo ou inativo/);
  assert.match(parseCostCenter(toContractItem(realItem({ ultimaAlteracao: '22/10/2026' }))).reason, /Data/);
  assert.match(parseCostCenter(toContractItem(realItem({ codigo: '01.02.03.0A' }))).reason, /só dígitos/);
  assert.match(parseCostCenter(toContractItem(realItem({ codigo: '01.02.03.05' }))).reason, /não bate/);
});

test('B2-TC-003 leitura: token pedido uma vez e reaproveitado; "alteradoDesde" no horário local; lista completa sem o parâmetro', async () => {
  const vertice = await fakeVertice();
  try {
    const source = createVerticeCostCenterSource({ baseUrl: vertice.baseUrl, user: USER, password: SECRET });
    const full = await source.list({ since: null, page: 1 });
    assert.equal(full.total, 1);
    assert.equal(full.items[0].alteradoEm, '2026-10-22T12:30:00.000Z');
    assert.deepEqual(await source.list({ since: null, page: 2 }), { items: [], total: 0 }); // sem paginação
    await source.list({ since: '2026-10-22T12:30:00.000Z', page: 1 });
    const reads = vertice.calls.filter((call) => call.method === 'GET');
    assert.deepEqual(
      reads.map((call) => call.url),
      ['/api/cost-centers/leitura', '/api/cost-centers/leitura?alteradoDesde=2026-10-22T09:30:00'],
    );
    assert.equal(vertice.calls.filter((call) => call.url === '/api/generate-token').length, 1);
  } finally {
    await vertice.close();
  }
});

test('B2-TC-004 token recusado (401) → um novo login e nova leitura; credencial errada → origem indisponível, sem a senha nem o token na mensagem', async () => {
  let refusals = 1;
  const vertice = await fakeVertice({ read: () => (refusals-- > 0 ? { status: 401, json: { message: 'expirado' } } : null) });
  try {
    const source = createVerticeCostCenterSource({ baseUrl: vertice.baseUrl, user: USER, password: SECRET });
    assert.equal((await source.list({ since: null, page: 1 })).total, 1);
    assert.equal(vertice.calls.filter((call) => call.url === '/api/generate-token').length, 2);

    const wrong = createVerticeCostCenterSource({ baseUrl: vertice.baseUrl, user: USER, password: `${SECRET}x` });
    await assert.rejects(wrong.list({ since: null, page: 1 }), (error) => {
      assert.ok(error instanceof SourceUnavailableError);
      assert.match(error.message, /acesso foi recusado/);
      assert.ok(!error.message.includes(SECRET) && !error.message.includes('token-ficticio'));
      return true;
    });
  } finally {
    await vertice.close();
  }
});

test('B2-TC-005 envelope: code ≠ 200, sem "data", HTTP 500 ou fora do ar → origem indisponível (a sincronização registra e tenta depois)', async () => {
  for (const [read, pattern] of [
    [() => ({ status: 200, json: { code: 500, message: 'erro interno do Vértice', data: null } }), /code 500/],
    [() => ({ status: 200, json: { code: 200, message: 'ok' } }), /"data"/],
    [() => ({ status: 500, json: {} }), /HTTP 500/],
  ]) {
    const vertice = await fakeVertice({ read });
    try {
      const source = createVerticeCostCenterSource({ baseUrl: vertice.baseUrl, user: USER, password: SECRET });
      await assert.rejects(
        source.list({ since: null, page: 1 }),
        (error) => error instanceof SourceUnavailableError && pattern.test(error.message),
      );
    } finally {
      await vertice.close();
    }
  }

  const offline = createVerticeCostCenterSource({ baseUrl: 'http://127.0.0.1:9', user: USER, password: SECRET, timeoutMs: 2000 });
  await assert.rejects(offline.list({ since: null, page: 1 }), SourceUnavailableError);
});

test('B2-TC-006 o simulador gera o formato real (código 01.02.03.04, situação e data local) e passa pela mesma conversão', async () => {
  const simulator = createSimulatedCostCenterSource({ clock: () => new Date('2026-10-22T15:00:00.000Z') });
  const { items, total } = await simulator.list({ since: null, page: 1 });
  assert.equal(total, 12);
  assert.ok(items.every((value) => /^\d{2}\.\d{2}\.\d{2}\.\d{2}$/.test(value.codigo)));
  assert.ok(items.every((value) => parseCostCenter(value).ok));
  assert.equal(items.filter((value) => value.situacao === 'INATIVO').length, 2);
  const code = simulator.simulate('incluir');
  assert.equal(code, '01.01.01.06');
  const changed = await simulator.list({ since: '2026-10-22T15:00:00.000Z', page: 1 });
  assert.deepEqual(
    changed.items.map((value) => value.codigo),
    [code],
  );
});

test('B2-TC-007 configuração: PF_VERTICE_URL preenchido liga o Vértice; usuário e senha obrigatórios; https fora de dev/teste; endereço com ou sem o caminho da leitura', () => {
  const homolog = (extra) => ({
    PF_ENV: 'homologacao',
    PF_DB_NAME: 'pf_homolog',
    PF_PUBLIC_ORIGIN: 'https://homolog.exemplo:8443',
    ...extra,
  });
  const full = {
    PF_VERTICE_URL: 'https://corp-hmg-api.serbom.com.br/api/cost-centers/leitura',
    PF_VERTICE_USUARIO: USER,
    PF_VERTICE_SENHA: SECRET,
  };
  const config = loadConfig(homolog(full));
  assert.equal(config.costCenterSource, 'vertice');
  assert.equal(config.vertice.baseUrl, 'https://corp-hmg-api.serbom.com.br');
  assert.equal(
    loadConfig(homolog({ ...full, PF_VERTICE_URL: 'https://corp-hmg-api.serbom.com.br/' })).vertice.baseUrl,
    'https://corp-hmg-api.serbom.com.br',
  );
  assert.equal(loadConfig(homolog({})).costCenterSource, null); // sem o Vértice: sincronização desligada
  for (const [extra, pattern] of [
    [{ PF_VERTICE_SENHA: '' }, /PF_VERTICE_USUARIO e PF_VERTICE_SENHA/],
    [{ PF_VERTICE_URL: 'http://corp-hmg-api.serbom.com.br' }, /https/],
    [{ PF_VERTICE_URL: 'não é endereço' }, /PF_VERTICE_URL/],
  ]) {
    assert.throws(
      () => loadConfig(homolog({ ...full, ...extra })),
      (error) => pattern.test(error.message) && !error.message.includes(SECRET),
    );
  }
});

test('B2-TC-008 (revisão) formatos prováveis do real: fração com 7 casas, fuso explícito, hora inválida; código numérico; CNPJ com pontuação', () => {
  assert.equal(localToInstant('2026-10-22T09:30:00.1234567').toISOString(), '2026-10-22T12:30:00.123Z');
  assert.equal(localToInstant('2026-10-22T12:30:00Z').toISOString(), '2026-10-22T12:30:00.000Z'); // fuso explícito: vale o que veio
  assert.equal(localToInstant('2026-10-22T09:30:00-03:00').toISOString(), '2026-10-22T12:30:00.000Z');
  assert.equal(localToInstant('2026-10-22T10:60:00'), null);
  const numeric = parseCostCenter(
    toContractItem(realItem({ codigo: '1.2.3.4', empresaCodigo: 1, filialCodigo: 2, localCodigo: 3, atividadeCodigo: 4 })),
  );
  assert.deepEqual([numeric.ok, numeric.record?.companyCode], [true, '1']);
  const punctuated = parseCostCenter(toContractItem(realItem({ filialCnpj: '00.000.001/0001-00' })));
  assert.deepEqual([punctuated.ok, punctuated.record?.branchCnpj], [true, '00000001000100']);
});

test('B2-TC-009 (revisão) login: 201 e token em texto puro aceitos; 2xx sem token = mensagem própria (não "senha errada")', async () => {
  for (const [status, text, ok] of [
    [201, JSON.stringify({ token: randomBytes(12).toString('base64url') }), true],
    [200, 'eyJhbGciOiJIUzI1NiJ9.ficticio.assinatura', true],
    [200, JSON.stringify({ outra: 'coisa' }), false],
  ]) {
    const transport = async (options) =>
      options.path.endsWith('generate-token')
        ? { status, text }
        : { status: 200, text: JSON.stringify({ code: 200, message: 'ok', data: [realItem()] }) };
    const source = createVerticeCostCenterSource({ baseUrl: 'https://vertice.exemplo', user: USER, password: SECRET, transport });
    if (ok) assert.equal((await source.list({ since: null, page: 1 })).total, 1);
    else await assert.rejects(source.list({ since: null, page: 1 }), /não devolveu o token esperado/);
  }
});

test('B2-TC-010 (revisão) item SEM data na lista completa não é "mais antigo": uma inativação é aplicada (não some como "sem mudança")', async () => {
  const world = await createAccessWorld();
  const store = createMemoryCostCenterStore();
  let data = [realItem()];
  const source = {
    list: async ({ page }) => (page > 1 ? { items: [], total: 0 } : { items: data.map(toContractItem), total: data.length }),
  };
  const sync = createCostCenterSync({ source, store, audit: world.audit, transaction: world.transaction });
  await sync.runManual({ mode: 'full', actorUserId: null, actorLogin: 'admin.ficticio' });
  data = [realItem({ situacao: 'inativo', ultimaAlteracao: null })];
  const run = await sync.runManual({ mode: 'full', actorUserId: null, actorLogin: 'admin.ficticio' });
  assert.equal(run.counts.inactivated, 1);
  assert.equal((await store.list())[0].status, 'INATIVO');
});

test('B2-TC-011 (revisão) em desenvolvimento e teste um PF_VERTICE_URL esquecido não liga o Vértice real (só com PF_CC_SOURCE=vertice)', () => {
  const dev = { PF_ENV: 'development', PF_DB_NAME: 'peopleflow_dev', PF_VERTICE_URL: 'https://corp-hmg-api.serbom.com.br' };
  assert.equal(loadConfig(dev).costCenterSource, 'simulador');
  assert.equal(
    loadConfig({ ...dev, PF_CC_SOURCE: 'vertice', PF_VERTICE_USUARIO: USER, PF_VERTICE_SENHA: SECRET }).costCenterSource,
    'vertice',
  );
});

test('B2-TC-012 resposta no formato do exemplo da Alessandra (22/10): envelope com message vazia, os 12 campos, "alteradoDesde" com ":" sem codificar', async () => {
  // valores FICTÍCIOS no mesmo formato do exemplo (o arquivo de entrada não é copiado para o repositório)
  const example = realItem({ ultimaAlteracao: '2026-10-20T15:30:00' });
  assert.deepEqual(Object.keys(example).sort(), [
    'atividadeCodigo',
    'atividadeNome',
    'codigo',
    'empresaCodigo',
    'empresaNome',
    'filialCnpj',
    'filialCodigo',
    'filialNome',
    'localCodigo',
    'localNome',
    'situacao',
    'ultimaAlteracao',
  ]);
  const vertice = await fakeVertice({
    read: (request, calls) =>
      calls.at(-1).auth?.startsWith('Bearer ') ? { status: 200, json: { code: 200, message: '', data: [example] } } : null,
  });
  try {
    const source = createVerticeCostCenterSource({ baseUrl: vertice.baseUrl, user: USER, password: SECRET });
    const { items } = await source.list({ since: '2026-10-20T17:00:00.000Z', page: 1 });
    assert.equal(parseCostCenter(items[0]).record.sourceUpdatedAt, '2026-10-20T18:30:00.000Z'); // 15:30 em São Paulo
    const read = vertice.calls.find((call) => call.method === 'GET');
    assert.equal(read.url, '/api/cost-centers/leitura?alteradoDesde=2026-10-20T14:00:00'); // 17:00 UTC = 14:00 local
    const token = vertice.calls.find((call) => call.url === '/api/generate-token');
    assert.deepEqual(Object.keys(JSON.parse(token.body)).sort(), ['name', 'password']);
  } finally {
    await vertice.close();
  }
});

// 1.1 chave (06/11): a versão nova da API troca o login por uma chave fixa no header X-Api-Key (PF_VERTICE_CHAVE).
const KEY = `chave-ficticia-${randomBytes(12).toString('base64url')}`;

/** Vértice FICTÍCIO da versão nova: só a chave no header; sem ela (ou errada), 401 com WWW-Authenticate: X-Api-Key. */
async function fakeVerticeWithKey(behavior = {}) {
  const calls = [];
  const server = createServer((request, response) => {
    calls.push({
      method: request.method,
      url: request.url,
      key: request.headers['x-api-key'] ?? null,
      auth: request.headers.authorization ?? null,
    });
    const reply = (status, json, headers = {}) =>
      response.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(json));
    if (!request.url.startsWith(`${behavior.prefix ?? ''}/api/cost-centers/leitura`) || request.method !== 'GET') {
      return reply(404, {});
    }

    if (request.headers['x-api-key'] !== KEY) return reply(401, { message: 'chave inválida' }, { 'www-authenticate': 'X-Api-Key' });
    return reply(200, { code: 200, message: '', data: [realItem()] });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}${behavior.prefix ?? ''}`;
  return { baseUrl, calls, close: () => new Promise((resolve) => server.close(resolve)) };
}

test('VK-TC-001 com a chave: header X-Api-Key em toda leitura, sem Authorization e sem pedir token; incremental igual ao de antes', async () => {
  const vertice = await fakeVerticeWithKey();
  try {
    const source = createVerticeCostCenterSource({ baseUrl: vertice.baseUrl, apiKey: KEY });
    assert.equal((await source.list({ since: null, page: 1 })).total, 1);
    await source.list({ since: '2026-10-22T12:30:00.000Z', page: 1 });
    assert.deepEqual(
      vertice.calls.map((call) => [call.method, call.url, call.key === KEY, call.auth]),
      [
        ['GET', '/api/cost-centers/leitura', true, null],
        ['GET', '/api/cost-centers/leitura?alteradoDesde=2026-10-22T09:30:00', true, null],
      ],
    );
  } finally {
    await vertice.close();
  }
});

test('VK-TC-002 chave recusada (401 com WWW-Authenticate: X-Api-Key) → origem indisponível, sem nova tentativa e sem a chave na mensagem', async () => {
  const vertice = await fakeVerticeWithKey();
  try {
    const wrong = `${KEY}x`;
    const source = createVerticeCostCenterSource({ baseUrl: vertice.baseUrl, apiKey: wrong });
    await assert.rejects(source.list({ since: null, page: 1 }), (error) => {
      assert.ok(error instanceof SourceUnavailableError);
      assert.match(error.message, /chave foi recusada \(HTTP 401\)/);
      assert.ok(!error.message.includes(wrong));
      return true;
    });
    assert.equal(vertice.calls.length, 1); // a chave é fixa: tentar de novo não muda nada
    assert.ok(vertice.calls.every((call) => call.url !== '/api/generate-token'));
  } finally {
    await vertice.close();
  }
});

test('VK-TC-003 URL configurável: servidor com prefixo de caminho e endereço do desenvolvimento do Vértice, com ou sem o caminho da leitura', async () => {
  const vertice = await fakeVerticeWithKey({ prefix: '/corp' });
  try {
    const source = createVerticeCostCenterSource({ baseUrl: vertice.baseUrl, apiKey: KEY });
    assert.equal((await source.list({ since: null, page: 1 })).total, 1);
    assert.equal(vertice.calls[0].url, '/corp/api/cost-centers/leitura');
  } finally {
    await vertice.close();
  }

  const homolog = (extra) => ({
    PF_ENV: 'homologacao',
    PF_DB_NAME: 'pf_homolog',
    PF_PUBLIC_ORIGIN: 'https://homolog.exemplo:8443',
    ...extra,
  });
  for (const url of ['https://vertice-dev.exemplo', 'https://vertice-dev.exemplo/api/cost-centers/leitura']) {
    const config = loadConfig(homolog({ PF_VERTICE_URL: url, PF_VERTICE_CHAVE: KEY }));
    assert.equal(config.costCenterSource, 'vertice');
    assert.deepEqual(
      [config.vertice.baseUrl, config.vertice.apiKey === KEY, config.vertice.user, config.vertice.password],
      ['https://vertice-dev.exemplo', true, null, null],
    );
  }
});

test('VK-TC-004 configuração da chave: sem espaço nem controle, até 4.096; chave e usuário/senha juntos = erro; nenhuma mensagem leva o valor', () => {
  const homolog = (extra) => ({
    PF_ENV: 'homologacao',
    PF_DB_NAME: 'pf_homolog',
    PF_PUBLIC_ORIGIN: 'https://homolog.exemplo:8443',
    PF_VERTICE_URL: 'https://vertice-dev.exemplo',
    ...extra,
  });
  assert.equal(loadConfig(homolog({ PF_VERTICE_CHAVE: `  ${KEY}  ` })).vertice.apiKey, KEY); // espaços nas pontas são aparados
  for (const [extra, pattern, secret] of [
    [{ PF_VERTICE_CHAVE: `${KEY} parte`, PF_VERTICE_USUARIO: '' }, /PF_VERTICE_CHAVE inválida/, KEY],
    [{ PF_VERTICE_CHAVE: `${KEY}\r\nX-Outro: 1` }, /PF_VERTICE_CHAVE inválida/, KEY],
    [{ PF_VERTICE_CHAVE: 'a'.repeat(4097) }, /PF_VERTICE_CHAVE inválida/, 'a'.repeat(32)],
    [{ PF_VERTICE_CHAVE: KEY, PF_VERTICE_USUARIO: USER, PF_VERTICE_SENHA: SECRET }, /não os dois/, KEY],
    [{ PF_VERTICE_CHAVE: KEY, PF_VERTICE_SENHA: SECRET }, /não os dois/, SECRET],
    [{}, /PF_VERTICE_CHAVE/, KEY],
  ]) {
    assert.throws(
      () => loadConfig(homolog(extra)),
      (error) => pattern.test(error.message) && !error.message.includes(secret),
    );
  }
});

test('VK-TC-005 com a chave: HTTP 500, envelope com code ≠ 200, sem "data" ou fora do ar → origem indisponível (mesma regra do login)', async () => {
  for (const [reply, pattern] of [
    [{ status: 500, text: '{}' }, /HTTP 500/],
    [{ status: 200, text: JSON.stringify({ code: 500, message: 'erro interno do Vértice', data: null }) }, /code 500/],
    [{ status: 200, text: JSON.stringify({ code: 200, message: 'ok' }) }, /"data"/],
    [{ status: 200, text: '<html>' }, /não é JSON/],
  ]) {
    const seen = [];
    const transport = async (options) => {
      seen.push(options);
      return reply;
    };
    const source = createVerticeCostCenterSource({ baseUrl: 'https://vertice.exemplo', apiKey: KEY, transport });
    await assert.rejects(source.list({ since: null, page: 1 }), (error) => {
      assert.ok(error instanceof SourceUnavailableError && pattern.test(error.message));
      assert.ok(!error.message.includes(KEY));
      return true;
    });
    assert.deepEqual(
      seen.map((options) => [options.path, options.headers['x-api-key'] === KEY, options.headers.authorization]),
      [['/api/cost-centers/leitura', true, undefined]],
    );
  }

  const offline = createVerticeCostCenterSource({ baseUrl: 'http://127.0.0.1:9', apiKey: KEY, timeoutMs: 2000 });
  await assert.rejects(
    offline.list({ since: null, page: 1 }),
    (error) => error instanceof SourceUnavailableError && !error.message.includes(KEY),
  );
});

test('VK-TC-006 simulador: em desenvolvimento continua o padrão mesmo com URL e chave preenchidas; o Vértice só com PF_CC_SOURCE=vertice', () => {
  const dev = { PF_ENV: 'development', PF_DB_NAME: 'peopleflow_dev', PF_VERTICE_URL: 'https://vertice-dev.exemplo', PF_VERTICE_CHAVE: KEY };
  const simulated = loadConfig(dev);
  assert.deepEqual([simulated.costCenterSource, simulated.vertice], ['simulador', null]);
  const real = loadConfig({ ...dev, PF_CC_SOURCE: 'vertice' });
  assert.deepEqual([real.costCenterSource, real.vertice.apiKey === KEY], ['vertice', true]);
});
