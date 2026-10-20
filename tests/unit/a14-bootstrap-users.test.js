// 1.1-A14 (P-143, Bruno 20/10) — comando inicial da homologação: o administrador e quem aprova o acesso sensível (Diretoria),
// na mesma execução, já ativos e sem a fila. E-mails FICTÍCIOS (os reais ficam na pasta de entrada).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootstrapInitialUsers, parseBootstrapArgs, parseRenewArgs, renewBootstrapPassword } from '../../scripts/lib/bootstrap-users.js';
import { createMemoryAccessStore } from '../../src/server/adapters/memory/memory-access-store.js';
import { createMemoryCredentialStore } from '../../src/server/adapters/memory/memory-credential-store.js';
import { createMemoryAuditStore } from '../../src/server/adapters/memory/memory-audit-store.js';
import { createAuditTrail } from '../../src/server/core/audit/audit-trail.js';
import { verifyPassword } from '../../src/server/core/auth/password.js';

function setup() {
  const access = createMemoryAccessStore();
  const credentials = createMemoryCredentialStore({ accessStore: access });
  const auditStore = createMemoryAuditStore();
  const secrets = new Map();
  return {
    access,
    credentials,
    auditStore,
    secrets,
    deps: {
      access,
      credentials,
      audit: createAuditTrail({ store: auditStore }),
      transaction: async (work) => work(),
      writeSecret: (file, content) => {
        if (secrets.has(file)) throw new Error('arquivo já existe');
        secrets.set(file, content);
      },
    },
  };
}

const PEOPLE = [
  { email: 'Admin.Ficticio@Exemplo.Test', groups: ['ADMIN', 'GESTOR_AREA'], file: 'senha-admin.txt' },
  { email: 'diretoria.ficticia@exemplo.test', groups: ['DIRETORIA'], file: 'senha-diretoria.txt' },
];

test('A14-TC-001 P-143: uma execução cria o administrador (ADMIN, GESTOR_AREA) e a Diretoria, ativos, com troca obrigatória e trilha', async () => {
  const env = setup();
  const created = await bootstrapInitialUsers({ ...env.deps, people: PEOPLE });
  assert.deepEqual(
    created.map(({ email, groups }) => [email, groups]),
    [
      ['admin.ficticio@exemplo.test', ['ADMIN', 'GESTOR_AREA']],
      ['diretoria.ficticia@exemplo.test', ['DIRETORIA']],
    ],
  );
  const codeOf = new Map((await env.access.listProfiles()).map((profile) => [profile.id, profile.code]));
  for (const [index, person] of created.entries()) {
    const credential = await env.credentials.findByLogin(person.email);
    const user = await env.access.getUser(credential.userId ?? credential.id);
    assert.equal(user.active, true);
    assert.deepEqual(user.profileIds.map((id) => codeOf.get(id)).sort(), [...PEOPLE[index].groups].sort());
    // A senha provisória só no arquivo da própria pessoa; vale para entrar e exige a troca.
    const secret = env.secrets.get(PEOPLE[index].file);
    const temporary = /Senha provisória \(vale 24 h; troca obrigatória no 1º acesso\): (\S+)/.exec(secret)[1];
    assert.ok(await verifyPassword(temporary, credential.passwordHash));
    assert.equal(credential.mustChangePassword, true);
  }

  const trail = await env.auditStore.list({ entityType: 'user' });
  assert.equal(trail.length, 2);
  assert.ok(trail.every((entry) => entry.context.actorLogin === 'comando de inicialização no servidor'));
  assert.ok(!JSON.stringify(trail).includes('Senha'), 'a senha nunca vai para a trilha');
});

test('A14-TC-002 recusa: já existe administrador; sem ADMIN; mais de duas pessoas; e-mail ou arquivo repetidos; grupo inexistente', async () => {
  const env = setup();
  await bootstrapInitialUsers({ ...env.deps, people: [PEOPLE[0]] });
  await assert.rejects(
    bootstrapInitialUsers({ ...env.deps, people: [{ ...PEOPLE[1], groups: ['ADMIN'], file: 'x.txt' }] }),
    /Já existe administrador ativo/,
  );
  await assert.rejects(bootstrapInitialUsers({ ...env.deps, people: [PEOPLE[1]] }), /grupo ADMIN/); // a Diretoria vem junto, não depois

  const fresh = setup();
  await assert.rejects(bootstrapInitialUsers({ ...fresh.deps, people: [PEOPLE[1]] }), /grupo ADMIN/);
  await assert.rejects(
    bootstrapInitialUsers({ ...fresh.deps, people: [...PEOPLE, { email: 'c@exemplo.test', groups: ['DP'], file: 'c.txt' }] }),
    /de 1 a 2 pessoas/,
  );
  await assert.rejects(
    bootstrapInitialUsers({ ...fresh.deps, people: [PEOPLE[0], { ...PEOPLE[1], email: PEOPLE[0].email }] }),
    /E-mails repetidos/,
  );
  await assert.rejects(
    bootstrapInitialUsers({ ...fresh.deps, people: [PEOPLE[0], { ...PEOPLE[1], file: PEOPLE[0].file }] }),
    /próprio arquivo/,
  );
  await assert.rejects(
    bootstrapInitialUsers({ ...fresh.deps, people: [{ ...PEOPLE[0], groups: ['ADMIN', 'NAO_EXISTE'] }] }),
    /Grupo inexistente/,
  );
  assert.equal((await fresh.access.listUsers()).length, 0, 'nada foi criado');
});

test('A14-TC-003 argumentos: um trio --email/--grupos/--arquivo por pessoa; --grupos ausente = ADMIN só na primeira', () => {
  assert.deepEqual(
    parseBootstrapArgs([
      '--email',
      'a@x.test',
      '--grupos',
      'ADMIN,GESTOR_AREA',
      '--arquivo',
      'a.txt',
      '--email',
      'b@x.test',
      '--grupos',
      'DIRETORIA',
      '--arquivo',
      'b.txt',
    ]),
    [
      { email: 'a@x.test', groups: ['ADMIN', 'GESTOR_AREA'], file: 'a.txt' },
      { email: 'b@x.test', groups: ['DIRETORIA'], file: 'b.txt' },
    ],
  );
  assert.deepEqual(parseBootstrapArgs(['--email', 'a@x.test', '--arquivo', 'a.txt']), [
    { email: 'a@x.test', groups: ['ADMIN'], file: 'a.txt' },
  ]);
});

test('A14-TC-004 revisão: argumento fora de ordem, desconhecido ou sem valor é recusado; arquivos reservados antes e liberados se o banco falhar', async () => {
  assert.throws(() => parseBootstrapArgs(['--grupos', 'DIRETORIA', '--email', 'x@x.test', '--arquivo', 'f']), /depois do --email/);
  assert.throws(() => parseBootstrapArgs(['--email', 'x@x.test', '--senha', '123']), /desconhecido/);
  assert.throws(() => parseBootstrapArgs(['--email', 'x@x.test', '--arquivo']), /Falta o valor/);
  const env = setup();
  const events = [];
  await assert.rejects(
    bootstrapInitialUsers({
      ...env.deps,
      people: PEOPLE,
      transaction: async () => {
        throw new Error('falha do banco');
      },
      reserveFiles: (files) => {
        events.push(['reservar', files]);
        return { release: () => events.push(['liberar']) };
      },
    }),
    /falha do banco/,
  );
  assert.deepEqual(events, [['reservar', ['senha-admin.txt', 'senha-diretoria.txt']], ['liberar']]);
  assert.equal(env.secrets.size, 0, 'nenhuma senha escrita');
});

const provisionalIn = (secret) => /Senha provisória \(vale 24 h; troca obrigatória no 1º acesso\): (\S+)/.exec(secret)[1];

test('A7-TC-001 U-5 (Bruno, 20/10): o comando renova a provisória (24 h, arquivo novo) de quem ainda não fez o 1º acesso; a anterior deixa de valer; trilha sem a senha (U-1); não cria usuário nem muda grupos', async () => {
  const env = setup();
  await bootstrapInitialUsers({ ...env.deps, people: PEOPLE, now: () => new Date('2026-10-27T09:00:00.000Z') });
  const before = await env.credentials.findByLogin('diretoria.ficticia@exemplo.test');
  const oldTemporary = provisionalIn(env.secrets.get('senha-diretoria.txt'));
  const usersBefore = (await env.access.listUsers()).map((user) => [user.id, [...user.profileIds].sort()]);
  const sessionBefore = before.sessionVersion ?? 0;

  const renewed = await renewBootstrapPassword({
    ...env.deps,
    email: ' Diretoria.Ficticia@exemplo.test ',
    file: 'senha-diretoria-2.txt',
    now: () => new Date('2026-10-28T10:00:00.000Z'), // a primeira venceu
  });
  assert.deepEqual(renewed, {
    email: 'diretoria.ficticia@exemplo.test',
    file: 'senha-diretoria-2.txt',
    expiresAt: '2026-10-29T10:00:00.000Z',
  });
  const after = await env.credentials.findByLogin('diretoria.ficticia@exemplo.test');
  const fresh = provisionalIn(env.secrets.get('senha-diretoria-2.txt'));
  assert.ok(await verifyPassword(fresh, after.passwordHash));
  assert.equal(await verifyPassword(oldTemporary, after.passwordHash), false);
  assert.deepEqual([after.mustChangePassword, after.temporaryPasswordExpiresAt], [true, '2026-10-29T10:00:00.000Z']);
  assert.ok((after.sessionVersion ?? 0) > sessionBefore);
  assert.deepEqual(
    (await env.access.listUsers()).map((user) => [user.id, [...user.profileIds].sort()]),
    usersBefore,
  ); // ninguém criado, grupos iguais
  const trail = (await env.auditStore.list({ entityType: 'user', entityId: after.userId ?? after.id })).filter(
    (entry) => entry.context.origin === 'bootstrap-renew',
  );
  assert.equal(trail.length, 1);
  assert.deepEqual([trail[0].context.exception, trail[0].after.password], ['U-1', 'provisória renovada pelo comando inicial']);
  assert.ok(!JSON.stringify(trail).includes(fresh));
});

test('A7-TC-002 U-5 recusas: quem já tem senha definitiva; e-mail que não é das pessoas iniciais; arquivo existente (nada muda); argumentos', async () => {
  const env = setup();
  await bootstrapInitialUsers({ ...env.deps, people: PEOPLE });
  const admin = await env.credentials.findByLogin('admin.ficticio@exemplo.test');
  await env.credentials.setPassword(admin.userId ?? admin.id, {
    passwordHash: admin.passwordHash,
    passwordHistory: [],
    passwordChangedAt: new Date().toISOString(),
    mustChangePassword: false,
    temporaryPasswordExpiresAt: null,
  });
  await assert.rejects(renewBootstrapPassword({ ...env.deps, email: 'admin.ficticio@exemplo.test', file: 'novo.txt' }), /senha definitiva/);
  await assert.rejects(
    renewBootstrapPassword({ ...env.deps, email: 'outra.pessoa@exemplo.test', file: 'novo.txt' }),
    /não é de uma das pessoas criadas pelo comando inicial/,
  );
  // Arquivo já existe: a reserva falha antes de gravar; a senha continua a mesma.
  const director = await env.credentials.findByLogin('diretoria.ficticia@exemplo.test');
  await assert.rejects(
    renewBootstrapPassword({
      ...env.deps,
      email: 'diretoria.ficticia@exemplo.test',
      file: 'senha-diretoria.txt',
      reserveFiles: () => {
        throw new Error('Não foi possível criar o arquivo de senha (EEXIST); nada foi gravado.');
      },
    }),
    /EEXIST/,
  );
  assert.equal((await env.credentials.findByLogin('diretoria.ficticia@exemplo.test')).passwordHash, director.passwordHash);
  assert.deepEqual(parseRenewArgs(['--renovar', 'a@b.test', '--arquivo', 'x.txt']), { email: 'a@b.test', file: 'x.txt' });
  assert.equal(parseRenewArgs(['--email', 'a@b.test']), null);
  assert.throws(() => parseRenewArgs(['--renovar', 'a@b.test']), /Uso da renovação/);
  assert.throws(() => parseRenewArgs(['--renovar', 'a@b.test', '--arquivo', 'x.txt', '--grupos', 'ADMIN']), /Uso da renovação/);
});
