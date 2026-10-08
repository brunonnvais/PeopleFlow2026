import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { resolvePublicPath } from '../../src/server/http/static-files.js';
import { createApp, SECURITY_HEADERS } from '../../src/server/http/app.js';
import { createLogger } from '../../src/server/logger.js';

test('caminho público não escapa da raiz (path traversal)', () => {
  const root = process.cwd();
  assert.equal(resolvePublicPath(root, '/../package.json'), resolvePublicPath(root, '/package.json'));
  assert.equal(resolvePublicPath(root, '/%2e%2e/%2e%2e/etc/passwd')?.startsWith(root), true);
  assert.equal(resolvePublicPath(root, '/%00'), null);
  assert.equal(resolvePublicPath(root, '/%E0%A4%A'), null);
});

async function withServer(run) {
  const lines = [];
  const server = createServer(createApp({ logger: createLogger({ sink: (l) => lines.push(l) }) }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(base, lines);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('health, cabeçalhos de segurança e página por URL', async () => {
  await withServer(async (base) => {
    const health = await fetch(`${base}/health/live`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok' });
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      assert.equal(health.headers.get(name), value, name);
    }

    for (const path of ['/', '/sobre', '/sobre/']) {
      const page = await fetch(`${base}${path}`);
      assert.equal(page.status, 200, path);
      assert.match(await page.text(), /<html lang="pt-BR">/);
    }

    assert.equal((await fetch(`${base}/js/inexistente.js`)).status, 404);
  });
});

test('rota de página inexistente responde 404 com a página amigável, sem detalhe interno', async () => {
  await withServer(async (base) => {
    const page = await fetch(`${base}/colaboradores/999`);
    assert.equal(page.status, 404);
    assert.equal(page.headers.get('content-type'), 'text/html; charset=utf-8');
    const html = await page.text();
    assert.match(html, /<html lang="pt-BR">/);
    assert.ok(!/at .+\.js:\d+|Error:|stack/i.test(html));
    assert.equal((await fetch(`${base}/colaboradores/999`, { method: 'HEAD' })).status, 404);
  });
});

test('API de módulo ainda não existe e métodos de escrita são recusados', async () => {
  await withServer(async (base) => {
    assert.equal((await fetch(`${base}/api/colaboradores`)).status, 404);
    assert.equal((await fetch(`${base}/health/live`, { method: 'POST' })).status, 405);
  });
});

test('o log de acesso não contém a query string (pode carregar dado pessoal)', async () => {
  await withServer(async (base, lines) => {
    await fetch(`${base}/?cpf=12345678909&nome=Pessoa`);
    const access = lines.map((l) => JSON.parse(l)).find((e) => e.message === 'http');
    assert.equal(access.path, '/');
    assert.ok(!lines.join('\n').includes('12345678909'));
  });
});

test('Express não expõe X-Powered-By nem ETag', async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/`);
    assert.equal(response.headers.get('x-powered-by'), null);
    assert.equal(response.headers.get('etag'), null);
  });
});

test('erro inesperado: 500 genérico com correlation ID, sem detalhe interno; detalhe só no log', async () => {
  const lines = [];
  const server = createServer(createApp({ logger: createLogger({ sink: (l) => lines.push(l) }), publicRoot: null }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/`);
    assert.equal(response.status, 500);
    const body = await response.json();
    assert.equal(body.error, 'Erro inesperado.');
    assert.equal(body.correlationId, response.headers.get('x-correlation-id'));
    assert.deepEqual(Object.keys(body).sort(), ['correlationId', 'error']);
    assert.ok(lines.some((line) => line.includes('Erro não tratado') && line.includes(body.correlationId)));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
