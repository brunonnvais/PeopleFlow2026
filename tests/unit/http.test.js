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

    const page = await fetch(`${base}/qualquer/rota`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /<html lang="pt-BR">/);
    assert.equal((await fetch(`${base}/js/inexistente.js`)).status, 404);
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
