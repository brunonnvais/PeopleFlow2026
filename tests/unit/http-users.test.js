// b5 — Usuários e senha sobre HTTP (sessão real, fila de aprovação, caixa de saída em memória). E-mails FICTÍCIOS.
// Cobre o roteiro: criar pela fila sem o criador aprovar; 1º acesso com troca obrigatória (sem navegar antes); política;
// 90 dias com data simulada; "esqueci a senha"; caixa de saída só para o ADMIN; vínculo sem CPF; inativar derruba a sessão.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withCollaboratorServer } from '../helpers/collaborator-http.js';

/** Sessão de qualquer login (ex.: um usuário criado no teste). */
async function loginAs(base, login, password) {
  const response = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ login, password }),
  });
  return {
    status: response.status,
    cookie: response.headers.getSetCookie()[0]?.split(';')[0] ?? null,
    body: response.status === 204 ? null : await response.json(),
  };
}

const call = (base, cookie, method, path, body) =>
  fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', origin: base, ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const decide = async (send, get, key, id, decisao = 'aprovar') => {
  const { versao } = await (await get(`/api/aprovacoes/${id}`, key)).json();
  return send('POST', `/api/aprovacoes/${id}/decisao`, key, { decisao, versao });
};

/**
 * Cria um usuário pela API (ADMIN); devolve e-mail e senha provisória (lida da caixa de saída). 1.1-S1 (Q-T4): o DP tem
 * "Salário × ver" no seed → acesso sensível (S5/P-93), aprovado pela DIRETORIA.
 */
async function createUser({ get, send }, email, groupCode = 'DP') {
  const groups = (await (await get('/api/usuarios/grupos', 'admin')).json()).itens;
  const sent = await send('POST', '/api/usuarios', 'admin', { email, grupos: [groups.find((g) => g.codigo === groupCode).id] });
  assert.equal(sent.status, 202);
  const { aprovacao } = await sent.json();
  assert.equal((await decide(send, get, 'diretoria', aprovacao)).status, 200);
  const outbox = (await (await get('/api/dev/caixa-de-saida', 'admin')).json()).itens;
  const mail = outbox.find((item) => item.para === email && item.tipo === 'acesso');
  return { email, temporary: /Senha provisória: (\S+)/.exec(mail.texto)[1], aprovacao };
}

test('B5-TC-040 criar usuário: 202; quem criou não aprova (403); o RH aprova; o e-mail de acesso vai para a caixa de saída', async () => {
  await withCollaboratorServer(
    async ({ get, send, world }) => {
      // 1.1-S1 (Q-T4): os grupos do seed têm salário (acesso sensível); um grupo comum (fictício), que o RH aprova (P-94).
      await world.store.insertProfile({
        id: 'perfil-comum',
        systemKey: null,
        code: 'COMUM',
        name: 'Comum (teste)',
        active: true,
        version: 1,
      });
      const groups = (await (await get('/api/usuarios/grupos', 'admin')).json()).itens;
      assert.equal((await get('/api/usuarios/grupos', 'dp')).status, 403); // só o TI (ADMIN) cria
      const sent = await send('POST', '/api/usuarios', 'admin', {
        email: 'Nova@Empresa.Example',
        grupos: [groups.find((g) => g.codigo === 'COMUM').id],
      });
      assert.equal(sent.status, 202);
      const { aprovacao } = await sent.json();
      assert.equal((await send('POST', `/api/aprovacoes/${aprovacao}/decisao`, 'admin', { decisao: 'aprovar', versao: 1 })).status, 403);
      assert.equal((await decide(send, get, 'rh', aprovacao)).status, 200);
      const list = await (await get('/api/usuarios?busca=nova', 'admin')).json();
      assert.deepEqual(
        list.itens.map((item) => [item.email, item.grupos, item.senha, item.situacao]),
        [['nova@empresa.example', 'COMUM', 'provisoria', 'ativo']],
      );
      const outbox = await (await get('/api/dev/caixa-de-saida', 'admin')).json();
      assert.equal(outbox.itens[0].assunto, 'Seu acesso ao PeopleFlow');
      assert.match(outbox.itens[0].texto, /Endereço: http:\/\/peopleflow\.test\/login/);
    },
    { writable: true, queue: true },
  );
});

test('B5-TC-041 1º acesso: só /me, /api/senha e sair passam (403 troca-de-senha); a troca exige política e libera a navegação', async () => {
  await withCollaboratorServer(
    async (ctx) => {
      const { base } = ctx;
      const user = await createUser(ctx, 'primeiro@empresa.example');
      const { status, cookie } = await loginAs(base, user.email, user.temporary);
      assert.equal(status, 204);
      const me = await (await call(base, cookie, 'GET', '/api/usuarios/me')).json();
      assert.equal(me.trocaDeSenha, 'provisoria');
      const blocked = await call(base, cookie, 'GET', '/api/colaboradores');
      assert.equal(blocked.status, 403);
      assert.deepEqual(await blocked.json(), {
        error: 'Troque a sua senha para continuar.',
        codigo: 'troca-de-senha',
        motivo: 'provisoria',
      });

      const weak = await call(base, cookie, 'POST', '/api/senha', { senhaAtual: user.temporary, novaSenha: 'curta' });
      assert.equal(weak.status, 400);
      assert.ok((await weak.json()).erros.length >= 2);
      const changed = await call(base, cookie, 'POST', '/api/senha', { senhaAtual: user.temporary, novaSenha: 'Minha-Senha-Nova-26!' });
      assert.equal(changed.status, 204);
      const fresh = changed.headers.getSetCookie()[0].split(';')[0];
      assert.equal((await call(base, cookie, 'GET', '/api/usuarios/me')).status, 401); // a sessão antiga caiu
      assert.equal((await (await call(base, fresh, 'GET', '/api/usuarios/me')).json()).trocaDeSenha, null);
      assert.equal((await call(base, fresh, 'GET', '/api/colaboradores')).status, 200);
      assert.equal((await loginAs(base, user.email, user.temporary)).status, 401); // a provisória não vale mais
    },
    { writable: true, queue: true },
  );
});

test('B5-TC-042 90 dias (L7) com data simulada (só ADMIN; dev/teste): a sessão passa a exigir a troca; a nova senha não repete a atual', async () => {
  await withCollaboratorServer(
    async ({ base, get, send, password }) => {
      const { cookie } = await loginAs(base, 'rh.ficticio', password);
      assert.equal((await call(base, cookie, 'GET', '/api/aprovacoes/decidir')).status, 200);
      assert.equal((await send('PUT', '/api/dev/relogio', 'dp', { dias: 91 })).status, 403);
      const moved = await (await send('PUT', '/api/dev/relogio', 'admin', { dias: 91 })).json();
      assert.equal(moved.dias, 91);
      const blocked = await call(base, cookie, 'GET', '/api/aprovacoes/decidir');
      assert.equal(blocked.status, 403);
      assert.equal((await blocked.json()).motivo, 'expirada');
      const same = await call(base, cookie, 'POST', '/api/senha', { senhaAtual: password, novaSenha: password });
      assert.equal(same.status, 400); // senha de teste fraca ou repetida: recusada
      const changed = await call(base, cookie, 'POST', '/api/senha', { senhaAtual: password, novaSenha: 'Rh-Senha-Nova-2026!' });
      assert.equal(changed.status, 204);
      const fresh = changed.headers.getSetCookie()[0].split(';')[0];
      assert.equal((await call(base, fresh, 'GET', '/api/aprovacoes/decidir')).status, 200);
      await send('PUT', '/api/dev/relogio', 'admin', { dias: 0 });
      assert.equal((await get('/api/dev/relogio', 'admin')).status, 200);
    },
    { writable: true, queue: true },
  );
});

test('B5-TC-043 esqueci a senha: 202 com a mesma mensagem exista ou não; link de uso único; redefinir derruba as sessões', async () => {
  await withCollaboratorServer(
    async (ctx) => {
      const { base, get } = ctx;
      const user = await createUser(ctx, 'esqueci@empresa.example');
      const { cookie } = await loginAs(base, user.email, user.temporary);
      const ask = (email) => call(base, null, 'POST', '/api/senha/esqueci', { email });
      const unknown = await ask('ninguem@empresa.example');
      const known = await ask('ESQUECI@empresa.example');
      assert.deepEqual([unknown.status, known.status], [202, 202]);
      assert.deepEqual(await unknown.json(), await known.json());
      await new Promise((resolve) => setTimeout(resolve, 50)); // o envio acontece depois da resposta
      const outbox = (await (await get('/api/dev/caixa-de-saida', 'admin')).json()).itens;
      const resets = outbox.filter((item) => item.tipo === 'redefinir-senha');
      assert.deepEqual(
        resets.map((item) => item.para),
        ['esqueci@empresa.example'],
      );
      const token = /#token=(\S+)/.exec(resets[0].texto)[1];
      // QA do b5: a página confere o link ao abrir; conferir não gasta o link.
      assert.equal((await call(base, null, 'POST', '/api/senha/redefinir/verificar', { token })).status, 204);
      assert.equal((await call(base, null, 'POST', '/api/senha/redefinir/verificar', { token })).status, 204);
      assert.equal((await call(base, null, 'POST', '/api/senha/redefinir', { token, novaSenha: 'Redefinida-Nova-2026!' })).status, 204);
      const usedLink = await call(base, null, 'POST', '/api/senha/redefinir/verificar', { token });
      assert.equal(usedLink.status, 400);
      assert.equal((await usedLink.json()).campo, 'token');
      const again = await call(base, null, 'POST', '/api/senha/redefinir', { token, novaSenha: 'Redefinida-Outra-2026!' });
      assert.equal(again.status, 400);
      assert.equal((await again.json()).campo, 'token');
      assert.equal((await call(base, cookie, 'GET', '/api/usuarios/me')).status, 401); // sessão antiga encerrada
      assert.equal((await loginAs(base, user.email, 'Redefinida-Nova-2026!')).status, 204);
      // Caixa de saída: só o ADMIN.
      assert.equal((await get('/api/dev/caixa-de-saida', 'rh')).status, 403);
    },
    { writable: true, queue: true },
  );
});

test('B5-TC-044 vínculo ao colaborador (L8): o ADMIN escolhe na lista e vê o CPF mascarado; inativar derruba a sessão na próxima requisição', async () => {
  await withCollaboratorServer(
    async (ctx) => {
      const { base, get, send, password } = ctx;
      const user = await createUser(ctx, 'vinculo@empresa.example');
      const userId = (await (await get('/api/usuarios?busca=vinculo', 'admin')).json()).itens[0].id;
      const link = await send('PUT', `/api/usuarios/${userId}/colaborador`, 'admin', { colaborador: 'c1' });
      assert.equal(link.status, 202);
      await decide(send, get, 'diretoria', (await link.json()).aprovacao); // 1.1-S1 (Q-T4): usuário do DP → acesso sensível
      const detail = await (await get(`/api/usuarios/${userId}`, 'admin')).json();
      assert.deepEqual(detail.colaborador, {
        id: 'c1',
        nome: 'Pessoa Fictícia 001',
        matricula: 'T-001',
        empresa: 'FIC-01',
        cpf: '***.000.001-**',
      });

      // Inativar: depois de aprovado, a sessão do usuário cai na próxima requisição.
      const { cookie } = await loginAs(base, 'dp.ficticio', password);
      const dpId = (await (await get('/api/usuarios?busca=dp.ficticio', 'admin')).json()).itens[0].id;
      const off = await send('PUT', `/api/usuarios/${dpId}/situacao`, 'admin', { ativo: false });
      assert.equal(off.status, 202);
      assert.equal((await call(base, cookie, 'GET', '/api/colaboradores')).status, 200); // ainda não aprovado
      const offId = (await off.json()).aprovacao;
      assert.equal((await get(`/api/aprovacoes/${offId}`, 'rh')).status, 404); // 1.1-S1 (Q-T4): dp com salário → acesso sensível
      await decide(send, get, 'diretoria', offId);
      assert.equal((await call(base, cookie, 'GET', '/api/colaboradores')).status, 401);
      assert.equal((await loginAs(base, 'dp.ficticio', password)).status, 401);
      assert.ok(user.email);
    },
    { writable: true, queue: true },
  );
});

test('A8-TC-001 reenviar o e-mail de acesso: só o ADMIN; senha provisória nova (a antiga não entra), sem fila, com trilha sem a senha; limite de 1 minuto; quem já tem senha própria e inativo recusados', async () => {
  await withCollaboratorServer(
    async (ctx) => {
      const { base, get, send, world } = ctx;
      const user = await createUser(ctx, 'reenvio.ficticio@empresa-ficticia.com.br');
      const list = await (await get('/api/usuarios?busca=reenvio', 'admin')).json();
      const id = list.itens[0].id;
      const detail = await (await get(`/api/usuarios/${id}`, 'admin')).json();
      assert.equal(detail.podeReenviarAcesso, true);
      assert.equal((await (await get(`/api/usuarios/${id}`, 'rh')).json()).podeReenviarAcesso ?? false, false);
      assert.equal((await send('POST', `/api/usuarios/${id}/reenviar-acesso`, 'rh')).status, 403); // só quem edita usuários

      const resent = await send('POST', `/api/usuarios/${id}/reenviar-acesso`, 'admin');
      assert.equal(resent.status, 200);
      const body = await resent.json();
      assert.equal(body.email, 'caixa-de-saida'); // QA da A7: sem SMTP, o e-mail fica na caixa de saída de teste
      assert.ok(!JSON.stringify(body).includes('Senha'));
      const outbox = (await (await get('/api/dev/caixa-de-saida', 'admin')).json()).itens;
      const mail = outbox.find((item) => item.para === user.email && item.tipo === 'reenvio-acesso');
      assert.match(mail.texto, /A senha provisória anterior deixou de valer/);
      const fresh = /Senha provisória: (\S+)/.exec(mail.texto)[1];
      assert.notEqual(fresh, user.temporary);
      assert.equal((await loginAs(base, user.email, user.temporary)).status, 401); // a antiga não entra
      assert.equal((await loginAs(base, user.email, fresh)).status, 204);
      // Sem fila: nenhum pedido novo; a trilha registra o reenvio, sem a senha.
      const pending = (await (await get('/api/aprovacoes/decidir', 'diretoria')).json()).itens;
      assert.equal(pending.filter((item) => JSON.stringify(item).includes('reenvio.ficticio')).length, 0);
      const trail = (await world.audit.list({ entityType: 'user', entityId: id })).filter(
        (entry) => entry.context.origin === 'resend-access',
      );
      assert.equal(trail.length, 1);
      assert.equal(trail[0].after.password, 'provisória nova reenviada por e-mail');
      assert.ok(!JSON.stringify(trail[0]).includes(fresh));

      const tooSoon = await send('POST', `/api/usuarios/${id}/reenviar-acesso`, 'admin');
      assert.equal(tooSoon.status, 400);
      assert.equal((await tooSoon.json()).codigo, 'resend-too-soon');

      // Quem já trocou a senha usa "Esqueci a senha".
      const { cookie } = await loginAs(base, user.email, fresh);
      assert.equal((await call(base, cookie, 'POST', '/api/senha', { senhaAtual: fresh, novaSenha: 'Minha-Senha-Nova-26!' })).status, 204);
      assert.equal((await (await get(`/api/usuarios/${id}`, 'admin')).json()).podeReenviarAcesso, false);
      const own = await send('POST', `/api/usuarios/${id}/reenviar-acesso`, 'admin');
      assert.equal((await own.json()).codigo, 'not-first-access');
    },
    { writable: true, queue: true },
  );
});
