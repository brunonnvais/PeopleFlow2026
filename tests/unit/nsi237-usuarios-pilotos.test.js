// NSI-237 — Usuários e permissões dos pilotos (scripts/usuarios-pilotos-onda2.js): arquivo de pessoas fora do Git, só a
// instância dos pilotos, prévia por padrão e e-mails sempre mascarados na saída. Dados 100% FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PEOPLE_KEYS,
  PILOT_GRANTS,
  PILOT_USERS,
  maskEmail,
  parseArgs,
  parsePeople,
  runStage,
} from '../../scripts/usuarios-pilotos-onda2.js';
import { PERMISSION_MATRIX } from '../../src/server/core/access/catalog.js';

const people = Object.fromEntries(PEOPLE_KEYS.map((key) => [key, `${key.toLowerCase()}.ficticio@exemplo.com.br`]));

test('USU-PIL-TC-001 arquivo de pessoas: todas as chaves, e-mails válidos e diferentes; máscara nunca mostra o e-mail', () => {
  assert.deepEqual(parsePeople(JSON.stringify(people)), people);
  assert.throws(() => parsePeople('{'), /JSON/);
  assert.throws(() => parsePeople(JSON.stringify({ ...people, meire: 'sem-arroba' })), /meire/);
  assert.throws(() => parsePeople(JSON.stringify({ ...people, gestorB: people.gestorA })), /diferente/);
  assert.equal(maskEmail('meire.ficticio@exemplo.com.br'), 'm***@exemplo.com.br');
});

test('USU-PIL-TC-002 argumentos: etapas online só com o endereço dos pilotos; etapas do servidor nunca com --criar', () => {
  const base = ['--pessoas', 'p.json'];
  assert.equal(parseArgs([...base, '--etapa', 'primeiro-admin']).send, false);
  assert.throws(() => parseArgs([...base, '--etapa', 'primeiro-admin', '--criar']), /servidor/);
  assert.throws(() => parseArgs([...base, '--etapa', 'usuarios']), /endereco/);
  assert.throws(() => parseArgs([...base, '--etapa', 'usuarios', '--endereco', 'https://peopleflow-hmg.serbom.com.br']), /pilotos/);
  const online = parseArgs([...base, '--etapa', 'permissoes', '--endereco', 'https://peopleflow-teste.serbom.com.br', '--criar']);
  assert.deepEqual([online.stage, online.send], ['permissoes', true]);
  assert.throws(() => parseArgs(['--etapa', 'usuarios']), /pessoas/);
});

test('USU-PIL-TC-003 comandos do servidor (1º admin e acessos): prévia com e-mails mascarados; ADMIN e DIRETORIA; um acesso por pessoa', async () => {
  const admin = await runStage({ stage: 'primeiro-admin', people });
  const text = admin.join('\n');
  assert.match(text, /criar-primeiro-admin\.js/);
  assert.match(text, /--grupos ADMIN .*admin\.txt/);
  assert.match(text, /--grupos DIRETORIA .*diretoria\.txt/);
  const access = (await runStage({ stage: 'acessos', people })).join('\n');
  assert.equal((access.match(/acesso-provisorio\.mjs/g) ?? []).length, PILOT_USERS.length);
  for (const email of Object.values(people)) {
    assert.ok(!text.includes(email) && !access.includes(email), 'nenhum e-mail inteiro na saída');
  }
  assert.match(text + access, /Nada foi gravado/);
});

test('USU-PIL-TC-004 as permissões dos roteiros existem na matriz (módulo e ação)', () => {
  for (const [group, grants] of Object.entries(PILOT_GRANTS)) {
    for (const [module, action] of grants) {
      const entry = PERMISSION_MATRIX.find((item) => item.module === module);
      assert.ok(entry?.actions.includes(action), `${group}: ${module} × ${action}`);
    }
  }
});
