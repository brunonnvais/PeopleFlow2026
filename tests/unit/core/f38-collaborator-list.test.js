// F38 × F39 — lista de colaboradores e exportação CSV no núcleo, com o seed de F35. Dados FICTÍCIOS.
// P-51 (provisória): ADMIN, RH e DP veem; GESTOR e DIRETORIA negados. P-56 (provisória): só o DP exporta.
// P-83 (assunção): DP e RH veem o CPF; os demais o veem mascarado, sem ordenar, filtrar ou pesquisar por ele.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCollaboratorListService } from '../../../src/server/core/collaborators/collaborator-list-service.js';
import { ExportTooLargeError } from '../../../src/server/core/grid/grid.js';
import { AccessDeniedError, ValidationError } from '../../../src/server/core/shared/errors.js';
import { createMemoryCollaboratorStore } from '../../../src/server/adapters/memory/memory-collaborator-store.js';
import { createAccessWorld } from '../../helpers/access-world.js';
import { fictitiousCpf } from '../../helpers/collaborator-fixtures.js';

const BOM = String.fromCharCode(0xfeff);
const CRLF = String.fromCharCode(13, 10);
const pad = (n) => String(n).padStart(5, '0');

const record = (n, overrides = {}) => ({
  id: `c${pad(n)}`,
  cpf: fictitiousCpf(n),
  companyCode: 'FIC-01',
  name: `Pessoa Fictícia ${pad(n)}`,
  registration: `T-${pad(n)}`,
  admissionDate: '2024-03-01',
  jobFunction: 'Função Sintética',
  employmentType: 'CLT',
  costCenter: 'FIC.01.001',
  department: 'Armazenagem',
  shift: '1º turno',
  unit: 'Unidade A',
  status: 'active',
  version: 1,
  ...overrides,
});

async function setup(count = 3, { hideCpf = false } = {}) {
  const world = await createAccessWorld();
  const store = createMemoryCollaboratorStore();
  for (let n = 1; n <= count; n += 1) {
    await store.insert(record(n, n === 2 ? { status: 'on-leave', unit: null, jobFunction: '=HIPERLINK("x")' } : {}), `k${n}`);
  }

  // hideCpf: o mesmo autorizador, mas ninguém tem "CPF do colaborador × ver" (exportação mascarada do DP).
  const authorizer = hideCpf
    ? {
        ensure: (identity, module, action) => world.authorizer.ensure(identity, module, action),
        can: async (identity, module, action) => module !== 'collaborator-cpf' && world.authorizer.can(identity, module, action),
      }
    : world.authorizer;
  return { world, store, service: createCollaboratorListService({ store, authorizer }) };
}

const params = (query = '') => new URLSearchParams(query);
const collect = async (chunks) => {
  let text = '';
  for await (const chunk of chunks()) text += chunk;
  return text;
};

const COLUMN_KEYS = [
  'nome',
  'matricula',
  'empresa',
  'cpf',
  'admissao',
  'funcao',
  'nivel', // W-6
  'centrocusto',
  'departamento',
  'turno',
  'regime', // 1.1-B (QA): o filtro do regime é uma lista
  'unidade',
  'situacao',
];
const CSV_HEADER = 'Nome;Matrícula;Empresa;CPF;Admissão;Função;Nível;Centro de custo;Departamento;Turno;Regime;Unidade;Situação'; // W-6

test('F38-TC-030 ADMIN, RH, DP, DIRETORIA (P-85) e GESTOR DE ÁREA (P-86) veem a lista; GESTOR só a da equipe (1.1-A1, Q-T2)', async () => {
  const { world, service } = await setup();
  for (const key of ['admin', 'rh', 'dp', 'diretoria', 'gestorArea']) {
    assert.equal((await service.list(world.identity(key), params())).total, 3, key);
  }

  // 1.1-A1 (Q-T2): o GESTOR vê só os centros de custo de que é gestor; sem nenhum, lista vazia (não a lista toda).
  assert.deepEqual((({ total, rows }) => [total, rows])(await service.list(world.identity('gestor'), params())), [0, []]);
  // A DIRETORIA vê o CPF mascarado (sem "CPF do colaborador × ver"); o GESTOR DE ÁREA vê o CPF (S7, P-86).
  assert.equal((await service.list(world.identity('diretoria'), params())).rows[0].cpf, '***.000.001-**');
  // P-86 (Tadeu, 20/10): o Gestor de área vê só parte do CPF, como a Diretoria.
  assert.equal((await service.list(world.identity('gestorArea'), params())).rows[0].cpf, '***.000.001-**');

  assert.equal((await service.list({ userId: 'u-gestor', profiles: ['DP'] }, params())).total, 0); // forjado: continua só a equipe
  await assert.rejects(service.list({ userId: 'u-inexistente', profiles: ['DP'] }, params()), AccessDeniedError); // forjado, sem usuário
});

test('F38-TC-031 resposta: colunas do catálogo, linhas só com colunas visíveis, ordem padrão por nome', async () => {
  const { world, service } = await setup();
  const standard = await service.list(world.identity('rh'), params());
  assert.deepEqual(standard.sort, { key: 'nome', direction: 'asc' });
  assert.deepEqual(
    standard.rows.map((row) => row.nome),
    ['Pessoa Fictícia 00001', 'Pessoa Fictícia 00002', 'Pessoa Fictícia 00003'],
  );

  const result = await service.list(world.identity('rh'), params('ordem=matricula&direcao=desc&tamanho=5'));
  assert.deepEqual(
    result.columns.map((column) => column.key),
    COLUMN_KEYS,
  );
  assert.deepEqual([result.page, result.pageSize, result.total, result.sort], [1, 5, 3, { key: 'matricula', direction: 'desc' }]);
  assert.deepEqual(result.rows[1], {
    id: 'c00002',
    nome: 'Pessoa Fictícia 00002',
    matricula: 'T-00002',
    empresa: 'FIC-01',
    cpf: '000.000.002-72', // RH vê o CPF (P-83)
    admissao: '2024-03-01',
    funcao: '=HIPERLINK("x")',
    nivel: 'Sem nível', // W-6
    centrocusto: 'FIC.01.001',
    departamento: 'Armazenagem',
    turno: '1º turno',
    regime: 'CLT',
    unidade: null,
    situacao: 'afastado',
  });
  assert.equal(result.canExport, true); // T-13 (Tadeu, 19/10): RH e DP exportam
  assert.equal((await service.list(world.identity('dp'), params())).canExport, true);
  const filtered = await service.list(world.identity('dp'), params('filtro.situacao=afastado'));
  assert.deepEqual(
    filtered.rows.map((row) => row.id),
    ['c00002'],
  );
  await assert.rejects(service.list(world.identity('dp'), params('ordem=salario')), ValidationError);
});

test('F38-TC-036 CPF restrito (P-83): ADMIN vê mascarado e não ordena, filtra nem pesquisa por ele; DP filtra com ou sem pontuação', async () => {
  const { world, service } = await setup();
  const admin = await service.list(world.identity('admin'), params());
  const cpfColumn = admin.columns.find((column) => column.key === 'cpf');
  assert.deepEqual([cpfColumn.sortable, cpfColumn.filter, cpfColumn.searchable, cpfColumn.masked], [false, false, false, true]);
  assert.deepEqual(
    admin.rows.map((row) => row.cpf),
    ['***.000.001-**', '***.000.002-**', '***.000.003-**'],
  );
  assert.ok(!JSON.stringify(admin).includes(fictitiousCpf(1)));
  for (const query of ['ordem=cpf', `filtro.cpf=${fictitiousCpf(1)}`, 'filtro.cpf=191']) {
    await assert.rejects(service.list(world.identity('admin'), params(query)), { code: 'unknown-column' }, query);
  }

  // Busca geral não olha o CPF, nem para quem pode vê-lo.
  assert.equal((await service.list(world.identity('dp'), params(`busca=${fictitiousCpf(1)}`))).total, 0);

  for (const typed of ['000.000.001-91', '00000000191', '001-91']) {
    const found = await service.list(world.identity('dp'), params(`filtro.cpf=${encodeURIComponent(typed)}`));
    assert.deepEqual(
      found.rows.map((row) => row.id),
      ['c00001'],
      typed,
    );
  }

  await assert.rejects(service.list(world.identity('dp'), params('filtro.cpf=abc')), { code: 'invalid-filter-value' });
});

test('F38-TC-038 registro antigo sem nome, empresa e CPF fica no FIM em qualquer coluna e direção (QA do b2)', async () => {
  const { world, store, service } = await setup();
  await store.insert(record(9, { id: 'c-antigo', cpf: null, companyCode: null, name: null, costCenter: '' }), 'antigo');
  for (const ordem of ['nome', 'empresa', 'centrocusto']) {
    for (const direcao of ['asc', 'desc']) {
      const { rows } = await service.list(world.identity('dp'), params(`ordem=${ordem}&direcao=${direcao}`));
      assert.equal(rows.at(-1).id, 'c-antigo', `${ordem} ${direcao}`);
    }
  }
});

test('F38-TC-032 exportação: RH e DP (T-13, Tadeu 19/10); CSV com as colunas visíveis, filtros e ordem; injeção neutralizada', async () => {
  const { world, service } = await setup();
  assert.ok(await service.exportCsv(world.identity('rh'), params()));
  for (const key of ['admin', 'gestor', 'diretoria']) {
    await assert.rejects(service.exportCsv(world.identity(key), params()), AccessDeniedError, key);
  }

  const exported = await service.exportCsv(world.identity('dp'), params('direcao=desc'), { now: new Date('2026-10-08T12:00:00Z') });
  assert.equal(exported.fileName, 'peopleflow-colaboradores-2026-10-08.csv');
  assert.equal(exported.total, 3);
  const rest = 'Sem nível;FIC.01.001;Armazenagem;1º turno;CLT'; // W-6: o nível vem depois da função
  assert.equal(
    await collect(exported.chunks),
    [
      BOM + CSV_HEADER,
      `Pessoa Fictícia 00003;T-00003;FIC-01;000.000.003-53;01/03/2024;Função Sintética;${rest};Unidade A;Ativo`,
      `Pessoa Fictícia 00002;T-00002;FIC-01;000.000.002-72;01/03/2024;"'=HIPERLINK(""x"")";${rest};;Afastado`,
      `Pessoa Fictícia 00001;T-00001;FIC-01;000.000.001-91;01/03/2024;Função Sintética;${rest};Unidade A;Ativo`,
      '',
    ].join(CRLF),
  );
  await assert.rejects(service.exportCsv(world.identity('dp'), params('pagina=1')), ValidationError); // sem paginação
});

test('F38-TC-037 CSV de quem exporta sem "CPF do colaborador × ver": CPF mascarado em todas as linhas (P-83)', async () => {
  const { world, service } = await setup(3, { hideCpf: true });
  const text = await collect((await service.exportCsv(world.identity('dp'), params())).chunks);
  const cpfs = text
    .split(CRLF)
    .slice(1, -1)
    .map((line) => line.split(';')[3]);
  assert.deepEqual(cpfs, ['***.000.001-**', '***.000.002-**', '***.000.003-**']);
  for (let n = 1; n <= 3; n += 1) assert.ok(!text.includes(fictitiousCpf(n)));
});

test('F38-TC-033 exportação acima de 10.000 linhas é recusada ANTES de ler qualquer linha', async () => {
  const world = await createAccessWorld();
  let pagesRead = 0;
  const store = {
    countMatching: async () => 10_001,
    queryPage: async () => {
      pagesRead += 1;
      return { total: 10_001, rows: [] };
    },
  };
  const service = createCollaboratorListService({ store, authorizer: world.authorizer });
  await assert.rejects(
    service.exportCsv(world.identity('dp'), params()),
    (error) => error instanceof ExportTooLargeError && error.details.total === 10_001,
  );
  assert.equal(pagesRead, 0);
});

test('F38-TC-034 exportação em lotes de 500: 1.201 linhas = cabeçalho + 3 lotes, sem repetir nem perder linha', async () => {
  const { world, service } = await setup(1201);
  const exported = await service.exportCsv(world.identity('dp'), params());
  let chunks = 0;
  let text = '';
  for await (const chunk of exported.chunks()) {
    chunks += 1;
    text += chunk;
  }

  const lines = text.split(CRLF).filter((line) => line !== '');
  assert.equal(chunks, 4);
  assert.equal(lines.length, 1202);
  assert.equal(new Set(lines.slice(1).map((line) => line.split(';')[1])).size, 1201);
});

test('F38-TC-035 permissões do usuário para a interface: mesma regra do autorizador; inativo sem nenhuma', async () => {
  const world = await createAccessWorld();
  const dp = await world.authorizer.permissionsOf(world.identity('dp'));
  assert.ok(dp.includes('collaborators:view') && dp.includes('collaborators:export'));
  const rh = await world.authorizer.permissionsOf(world.identity('rh'));
  assert.ok(rh.includes('collaborators:view') && rh.includes('collaborators:export')); // T-13 (Tadeu, 19/10)
  assert.deepEqual(await world.authorizer.permissionsOf(world.identity('gestor')), [
    'collaborators-team:view', // 1.1-A1 (Q-T2)
    'holiday-bridge-forms:edit', // 1.1-C4.2 (45)
    'manager-delegations:create', // 1.1-C4 parte 3 (47; 6.5 PC1)
    'time-records-team:view', // P-151 (Tadeu, 10/12): o gestor vê o ponto e as ausências do próprio departamento
    'absences-team:view',
    'org-chart:view', // 1.1-D (G10); sem "Salário da minha equipe" (AG-6, Tadeu 16/11)
  ]);
  assert.deepEqual(await world.authorizer.permissionsOf(world.identity('diretoria')), [
    'collaborators:view',
    'approvals-access:approve',
    'approvals-board:approve', // 1.1-C4.2 (45; Q-C4-1)
    'holiday-bridge:view',
    'holiday-bridge:export',
    'awaiting-items:view', // 1.1-F1 (AA-15)
    'awaiting-items:approve',
    'approval-matrix:view', // 1.1-C4 parte 4 (assunção)
    'lgpd:view',
    'lgpd:approve',
    'time-records:view', // P-151 (Tadeu, 10/12): Tadeu e AAV
    'presence-now:view', // ON3-4 (Tadeu, 10/12)
    'presence-now:export',
    'absences:view',
    'org-chart:view', // G10 (1.1-D)
    'cost-centers:view', // P-124 (1.1-A)
    'personnel-cost:view', // AA-18 (Diretoria, 12/11): só consulta
    'personnel-cost-individual:view',
    'salary:view', // Q-T4 (1.1-S1)
  ]);
  await world.store.saveUser({ id: 'u-dp', active: false, profileIds: [world.profileIds.get('DP')] });
  assert.deepEqual(await world.authorizer.permissionsOf(world.identity('dp')), []);
  assert.deepEqual(await world.authorizer.permissionsOf({ userId: 'nao-existe' }), []);
});

test('W-6-TC-001 (Bruno, 21/10) coluna "Nível": busca e filtro pelo texto da tela ("Sem nível" quando vazio) e no CSV', async () => {
  const { world, service, store } = await setup();
  const rh = world.identity('rh');
  const person = (await store.list()).find((item) => item.registration === 'T-00001');
  await store.update({ ...person, level: 'Pleno', version: person.version + 1 }, 'k1', person.version);
  const searched = await service.list(rh, new URLSearchParams({ busca: 'pleno' }));
  assert.deepEqual(
    searched.rows.map((row) => [row.matricula, row.nivel]),
    [['T-00001', 'Pleno']],
  );
  const filtered = await service.list(rh, new URLSearchParams({ 'filtro.nivel': 'sem nível' }));
  assert.equal(filtered.total, 2);
});
