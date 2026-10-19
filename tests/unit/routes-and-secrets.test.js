import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { documentTitle, resolveRoute } from '../../src/web/js/routes.js';
import { scanText } from '../../scripts/secret-scan.js';

test('rotas resolvem pela URL; desconhecida vira "não encontrado" sem repetir o caminho no título', () => {
  assert.equal(resolveRoute('/').page, 'home');
  assert.equal(resolveRoute('/sobre/').page, 'about');
  // F38: lista de colaboradores; o item de menu depende da permissão de ver (P-51).
  assert.equal(resolveRoute('/colaboradores').page, 'collaborators');
  // 1.1-A1 (Q-T2): o Gestor vê o item pela permissão da equipe.
  assert.equal(resolveRoute('/colaboradores').permission, 'collaborators:view|collaborators-team:view');
  // F39: detalhe e edição com o id na URL; o título da aba nunca repete o id.
  const detail = resolveRoute('/colaboradores/abc-123');
  assert.deepEqual([detail.page, detail.params.id, documentTitle(detail)], ['collaboratorDetail', 'abc-123', 'Colaborador · PeopleFlow']);
  assert.equal(resolveRoute('/colaboradores/abc-123/editar').page, 'collaboratorEdit');
  assert.equal(resolveRoute('/colaboradores/novo').page, 'collaboratorNew');
  const unknown = resolveRoute('/colaboradores/123/inexistente');
  assert.equal(unknown.page, 'notFound');
  assert.equal(documentTitle(unknown), 'Página não encontrada · PeopleFlow');
  assert.ok(!documentTitle(unknown).includes('123'));
  assert.equal(resolveRoute('/colaboradores/a.b').page, 'notFound'); // id com caractere fora do padrão
});

// Os exemplos fictícios são montados em tempo de execução para não existirem literalmente no repositório.
const join = (...parts) => parts.join('');

test('varredura de segredos detecta padrões perigosos fictícios', () => {
  assert.deepEqual(scanText(join('Server=x;', 'Pwd', '=abc12345;')), ['senha em connection string']);
  assert.ok(scanText(join('pass', 'word = "', 'valorFicticio1', '"')).includes('senha atribuída'));
  assert.ok(scanText(join('sec', 'ret: "', 'valorFicticio2', '"')).includes('senha atribuída'));
  assert.ok(scanText(join('-----BEGIN RSA ', 'PRIVATE KEY-----')).includes('chave privada'));
  assert.ok(scanText(join('AK', 'IA', 'FICTICIO00000000')).includes('chave AWS'));
  assert.ok(scanText(join('gh', 'p_', 'x'.repeat(36))).includes('token GitHub'));
});

test('varredura de segredos não acusa arquivo normal nem placeholder vazio', () => {
  assert.deepEqual(scanText('export function soma(a, b) {\n  return a + b;\n}\n'), []);
  assert.deepEqual(scanText('PF_DB_PASSWORD=\nsenha do usuário fictício'), []);
});

test('varredura do próprio repositório está limpa', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const output = execFileSync(process.execPath, ['scripts/secret-scan.js'], { cwd: root, encoding: 'utf8' });
  assert.match(output, /nenhum achado/);
});
