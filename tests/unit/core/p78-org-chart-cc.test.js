// P-78 DECIDIDA (Tadeu, 19/10; registrada em 21/10): "A pessoa fica abaixo do gestor do centro de custo dela". Fonte da
// hierarquia do organograma pelo gestor do centro de custo (cost-center-hierarchy.js). Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAccessWorld } from '../../helpers/access-world.js';
import { createOrgChartService } from '../../../src/server/core/org-chart/org-chart-service.js';
import { costCenterPositions, createCostCenterOrgChartSource } from '../../../src/server/core/org-chart/cost-center-hierarchy.js';

// Duas empresas com a MESMA matrícula (D55): o organograma casa pelo id do colaborador, nunca pela matrícula.
const person = (id, costCenter, extra = {}) => ({
  id,
  name: `Pessoa Fictícia ${id}`,
  registration: '0001',
  companyCode: id.endsWith('b') ? 'FIC-02' : 'FIC-01',
  costCenter,
  jobFunction: `Função ${id}`,
  status: 'ativo',
  ...extra,
});
const PEOPLE = [
  person('g1', '01.02.14.29'), // gestor de TI (e do DP), no próprio centro de custo
  person('a1', '01.02.14.29'),
  person('a2b', '01.02.14.29'),
  person('d1', '01.02.14.31'),
  person('g2', '01.01.01.01'), // gestor do 01.01.01.01, no próprio centro de custo: outro topo
  person('o1', '01.01.01.01'),
  person('s1', '09.09.09.09'), // centro de custo sem gestor: fora do quadro
  person('n1', null), // sem centro de custo: fora do quadro
  person('x1', '01.02.14.29', { status: 'terminated' }), // desligado: não conta
];
const MANAGERS = [
  { costCenter: '01.02.14.29', userId: 'u-g1' },
  { costCenter: '01.02.14.31', userId: 'u-g1' },
  { costCenter: '01.01.01.01', userId: 'u-g2' },
];
const LINKED = new Map([
  ['u-g1', 'g1'],
  ['u-g2', 'g2'],
]);

test('P78-TC-001 cada pessoa fica abaixo do colaborador ligado ao gestor do centro de custo dela; o gestor do próprio centro de custo vai ao topo; sem gestor ou sem centro de custo fica fora (contado); desligado não conta', () => {
  const { positions, outside } = costCenterPositions(PEOPLE, MANAGERS, LINKED);
  const parentOf = Object.fromEntries(positions.map((position) => [position.key, position.parentKey]));
  assert.deepEqual(parentOf, { g1: null, a1: 'g1', a2b: 'g1', d1: 'g1', g2: null, o1: 'g2' });
  assert.equal(outside, 2, 's1 (centro de custo sem gestor) e n1 (sem centro de custo)');
  assert.ok(positions.every((position) => position.collaboratorId === position.key && position.registration === null));
});

test('P78-TC-002 o gestor fica abaixo do gestor do centro de custo DELE (nível acima); código do centro de custo sem diferença de maiúsculas e espaços', () => {
  const people = [person('g1', 'TI'), person('g2', ' ti '), person('o1', 'OPE')];
  const { positions } = costCenterPositions(
    people,
    [
      { costCenter: 'ti', userId: 'u-g1' },
      { costCenter: 'ope', userId: 'u-g2' },
    ],
    LINKED,
  );
  const parentOf = Object.fromEntries(positions.map((position) => [position.key, position.parentKey]));
  assert.deepEqual(parentOf, { g1: null, g2: 'g1', o1: 'g2' });
});

test('P78-TC-003 usuário gestor sem colaborador ligado (ou ligado a desligado) não vira caixa: a equipe fica fora do quadro; ciclo entre dois gestores é cortado', () => {
  const unlinked = costCenterPositions([person('a1', 'TI'), person('a2', 'TI')], [{ costCenter: 'TI', userId: 'u-sem' }], new Map());
  assert.deepEqual([unlinked.positions, unlinked.outside], [[], 2]);
  const gone = costCenterPositions(
    [person('g1', 'X', { status: 'terminated' }), person('a1', 'TI')],
    [{ costCenter: 'TI', userId: 'u-g1' }],
    LINKED,
  );
  assert.deepEqual([gone.positions, gone.outside], [[], 1]);

  // g1 gere o centro de custo de g2 e g2 o de g1: quem fecha o ciclo vai ao topo (a árvore não se perde)
  const cycle = costCenterPositions(
    [person('g1', 'B'), person('g2', 'A')],
    [
      { costCenter: 'A', userId: 'u-g1' },
      { costCenter: 'B', userId: 'u-g2' },
    ],
    LINKED,
  );
  const roots = cycle.positions.filter((position) => position.parentKey === null);
  assert.equal(roots.length, 1);
  assert.equal(cycle.positions.length, 2);
});

test('P78-TC-004 a árvore sai do cadastro (nome e função) pela fonte do gestor do centro de custo; usuário inativo não conta; o total fora do quadro vai junto', async () => {
  const world = await createAccessWorld();
  const users = { 'u-g1': { active: true, collaboratorId: 'g1' }, 'u-g2': { active: false, collaboratorId: 'g2' } };
  const service = createOrgChartService({
    source: createCostCenterOrgChartSource({
      collaborators: { list: async () => PEOPLE },
      managers: { list: async () => MANAGERS },
      userOf: async (userId) => users[userId] ?? null,
    }),
    collaborators: { list: async () => PEOPLE },
    authorizer: world.authorizer,
    cutLevel: { read: async () => ({ value: 4, version: 1 }), update: async () => {} },
  });
  const tree = await service.tree(world.identity('rh'));
  assert.deepEqual([tree.configured, tree.source, tree.outside], [true, 'centro-de-custo', 4], 'o1, g2 (gestor inativo), s1 e n1');
  assert.equal(tree.roots.length, 1);
  const [top] = tree.roots;
  assert.deepEqual([top.numero, top.nome, top.funcao], ['1', 'Pessoa Fictícia g1', 'Função g1']);
  assert.deepEqual(
    top.filhos.map((node) => [node.numero, node.nome]),
    [
      ['1.1', 'Pessoa Fictícia a1'],
      ['1.2', 'Pessoa Fictícia a2b'],
      ['1.3', 'Pessoa Fictícia d1'],
    ],
    'mesma matrícula em duas empresas: cada um na sua caixa',
  );
});
