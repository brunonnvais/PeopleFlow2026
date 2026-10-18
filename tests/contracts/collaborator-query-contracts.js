// F38 — contrato da consulta de grid do cadastro de colaboradores. A MESMA suíte roda em memória (testes rápidos) e no
// MySQL 8.4 real (integração): ordenação sem acento/maiúscula, vazio sempre no fim, desempate pelo id, busca e filtros
// sem acento/maiúscula, %, _ e ! como texto literal, datas inclusivas, paginação e total. Dados SINTÉTICOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const RECORDS = [
  ['c1', 'A-001', '2023-01-10', 'Analista de RH', 'CLT', 'São Paulo', 'active'],
  ['c2', 'a-002', '2024-02-29', 'Auxiliar Administrativo', 'CLT', 'Campinas', 'on-leave'],
  ['c3', 'B-003', '2024-06-01', 'José Operador', 'PJ', null, 'active'],
  ['c4', 'b-004', '2022-12-31', 'Conceição Técnica', 'Estágio', 'São Paulo', 'terminated'],
  ['c5', 'C_005', '2025-01-01', 'Desconto 50% Gerente', 'CLT', 'Ângulo', 'active'],
  ['c6', 'E-006', '2024-06-01', 'Motorista', 'CLT', 'Campinas', 'active'],
  ['c7', 'D!007', '2021-05-05', 'Ana', 'PJ', 'campinas', 'on-leave'],
].map(([id, registration, admissionDate, jobFunction, employmentType, unit, status]) => ({
  id,
  registration,
  admissionDate,
  jobFunction,
  employmentType,
  // 1.1-B (46): o regime é a etiqueta (o nome vem dela no MySQL); CLT = sem etiqueta. Etiquetas: TEST_REGIME_TAGS.
  regimeTagId: { CLT: null, PJ: 'tag-pj', Estágio: 'tag-estagio' }[employmentType],
  unit,
  status,
  version: 1,
}));

const FIELDS = ['registration', 'admissionDate', 'jobFunction', 'employmentType', 'unit', 'status'];
const SEARCH_FIELDS = ['registration', 'jobFunction', 'employmentType', 'unit'];
const base = {
  fields: FIELDS,
  sort: { field: 'registration', type: 'text', direction: 'asc' },
  search: null,
  filters: [],
  offset: 0,
  limit: 25,
};

/**
 * @param {string} label
 * @param {() => Promise<{ collaborators: object, cleanup?: () => Promise<void> }>} createStore
 */
export function defineCollaboratorQueryContracts(label, createStore) {
  const withData = (name, run) =>
    test(`[${label}] F38 consulta: ${name}`, async () => {
      const stores = await createStore();
      try {
        for (const record of RECORDS) {
          await stores.collaborators.insert(record, `chave-${record.id}`);
        }

        await run(stores.collaborators);
      } finally {
        await stores.cleanup?.();
      }
    });
  const ids = async (store, query) => (await store.queryPage({ ...base, ...query })).rows.map((row) => row.id);

  withData('ordem padrão por texto ignora maiúsculas (a-002 antes de B-003), desempate pelo id', async (store) => {
    assert.deepEqual(await ids(store, {}), ['c1', 'c2', 'c3', 'c4', 'c5', 'c7', 'c6']);
    assert.deepEqual(await ids(store, { sort: { ...base.sort, direction: 'desc' } }), ['c6', 'c7', 'c5', 'c4', 'c3', 'c2', 'c1']);
  });

  withData('ordem por texto com acento e vazio: vazio (NULL ou "") SEMPRE no fim, nas duas direções; empate pelo id', async (store) => {
    await store.insert({ ...RECORDS[0], id: 'c8', registration: 'F-008', unit: '' }, 'chave-c8'); // texto vazio = vazio
    const sort = { field: 'unit', type: 'text', direction: 'asc' };
    assert.deepEqual(await ids(store, { sort }), ['c5', 'c2', 'c6', 'c7', 'c1', 'c4', 'c3', 'c8']);
    assert.deepEqual(await ids(store, { sort: { ...sort, direction: 'desc' } }), ['c1', 'c4', 'c2', 'c6', 'c7', 'c5', 'c3', 'c8']);
  });

  withData('ordem por data, empate pelo id', async (store) => {
    assert.deepEqual(await ids(store, { sort: { field: 'admissionDate', type: 'date', direction: 'asc' } }), [
      'c7',
      'c4',
      'c1',
      'c2',
      'c3',
      'c6',
      'c5',
    ]);
  });

  withData('busca sem acento e sem maiúscula nas colunas pesquisáveis', async (store) => {
    const search = (term) => ids(store, { search: { term, fields: SEARCH_FIELDS } });
    assert.deepEqual(await search('jose'), ['c3']);
    assert.deepEqual(await search('CONCEICAO'), ['c4']);
    assert.deepEqual(await search('sao paulo'), ['c1', 'c4']);
    assert.deepEqual(await search('angulo'), ['c5']);
    assert.deepEqual(await search('nada-disso'), []);
  });

  withData('filtro de texto: %, _ e ! são texto literal; NULL não casa', async (store) => {
    const text = (field, value) => ids(store, { filters: [{ field, type: 'text', value }] });
    assert.deepEqual(await text('jobFunction', '50%'), ['c5']);
    assert.deepEqual(await text('registration', '_00'), ['c5']);
    assert.deepEqual(await text('registration', 'D!0'), ['c7']);
    assert.deepEqual(await text('registration', '%'), []);
    assert.deepEqual(await text('unit', 'campinas'), ['c2', 'c7', 'c6']);
  });

  withData('filtro de lista e de data (inclusive nas pontas)', async (store) => {
    assert.deepEqual(await ids(store, { filters: [{ field: 'status', type: 'list', values: ['active'] }] }), ['c1', 'c3', 'c5', 'c6']);
    assert.deepEqual(await ids(store, { filters: [{ field: 'status', type: 'list', values: ['on-leave', 'terminated'] }] }), [
      'c2',
      'c4',
      'c7',
    ]);
    const range = { field: 'admissionDate', type: 'date', from: '2024-02-29', to: '2024-06-01' };
    assert.deepEqual(await ids(store, { filters: [range] }), ['c2', 'c3', 'c6']);
    assert.deepEqual(await ids(store, { filters: [{ ...range, from: null }] }), ['c1', 'c2', 'c3', 'c4', 'c7', 'c6']);
    assert.deepEqual(await ids(store, { filters: [{ ...range, to: null }] }), ['c2', 'c3', 'c5', 'c6']);
  });

  withData('busca combinada com filtros; paginação e total; só os campos pedidos', async (store) => {
    const combined = await store.queryPage({
      ...base,
      search: { term: 'campinas', fields: SEARCH_FIELDS },
      filters: [{ field: 'status', type: 'list', values: ['on-leave'] }],
    });
    assert.deepEqual([combined.total, combined.rows.map((row) => row.id)], [2, ['c2', 'c7']]);

    const page = await store.queryPage({ ...base, offset: 2, limit: 2 });
    assert.equal(page.total, 7);
    assert.deepEqual(page.rows, [
      {
        id: 'c3',
        registration: 'B-003',
        admissionDate: '2024-06-01',
        jobFunction: 'José Operador',
        employmentType: 'PJ',
        unit: null,
        status: 'active',
      },
      {
        id: 'c4',
        registration: 'b-004',
        admissionDate: '2022-12-31',
        jobFunction: 'Conceição Técnica',
        employmentType: 'Estágio',
        unit: 'São Paulo',
        status: 'terminated',
      },
    ]);
    const beyond = await store.queryPage({ ...base, offset: 50, limit: 25 });
    assert.deepEqual([beyond.total, beyond.rows], [7, []]);

    const narrow = await store.queryPage({ ...base, fields: ['registration'], limit: 1 });
    assert.deepEqual(narrow.rows, [{ id: 'c1', registration: 'A-001' }]);
    assert.equal(await store.countMatching({ search: null, filters: [{ field: 'status', type: 'list', values: ['active'] }] }), 4);
  });

  withData('F39 chave única SEM diferenciar maiúsculas (cadastrar e editar); busca pela chave idem', async (store) => {
    const isDuplicate = (error) => error?.code === 'duplicate-key';
    const extra = { ...RECORDS[0], id: 'c9', registration: 'X-9' };
    await assert.rejects(store.insert(extra, 'CHAVE-C1'), isDuplicate); // "chave-c1" já existe
    assert.equal((await store.findByKey('CHAVE-C3'))?.id, 'c3');
    const c2 = await store.findById('c2');
    await assert.rejects(store.update({ ...c2, version: 2 }, 'Chave-C1', 1), isDuplicate);
    await store.update({ ...c2, version: 2 }, 'CHAVE-C2', 1); // a própria chave, só mudando maiúsculas: permitido
    assert.equal((await store.findByKey('chave-c2'))?.id, 'c2');
  });
}
