// 1.1-G2 (revisão) — leitura do corpo do envio dos .zip (src/server/http/request-body.js) sobre um servidor HTTP de verdade:
// a conexão que cai ANTES da leitura começar (enquanto a rota confere permissão e registro LGPD) não deixa a espera pendurada
// (o "um envio por vez" ficaria preso); envio parado é dado como interrompido; o corpo completo chega inteiro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { ABORTED_MESSAGE, connectionLost, readRequestBody } from '../../src/server/http/request-body.js';

/** Servidor que espera `delayMs` (como a conferência de permissões) e então lê o corpo; devolve o resultado da leitura. */
async function withReader({ delayMs = 0, idleMs } = {}, run) {
  let outcome;
  const settled = new Promise((resolve) => {
    outcome = resolve;
  });
  const server = createServer(async (request, response) => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    try {
      const body = await readRequestBody(request, Number(request.headers['content-length']), { idleMs });
      outcome({ body });
      response.end('ok');
    } catch (error) {
      outcome({ error });
      if (!response.destroyed) response.destroy();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    return await run(server.address().port, () =>
      Promise.race([settled, new Promise((resolve) => setTimeout(() => resolve({ hung: true }), 3000))]),
    );
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

const post = (port, length) => {
  const request = httpRequest({ host: '127.0.0.1', port, method: 'POST', path: '/', headers: { 'content-length': length } });
  request.on('error', () => {});
  return request;
};

test('G2-TC-050 conexão que cai ANTES da leitura começar: recusa na hora, sem ficar esperando para sempre', async () => {
  await withReader({ delayMs: 300 }, async (port, result) => {
    const request = post(port, 1000);
    request.write(Buffer.alloc(100), () => setTimeout(() => request.destroy(), 20)); // cai durante a "conferência" (300 ms)
    const { error, hung } = await result();
    assert.equal(hung, undefined, 'a leitura não pode ficar pendurada');
    assert.equal(error?.message, ABORTED_MESSAGE);
  });
  // e o teste rápido, sem rede: requisição já destruída
  await assert.rejects(readRequestBody({ destroyed: true }, 10), { message: ABORTED_MESSAGE });
  assert.equal(connectionLost({ complete: false, socket: { destroyed: true } }), true);
  assert.equal(connectionLost({ complete: true, socket: { destroyed: true } }), false);
});

test('G2-TC-051 envio parado (nenhum byte por idleMs): interrompido e a conexão é fechada', async () => {
  await withReader({ idleMs: 200 }, async (port, result) => {
    const request = post(port, 1000);
    request.write(Buffer.alloc(100)); // manda um pouco e para
    const { error, hung } = await result();
    assert.equal(hung, undefined);
    assert.equal(error?.message, ABORTED_MESSAGE);
    request.destroy();
  });
});

test('G2-TC-052 corpo completo: chega inteiro, byte a byte', async () => {
  await withReader({}, async (port, result) => {
    const payload = Buffer.from(Array.from({ length: 70_000 }, (_, index) => index % 251));
    const request = post(port, payload.length);
    request.end(payload);
    const { body, error } = await result();
    assert.equal(error, undefined);
    assert.ok(body.equals(payload));
  });
});
