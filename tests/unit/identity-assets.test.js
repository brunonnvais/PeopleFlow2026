// Identidade visual do PeopleFlow (F-10): ícones dos módulos do kit, SEM o viadoc.svg (ViaDoc fora do escopo da v2.1,
// Seção 13). Este teste impede que o ícone (ou qualquer arquivo "viadoc") entre no front-end por engano.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../../src/web/', import.meta.url));
const listAll = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listAll(join(dir, entry.name)) : [join(dir, entry.name)],
  );

test('nenhum arquivo "viadoc" no front-end (F-10: proibido)', () => {
  assert.deepEqual(
    listAll(web).filter((file) => /viadoc/i.test(file)),
    [],
  );
});

test('ícones dos módulos: os 15 do kit, todos SVG', () => {
  const icons = readdirSync(join(web, 'img/icones'));
  assert.equal(icons.length, 15);
  assert.ok(icons.every((name) => name.endsWith('.svg')));
});
