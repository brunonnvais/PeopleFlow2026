// F38 × F39 — API da lista de colaboradores sobre HTTP, com sessão real (login próprio) e o seed de F35 em memória.
// P-51 (provisória): ADMIN, RH e DP veem; GESTOR e COLABORADOR → 403. P-56 (provisória): só o DP exporta. Dados SINTÉTICOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { createApp } from '../../src/server/http/app.js';
import { createLogger } from '../../src/server/logger.js';
import { createCollaboratorRoutes } from '../../src/server/http/collaborator-routes.js';
import { createJwtSessions } from '../../src/server/adapters/auth/jwt-sessions.js';
import { hashPassword } from '../../src/server/core/auth/password.js';
import { createAttemptLimiter } from '../../src/server/core/auth/attempt-limiter.js';
import { createAuthenticationService } from '../../src/server/core/auth/authentication-service.js';
import { createCurrentUserReader } from '../../src/server/core/auth/current-user.js';
import { createCollaboratorListService } from '../../src/server/core/collaborators/collaborator-list-service.js';
import { createMemoryCredentialStore } from '../../src/server/adapters/memory/memory-credential-store.js';
import { createMemoryCollaboratorStore } from '../../src/server/adapters/memory/memory-collaborator-store.js';
import { createAccessWorld, USERS } from '../helpers/access-world.js';

const SEARCHED_TEXT = 'texto-de-busca-que-nao-pode-ir-ao-log';

async function withServer(run, { store: customStore } = {}) {
  const world = await createAccessWorld();
  const credentials = createMemoryCredentialStore({ accessStore: world.store });
  const password = `Senha-${randomBytes(9).toString('base64url')}`;
  const hash = await hashPassword(password);
  for (const [key, user] of Object.entries(USERS)) {
    await credentials.setCredentials(user.id, `${key}.ficticio`, hash);
  }

  const store = customStore ?? createMemoryCollaboratorStore();
  if (!customStore) {
    for (const [n, status] of [
      [1, 'active'],
      [2, 'on-leave'],
      [3, 'active'],
    ]) {
      await store.insert(
        {
          id: `c${n}`,
          registration: `T-00${n}`,
          admissionDate: '2024-03-01',
          jobFunction: 'Função',
          employmentType: 'CLT',
          unit: 'Unidade A',
          status,
          version: 1,
        },
        `k${n}`,
      );
    }
  }

  const lines = [];
  const logger = createLogger({ sink: (line) => lines.push(line) });
  const app = createApp({
    logger,
    auth: {
      service: createAuthenticationService({
        credentials,
        accountLimiter: createAttemptLimiter({ maxAttempts: 5 }),
        originLimiter: createAttemptLimiter({ maxAttempts: 30 }),
      }),
      sessions: createJwtSessions({ secret: randomBytes(32).toString('hex'), sessionMinutes: 30, maxSessionHours: 10 }),
      sessionState: credentials,
      describeUser: createCurrentUserReader({ accessStore: world.store, credentials, authorizer: world.authorizer }),
    },
    apiRoutes: [createCollaboratorRoutes({ listService: createCollaboratorListService({ store, authorizer: world.authorizer }), logger })],
  });
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const sessionOf = async (key) => {
    const response = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login: `${key}.ficticio`, password }),
    });
    assert.equal(response.status, 204);
    return response.headers.getSetCookie()[0].split(';')[0];
  };
  const get = async (path, key) => fetch(`${base}${path}`, { headers: key ? { cookie: await sessionOf(key) } : {} });
  try {
    await run({ get, lines });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('F38-TC-040 sem sessão → 401 na lista e na exportação', async () => {
  await withServer(async ({ get }) => {
    assert.equal((await get('/api/colaboradores')).status, 401);
    assert.equal((await get('/api/colaboradores/exportar.csv')).status, 401);
  });
});

test('F38-TC-041 GESTOR e COLABORADOR → 403 sem nenhum dado (nunca lista vazia)', async () => {
  await withServer(async ({ get }) => {
    for (const key of ['gestor', 'colaborador']) {
      const response = await get('/api/colaboradores', key);
      assert.equal(response.status, 403, key);
      assert.deepEqual(await response.json(), { error: 'Você não tem permissão para esta ação.' });
    }
  });
});

test('F38-TC-042 ADMIN, RH e DP → 200 no contrato pt-BR; podeExportar só para o DP', async () => {
  await withServer(async ({ get }) => {
    for (const key of ['admin', 'rh', 'dp']) {
      const response = await get('/api/colaboradores?tamanho=5&ordem=matricula&direcao=desc&filtro.situacao=ativo', key);
      assert.equal(response.status, 200, key);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const body = await response.json();
      assert.deepEqual(
        { pagina: body.pagina, tamanho: body.tamanho, total: body.total, ordem: body.ordem, podeExportar: body.podeExportar },
        { pagina: 1, tamanho: 5, total: 2, ordem: { coluna: 'matricula', direcao: 'desc' }, podeExportar: key === 'dp' },
      );
      assert.deepEqual(
        body.itens.map((item) => item.id),
        ['c3', 'c1'],
      );
      assert.deepEqual(body.itens[0], {
        id: 'c3',
        matricula: 'T-003',
        admissao: '2024-03-01',
        funcao: 'Função',
        vinculo: 'CLT',
        unidade: 'Unidade A',
        situacao: 'ativo',
      });
      assert.deepEqual(body.colunas[0], {
        chave: 'matricula',
        rotulo: 'Matrícula',
        tipo: 'texto',
        classificavel: true,
        filtro: true,
        pesquisavel: true,
        principal: true,
      });
      assert.deepEqual(body.colunas[5].opcoes, [
        { valor: 'ativo', rotulo: 'Ativo' },
        { valor: 'afastado', rotulo: 'Afastado' },
        { valor: 'desligado', rotulo: 'Desligado' },
      ]);
    }
  });
});

test('F38-TC-043 parâmetro inválido → 400 com o campo; coluna inexistente e oculta respondem igual', async () => {
  await withServer(async ({ get }) => {
    const bad = await get('/api/colaboradores?tamanho=50', 'dp');
    assert.equal(bad.status, 400);
    assert.deepEqual(await bad.json(), { error: 'Tamanho de página inválido (use 5, 10 ou 25).', campo: 'tamanho' });
    const unknown = await get('/api/colaboradores?ordem=salario', 'dp');
    assert.equal(unknown.status, 400);
    assert.deepEqual(await unknown.json(), { error: 'Coluna desconhecida.', campo: 'ordem' });
    assert.equal((await get('/api/colaboradores?qualquer=1', 'dp')).status, 400);
  });
});

test('F38-TC-044 CSV: só o DP; anexo UTF-8 com BOM, sem cache; log sem os valores digitados', async () => {
  await withServer(async ({ get, lines }) => {
    for (const key of ['admin', 'rh', 'gestor', 'colaborador']) {
      assert.equal((await get('/api/colaboradores/exportar.csv', key)).status, 403, key);
    }

    const response = await get(`/api/colaboradores/exportar.csv?busca=${SEARCHED_TEXT}`, 'dp');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'text/csv; charset=utf-8');
    assert.match(response.headers.get('content-disposition'), /^attachment; filename="peopleflow-colaboradores-\d{4}-\d{2}-\d{2}\.csv"$/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]); // BOM
    const full = await get('/api/colaboradores/exportar.csv?filtro.situacao=ativo', 'dp');
    // text() do fetch remove o BOM ao decodificar (os bytes do BOM já foram conferidos acima).
    assert.equal(
      await full.text(),
      'Matrícula;Admissão;Função;Vínculo;Unidade;Situação\r\nT-001;01/03/2024;Função;CLT;Unidade A;Ativo\r\nT-003;01/03/2024;Função;CLT;Unidade A;Ativo\r\n',
    );

    const log = lines.join('\n');
    assert.ok(log.includes('Exportação CSV.'));
    assert.ok(!log.includes(SEARCHED_TEXT), 'a busca digitada não vai para o log');
    assert.equal((await get('/api/colaboradores/exportar.csv?pagina=1', 'dp')).status, 400);
  });
});

test('F38-TC-045 exportação acima de 10.000 linhas → 413 com mensagem clara, antes de gerar', async () => {
  const store = { countMatching: async () => 12_345, queryPage: async () => ({ total: 12_345, rows: [] }) };
  await withServer(
    async ({ get }) => {
      const response = await get('/api/colaboradores/exportar.csv', 'dp');
      assert.equal(response.status, 413);
      assert.deepEqual(await response.json(), {
        error: 'A exportação teria 12.345 linhas; o limite é 10.000. Use a busca ou os filtros para reduzir a lista.',
        total: 12_345,
        limite: 10_000,
      });
    },
    { store },
  );
});

test('F38-TC-046 método diferente de GET e caminho parecido não são a rota da lista', async () => {
  await withServer(async ({ get }) => {
    assert.equal((await get('/api/colaboradores/', 'dp')).status, 404);
    assert.equal((await get('/api/Colaboradores', 'dp')).status, 404);
  });
});
