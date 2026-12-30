// NSI-364 — envio pela API do Microsoft 365 (Graph, sendMail) com autenticação de aplicativo, contra um servidor FALSO do Graph
// (tests/helpers/graph-sink.js; nada sai da máquina). Tenant, aplicativo, segredo e caixas FICTÍCIOS, gerados na hora.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { createGraphTransport } from '../../../src/server/adapters/email/graph-transport.js';
import { createEmailDelivery, EMAIL_RESULTS, failureReason, retryDelayMs } from '../../../src/server/core/email/email-delivery.js';
import { createMemoryOutbox } from '../../../src/server/adapters/memory/memory-account-stores.js';
import { loadConfig } from '../../../src/server/config.js';
import { startGraphSink } from '../../helpers/graph-sink.js';

const app = () => ({
  tenantId: randomUUID(),
  clientId: randomUUID(),
  clientSecret: randomBytes(18).toString('base64url'), // valor FICTÍCIO gerado na hora
  mailbox: 'nao-responda@empresa.example',
});
const message = (to = 'pessoa@empresa.example') => ({ from: 'ignorado', to, subject: 'Seu acesso ao PeopleFlow', text: 'Texto fictício' });

async function withGraph(work, options = {}) {
  const credentials = { ...app(), ...options };
  const sink = await startGraphSink(credentials);
  try {
    const transport = createGraphTransport({ ...credentials, authorityUrl: sink.url, graphUrl: sink.url });
    await work({ sink, transport, credentials });
  } finally {
    await sink.close();
  }
}

test('NSI364-GR-001 Graph: pede o token uma vez (client credentials) e manda pelo sendMail da caixa, texto simples, sem guardar em Itens enviados', async () => {
  await withGraph(async ({ sink, transport }) => {
    await transport.send(message());
    await transport.send(message('outra@empresa.example'));
    assert.equal(sink.tokenRequests, 1, 'o token é reaproveitado até perto de vencer');
    assert.equal(sink.messages.length, 2);
    const [first] = sink.messages;
    assert.equal(first.saveToSentItems, false);
    assert.deepEqual(first.message.toRecipients, [{ emailAddress: { address: 'pessoa@empresa.example' } }]);
    assert.deepEqual(
      [first.message.subject, first.message.body.contentType, first.message.body.content],
      ['Seu acesso ao PeopleFlow', 'Text', 'Texto fictício'],
    );
    assert.deepEqual(first.message.internetMessageHeaders, [{ name: 'X-Auto-Response-Suppress', value: 'All' }]);
  });
});

test('NSI364-GR-002 Graph: segredo errado → "GRAPH_TOKEN 401 invalid_client"; a mensagem nunca traz o segredo', async () => {
  await withGraph(async ({ sink, credentials }) => {
    const wrong = createGraphTransport({
      ...credentials,
      clientSecret: 'outro-valor-ficticio',
      authorityUrl: sink.url,
      graphUrl: sink.url,
    });
    const error = await wrong.send(message()).then(
      () => null,
      (caught) => caught,
    );
    assert.equal(failureReason(error), 'GRAPH_TOKEN 401 invalid_client');
    assert.ok(
      !JSON.stringify({ message: error.message, code: error.code, response: error.responseCode }).includes(credentials.clientSecret),
    );
    assert.equal(sink.messages.length, 0);
  });
});

test('NSI364-GR-003 Graph: token recusado (401) → falha desta vez; a próxima tentativa pede token novo e sai', async () => {
  await withGraph(async ({ sink, transport }) => {
    await transport.send(message());
    sink.expireTokens();
    await assert.rejects(transport.send(message()), (error) => failureReason(error) === 'GRAPH 401 InvalidAuthenticationToken');
    await transport.send(message());
    assert.equal(sink.tokenRequests, 2);
    assert.equal(sink.messages.length, 2);
  });
});

test('NSI364-GR-004 Graph: caixa fora da política de acesso → "GRAPH 403 ErrorAccessDenied"; limite da Microsoft → "GRAPH 429"', async () => {
  await withGraph(async ({ sink, credentials }) => {
    const otherBox = createGraphTransport({
      ...credentials,
      mailbox: 'outra-caixa@empresa.example',
      authorityUrl: sink.url,
      graphUrl: sink.url,
    });
    await assert.rejects(otherBox.send(message()), (error) => failureReason(error) === 'GRAPH 403 ErrorAccessDenied');
    const transport = createGraphTransport({ ...credentials, authorityUrl: sink.url, graphUrl: sink.url });
    sink.fail({ status: 429, code: 'ApplicationThrottled' });
    await assert.rejects(transport.send(message()), (error) => failureReason(error) === 'GRAPH 429 ApplicationThrottled');
  });
});

test('NSI364-GR-005 Graph fora do ar → código da rede (sem URL nem texto); destinatário fora da regra (E-SEC-1) nem chega à Microsoft', async () => {
  const probe = createServer();
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const closed = `http://127.0.0.1:${probe.address().port}`;
  await new Promise((resolve) => probe.close(resolve));
  const offline = createGraphTransport({ ...app(), authorityUrl: closed, graphUrl: closed });
  await assert.rejects(offline.send(message()), (error) => error.code === 'ECONNREFUSED' && !error.message.includes('127.0.0.1'));
  await withGraph(async ({ sink, transport }) => {
    await assert.rejects(transport.send(message('a@empresa.example, b@empresa.example')), { code: 'EDESTINATARIO' });
    assert.equal(sink.tokenRequests, 0);
  });
});

test('NSI364-GR-006 Graph pela mesma fila: 503 na 1ª tentativa → nova tentativa agendada; na 2ª sai; as duas na trilha, sem o texto', async () => {
  await withGraph(async ({ sink, transport }) => {
    let now = new Date('2026-12-28T10:00:00.000Z');
    const outbox = createMemoryOutbox({ clock: () => now, deliver: true });
    const trail = [];
    const delivery = createEmailDelivery({
      outbox,
      transport,
      from: 'nao-responda@empresa.example',
      clock: () => now,
      audit: { record: async (entry) => trail.push(entry) },
      schedule: () => {},
    });
    await outbox.send({
      to: 'pessoa@empresa.example',
      kind: 'acesso',
      subject: 'Seu acesso ao PeopleFlow',
      text: 'Senha provisória: Ficticia-1',
    });
    sink.fail({ status: 503, code: 'ServiceUnavailable' });
    await delivery.deliverDue();
    now = new Date(now.getTime() + retryDelayMs(1));
    await delivery.deliverDue();
    assert.deepEqual(
      trail.map((entry) => [entry.after.tentativa, entry.after.resultado, entry.after.motivo ?? null]),
      [
        [1, EMAIL_RESULTS.retry, 'GRAPH 503 ServiceUnavailable'],
        [2, EMAIL_RESULTS.sent, null],
      ],
    );
    assert.ok(!JSON.stringify(trail).includes('Ficticia-1'));
    assert.equal(sink.messages.length, 1);
  });
});

// --- configuração (PF_EMAIL_MODO) ------------------------------------------------------------------------------------------

const base = { PF_ENV: 'development', PF_DB_NAME: 'peopleflow_dev', PF_DB_USER: 'u', PF_DB_PASSWORD: 'x' };
const graphEnv = () => ({
  PF_EMAIL_MODO: 'graph',
  PF_GRAPH_TENANT_ID: randomUUID(),
  PF_GRAPH_CLIENT_ID: randomUUID(),
  PF_GRAPH_CLIENT_SECRET: randomBytes(18).toString('base64url'),
  PF_GRAPH_REMETENTE: 'Nao-Responda@empresa.example',
});
const refusal = (env, secret) => {
  try {
    loadConfig({ ...base, ...env });
  } catch (error) {
    assert.ok(!secret || !error.message.includes(secret), 'a mensagem não mostra o segredo');
    return error.message;
  }

  return null;
};

test('NSI364-GR-020 PF_EMAIL_MODO: vazio = SMTP de sempre; graph completo sobe (caixa em minúsculas); incompleto, inválido ou com PF_SMTP_* junto não sobe, sem mostrar o segredo', () => {
  assert.equal(loadConfig(base).graph, null);
  const env = graphEnv();
  const config = loadConfig({ ...base, ...env });
  assert.equal(config.smtp, null);
  assert.deepEqual(config.graph, {
    tenantId: env.PF_GRAPH_TENANT_ID,
    clientId: env.PF_GRAPH_CLIENT_ID,
    clientSecret: env.PF_GRAPH_CLIENT_SECRET,
    mailbox: 'nao-responda@empresa.example',
  });
  assert.equal(loadConfig({ ...base, ...env, PF_GRAPH_TENANT_ID: 'empresa.onmicrosoft.com' }).graph.tenantId, 'empresa.onmicrosoft.com');
  const secret = env.PF_GRAPH_CLIENT_SECRET;
  assert.match(refusal({ ...env, PF_EMAIL_MODO: 'outro' }, secret), /PF_EMAIL_MODO deve ser smtp ou graph/);
  assert.match(refusal({ ...env, PF_GRAPH_TENANT_ID: '' }, secret), /PF_GRAPH_TENANT_ID/);
  assert.match(refusal({ ...env, PF_GRAPH_CLIENT_ID: 'nao-e-guid' }, secret), /PF_GRAPH_CLIENT_ID/);
  assert.match(refusal({ ...env, PF_GRAPH_CLIENT_SECRET: ' ' }, secret), /PF_GRAPH_CLIENT_SECRET/);
  assert.match(refusal({ ...env, PF_GRAPH_REMETENTE: 'sem-arroba' }, secret), /PF_GRAPH_REMETENTE/);
  assert.match(refusal({ ...env, PF_SMTP_HOST: 'smtp.office365.com' }, secret), /um modo de envio por vez/);
});
