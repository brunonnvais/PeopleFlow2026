// b5 — Usuários, senha e acesso (v2.4 6.6) no núcleo. Dados e e-mails FICTÍCIOS; relógio das regras de senha injetado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { payrollFields } from '../../helpers/collaborator-fixtures.js';
import { collaboratorKey } from '../../../src/server/core/collaborators/collaborator.js';
import {
  assertStrongPassword,
  generateTemporaryPassword,
  passwordChangeReason,
  passwordProblems,
} from '../../../src/server/core/auth/password-policy.js';
import { INVALID_LINK_MESSAGE, RESET_REQUESTED_MESSAGE, createAccountService } from '../../../src/server/core/auth/account-service.js';
import {
  ProvisionalPasswordExpiredError,
  TooManyAttemptsError,
  createAuthenticationService,
} from '../../../src/server/core/auth/authentication-service.js';
import { createAttemptLimiter } from '../../../src/server/core/auth/attempt-limiter.js';
import { hashPassword, verifyPassword } from '../../../src/server/core/auth/password.js';
import { createMemoryResetTokenStore } from '../../../src/server/adapters/memory/memory-account-stores.js';
import { AccessDeniedError, PendingApprovalError } from '../../../src/server/core/shared/errors.js';
import { randomInt } from 'node:crypto';
import { createUserAdminService } from '../../../src/server/core/users/user-admin-service.js';

const STRONG = 'Conta-Fictícia-2026!';
const COMMON_GROUP = 'perfil-comum';

test('B5-TC-001 política (L6, P-96): 12+, maiúscula, minúscula, número, especial; sem o usuário do e-mail; todos os problemas de uma vez', () => {
  assert.deepEqual(passwordProblems('abc'), [
    'A senha precisa ter pelo menos 12 caracteres.',
    'A senha precisa ter uma letra maiúscula.',
    'A senha precisa ter um número.',
    'A senha precisa ter um caractere especial (ex.: ! @ # $ %).',
  ]);
  assert.deepEqual(passwordProblems('maria.souza-2026X', { login: 'maria.souza@empresa.example' }), [
    'A senha não pode conter o seu usuário (e-mail).',
  ]);
  assert.deepEqual(passwordProblems(STRONG, { login: 'pessoa@empresa.example' }), []);
  assert.throws(
    () => assertStrongPassword('fraca'),
    (error) => error.code === 'weak-password' && error.details.errors.length === 4,
  );
  for (let i = 0; i < 200; i += 1) assert.deepEqual(passwordProblems(generateTemporaryPassword(randomInt)), []);
});

test('B5-TC-002 troca obrigatória: provisória (L4) e 90 dias (L7) pelo relógio das regras', () => {
  const now = new Date('2026-10-15T12:00:00.000Z');
  assert.equal(passwordChangeReason({ mustChangePassword: true }, now), 'provisoria');
  assert.equal(passwordChangeReason({ passwordChangedAt: '2026-07-18T12:00:00.000Z' }, now), null); // 89 dias
  assert.equal(passwordChangeReason({ passwordChangedAt: '2026-07-16T11:00:00.000Z' }, now), 'expirada'); // 91 dias
  assert.equal(passwordChangeReason({ passwordChangedAt: null }, now), null);
});

/** Ambiente com a fila, os usuários e a conta (troca, esqueci, redefinir) sobre o mesmo relógio. */
async function setup() {
  let now = new Date('2026-10-15T12:00:00.000Z');
  const clock = () => now;
  const env = await createApprovalWorld({ now: clock });
  const resetTokens = createMemoryResetTokenStore();
  const accounts = createAccountService({
    credentials: env.credentials,
    resetTokens,
    emailSender: env.outbox,
    clock,
    appOrigin: 'http://peopleflow.test',
    requestLimiter: createAttemptLimiter({ maxAttempts: 5 }),
    resetLimiter: createAttemptLimiter({ maxAttempts: 10 }),
    audit: env.world.audit,
    transaction: env.world.transaction,
  });
  const auth = createAuthenticationService({
    credentials: env.credentials,
    accountLimiter: createAttemptLimiter({ maxAttempts: 50 }),
    originLimiter: createAttemptLimiter({ maxAttempts: 100 }),
    clock,
  });
  for (const key of ['admin', 'rh', 'dp', 'diretoria']) {
    await env.credentials.setCredentials(env.as(key).userId, `${key}.ficticio`, await hashPassword(STRONG));
  }

  // 1.1-S1 (Q-T4): o seed dá "Salário × ver" a RH, DP, DIRETORIA e ADMIN (acesso sensível, S5/P-93); um grupo comum
  // (fictício, sem salário) para os casos em que o RH aprova (P-94).
  await env.world.store.insertProfile({
    id: COMMON_GROUP,
    systemKey: null,
    code: 'COMUM',
    name: 'Comum (teste)',
    active: true,
    version: 1,
  });
  await env.world.store.addGrant({ profileId: COMMON_GROUP, module: 'collaborators', action: 'view' });

  const advance = (ms) => {
    now = new Date(now.getTime() + ms);
  };
  return { ...env, accounts, resetTokens, auth, advance };
}

async function submit(work) {
  try {
    await work();
  } catch (error) {
    if (error instanceof PendingApprovalError) return error.details.requestId;
    throw error;
  }

  throw new Error('Esperava o envio para aprovação.');
}

const decide = async (env, key, id, decision = 'approve', reason) => {
  const { version } = await env.approvalStore.get(id);
  return env.approvals.decide(env.as(key), id, { decision, reason, expectedVersion: version }, `corr-${key}`);
};

const temporaryPasswordFrom = (message) => /Senha provisória: (\S+)/.exec(message.text)[1];
const tokenFrom = (message) => /#token=(\S+)/.exec(message.text)[1];

test('B5-TC-010 criar usuário (L1) vira pedido; quem criou não aprova (D51); aprovado, nasce com provisória por e-mail que NÃO fica no pedido nem na trilha', async () => {
  const env = await setup();
  await env.world.store.addGrant({ profileId: env.world.profileIds.get('ADMIN'), module: 'approvals-hr', action: 'approve' });
  // 1.1-S1 (Q-T4): o grupo RH tem salário (acesso sensível); aqui um grupo comum, que o RH aprova.
  const id = await submit(() =>
    env.usersService.create(env.as('admin'), { email: ' Nova.Pessoa@Empresa.Example ', profileIds: [COMMON_GROUP] }, 'c'),
  );
  assert.equal(await env.credentials.findByLogin('nova.pessoa@empresa.example'), null); // ainda não existe
  await assert.rejects(decide(env, 'admin', id), AccessDeniedError); // quem criou não aprova, mesmo com a permissão
  assert.equal((await env.outbox.list()).length, 0);

  const approved = await decide(env, 'rh', id);
  const account = await env.credentials.findByLogin('nova.pessoa@empresa.example');
  assert.deepEqual([account.mustChangePassword, account.temporaryPasswordExpiresAt], [true, '2026-10-16T12:00:00.000Z']); // 24 h (P-95)
  assert.equal(approved.result.entityId, account.userId);
  const [mail] = await env.outbox.list();
  assert.deepEqual([mail.to, mail.subject, mail.kind], ['nova.pessoa@empresa.example', 'Seu acesso ao PeopleFlow', 'acesso']);
  const temporary = temporaryPasswordFrom(mail);
  assert.ok(await verifyPassword(temporary, account.passwordHash));
  const stored = JSON.stringify([await env.approvalStore.get(id), await env.world.audit.list()]);
  assert.ok(!stored.includes(temporary), 'a senha provisória não fica no pedido nem na trilha');

  // Login com a provisória entra, mas com a troca obrigatória (o servidor bloqueia o resto — teste HTTP).
  const session = await env.auth.login({ login: 'nova.pessoa@empresa.example', password: temporary, clientKey: 'ip' });
  assert.equal(session.userId, account.userId);
  // Provisória vencida (25 h depois): recusada com orientação, só depois da senha certa.
  env.advance(25 * 3_600_000);
  await assert.rejects(
    env.auth.login({ login: 'nova.pessoa@empresa.example', password: temporary, clientKey: 'ip' }),
    ProvisionalPasswordExpiredError,
  );
});

test('B5-TC-011 criar: e-mail, grupos e colaborador validados juntos; grupo com salário ou Gestor de área → acesso sensível', async () => {
  const env = await setup();
  await assert.rejects(env.usersService.create(env.as('admin'), { email: 'nao-e-email', profileIds: [] }, 'c'), (error) => {
    assert.deepEqual(
      error.details.errors.map((item) => item.field),
      ['email', 'grupos'],
    );
    return true;
  });
  await assert.rejects(
    env.usersService.create(env.as('admin'), { email: 'dp.ficticio', profileIds: [env.world.profileIds.get('DP')] }, 'c'),
    {
      code: 'invalid-email',
    },
  );
  // E-SEC-1: o e-mail vira destinatário — sem ( ) ; " < > , (o espaço das pontas é tirado; no meio, recusado)
  for (const email of [
    'a(b)@empresa.example',
    'a;b@empresa.example',
    '"a"@empresa.example',
    'a<b>@empresa.example',
    'a,b@empresa.example',
    'a b@empresa.example',
  ]) {
    await assert.rejects(
      env.usersService.create(env.as('admin'), { email, profileIds: [COMMON_GROUP] }, 'c'),
      (error) =>
        error.details.errors[0].message ===
        'Informe um e-mail válido (ex.: nome@empresa.com.br), sem espaço nem os caracteres ( ) ; " < > ,',
      email,
    );
  }

  await assert.rejects(
    env.usersService.create(env.as('dp'), { email: 'x@empresa.example', profileIds: [env.world.profileIds.get('DP')] }, 'c'),
    AccessDeniedError,
  );
  const sensitive = await submit(() =>
    env.usersService.create(
      env.as('admin'),
      { email: 'gestor.area@empresa.example', profileIds: [env.world.profileIds.get('GESTOR_AREA')] },
      'c',
    ),
  );
  assert.equal((await env.approvals.get(env.as('admin'), sensitive)).request.steps[0].kind, 'access');
  // 1.1-S1 (Q-T4): o DP tem "Salário × ver" no seed → grupo com salário → acesso sensível.
  const withSalary = await submit(() =>
    env.usersService.create(env.as('admin'), { email: 'dp3@empresa.example', profileIds: [env.world.profileIds.get('DP')] }, 'c'),
  );
  assert.equal((await env.approvals.get(env.as('admin'), withSalary)).request.steps[0].kind, 'access');
  const normal = await submit(() =>
    env.usersService.create(env.as('admin'), { email: 'dp2@empresa.example', profileIds: [COMMON_GROUP] }, 'c'),
  );
  assert.equal((await env.approvals.get(env.as('admin'), normal)).request.steps[0].kind, 'hr');
  // Mesmo e-mail pendente: bloqueado (P-92).
  await assert.rejects(env.usersService.create(env.as('admin'), { email: 'DP2@empresa.example', profileIds: [COMMON_GROUP] }, 'c'), {
    code: 'pending-change-exists',
  });
});

test('B5-TC-012 vínculo ao colaborador (L8): escolhido na lista; o ADMIN vê o CPF mascarado; um usuário por colaborador', async () => {
  const env = await setup();
  const record = {
    id: 'c1',
    ...payrollFields(1),
    registration: 'T-1',
    admissionDate: '2024-01-01',
    jobFunction: 'X',
    employmentType: 'CLT',
    status: 'active',
    version: 1,
  };
  await env.collaboratorStore.insert(record, collaboratorKey(record));
  const id = await submit(() =>
    env.usersService.create(
      env.as('admin'),
      { email: 'pessoa@empresa.example', profileIds: [COMMON_GROUP], collaboratorId: 'c1' }, // 1.1-S1: grupo sem salário, o RH aprova
      'c',
    ),
  );
  const { request } = await env.approvals.get(env.as('rh'), id);
  assert.equal(request.after.collaborator, 'Pessoa Fictícia 001 (matrícula T-1, FIC-01)');
  assert.ok(!JSON.stringify(request).includes(record.cpf), 'o pedido não carrega o CPF');
  await decide(env, 'rh', id);
  const userId = (await env.credentials.findByLogin('pessoa@empresa.example')).userId;
  const forAdmin = await env.usersService.get(env.as('admin'), userId);
  assert.equal(forAdmin.collaborator.cpf, '***.000.001-**');
  await assert.rejects(
    env.usersService.create(
      env.as('admin'),
      { email: 'outra@empresa.example', profileIds: [env.world.profileIds.get('DP')], collaboratorId: 'c1' },
      'c',
    ),
    { code: 'collaborator-linked' },
  );
});

test('B5-TC-013 inativar usuário vira pedido; aprovado, a versão de sessão sobe (a sessão cai na próxima requisição); não inativa a si mesmo', async () => {
  const env = await setup();
  const dp = env.as('dp').userId;
  const before = (await env.credentials.getSessionState(dp)).sessionVersion;
  await assert.rejects(env.usersService.setActive(env.as('admin'), env.as('admin').userId, false, 'c'), { code: 'self-deactivate' });
  const id = await submit(() => env.usersService.setActive(env.as('admin'), dp, false, 'c'));
  assert.equal((await env.world.store.getUser(dp)).active, true);
  // 1.1-S1 (Q-T4): o dp está num grupo com "Salário × ver" → acesso sensível; a DIRETORIA aprova (P-93), o RH não.
  assert.equal((await env.approvals.get(env.as('admin'), id)).request.steps[0].kind, 'access');
  await assert.rejects(decide(env, 'rh', id), AccessDeniedError);
  await decide(env, 'diretoria', id);
  const after = await env.credentials.getSessionState(dp);
  assert.deepEqual([after.active, after.sessionVersion], [false, before + 1]);
});

test('B5-TC-020 trocar a senha: confere a atual; recusa fraca e igual às 5 últimas; grava data, tira a provisória e derruba as outras sessões', async () => {
  const env = await setup();
  const dp = env.as('dp');
  await assert.rejects(env.accounts.changePassword(dp, { current: 'errada', next: 'Outra-Senha-2026!' }), { code: 'wrong-password' });
  await assert.rejects(env.accounts.changePassword(dp, { current: STRONG, next: 'fraca' }), { code: 'weak-password' });
  await assert.rejects(env.accounts.changePassword(dp, { current: STRONG, next: STRONG }), { code: 'reused-password' });
  const version = (await env.credentials.getSessionState(dp.userId)).sessionVersion;
  await env.accounts.changePassword(dp, { current: STRONG, next: 'Outra-Senha-2026!' });
  const account = await env.credentials.findAccount(dp.userId);
  assert.deepEqual(
    [account.mustChangePassword, account.passwordChangedAt, account.passwordHistory.length],
    [false, '2026-10-15T12:00:00.000Z', 1],
  );
  assert.equal((await env.credentials.getSessionState(dp.userId)).sessionVersion, version + 1);
  // Voltar para a anterior: recusado (histórico).
  await assert.rejects(env.accounts.changePassword(dp, { current: 'Outra-Senha-2026!', next: STRONG }), { code: 'reused-password' });
});

test('B5-TC-021 esqueci a senha (L5): mesma mensagem exista ou não o e-mail; link de uso único que vence em 30 min; limite de tentativas', async () => {
  const env = await setup();
  const unknown = env.accounts.requestReset({ email: 'ninguem@empresa.example', clientKey: 'ip-1' });
  const known = env.accounts.requestReset({ email: 'DP.Ficticio', clientKey: 'ip-1' });
  assert.equal(unknown.message, RESET_REQUESTED_MESSAGE);
  assert.equal(known.message, unknown.message);
  await Promise.all([unknown.done, known.done]);
  const mails = await env.outbox.list();
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'dp.ficticio');
  const token = tokenFrom(mails[0]);

  // Senha fraca não gasta o link; senha boa redefine; o mesmo link de novo é recusado.
  await assert.rejects(env.accounts.resetPassword({ token, next: 'fraca', clientKey: 'ip-1' }), { code: 'weak-password' });
  await env.accounts.resetPassword({ token, next: 'Nova-Senha-Forte-1!', clientKey: 'ip-1' });
  assert.ok(await verifyPassword('Nova-Senha-Forte-1!', (await env.credentials.findAccount(env.as('dp').userId)).passwordHash));
  await assert.rejects(env.accounts.resetPassword({ token, next: 'Outra-Senha-Forte-2!', clientKey: 'ip-1' }), {
    code: 'invalid-link',
    message: INVALID_LINK_MESSAGE,
  });

  // Validade de 30 minutos.
  await env.accounts.requestReset({ email: 'dp.ficticio', clientKey: 'ip-2' }).done;
  const late = tokenFrom((await env.outbox.list())[0]);
  env.advance(31 * 60_000);
  await assert.rejects(env.accounts.resetPassword({ token: late, next: 'Outra-Senha-Forte-2!', clientKey: 'ip-2' }), {
    code: 'invalid-link',
  });

  // Limite por e-mail (5, de qualquer IP — 1.2.2): a 6ª tentativa é recusada, sem revelar nada.
  for (let i = 0; i < 4; i += 1) env.accounts.requestReset({ email: 'diretoria.ficticio', clientKey: 'ip-3' });
  env.accounts.requestReset({ email: 'diretoria.ficticio', clientKey: 'ip-3' });
  assert.throws(() => env.accounts.requestReset({ email: 'diretoria.ficticio', clientKey: 'ip-4' }), TooManyAttemptsError);
});

test('A8-TC-002 reenvio do e-mail de acesso: provisória vencida é renovada (24 h a partir de agora); inativo recusado; sem envio de e-mail → pendente da D53; falha no envio não muda nada', async () => {
  const env = await setup();
  await env.world.store.addGrant({ profileId: env.world.profileIds.get('ADMIN'), module: 'approvals-hr', action: 'approve' });
  const id = await submit(() =>
    env.usersService.create(env.as('admin'), { email: 'renova@empresa.example', profileIds: [COMMON_GROUP] }, 'c'),
  );
  await decide(env, 'rh', id);
  const account = await env.credentials.findByLogin('renova@empresa.example');
  env.advance(30 * 3_600_000); // a provisória venceu (24 h)
  await env.usersService.resendAccess(env.as('admin'), account.userId, 'c-reenvio');
  const renewed = await env.credentials.findByLogin('renova@empresa.example');
  assert.equal(renewed.temporaryPasswordExpiresAt, '2026-10-17T18:00:00.000Z'); // agora (15/10 12h + 30 h) + 24 h
  const mail = (await env.outbox.list()).find((item) => item.kind === 'reenvio-acesso');
  assert.equal(mail.to, 'renova@empresa.example');
  const session = await env.auth.login({ login: 'renova@empresa.example', password: temporaryPasswordFrom(mail), clientKey: 'ip' });
  assert.equal(session.userId, account.userId);

  // Falha no envio: a senha e a trilha não mudam (tudo numa transação).
  const failing = createUserAdminService({
    accessStore: env.world.store,
    credentials: env.credentials,
    collaborators: env.collaboratorStore,
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    transaction: env.world.transaction,
    emailSender: {
      send: async () => {
        throw new Error('servidor de e-mail fora do ar (teste)');
      },
    },
    appOrigin: 'http://peopleflow.test',
    clock: () => new Date('2026-10-17T00:00:00.000Z'),
  });
  const trailBefore = (await env.world.audit.list({ entityType: 'user' })).length;
  await assert.rejects(failing.resendAccess(env.as('admin'), account.userId, 'c'), /fora do ar/);
  assert.equal((await env.credentials.findByLogin('renova@empresa.example')).passwordHash, renewed.passwordHash);
  assert.equal((await env.world.audit.list({ entityType: 'user' })).length, trailBefore);

  // Sem o envio de e-mail ligado: pendente da D53 (a rota responde 503).
  const withoutEmail = createUserAdminService({
    accessStore: env.world.store,
    credentials: env.credentials,
    collaborators: env.collaboratorStore,
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    emailSender: null,
    appOrigin: 'http://peopleflow.test',
  });
  await assert.rejects(withoutEmail.resendAccess(env.as('admin'), account.userId, 'c'), { code: 'email-unavailable' });

  // Inativo: recusado.
  const off = await submit(() => env.usersService.setActive(env.as('admin'), account.userId, false, 'c'));
  await decide(env, 'rh', off);
  await assert.rejects(env.usersService.resendAccess(env.as('admin'), account.userId, 'c'), { code: 'inactive-user' });
  await assert.rejects(env.usersService.resendAccess(env.as('rh'), account.userId, 'c'), AccessDeniedError);
});

test('A8-TC-003 (revisão) limite de 1 minuto: dois reenvios simultâneos = um e-mail; depois de 60 s pode de novo; sem envio ligado o botão não aparece; a sessão aberta cai', async () => {
  const env = await setup();
  await env.world.store.addGrant({ profileId: env.world.profileIds.get('ADMIN'), module: 'approvals-hr', action: 'approve' });
  const id = await submit(() =>
    env.usersService.create(env.as('admin'), { email: 'limite@empresa.example', profileIds: [COMMON_GROUP] }, 'c'),
  );
  await decide(env, 'rh', id);
  const account = await env.credentials.findByLogin('limite@empresa.example');
  let clockMs = Date.parse('2026-10-15T12:00:00.000Z');
  const service = createUserAdminService({
    accessStore: env.world.store,
    credentials: env.credentials,
    collaborators: env.collaboratorStore,
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    transaction: env.world.transaction,
    emailSender: env.outbox,
    appOrigin: 'http://peopleflow.test',
    now: () => clockMs,
  });
  const resends = async () =>
    (await env.outbox.list()).filter((mail) => mail.to === 'limite@empresa.example' && mail.kind === 'reenvio-acesso');
  const sessionBefore = (await env.credentials.findAccount(account.userId)).sessionVersion ?? 0;
  const results = await Promise.allSettled([
    service.resendAccess(env.as('admin'), account.userId, 'c1'),
    service.resendAccess(env.as('admin'), account.userId, 'c2'),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(results.find((result) => result.status === 'rejected').reason.code, 'resend-too-soon');
  assert.equal((await resends()).length, 1);
  assert.ok(((await env.credentials.findAccount(account.userId)).sessionVersion ?? 0) > sessionBefore); // a sessão aberta cai
  clockMs += 61_000;
  await service.resendAccess(env.as('admin'), account.userId, 'c3');
  assert.equal((await resends()).length, 2);

  const withoutEmail = createUserAdminService({
    accessStore: env.world.store,
    credentials: env.credentials,
    collaborators: env.collaboratorStore,
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    emailSender: null,
    appOrigin: 'http://peopleflow.test',
  });
  assert.equal((await withoutEmail.get(env.as('admin'), account.userId)).canResendAccess, false);
  assert.equal((await service.get(env.as('admin'), account.userId)).canResendAccess, true);
  await assert.rejects(withoutEmail.resendAccess(env.as('admin'), account.userId, 'c'), {
    message: 'Reenviar o e-mail de acesso está indisponível neste ambiente: o envio de e-mail do TI ainda não foi ligado (D53).',
  });
});

test('A11-TC-002 (QA da A11) "Novo usuário" sabe se o envio de e-mail está ligado: com ele, disponível; sem ele, indisponível (a tela avisa e desabilita)', async () => {
  const env = await setup();
  assert.equal(env.usersService.emailAvailable(), true);
  const withoutEmail = createUserAdminService({
    accessStore: env.world.store,
    credentials: env.credentials,
    collaborators: env.collaboratorStore,
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    emailSender: null,
    appOrigin: 'http://peopleflow.test',
  });
  assert.equal(withoutEmail.emailAvailable(), false);
  await assert.rejects(withoutEmail.create(env.as('admin'), { email: 'sem.envio@empresa.example', profileIds: [COMMON_GROUP] }, 'c'), {
    code: 'email-unavailable',
  });
});

test('B5-TC-031 E-SEC-1: "esqueci a senha" de um login gravado fora da regra de destinatário não manda e-mail (a resposta é a mesma)', async () => {
  const env = await setup();
  // gravado direto (o cadastro já recusa): simula um login antigo com vírgula
  await env.credentials.setCredentials(
    env.as('diretoria').userId,
    'pessoa@empresa.example,terceiro@outra.example',
    await hashPassword(STRONG),
  );
  const sent = env.accounts.requestReset({ email: 'pessoa@empresa.example,terceiro@outra.example', clientKey: 'ip-9' });
  assert.equal(sent.message, RESET_REQUESTED_MESSAGE);
  await sent.done;
  assert.equal((await env.outbox.list()).length, 0);
});

test('B5-TC-032 1.2.2: "esqueci a senha" — 5 por e-mail valem de qualquer IP; por IP (padrão 20) desligável; o pedido barrado pelo e-mail não gasta o limite do IP', async () => {
  const env = await setup();
  const make = (perIp) =>
    createAccountService({
      credentials: env.credentials,
      resetTokens: createMemoryResetTokenStore(),
      emailSender: env.outbox,
      clock: () => new Date('2026-10-15T12:00:00.000Z'),
      appOrigin: 'http://peopleflow.test',
      requestLimiter: createAttemptLimiter({ maxAttempts: perIp }),
      emailLimiter: createAttemptLimiter({ maxAttempts: 5 }),
      resetLimiter: createAttemptLimiter({ maxAttempts: 10 }),
      audit: env.world.audit,
      transaction: env.world.transaction,
    });
  const shared = '172.17.0.1'; // Docker Desktop: o mesmo IP para todos
  const accounts = make(20);
  for (let i = 0; i < 5; i += 1) accounts.requestReset({ email: 'dp.ficticio', clientKey: `ip-${i}` });
  assert.throws(() => accounts.requestReset({ email: 'dp.ficticio', clientKey: 'ip-novo' }), TooManyAttemptsError, 'por e-mail, sem o IP');
  for (let i = 0; i < 10; i += 1)
    assert.throws(() => accounts.requestReset({ email: 'dp.ficticio', clientKey: shared }), TooManyAttemptsError);
  // os 10 barrados pelo e-mail não gastaram o IP: mais 20 pedidos (e-mails diferentes) passam
  for (let i = 0; i < 20; i += 1) accounts.requestReset({ email: `pessoa${i}.ficticio`, clientKey: shared });
  assert.throws(() => accounts.requestReset({ email: 'mais.uma', clientKey: shared }), TooManyAttemptsError, '21º pedido do mesmo IP');
  const off = make(0); // PF_LIMITE_IP_ESQUECI_SENHA=0 (pacote do TI)
  for (let i = 0; i < 200; i += 1) off.requestReset({ email: `pessoa${i % 40}.ficticio`, clientKey: shared });
});
