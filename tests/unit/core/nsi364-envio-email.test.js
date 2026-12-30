// NSI-364 (pedido do Tadeu, 28/12; "igual ao Cadence") — envio de e-mail direto do PeopleFlow: cada tentativa vai para a trilha
// (para quem, assunto, tipo, resultado; nunca o texto), aviso de pendência na Central a quem decide, remetente do Microsoft 365
// igual ao usuário, e-mail automático. E-mails e logins FICTÍCIOS; transporte falso (o SMTP de verdade é testado na integração,
// com o servidor SMTP fictício). Nenhum e-mail real sai daqui.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createMemoryOutbox } from '../../../src/server/adapters/memory/memory-account-stores.js';
import {
  createEmailDelivery,
  EMAIL_ACTOR,
  EMAIL_RESULTS,
  MAX_DELIVERY_ATTEMPTS,
  retryDelayMs,
} from '../../../src/server/core/email/email-delivery.js';
import {
  AUTOMATIC_FOOTER,
  CENTRAL_NOTICE_KIND,
  CENTRAL_NOTICE_SUBJECT,
  createCentralNotifier,
} from '../../../src/server/core/email/central-notice.js';
import { loadConfig } from '../../../src/server/config.js';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { insertChoiceReferences, payrollFields } from '../../helpers/collaborator-fixtures.js';
import { collaboratorKey } from '../../../src/server/core/collaborators/collaborator.js';
import { PendingApprovalError } from '../../../src/server/core/shared/errors.js';

const SECRET = 'Senha provisória: Ficticia-123-Abc';

function deliverySetup({ failures = 0, auditFails = false } = {}) {
  let now = new Date('2026-12-28T10:00:00.000Z');
  const clock = () => now;
  const outbox = createMemoryOutbox({ clock, deliver: true });
  const trail = [];
  const logged = [];
  let toFail = failures;
  const transport = {
    async send() {
      if (toFail > 0) {
        toFail -= 1;
        throw Object.assign(new Error('recusado para pessoa@empresa.example'), { code: 'EAUTH', responseCode: 535 });
      }
    },
  };
  const audit = {
    async record(entry) {
      if (auditFails) throw new Error('trilha fora do ar');
      trail.push(entry);
    },
  };
  const logger = { info() {}, warn() {}, error: (message) => logged.push(message) };
  const delivery = createEmailDelivery({
    outbox,
    transport,
    from: 'PeopleFlow <nao-responda@empresa.example>',
    clock,
    logger,
    audit,
    schedule: () => {},
  });
  return { outbox, delivery, trail, logged, advance: (ms) => (now = new Date(now.getTime() + ms)) };
}

const accessMessage = { to: 'pessoa@empresa.example', kind: 'acesso', subject: 'Seu acesso ao PeopleFlow', text: SECRET };

test('NSI364-TC-001 entregue: uma linha na trilha com para quem, assunto, tipo, tentativa e "enviado" — sem o texto (nem a senha)', async () => {
  const { outbox, delivery, trail } = deliverySetup();
  await outbox.send(accessMessage);
  await delivery.deliverDue();
  assert.equal(trail.length, 1);
  const [entry] = trail;
  assert.deepEqual([entry.actorUserId, entry.operation, entry.entityType], [EMAIL_ACTOR, 'send', 'email']);
  assert.deepEqual(entry.after, {
    para: 'pessoa@empresa.example',
    assunto: 'Seu acesso ao PeopleFlow',
    tipo: 'acesso',
    tentativa: 1,
    resultado: EMAIL_RESULTS.sent,
  });
  assert.ok(!JSON.stringify(trail).includes('Ficticia-123-Abc'), 'a senha provisória nunca vai para a trilha');
  assert.ok(entry.correlationId.length <= 64);
});

test('NSI364-TC-002 não saiu: cada tentativa na trilha com o motivo (só o código); na 5ª, "tentativas esgotadas"', async () => {
  const { outbox, delivery, trail, advance } = deliverySetup({ failures: MAX_DELIVERY_ATTEMPTS });
  await outbox.send(accessMessage);
  for (let attempt = 1; attempt <= MAX_DELIVERY_ATTEMPTS; attempt += 1) {
    await delivery.deliverDue();
    advance(retryDelayMs(attempt));
  }

  assert.deepEqual(
    trail.map((entry) => [entry.after.tentativa, entry.after.resultado, entry.after.motivo]),
    [
      [1, EMAIL_RESULTS.retry, 'EAUTH 535'],
      [2, EMAIL_RESULTS.retry, 'EAUTH 535'],
      [3, EMAIL_RESULTS.retry, 'EAUTH 535'],
      [4, EMAIL_RESULTS.retry, 'EAUTH 535'],
      [5, EMAIL_RESULTS.failed, 'EAUTH 535'],
    ],
  );
  assert.ok(!JSON.stringify(trail).includes('recusado para'), 'o texto da resposta do servidor (pode ter o endereço) não vai');
  const [row] = await outbox.recent();
  assert.equal(row.status, 'failed');
});

test('NSI364-TC-003 trilha fora do ar: o e-mail sai e é marcado como entregue mesmo assim (a falha fica no log, sem o conteúdo)', async () => {
  const { outbox, delivery, logged } = deliverySetup({ auditFails: true });
  await outbox.send(accessMessage);
  assert.deepEqual(await delivery.deliverDue(), { claimed: 1, sent: 1 });
  const [row] = await outbox.recent();
  assert.equal(row.status, 'sent');
  assert.ok(logged.some((message) => message.includes('trilha')));
});

test('NSI364-TC-004 aviso da Central: só para login que é e-mail, sem repetir; texto sem dado do pedido, com o link e o "não responda"', async () => {
  const sent = [];
  const notifier = createCentralNotifier({
    emailSender: { send: async (message) => sent.push(message) },
    appOrigin: 'https://peopleflow.example',
  });
  const count = await notifier.stepPending({
    recipients: ['aprovador@empresa.example', 'aprovador@empresa.example', 'rh.ficticio', 'outro@empresa.example'],
    stepLabel: 'DP',
  });
  assert.equal(count, 2);
  assert.deepEqual(
    sent.map((message) => [message.to, message.kind, message.subject]),
    [
      ['aprovador@empresa.example', CENTRAL_NOTICE_KIND, CENTRAL_NOTICE_SUBJECT],
      ['outro@empresa.example', CENTRAL_NOTICE_KIND, CENTRAL_NOTICE_SUBJECT],
    ],
  );
  assert.match(sent[0].text, /etapa: DP/);
  assert.match(sent[0].text, /https:\/\/peopleflow\.example\/aprovacoes/);
  assert.ok(sent[0].text.endsWith(AUTOMATIC_FOOTER));
  await notifier.questionAsked({ recipient: 'perguntado@empresa.example' });
  assert.match(sent.at(-1).text, /pergunta/);
});

test('NSI364-TC-005 aviso da Central: falha ao gravar um aviso não lança (o pedido já foi gravado); sem envio de e-mail, nada', async () => {
  const logged = [];
  const failing = createCentralNotifier({
    emailSender: {
      send: async () => {
        throw new Error('banco fora do ar');
      },
    },
    appOrigin: 'https://peopleflow.example',
    logger: { warn() {}, error: (message) => logged.push(message) },
  });
  assert.equal(await failing.stepPending({ recipients: ['a@empresa.example'], stepLabel: 'RH' }), 0);
  assert.equal(logged.length, 1);
  const off = createCentralNotifier({ emailSender: null, appOrigin: 'https://peopleflow.example' });
  assert.equal(await off.stepPending({ recipients: ['a@empresa.example'], stepLabel: 'RH' }), 0);
});

// --- fila de aprovações: quem recebe o aviso ------------------------------------------------------------------------------

const RECORD = {
  id: 'c1',
  ...payrollFields(1, { costCenter: 'FIC.01.001' }),
  registration: 'T-0001',
  admissionDate: '2024-03-01',
  jobFunction: 'Conferente',
  employmentType: 'CLT',
  unit: 'Unidade A',
  status: 'active',
  version: 1,
};

async function approvalSetup(notifier) {
  const env = await createApprovalWorld({ notifier });
  await env.collaboratorStore.insert(RECORD, collaboratorKey(RECORD));
  await insertChoiceReferences(env.collaboratorStore, collaboratorKey, { jobFunctions: ['Supervisor'], shifts: ['2º turno'] });
  return env;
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

const recorder = () => {
  const calls = [];
  return {
    calls,
    stepPending: async (notice) => calls.push({ type: 'step', ...notice }),
    questionAsked: async (notice) => calls.push({ type: 'question', ...notice }),
    reportError: (error) => calls.push({ type: 'error', error }),
  };
};

test('NSI364-TC-010 pedido novo: avisa quem pode decidir a etapa atual (o DP), nunca quem gerou (D51), mesmo com a permissão', async () => {
  const notifier = recorder();
  const env = await approvalSetup(notifier);
  // o RH também teria "Aprovações (DP) × aprovar": continua fora, porque gerou o pedido
  await env.world.store.addGrant({ profileId: env.world.profileIds.get('RH'), module: 'approvals-dp', action: 'approve' });
  await submit(() => env.collaborators.update(env.as('rh'), 'c1', { name: 'Pessoa Renomeada' }, 1, 'c'));
  // a outra pessoa do RH (rh2) não gerou: também recebe (decide pela mesma permissão)
  assert.deepEqual(notifier.calls, [{ type: 'step', recipients: ['rh2.ficticio', 'dp.ficticio'], stepLabel: 'DP' }]);
});

test('NSI364-TC-011 pergunta na Central: avisa a pessoa perguntada; decidir encerrando não avisa ninguém', async () => {
  const notifier = recorder();
  const env = await approvalSetup(notifier);
  const id = await submit(() => env.collaborators.update(env.as('rh'), 'c1', { name: 'Outro Nome' }, 1, 'c'));
  notifier.calls.length = 0;
  const asked = await env.approvals.ask(env.as('dp'), id, { toUserId: 'u-rh', text: 'Confere o nome?', expectedVersion: 1 }, 'c-ask');
  assert.deepEqual(notifier.calls, [{ type: 'question', recipient: 'rh.ficticio' }]);
  notifier.calls.length = 0;
  await env.approvals.decide(env.as('dp'), id, { decision: 'approve', expectedVersion: asked.version }, 'c-ok');
  assert.deepEqual(notifier.calls, [], 'aprovado de vez: nada pendente, nenhum aviso');
});

test('NSI364-TC-012 aviso que falha ao montar a lista: o pedido continua gravado e a falha vai para o notificador (log)', async () => {
  const notifier = recorder();
  notifier.stepPending = async () => {
    throw new Error('falhou ao avisar');
  };
  const env = await approvalSetup(notifier);
  const id = await submit(() => env.collaborators.update(env.as('rh'), 'c1', { name: 'Mais Um Nome' }, 1, 'c'));
  assert.equal((await env.approvalStore.get(id)).status, 'pending');
  assert.deepEqual(
    notifier.calls.map((call) => [call.type, call.error?.message]),
    [['error', 'falhou ao avisar']],
  );
});

// --- configuração -----------------------------------------------------------------------------------------------------------

/** Valor FICTÍCIO gerado na hora (nada que pareça senha no código). */
const smtpSecret = randomBytes(12).toString('base64url');
const base = { PF_ENV: 'development', PF_DB_NAME: 'peopleflow_dev', PF_DB_USER: 'u', PF_DB_PASSWORD: 'x' };
const m365 = {
  PF_SMTP_HOST: 'smtp.office365.com',
  PF_SMTP_PORT: '587',
  PF_SMTP_SECURITY: 'starttls',
  PF_SMTP_USER: 'nao-responda@empresa.example',
  PF_SMTP_PASSWORD: smtpSecret,
};

test('NSI364-TC-020 Microsoft 365: remetente diferente da caixa que autentica não sobe (SendAsDenied); igual (com nome) sobe; a senha nunca aparece', () => {
  assert.throws(
    () => loadConfig({ ...base, ...m365, PF_SMTP_FROM: 'PeopleFlow <outra@empresa.example>' }),
    (error) => /mesma caixa de PF_SMTP_USER/.test(error.message) && !error.message.includes(smtpSecret),
  );
  const config = loadConfig({ ...base, ...m365, PF_SMTP_FROM: 'PeopleFlow (não responda) <Nao-Responda@empresa.example>' });
  assert.deepEqual(
    [config.smtp.host, config.smtp.security, config.smtp.user],
    ['smtp.office365.com', 'starttls', 'nao-responda@empresa.example'],
  );
  // outro servidor (ex.: o SMTP de teste dos pilotos) não tem essa regra
  const other = loadConfig({ ...base, ...m365, PF_SMTP_HOST: 'smtp.ficticio.example', PF_SMTP_FROM: 'PeopleFlow <outra@empresa.example>' });
  assert.equal(other.smtp.host, 'smtp.ficticio.example');
});
