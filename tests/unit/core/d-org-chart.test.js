// 1.1-D (01; 6.1 G1–G7, G10; P-129) — Árvore do organograma no núcleo: fonte FICTÍCIA da hierarquia sobre os 30
// colaboradores fictícios do seed (mesmos nomes, funções e regimes do scripts/lib/fictitious-collaborators.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAccessWorld } from '../../helpers/access-world.js';
import { createOrgChartService } from '../../../src/server/core/org-chart/org-chart-service.js';
import { createFictitiousOrgChartSource } from '../../../src/server/adapters/org-chart/fictitious-org-chart-source.js';
import { fictitiousCollaborators } from '../../../scripts/lib/fictitious-collaborators.js';
import { AccessDeniedError } from '../../../src/server/core/shared/errors.js';
import { loadConfig } from '../../../src/server/config.js';

const PEOPLE = fictitiousCollaborators(30).map(({ input, terminate }) => ({
  id: `c-${input.registration}`,
  ...input,
  status: terminate ? 'terminated' : input.status,
}));
const person = (n) => PEOPLE[n - 1];

async function setup({ cut = 4, source = createFictitiousOrgChartSource() } = {}) {
  const world = await createAccessWorld();
  const updates = [];
  const service = createOrgChartService({
    source,
    collaborators: { list: async () => PEOPLE },
    authorizer: world.authorizer,
    cutLevel: {
      read: async () => ({ value: cut, version: 3 }),
      update: async (identity, value, version) => updates.push([identity.userId, value, version]),
    },
  });
  return { world, service, updates };
}

/** Caixa pela numeração (só até o corte). */
function byNumber(nodes, number) {
  for (const node of nodes) {
    if (node.numero === number) return node;
    const found = byNumber(node.filhos, number);
    if (found) return found;
  }

  return null;
}

test('D-TC-001 até o corte (4, até coordenador): nome, função e numeração 1, 1.1, 1.1.1, 1.1.1.1; vaga em destaque, sem nome', async () => {
  const { world, service } = await setup();
  const tree = await service.tree(world.identity('rh'), { view: 'aprovado' }); // 1.1-C1: com as vagas (quadro aprovado)
  assert.deepEqual([tree.cut, tree.configured, tree.source, tree.roots.length], [4, true, 'ficticia', 1]);
  const top = tree.roots[0];
  assert.deepEqual(
    [top.tipo, top.numero, top.nivel, top.nome, top.funcao, top.colaborador],
    ['pessoa', '1', 1, 'Pessoa Fictícia 001', person(1).jobFunction, 'c-F-0001'],
  );
  assert.deepEqual(
    top.filhos.map((node) => node.numero),
    ['1.1', '1.2'],
  );
  const coordinator = byNumber(tree.roots, '1.1.1.1');
  assert.deepEqual([coordinator.nome, coordinator.nivel], ['Pessoa Fictícia 008', 4]);
  const vacant = byNumber(tree.roots, '1.2.2');
  assert.deepEqual([vacant.tipo, vacant.nome, vacant.funcao, vacant.colaborador], ['vaga', null, 'Gerente (fictício)', null]);
  assert.deepEqual(
    tree.levels.map((item) => item.label),
    ['Presidência', 'Diretoria', 'Gerência', 'Coordenação', 'Nível 5 ou mais'], // QA da D
  );
});

test('D-TC-002 abaixo do corte: sem nome; mesma função e regime sob o mesmo superior viram "função × N", com a etiqueta (PJ, Terceiro)', async () => {
  const { world, service } = await setup();
  const tree = await service.tree(world.identity('rh'));
  const groups = byNumber(tree.roots, '1.1.1.1').filhos;
  assert.deepEqual(
    groups.map((node) => [node.tipo, node.nivel, node.funcao, node.regime, node.quantidade, 'nome' in node]),
    [
      ['grupo', 5, person(12).jobFunction, null, 2, false], // CLT não mostra etiqueta
      ['grupo', 5, person(13).jobFunction, 'PJ', 2, false],
      ['grupo', 5, person(14).jobFunction, 'Terceiro', 2, false],
    ],
  );
  assert.deepEqual(
    groups[1].pessoas.map((item) => item.nome),
    ['Pessoa Fictícia 013', 'Pessoa Fictícia 023'],
  );
  assert.equal(groups[0].colaborador, null); // quantidade 2: abre a lista
});

test('D-TC-003 abaixo do corte: quantidade 1 abre direto; quem tem subordinados aparece sozinho, só com a função; vaga abaixo do corte', async () => {
  const { world, service } = await setup();
  const tree = await service.tree(world.identity('rh'), { view: 'aprovado' }); // 1.1-C1: com as vagas (quadro aprovado)
  const team = byNumber(tree.roots, '1.1.1.2').filhos;
  const single = team.find((node) => node.funcao === person(17).jobFunction && node.tipo === 'grupo');
  assert.deepEqual([single.quantidade, single.colaborador], [1, 'c-F-0017']);
  const supervisor = team.find((node) => node.tipo === 'posicao');
  assert.deepEqual(
    [supervisor.funcao, supervisor.colaborador, 'nome' in supervisor, 'numero' in supervisor],
    [person(19).jobFunction, 'c-F-0019', false, false],
  );
  assert.deepEqual(
    supervisor.filhos.map((node) => [node.nivel, node.quantidade]),
    [
      [6, 1],
      [6, 1],
    ],
  );
  const other = byNumber(tree.roots, '1.1.2.1').filhos;
  assert.deepEqual(
    other.filter((node) => node.tipo === 'vaga-grupo').map((node) => node.funcao), // 1.1-C1: vaga abaixo do corte = grupo de vagas
    [person(27).jobFunction, 'Conferente (fictício)'], // a posição do desligado fica vaga (P-129)
  );
});

test('D-TC-004 desligado não ocupa a caixa (a posição fica vaga); afastado continua; o salário nunca entra na árvore', async () => {
  const { world, service } = await setup();
  const tree = await service.tree(world.identity('rh'), { view: 'aprovado' }); // 1.1-C1: com as vagas (quadro aprovado)
  assert.deepEqual([byNumber(tree.roots, '1.2.1.1').nome, byNumber(tree.roots, '1.2.1.1').tipo], ['Pessoa Fictícia 007', 'pessoa']); // afastado
  assert.deepEqual([byNumber(tree.roots, '1.2.1.2').tipo, byNumber(tree.roots, '1.2.1.2').nome], ['vaga', null]); // desligado
  assert.ok(!JSON.stringify(tree).toLowerCase().includes('salar'));
  assert.ok(!JSON.stringify(tree).includes(person(1).cpf));
});

test('D-TC-005 todos os grupos veem (G10); sem "Cadastro de colaboradores × ver", nenhum id e nenhuma lista de pessoas (P-129)', async () => {
  const { world, service } = await setup();
  for (const key of ['admin', 'rh', 'dp', 'gestor', 'diretoria', 'gestorArea']) await service.tree(world.identity(key));
  const tree = await service.tree(world.identity('gestor'));
  assert.equal(tree.canOpen, false);
  assert.equal(tree.roots[0].nome, 'Pessoa Fictícia 001'); // o nome até o corte é visível a todos (G3)
  const text = JSON.stringify(tree);
  assert.ok(!text.includes('c-F-'), 'sem ids do cadastro');
  assert.equal(byNumber(tree.roots, '1.1.1.1').filhos[0].pessoas, null);
  await world.store.saveUser({ id: 'u-gestor', active: false, profileIds: [] });
  await assert.rejects(service.tree(world.identity('gestor')), AccessDeniedError);
});

test('D-TC-006 nível de corte é configuração (G6): com 2, a gerência já fica abaixo do corte (sem nome, só função)', async () => {
  const { world, service } = await setup({ cut: 2 });
  const tree = await service.tree(world.identity('rh'), { view: 'aprovado' }); // 1.1-C1: com as vagas (quadro aprovado)
  const directorate = byNumber(tree.roots, '1.2');
  assert.deepEqual(
    directorate.filhos.map((node) => [node.tipo, node.nivel, 'nome' in node]),
    [
      ['posicao', 3, false], // gerente com equipe: sozinho, só a função
      ['vaga-grupo', 3, false], // 1.1-C1: vaga abaixo do corte = grupo de vagas
    ],
  );
  assert.equal(byNumber(tree.roots, '1.1.1'), null); // sem numeração abaixo do corte
});

test('D-TC-007 trocar o corte: só quem edita a parametrização (RH) vê a opção; o mesmo valor não vira pedido; outro vai para o parâmetro', async () => {
  const { world, service, updates } = await setup();
  assert.equal((await service.tree(world.identity('rh'))).canChangeCut, true);
  for (const key of ['admin', 'dp', 'gestor', 'diretoria', 'gestorArea']) {
    assert.equal((await service.tree(world.identity(key))).canChangeCut, false, key);
  }

  assert.deepEqual(await service.changeCut(world.identity('rh'), '4', 3, 'c'), { unchanged: true });
  await service.changeCut(world.identity('rh'), 3, 3, 'c');
  assert.deepEqual(updates, [['u-rh', 3, 3]]);
});

test('D-TC-008 sem fonte configurada: a árvore vem vazia e diz que não há fonte; a fonte fictícia é recusada em produção', async () => {
  const { world, service } = await setup({ source: null });
  const tree = await service.tree(world.identity('rh'));
  assert.deepEqual([tree.configured, tree.roots], [false, []]);
  assert.throws(
    () => loadConfig({ PF_ENV: 'production', PF_DB_NAME: 'peopleflow', PF_ORG_SOURCE: 'ficticia' }),
    /PF_ORG_SOURCE=ficticia não é permitido em produção/,
  );
  assert.equal(loadConfig({ PF_ENV: 'test', PF_DB_NAME: 'pf_test' }).orgChartSource, 'ficticia');
  // P-78 decidida: fora de desenvolvimento e teste, o padrão é a fonte do gestor do centro de custo; "nenhuma" desliga
  const homolog = { PF_ENV: 'homologacao', PF_DB_NAME: 'pf_homolog', PF_PUBLIC_ORIGIN: 'https://x.interno' };
  assert.equal(loadConfig(homolog).orgChartSource, 'centro-de-custo');
  assert.equal(loadConfig({ PF_ENV: 'production', PF_DB_NAME: 'peopleflow' }).orgChartSource, 'centro-de-custo');
  assert.equal(loadConfig({ ...homolog, PF_ORG_SOURCE: 'nenhuma' }).orgChartSource, null);
  assert.equal(loadConfig({ PF_ENV: 'test', PF_DB_NAME: 'pf_test', PF_ORG_SOURCE: 'centro-de-custo' }).orgChartSource, 'centro-de-custo');
  assert.throws(() => loadConfig({ PF_ENV: 'test', PF_DB_NAME: 'pf_test', PF_ORG_SOURCE: 'real' }), /PF_ORG_SOURCE inválida/);
});

test('C1-TC-001 (T-14, Q-T6) "Posição ocupada" (padrão) sem vagas; "Quadro aprovado" com as vagas somadas no grupo da mesma função; marcado como fictício', async () => {
  const people = [
    { id: 'c1', registration: 'R1', name: 'Pessoa 1', jobFunction: 'COORDENADOR', level: null, status: 'active', employmentType: 'CLT' },
    {
      id: 'c2',
      registration: 'R2',
      name: 'Pessoa 2',
      jobFunction: 'AUXILIAR ADMINISTRATIVO JUNIOR',
      level: 'Júnior',
      status: 'active',
      employmentType: 'CLT',
    },
    {
      id: 'c3',
      registration: 'R3',
      name: 'Pessoa 3',
      jobFunction: 'AUXILIAR ADMINISTRATIVO',
      level: 'Júnior',
      status: 'active',
      employmentType: 'CLT',
    },
    { id: 'c4', registration: 'R4', name: 'Pessoa 4', jobFunction: 'CONFERENTE', level: null, status: 'active', employmentType: 'CLT' },
  ];
  const source = {
    kind: 'ficticia',
    positions: async () => [
      { key: 'p1', parentKey: null, registration: 'R1', vacantRole: null },
      { key: 'p2', parentKey: 'p1', registration: 'R2', vacantRole: null },
      { key: 'p3', parentKey: 'p1', registration: 'R3', vacantRole: null },
      { key: 'p4', parentKey: 'p1', registration: 'R4', vacantRole: null },
      { key: 'v1', parentKey: 'p1', registration: null, vacantRole: 'CONFERENTE' },
      { key: 'v2', parentKey: 'p1', registration: null, vacantRole: 'PORTEIRO' },
    ],
  };
  const world = await createAccessWorld();
  const service = createOrgChartService({
    source,
    collaborators: { list: async () => people },
    authorizer: world.authorizer,
    cutLevel: { read: async () => ({ value: 1, version: 1 }), update: async () => null },
  });
  const shape = (nodes) => nodes.map((node) => [node.tipo, node.funcao, node.quantidade, node.vagas]);
  const occupied = await service.tree(world.identity('rh'));
  assert.deepEqual([occupied.view, occupied.fictitiousQuadro], ['ocupadas', false]);
  assert.deepEqual(shape(occupied.roots[0].filhos), [
    ['grupo', 'AUXILIAR ADMINISTRATIVO – Júnior', 2, 0], // C2: "função – nível", o sufixo da folha sai
    ['grupo', 'CONFERENTE', 1, 0],
  ]);
  const approved = await service.tree(world.identity('rh'), { view: 'aprovado' });
  assert.deepEqual([approved.view, approved.fictitiousQuadro], ['aprovado', true]);
  assert.deepEqual(shape(approved.roots[0].filhos), [
    ['grupo', 'AUXILIAR ADMINISTRATIVO – Júnior', 2, 0],
    ['grupo', 'CONFERENTE', 2, 1], // a vaga soma no grupo da mesma função
    ['vaga-grupo', 'PORTEIRO', 1, 1],
  ]);
  assert.equal(approved.roots[0].filhos[1].colaborador, null); // 2 no quadro (1 vaga): abre a lista, não o cadastro
  assert.equal((await service.tree(world.identity('rh'), { view: 'qualquer' })).view, 'ocupadas');
});

test('C2-TC-001 "função – nível": tira o sufixo de nível da folha só quando há nível; sem nível, a função como está', async () => {
  const { roleWithLevel } = await import('../../../src/server/core/org-chart/org-chart-service.js');
  assert.equal(roleWithLevel('ANALISTA DE SISTEMAS SR', 'Sênior'), 'ANALISTA DE SISTEMAS – Sênior');
  assert.equal(roleWithLevel('ANALISTA DE SISTEMAS', 'Pleno'), 'ANALISTA DE SISTEMAS – Pleno');
  assert.equal(roleWithLevel('MOTORISTA B', 'Pleno'), 'MOTORISTA B – Pleno');
  assert.equal(roleWithLevel('CONFERENTE JUNIOR', null), 'CONFERENTE JUNIOR');
});

test('C1-TC-002 (revisão) "Posição ocupada" olha o ramo inteiro: vaga só com vagas abaixo some; quem só tem vagas abaixo entra no grupo; a vaga soma no grupo "função – nível"', async () => {
  const people = [
    { id: 'c1', registration: 'R1', name: 'Pessoa 1', jobFunction: 'GERENTE', level: null, status: 'active', employmentType: 'CLT' },
    {
      id: 'c2',
      registration: 'R2',
      name: 'Pessoa 2',
      jobFunction: 'CONFERENTE PLENO',
      level: 'Pleno',
      status: 'active',
      employmentType: 'CLT',
    },
    { id: 'c3', registration: 'R3', name: 'Pessoa 3', jobFunction: 'CONFERENTE', level: 'Pleno', status: 'active', employmentType: 'CLT' },
  ];
  const source = {
    kind: 'ficticia',
    positions: async () => [
      { key: 'p1', parentKey: null, registration: 'R1', vacantRole: null },
      { key: 'v-coord', parentKey: 'p1', registration: null, vacantRole: 'COORDENADOR' }, // vaga com só vagas abaixo
      { key: 'v-sub', parentKey: 'v-coord', registration: null, vacantRole: 'AUXILIAR' },
      { key: 'p2', parentKey: 'p1', registration: 'R2', vacantRole: null },
      { key: 'v-p2', parentKey: 'p2', registration: null, vacantRole: 'AJUDANTE' }, // R2 só tem uma vaga abaixo
      { key: 'p3', parentKey: 'p1', registration: 'R3', vacantRole: null },
      { key: 'v-conf', parentKey: 'p1', registration: null, vacantRole: 'CONFERENTE PLENO' }, // soma no "CONFERENTE – Pleno"
    ],
  };
  const world = await createAccessWorld();
  const service = createOrgChartService({
    source,
    collaborators: { list: async () => people },
    authorizer: world.authorizer,
    cutLevel: { read: async () => ({ value: 1, version: 1 }), update: async () => null },
  });
  const shape = (nodes) => nodes.map((node) => [node.tipo, node.funcao, node.quantidade ?? null, node.vagas ?? null]);
  const occupied = await service.tree(world.identity('rh'));
  assert.deepEqual(shape(occupied.roots[0].filhos), [['grupo', 'CONFERENTE – Pleno', 2, 0]]); // nenhuma vaga; R2 entra no grupo
  const approved = await service.tree(world.identity('rh'), { view: 'aprovado' });
  assert.deepEqual(shape(approved.roots[0].filhos), [
    ['vaga', 'COORDENADOR', null, null],
    ['posicao', 'CONFERENTE – Pleno', null, null], // no quadro, R2 tem a vaga abaixo: aparece sozinho
    ['grupo', 'CONFERENTE – Pleno', 2, 1], // R3 + a vaga "CONFERENTE PLENO"
  ]);
});
