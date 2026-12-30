// Menu agrupado (pedido do Tadeu, 04/11): árvore, permissões, pesquisa e grupo da tela atual — sem DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_DEPTH,
  MENU,
  allowed,
  currentGroups,
  isCurrent,
  menuDepth,
  normalize,
  searchMenu,
  visibleMenu,
} from '../../src/web/js/menu.js';
import { ROUTES, resolveRoute } from '../../src/web/js/routes.js';

const labels = (tree) => tree.map((node) => (node.children ? `${node.label}: ${labels(node.children).join(', ')}` : node.label));
const hrefs = (tree) => tree.flatMap((node) => (node.children ? hrefs(node.children) : [node.href]));
const everything = () => {
  const all = new Set();
  for (const route of ROUTES) for (const name of route.permission?.split('|') ?? []) all.add(name);
  return all;
};

test('MENU-TC-001 agrupamento decidido em 04/11: soltos no topo, 8 grupos (Onda 3: Presença), "Trocar senha" solto no fim', () => {
  assert.deepEqual(labels(MENU), [
    'Início',
    'Aprovações',
    'Painel do gestor', // Onda 3 / O3-2
    'Pessoas: Colaboradores, Importar colaboradores, Cadastros do RH, Emenda de feriados, Férias e ausências, Ponto e ocorrências', // Onda 2 / B3-B4 e B5
    'Presença: Presentes agora, Presença × ponto, Leitura do P2P, Passagens sem ligação', // Onda 3 / O3-3 e O3-4
    'Estrutura: Empresas do grupo, Centros de custo, Organograma, Gestores de centro de custo, Cargos e salários',
    'Departamento Pessoal: Checagem eSocial, Custo de pessoal · eSocial, VA, refeição e VT × presença', // 1.2-esocial-custo (AA-18); Onda 2 / B7
    'Configurações: Matriz de aprovadores, Procurações, Parâmetros',
    'Segurança: Usuários, Grupos de usuários, LGPD',
    'Sistema: Situação do projeto, E-mails enviados, Ferramentas de teste', // NSI-364
    'Trocar senha',
  ]);
  assert.ok(menuDepth(MENU) <= MAX_DEPTH);
});

test('MENU-TC-002 toda tela do menu existe na tabela de rotas e nenhuma tela do menu antigo ficou de fora', () => {
  for (const href of hrefs(MENU)) assert.notEqual(resolveRoute(href).page, 'notFound', href);
  const before = [
    '/',
    '/aprovacoes',
    '/colaboradores',
    '/organograma',
    '/cargos',
    '/grupos',
    '/gestores-centro-custo',
    '/importacoes/colaboradores',
    '/esocial',
    '/custo-pessoal', // 1.2-esocial-custo (AA-18)
    '/beneficios/presenca', // Onda 2 / B7
    '/painel-gestor', // Onda 3 / O3-2
    '/presenca/agora', // Onda 3 / O3-3
    '/presenca/ponto',
    '/presenca/leitura',
    '/presenca/pendencias', // Onda 3 / O3-4
    '/centros-de-custo',
    '/cadastros-rh',
    '/empresas',
    '/emenda',
    '/ferias-ausencias',
    '/ponto',
    '/procuracoes',
    '/matriz-aprovadores',
    '/parametros',
    '/usuarios',
    '/lgpd',
    '/ferramentas-de-teste',
    '/emails', // NSI-364
    '/sobre',
    '/trocar-senha',
  ];
  assert.deepEqual([...hrefs(MENU)].sort(), [...before].sort());
  assert.equal(new Set(hrefs(MENU)).size, hrefs(MENU).length, 'tela repetida');
});

test('MENU-TC-003 permissões (F35): item sem permissão não aparece; grupo vazio some; várias permissões = basta uma', () => {
  const colaborador = visibleMenu(MENU, new Set());
  assert.deepEqual(labels(colaborador), ['Início', 'Aprovações', 'Sistema: Situação do projeto', 'Trocar senha']);
  // o Gestor vê Colaboradores pela permissão da equipe (1.1-A1)
  assert.ok(allowed('/colaboradores', new Set(['collaborators-team:view'])));
  assert.deepEqual(labels(visibleMenu(MENU, new Set(['collaborators-team:view', 'lgpd:view']))), [
    'Início',
    'Aprovações',
    'Pessoas: Colaboradores',
    'Segurança: LGPD',
    'Sistema: Situação do projeto',
    'Trocar senha',
  ]);
  // Ferramentas de teste só com a permissão dela (que o servidor só concede fora da produção)
  assert.ok(!hrefs(visibleMenu(MENU, new Set(['users:view']))).includes('/ferramentas-de-teste'));
  assert.ok(hrefs(visibleMenu(MENU, new Set(['dev-tools:view']))).includes('/ferramentas-de-teste'));
  // NSI-364: "E-mails enviados" só com "Situação dos e-mails × ver" (no seed, RH e ADMIN)
  assert.ok(!hrefs(visibleMenu(MENU, new Set(['users:view']))).includes('/emails'));
  assert.ok(hrefs(visibleMenu(MENU, new Set(['email-status:view']))).includes('/emails'));
  assert.equal(hrefs(visibleMenu(MENU, everything())).length, hrefs(MENU).length);
});

test('MENU-TC-004 troca de senha obrigatória (b5): o menu inteiro some', () => {
  assert.deepEqual(visibleMenu(MENU, everything(), { locked: true }), []);
});

test('MENU-TC-005 três níveis: grupo › subgrupo › tela, com permissão e grupo vazio em qualquer nível', () => {
  const tree = [
    {
      id: 'a',
      label: 'A',
      children: [
        { id: 'a1', label: 'A1', children: [{ href: '/usuarios', label: 'Usuários' }] },
        { id: 'a2', label: 'A2', children: [{ href: '/lgpd', label: 'LGPD' }] },
      ],
    },
  ];
  assert.equal(menuDepth(tree), 3);
  assert.deepEqual(labels(visibleMenu(tree, new Set(['lgpd:view']))), ['A: A2: LGPD']);
  assert.deepEqual(visibleMenu(tree, new Set()), []);
  assert.deepEqual(currentGroups(tree, resolveRoute('/lgpd')), ['a', 'a2']);
  const found = searchMenu(tree, 'usu');
  assert.deepEqual([...found.open], ['a1', 'a']);
  assert.equal(found.first.href, '/usuarios');
});

test('MENU-TC-006 pesquisa pelo nome: sem maiúsculas nem acentos; abre os grupos com resultado; primeiro = Enter', () => {
  const visible = visibleMenu(MENU, everything());
  const result = searchMenu(visible, '  CENTRO  ');
  assert.deepEqual(labels(result.tree), ['Estrutura: Centros de custo, Gestores de centro de custo']);
  assert.deepEqual([...result.open], ['estrutura']);
  assert.equal(result.first.href, '/centros-de-custo');
  assert.equal(result.count, 2);
  assert.equal(searchMenu(visible, 'aprovacoes').first.href, '/aprovacoes'); // sem o acento
  assert.deepEqual(labels(searchMenu(visible, 'parametro').tree), ['Configurações: Parâmetros']);
  const none = searchMenu(visible, 'nada-disso');
  assert.deepEqual([none.tree, none.first, none.count], [[], null, 0]);
  const blank = searchMenu(visible, '   ');
  assert.deepEqual([blank.tree, blank.count, blank.open.size], [visible, null, 0]);
  // só o que a pessoa vê entra na pesquisa
  assert.equal(searchMenu(visibleMenu(MENU, new Set()), 'usuarios').count, 0);
  assert.equal(normalize('Gestão'), 'gestao');
});

test('MENU-TC-007 o grupo da tela atual abre sozinho, também nas telas internas de uma seção', () => {
  assert.deepEqual(currentGroups(MENU, resolveRoute('/organograma')), ['estrutura']);
  assert.deepEqual(currentGroups(MENU, resolveRoute('/colaboradores/abc-123/editar')), ['pessoas']);
  assert.deepEqual(currentGroups(MENU, resolveRoute('/cadastros-rh/feriados')), ['pessoas']);
  assert.deepEqual(currentGroups(MENU, resolveRoute('/aprovacoes/minhas')), []); // solto no topo
  assert.deepEqual(currentGroups(MENU, resolveRoute('/nao-existe')), []);
  assert.ok(isCurrent({ href: '/colaboradores' }, resolveRoute('/colaboradores/abc-123')));
  assert.ok(!isCurrent({ href: '/colaboradores' }, resolveRoute('/cargos')));
});
