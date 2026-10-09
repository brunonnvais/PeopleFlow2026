// F38 × F39 — lista de colaboradores e exportação CSV no núcleo, com o seed de F35. Dados SINTÉTICOS.
// P-51 (provisória): ADMIN, RH e DP veem; GESTOR e COLABORADOR negados. P-56 (provisória): só o DP exporta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCollaboratorListService } from '../../../src/server/core/collaborators/collaborator-list-service.js';
import { ExportTooLargeError } from '../../../src/server/core/grid/grid.js';
import { AccessDeniedError, ValidationError } from '../../../src/server/core/shared/errors.js';
import { createMemoryCollaboratorStore } from '../../../src/server/adapters/memory/memory-collaborator-store.js';
import { createAccessWorld } from '../../helpers/access-world.js';

const record = (n, overrides = {}) => ({
  id: `c${String(n).padStart(5, '0')}`,
  registration: `T-${String(n).padStart(5, '0')}`,
  admissionDate: '2024-03-01',
  jobFunction: 'Função Sintética',
  employmentType: 'CLT',
  unit: 'Unidade A',
  status: 'active',
  version: 1,
  ...overrides,
});

async function setup(count = 3) {
  const world = await createAccessWorld();
  const store = createMemoryCollaboratorStore();
  for (let n = 1; n <= count; n += 1) {
    await store.insert(record(n, n === 2 ? { status: 'on-leave', unit: null, jobFunction: '=HIPERLINK("x")' } : {}), `k${n}`);
  }

  return { world, store, service: createCollaboratorListService({ store, authorizer: world.authorizer }) };
}

const params = (query = '') => new URLSearchParams(query);
const collect = async (chunks) => {
  let text = '';
  for await (const chunk of chunks()) text += chunk;
  return text;
};

test('F38-TC-030 ADMIN, RH e DP veem a lista (P-51); GESTOR e COLABORADOR recebem negação, não lista vazia', async () => {
  const { world, service } = await setup();
  for (const key of ['admin', 'rh', 'dp']) {
    assert.equal((await service.list(world.identity(key), params())).total, 3, key);
  }

  for (const key of ['gestor', 'colaborador']) {
    await assert.rejects(service.list(world.identity(key), params()), AccessDeniedError, key);
  }

  await assert.rejects(service.list({ userId: 'u-gestor', profiles: ['DP'] }, params()), AccessDeniedError); // forjado
});

test('F38-TC-031 resposta: colunas do catálogo, linhas só com colunas visíveis, ordem padrão por matrícula', async () => {
  const { world, service } = await setup();
  const result = await service.list(world.identity('rh'), params('ordem=matricula&direcao=desc&tamanho=5'));
  assert.deepEqual(
    result.columns.map((column) => column.key),
    ['matricula', 'admissao', 'funcao', 'vinculo', 'unidade', 'situacao'],
  );
  assert.deepEqual([result.page, result.pageSize, result.total, result.sort], [1, 5, 3, { key: 'matricula', direction: 'desc' }]);
  assert.deepEqual(result.rows[1], {
    id: 'c00002',
    matricula: 'T-00002',
    admissao: '2024-03-01',
    funcao: '=HIPERLINK("x")',
    vinculo: 'CLT',
    unidade: null,
    situacao: 'afastado',
  });
  assert.equal(result.canExport, false); // RH vê, mas não exporta (P-56)
  assert.equal((await service.list(world.identity('dp'), params())).canExport, true);
  const filtered = await service.list(world.identity('dp'), params('filtro.situacao=afastado'));
  assert.deepEqual(
    filtered.rows.map((row) => row.id),
    ['c00002'],
  );
  await assert.rejects(service.list(world.identity('dp'), params('ordem=salario')), ValidationError);
});

test('F38-TC-032 exportação: só o DP (P-56); CSV com as colunas visíveis, filtros e ordem; injeção neutralizada', async () => {
  const { world, service } = await setup();
  for (const key of ['admin', 'rh', 'gestor', 'colaborador']) {
    await assert.rejects(service.exportCsv(world.identity(key), params()), AccessDeniedError, key);
  }

  const exported = await service.exportCsv(world.identity('dp'), params('direcao=desc'), { now: new Date('2026-10-08T12:00:00Z') });
  assert.equal(exported.fileName, 'peopleflow-colaboradores-2026-10-08.csv');
  assert.equal(exported.total, 3);
  assert.equal(
    await collect(exported.chunks),
    '\uFEFFMatrícula;Admissão;Função;Vínculo;Unidade;Situação\r\n' +
      'T-00003;01/03/2024;Função Sintética;CLT;Unidade A;Ativo\r\n' +
      'T-00002;01/03/2024;"\'=HIPERLINK(""x"")";CLT;;Afastado\r\n' +
      'T-00001;01/03/2024;Função Sintética;CLT;Unidade A;Ativo\r\n',
  );
  await assert.rejects(service.exportCsv(world.identity('dp'), params('pagina=1')), ValidationError); // sem paginação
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

  const lines = text.split('\r\n').filter((line) => line !== '');
  assert.equal(chunks, 4);
  assert.equal(lines.length, 1202);
  assert.equal(new Set(lines.slice(1).map((line) => line.split(';')[0])).size, 1201);
});

test('F38-TC-035 permissões do usuário para a interface: mesma regra do autorizador; inativo sem nenhuma', async () => {
  const world = await createAccessWorld();
  const dp = await world.authorizer.permissionsOf(world.identity('dp'));
  assert.ok(dp.includes('collaborators:view') && dp.includes('collaborators:export'));
  const rh = await world.authorizer.permissionsOf(world.identity('rh'));
  assert.ok(rh.includes('collaborators:view') && !rh.includes('collaborators:export'));
  assert.deepEqual(await world.authorizer.permissionsOf(world.identity('gestor')), []);
  assert.deepEqual(await world.authorizer.permissionsOf(world.identity('colaborador')), []);
  await world.store.saveUser({ id: 'u-dp', active: false, profileIds: [world.profileIds.get('DP')] });
  assert.deepEqual(await world.authorizer.permissionsOf(world.identity('dp')), []);
  assert.deepEqual(await world.authorizer.permissionsOf({ userId: 'nao-existe' }), []);
});
