// b5 — Usuários e senha sobre a composição REAL (composition.js), Prisma e MySQL 8.4 (banco descartável pf_test_*;
// nunca Development). Criar pela fila → caixa de saída no banco → 1º acesso com troca obrigatória → "esqueci a senha"
// com link de uso único → inativar derruba a sessão. Fora de desenvolvimento/teste: /api/dev/* não existe e criar
// usuário espera o serviço de e-mail do TI (D53). E-mails e senhas FICTÍCIOS.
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

let database;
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
  const login = async (user, secret = password) => {
    const response = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ login: user, password: secret }),
    });
    return { status: response.status, cookie: response.headers.getSetCookie()[0]?.split(';')[0] ?? null };
  };
  const call = (cookie, method, path, body) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: base, ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const decide = async (cookie, id) => {
    const { versao } = await (await call(cookie, 'GET', `/api/aprovacoes/${id}`)).json();
    return call(cookie, 'POST', `/api/aprovacoes/${id}/decisao`, { decisao: 'aprovar', versao });
  };
  try {
    await run({ login, call, decide });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const query = async (sql, ...params) => database.prisma.$queryRawUnsafe(sql, ...params);

test('B5-TC-050 MySQL: criar pela fila (o criador não aprova) → e-mail na caixa de saída → 1º acesso obriga a troca; esqueci a senha; inativar', async () => {
  await withApp('test', async ({ login, call, decide }) => {
    const admin = (await login('admin.ficticio')).cookie;
    const rh = (await login('rh.ficticio')).cookie;
    // 1.1-S1 (Q-T4): o DP tem "Salário × ver" → criar e inativar usuário do DP é acesso sensível (S5/P-93): a Diretoria aprova.
    const diretoria = (await login('diretoria.ficticio')).cookie;
    const groups = (await (await call(admin, 'GET', '/api/usuarios/grupos')).json()).itens;
    const sent = await call(admin, 'POST', '/api/usuarios', {
      email: 'Integracao@Empresa.Example',
      grupos: [groups.find((g) => g.codigo === 'DP').id],
    });
    assert.equal(sent.status, 202);
    const { aprovacao } = await sent.json();
    assert.equal((await decide(admin, aprovacao)).status, 403); // quem criou não aprova (D51)
    assert.notEqual((await decide(rh, aprovacao)).status, 200); // acesso sensível: não é do RH
    assert.equal((await decide(diretoria, aprovacao)).status, 200);

    // A senha provisória só existe no e-mail (nunca no pedido nem na trilha).
    const [mail] = await query(
      "SELECT `body` FROM `email_outbox` WHERE `to_address` = ? AND `kind` = 'acesso'",
      'integracao@empresa.example',
    );
    const temporary = /Senha provisória: (\S+)/.exec(mail.body)[1];
    const trail = await query('SELECT `before`, `after`, `context` FROM `audit_entries`');
    assert.ok(!JSON.stringify(trail).includes(temporary));
    assert.ok(!JSON.stringify(await query('SELECT * FROM `approval_requests`')).includes(temporary));

    const first = await login('integracao@empresa.example', temporary);
    assert.equal(first.status, 204);
    const blocked = await call(first.cookie, 'GET', '/api/aprovacoes/minhas');
    assert.equal(blocked.status, 403);
    assert.equal((await blocked.json()).codigo, 'troca-de-senha');
    const changed = await call(first.cookie, 'POST', '/api/senha', { senhaAtual: temporary, novaSenha: 'Acesso-Novo-2026!' });
    assert.equal(changed.status, 204);
    const fresh = changed.headers.getSetCookie()[0].split(';')[0];
    assert.equal((await call(fresh, 'GET', '/api/aprovacoes/minhas')).status, 200);
    const [row] = await query(
      'SELECT `must_change_password` AS m, JSON_LENGTH(`password_history`) AS h FROM `users` WHERE `login` = ?',
      'integracao@empresa.example',
    );
    assert.deepEqual([Number(row.m), Number(row.h)], [0, 1]); // histórico = senhas anteriores (a atual + 4 = as 5 últimas)

    // Esqueci a senha: só o hash do link fica no banco; o link vale uma vez.
    const asked = await call(null, 'POST', '/api/senha/esqueci', { email: 'integracao@empresa.example' });
    assert.equal(asked.status, 202);
    await new Promise((resolve) => setTimeout(resolve, 300)); // o envio acontece depois da resposta
    const [reset] = await query("SELECT `body` FROM `email_outbox` WHERE `kind` = 'redefinir-senha'");
    const token = /#token=(\S+)/.exec(reset.body)[1];
    assert.equal(Number((await query('SELECT COUNT(*) AS n FROM `password_reset_tokens` WHERE `token_hash` = ?', token))[0].n), 0);
    assert.equal((await call(null, 'POST', '/api/senha/redefinir', { token, novaSenha: 'Acesso-Outro-2026!' })).status, 204);
    assert.equal((await call(null, 'POST', '/api/senha/redefinir', { token, novaSenha: 'Acesso-Mais1-2026!' })).status, 400);
    assert.equal((await call(fresh, 'GET', '/api/usuarios/me')).status, 401); // sessões antigas encerradas

    // Inativar: aprovado, a sessão cai na próxima requisição.
    const session = (await login('integracao@empresa.example', 'Acesso-Outro-2026!')).cookie;
    const userId = (await (await call(admin, 'GET', '/api/usuarios?busca=integracao')).json()).itens[0].id;
    const off = await call(admin, 'PUT', `/api/usuarios/${userId}/situacao`, { ativo: false });
    assert.equal(off.status, 202);
    assert.equal((await call(session, 'GET', '/api/usuarios/me')).status, 200);
    assert.equal((await decide(diretoria, (await off.json()).aprovacao)).status, 200);
    assert.equal((await call(session, 'GET', '/api/usuarios/me')).status, 401);
  });
});

test('B5-TC-051 MySQL produção: sem /api/dev/* (404), o menu não mostra as ferramentas e criar usuário espera o e-mail do TI (503, D53)', async () => {
  await withApp('production', async ({ login, call }) => {
    const admin = (await login('admin.ficticio')).cookie;
    assert.equal((await call(admin, 'GET', '/api/dev/caixa-de-saida')).status, 404);
    assert.equal((await call(admin, 'PUT', '/api/dev/relogio', { dias: 91 })).status, 405); // escrita em rota inexistente
    const me = await (await call(admin, 'GET', '/api/usuarios/me')).json();
    assert.ok(me.permissions.includes('users:create'));
    assert.ok(!me.permissions.some((permission) => permission.startsWith('dev-tools:')));
    const groups = (await (await call(admin, 'GET', '/api/usuarios/grupos')).json()).itens;
    const sent = await call(admin, 'POST', '/api/usuarios', { email: 'producao@empresa.example', grupos: [groups[0].id] });
    assert.equal(sent.status, 503);
  });
});
