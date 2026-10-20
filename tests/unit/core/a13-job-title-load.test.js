// 1.1-A13 (M-02; P-135; P-136 decidida) — carga da tabela de funções do Alterdata em Cargos e salários: colunas pelo nome,
// repetidas idênticas contadas uma vez, mesmo código diferente = erro, nível pelo sufixo com a revisão do RH das marcadas,
// UM pedido para o lote (outra pessoa do RH aprova), cargo sem departamento que o RH completa pela tela, reenvio sem
// duplicar. Tabela FICTÍCIA (scripts/lib/function-samples.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { createMemoryHrRecordStore } from '../../../src/server/adapters/memory/memory-hr-record-store.js';
import { createRestrictedAccessLog } from '../../../src/server/core/lgpd/restricted-access.js';
import { createJobTitleService, jobTitleExecutor } from '../../../src/server/core/job-titles/job-title-service.js';
import { levelFromSuffix, parseCbo } from '../../../src/server/core/job-titles/job-title-definitions.js';
import { presentChanges } from '../../../src/server/core/approvals/approval-presenter.js';
import { AccessDeniedError, PendingApprovalError } from '../../../src/server/core/shared/errors.js';
import { csvTableReader, decodeCsvBytes } from '../../../src/server/adapters/csv/csv-table-reader.js';
import { xlsxTableReader } from '../../../src/server/adapters/xlsx/xlsx-table-reader.js';
import { FICTITIOUS_FUNCTIONS, functionSamples } from '../../../scripts/lib/function-samples.js';

const HEADER = ['Código Função', 'Função', 'CBO'];
const table = (header, ...rows) => ({ header, records: rows.map((values, index) => ({ line: index + 2, values })) });
const sample = (name) => functionSamples().find((item) => item.name === name);
const fictitiousTable = () => xlsxTableReader.read(new Uint8Array(sample('funcoes-alterdata-ficticia.xlsx').bytes));
/** "Sem nível" confirmado para todas as marcadas da tabela fictícia. */
const reviewAll = () => Object.fromEntries(FICTITIOUS_FUNCTIONS.filter(([, , , level]) => level === null).map(([code]) => [code, '']));

async function setup() {
  const env = await createApprovalWorld();
  const store = env.world.track(createMemoryHrRecordStore());
  const service = createJobTitleService({
    store,
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    auditReader: env.world.auditStore,
    transaction: env.world.transaction,
    restrictedAccess: createRestrictedAccessLog({ audit: env.world.audit }),
    currentLoginOf: async () => null,
  });
  env.approvals.registerExecutor('job-titles', jobTitleExecutor(service));
  return { env, store, service };
}

async function submit(work) {
  try {
    await work();
  } catch (error) {
    if (error instanceof PendingApprovalError) return error.details.requestId;
    throw error;
  }

  throw new Error('Esperava o envio para aprovação.');
}

const decide = async (env, key, id) => {
  const { version } = await env.approvalStore.get(id);
  return env.approvals.decide(env.as(key), id, { decision: 'approve', expectedVersion: version }, `corr-${key}`);
};

/** O rh envia a tabela fictícia (todas as marcadas "sem nível"), o rh2 aprova. */
async function loadApproved({ env, service }, levels = reviewAll()) {
  const id = await submit(() => service.submitLoad(env.as('rh'), fictitiousTable(), { fileName: 'funcoes.xlsx', levels }, 'c-carga'));
  await decide(env, 'rh2', id);
  return id;
}

test('A13-TC-010 nível pelo sufixo (M-02): todos os casos; o sufixo sai do nome; o resto fica sem nível e marcado', () => {
  for (const [, name, , level] of FICTITIOUS_FUNCTIONS) {
    assert.equal(levelFromSuffix(name).level, level, name);
    assert.equal(levelFromSuffix(name).review, level === null, name);
  }

  assert.deepEqual(levelFromSuffix('ANALISTA DE SISTEMAS JR'), { name: 'ANALISTA DE SISTEMAS', level: 'Júnior', review: false });
  assert.deepEqual(levelFromSuffix('OPERADOR DE EMPILHADEIRA SENIO'), { name: 'OPERADOR DE EMPILHADEIRA', level: 'Sênior', review: false });
  assert.deepEqual(levelFromSuffix('MOTORISTA B'), { name: 'MOTORISTA B', level: null, review: true });
  assert.deepEqual(levelFromSuffix('PLENO'), { name: 'PLENO', level: null, review: true }); // só o sufixo não é nome
  assert.deepEqual(parseCbo('4110-10'), { cbo: '411010', valid: true });
  assert.deepEqual(parseCbo(''), { cbo: null, valid: true });
  assert.deepEqual(parseCbo('5174'), { cbo: null, valid: false });
});

test('A13-TC-011 prévia da tabela fictícia: repetidas idênticas contadas uma vez; marcadas para revisar; nada gravado', async () => {
  const { env, store, service } = await setup();
  const preview = await service.previewLoad(env.as('rh'), fictitiousTable());
  assert.deepEqual(preview.totals, { linhas: 23, novas: 20, alteradas: 0, iguais: 0, repetidas: 3, erros: 0, revisar: 8 });
  const repeated = preview.rows.filter((row) => row.status === 'repetida');
  assert.deepEqual(
    repeated.map((row) => [row.code, row.repeatOf]),
    [
      ['900101', 2],
      ['900105', 6],
      ['900105', 6],
    ],
  );
  const p135 = preview.rows.filter((row) => row.name === 'AUX. DE SERVICOS GERAIS');
  assert.deepEqual(
    p135.map((row) => [row.code, row.level, row.status]),
    [
      ['900117', 'Pleno', 'nova'],
      ['900118', 'Pleno', 'nova'],
    ],
  ); // P-135: dois cargos, cada um com o seu código
  assert.deepEqual(await store.list('job-titles'), []);
});

test('A13-TC-012 recusas: coluna faltando; mesmo código com conteúdo diferente, CBO inválido e linha sem função são erro e bloqueiam o envio', async () => {
  const { env, service } = await setup();
  await assert.rejects(service.previewLoad(env.as('rh'), table(['Código Função', 'Função'], ['1', 'X'])), {
    code: 'missing-columns',
    message: 'Faltam colunas na planilha: CBO.',
  });
  const broken = csvTableReader.read(decodeCsvBytes(sample('funcoes-alterdata-com-erro.csv').bytes));
  const preview = await service.previewLoad(env.as('rh'), broken);
  assert.deepEqual(
    preview.rows.map((row) => [row.line, row.status, row.error]),
    [
      [2, 'erro', 'Código 900201 repetido com conteúdo diferente (linhas 2, 3).'],
      [3, 'erro', 'Código 900201 repetido com conteúdo diferente (linhas 2, 3).'],
      [4, 'erro', 'CBO: 6 dígitos (ex.: 4110-10) ou vazio.'],
      [5, 'erro', 'Informe a função (até 200 caracteres).'],
    ],
  );
  await assert.rejects(service.submitLoad(env.as('rh'), broken, { fileName: 'x.csv' }, 'c'), { code: 'batch-has-errors' });
});

test('A13-TC-013 revisão do nível (M-02): sem revisar as marcadas, nada é enviado; nível inválido também não', async () => {
  const { env, service } = await setup();
  await assert.rejects(service.submitLoad(env.as('rh'), fictitiousTable(), { fileName: 'f.xlsx' }, 'c'), {
    code: 'levels-not-reviewed',
    message: 'Revise o nível das 8 funções marcadas (escolha o nível ou "sem nível").',
  });
  await assert.rejects(
    service.submitLoad(env.as('rh'), fictitiousTable(), { fileName: 'f.xlsx', levels: { ...reviewAll(), 900113: 'Master' } }, 'c'),
    { code: 'levels-not-reviewed' },
  );
});

test('A13-TC-014 UM pedido para o lote: o RH confere cada código; quem gerou não aprova; aprovado, os cargos entram sem departamento, com código, nome e CBO do Alterdata e a trilha', async () => {
  const ctx = await setup();
  const { env, store, service } = ctx;
  const levels = { ...reviewAll(), 900111: 'Sênior' }; // o RH acerta o nível do "MASTER"
  const id = await submit(() =>
    service.submitLoad(env.as('rh'), fictitiousTable(), { fileName: 'C:\\pasta\\funcoes.xlsx', levels }, 'c-carga'),
  );
  assert.equal((await env.approvals.listForDecision(env.as('rh2'))).length, 1);
  const { request } = await env.approvals.get(env.as('rh2'), id);
  const changes = presentChanges(request);
  assert.deepEqual(changes.slice(0, 6), [
    { campo: 'Arquivo', antes: null, depois: 'funcoes.xlsx' },
    { campo: 'Cargos novos', antes: null, depois: '20' },
    { campo: 'Cargos alterados', antes: null, depois: '0' },
    { campo: 'Iguais (nada muda)', antes: null, depois: '0' },
    { campo: 'Linhas repetidas idênticas (contadas uma vez)', antes: null, depois: '3' },
    { campo: 'Níveis revisados pelo RH', antes: null, depois: '8' },
  ]);
  assert.ok(
    changes.some(
      (change) =>
        change.campo === 'Código 900111 (nível revisado)' && change.depois === 'TECNICO DE MANUTENCAO MASTER · Sênior · CBO 3131-05',
    ),
  );
  assert.ok(changes.some((change) => change.campo === 'Código 900104' && change.depois === 'ANALISTA DE SISTEMAS · Júnior · CBO 2124-05'));
  assert.deepEqual(await store.list('job-titles'), []); // nada antes da aprovação
  await assert.rejects(decide(env, 'rh', id), AccessDeniedError); // D51
  await decide(env, 'rh2', id);
  const saved = await store.list('job-titles');
  assert.equal(saved.length, 20);
  const analyst = saved.find((record) => record.data.alterdataCode === '900104');
  assert.deepEqual(
    [analyst.name, analyst.data.level, analyst.data.department, analyst.data.salary, analyst.data.alterdataName, analyst.data.cbo],
    ['ANALISTA DE SISTEMAS', 'Júnior', null, null, 'ANALISTA DE SISTEMAS JR', '212405'],
  );
  assert.equal(saved.find((record) => record.data.alterdataCode === '900111').data.level, 'Sênior');
  assert.equal(saved.find((record) => record.data.alterdataCode === '900113').data.level, null); // "sem nível" confirmado
  assert.equal((await env.world.audit.list({ entityType: 'job-title' })).filter((entry) => entry.operation === 'create').length, 20);
  // A lista mostra "Sem departamento" (P-136) e filtra por ele.
  const grid = await service.grid(env.as('rh'), new URLSearchParams({ 'filtro.departamento': 'Sem departamento', tamanho: '25' }), 'c');
  assert.equal(grid.total, 20);
});

test('A13-TC-015 reenviar a mesma tabela não duplica; nome ou CBO diferente no Alterdata = "alterada" (sem mexer em departamento nem salário)', async () => {
  const ctx = await setup();
  const { env, store, service } = ctx;
  await loadApproved(ctx);
  await assert.rejects(service.submitLoad(env.as('rh'), fictitiousTable(), { fileName: 'f.xlsx', levels: reviewAll() }, 'c'), {
    code: 'nothing-to-change',
  });
  // O RH completa o departamento de um cargo pela tela (P-136); a carga seguinte não mexe nele.
  const porter = (await store.list('job-titles')).find((record) => record.data.alterdataCode === '900119');
  const edit = await submit(() =>
    service.save(
      env.as('rh'),
      { id: porter.id, input: { departamento: 'Portaria', cargo: 'PORTEIRO', nivel: '' }, expectedVersion: porter.version },
      'c',
    ),
  );
  await decide(env, 'rh2', edit);
  const preview = await service.previewLoad(env.as('rh'), table(HEADER, ['900119', 'PORTEIRO PLENO', '5174-10']));
  assert.deepEqual(
    preview.rows.map((row) => [row.status, row.previous, row.name, row.level]),
    [['alterada', 'PORTEIRO · Sem nível · CBO 5174-10', 'PORTEIRO', 'Pleno']],
  );
  const id = await submit(() =>
    service.submitLoad(env.as('rh'), table(HEADER, ['900119', 'PORTEIRO PLENO', '5174-10']), { fileName: 'f.csv' }, 'c'),
  );
  await decide(env, 'rh2', id);
  const after = await store.get(porter.id);
  assert.deepEqual(
    [after.name, after.data.level, after.data.department, after.data.alterdataName, after.data.alterdataCode],
    ['PORTEIRO', 'Pleno', 'Portaria', 'PORTEIRO PLENO', '900119'],
  );
});

test('A13-TC-016 P-136: na tela o departamento continua obrigatório (também ao alterar um cargo da carga); a edição preserva código, nome e CBO do Alterdata', async () => {
  const ctx = await setup();
  const { env, store, service } = ctx;
  await loadApproved(ctx);
  const record = (await store.list('job-titles')).find((item) => item.data.alterdataCode === '900120');
  await assert.rejects(
    service.save(
      env.as('rh'),
      { id: record.id, input: { departamento: '', cargo: 'GERENTE ADMINISTRATIVO' }, expectedVersion: record.version },
      'c',
    ),
    { code: 'invalid-job-title', message: 'Informe o departamento.' },
  );
  const id = await submit(() =>
    service.save(
      env.as('rh'),
      { id: record.id, input: { departamento: 'Administrativo', cargo: 'Gerente administrativo' }, expectedVersion: record.version },
      'c',
    ),
  );
  const { request } = await env.approvals.get(env.as('rh2'), id);
  assert.deepEqual(
    presentChanges(request).map((change) => [change.campo, change.antes, change.depois]),
    [
      ['Departamento', 'Sem departamento', 'Administrativo'],
      ['Cargo', 'GERENTE ADMINISTRATIVO', 'Gerente administrativo'],
    ],
  );
  await decide(env, 'rh2', id);
  const saved = await store.get(record.id);
  assert.deepEqual([saved.data.alterdataCode, saved.data.alterdataName, saved.data.cbo], ['900120', 'GERENTE ADMINISTRATIVO', '142105']);
  assert.deepEqual((await service.detail(env.as('rh'), record.id, 'c')).alterdata, {
    code: '900120',
    name: 'GERENTE ADMINISTRATIVO',
    cbo: '142105',
  });
});

test('A13-TC-017 os cargos mudaram depois do envio: a aprovação é recusada e nada é gravado; permissões (só quem edita cargos carrega)', async () => {
  const ctx = await setup();
  const { env, store, service } = ctx;
  await loadApproved(ctx);
  const sheet = table(HEADER, ['900116', 'APRENDIZ JUNIOR', '4110-10']);
  const id = await submit(() => service.submitLoad(env.as('rh'), sheet, { fileName: 'f.csv' }, 'c'));
  const other = await submit(() =>
    service.submitLoad(env.as('rh2'), table(HEADER, ['900116', 'APRENDIZ PLENO', '4110-10']), { fileName: 'g.csv' }, 'c'),
  ).catch((error) => error);
  assert.equal(other.code, 'pending-change-exists'); // um pedido de carga por vez (P-92)
  // Muda o cargo por fora da carga (pela tela) antes da aprovação.
  const apprentice = (await store.list('job-titles')).find((item) => item.data.alterdataCode === '900116');
  const edit = await submit(() =>
    service.save(
      env.as('rh2'),
      { id: apprentice.id, input: { departamento: 'RH', cargo: 'APRENDIZ', nivel: 'Júnior' }, expectedVersion: apprentice.version },
      'c',
    ),
  );
  await decide(env, 'rh', edit);
  await assert.rejects(decide(env, 'rh2', id), { code: 'job-titles-changed' });
  assert.equal((await store.get(apprentice.id)).data.alterdataName, 'APRENDIZ');
  for (const key of ['dp', 'gestor', 'diretoria']) {
    await assert.rejects(service.previewLoad(env.as(key), sheet), AccessDeniedError, key);
  }
});

test('A13-TC-018 (revisão) com departamento, vale a regra do F8 (departamento + cargo + nível) entre os cargos da carga e os da tela', async () => {
  const ctx = await setup();
  const { env, store, service } = ctx;
  await loadApproved(ctx);
  const analyst = (await store.list('job-titles')).find((record) => record.data.alterdataCode === '900105'); // ANALISTA DE SISTEMAS · Pleno
  const id = await submit(() =>
    service.save(
      env.as('rh'),
      { id: analyst.id, input: { departamento: 'TI', cargo: 'ANALISTA DE SISTEMAS', nivel: 'Pleno' }, expectedVersion: analyst.version },
      'c',
    ),
  );
  await decide(env, 'rh2', id);
  await assert.rejects(service.save(env.as('rh'), { input: { departamento: 'ti', cargo: 'Analista de sistemas', nivel: 'Pleno' } }, 'c'), {
    code: 'duplicate-job-title',
  });
  // E o contrário: um cargo da carga não ganha o departamento de um cargo igual já cadastrado pela tela.
  const manual = await submit(() =>
    service.save(env.as('rh'), { input: { departamento: 'Logística', cargo: 'PORTEIRO', nivel: '' } }, 'c'),
  );
  await decide(env, 'rh2', manual);
  const porter = (await store.list('job-titles')).find((record) => record.data.alterdataCode === '900119');
  await assert.rejects(
    service.save(
      env.as('rh'),
      { id: porter.id, input: { departamento: 'Logística', cargo: 'Porteiro', nivel: '' }, expectedVersion: porter.version },
      'c',
    ),
    { code: 'duplicate-job-title' },
  );
});

test('A13-TC-019 (revisão) célula numérica do Excel: código sem os zeros à esquerda é o mesmo código; CBO com 5 dígitos ganha o zero', async () => {
  const ctx = await setup();
  const { env, service } = ctx;
  const id = await submit(() =>
    service.submitLoad(env.as('rh'), table(HEADER, ['002648', 'ALMOXARIFE JUNIOR', '010105']), { fileName: 'a.csv' }, 'c'),
  );
  await decide(env, 'rh2', id);
  const preview = await service.previewLoad(env.as('rh'), table(HEADER, ['2648', 'ALMOXARIFE JUNIOR', '10105']));
  assert.deepEqual(
    preview.rows.map((row) => [row.status, row.cbo]),
    [['igual', '010105']],
  );
});

test('A13-TC-020 (revisão) histórico do cargo mostra "Carga inicial · arquivo"; inativado depois do envio, a aprovação da carga é recusada', async () => {
  const ctx = await setup();
  const { env, store, service } = ctx;
  await loadApproved(ctx);
  const record = (await store.list('job-titles')).find((item) => item.data.alterdataCode === '900116');
  const history = await service.history(env.as('rh'), record.id, 1, 'c');
  assert.deepEqual(history.itens.at(-1).cargaInicial, { arquivo: 'funcoes.xlsx', origem: null });
  const id = await submit(() =>
    service.submitLoad(env.as('rh'), table(HEADER, ['900116', 'APRENDIZ JUNIOR', '4110-10']), { fileName: 'f.csv' }, 'c'),
  );
  const off = await submit(() => service.setActive(env.as('rh2'), record.id, false, record.version, 'c'));
  await decide(env, 'rh', off);
  await assert.rejects(decide(env, 'rh2', id), { code: 'job-titles-changed' });
});

test('A15-TC-001 (QA da A13) lista com "Código no Alterdata": busca, filtro e CSV distinguem o mesmo cargo em dois códigos (P-135)', async () => {
  const ctx = await setup();
  const { env, service } = ctx;
  await loadApproved(ctx);
  const grid = await service.grid(env.as('rh'), new URLSearchParams({ busca: 'AUX. DE SERVICOS GERAIS', tamanho: '25' }), 'c');
  assert.deepEqual(grid.rows.map((row) => row.codigoalterdata).sort(), ['900117', '900118']);
  const filtered = await service.grid(env.as('rh'), new URLSearchParams({ 'filtro.codigoalterdata': '900118' }), 'c');
  assert.deepEqual([filtered.total, filtered.rows[0].cargo], [1, 'AUX. DE SERVICOS GERAIS']);
  const csv = await service.exportCsv(env.as('rh'), new URLSearchParams({ busca: '900117' }), 'c');
  let text = '';
  for await (const chunk of csv.chunks()) text += chunk;
  assert.match(text, /Código no Alterdata/);
  assert.match(text, /900117/);
});

test('A15-TC-002 S-5 revista (Bruno, 20/10): renomeado pelo RH, a recarga mantém o nome e só atualiza o "Nome no Alterdata", com aviso; sem renomear, acompanha', async () => {
  const ctx = await setup();
  const { env, store, service } = ctx;
  await loadApproved(ctx);
  const porter = (await store.list('job-titles')).find((record) => record.data.alterdataCode === '900119');
  const rename = await submit(() =>
    service.save(
      env.as('rh'),
      { id: porter.id, input: { departamento: 'Portaria', cargo: 'Porteiro diurno', nivel: '' }, expectedVersion: porter.version },
      'c',
    ),
  );
  await decide(env, 'rh2', rename);
  const sheet = table(HEADER, ['900119', 'PORTEIRO PLENO', '5174-10'], ['900120', 'GERENTE ADMINISTRATIVO SR', '1421-05']);
  const preview = await service.previewLoad(env.as('rh'), sheet);
  assert.deepEqual(
    preview.rows.map((row) => [row.code, row.status, row.name, row.level, row.warning]),
    [
      ['900119', 'alterada', 'Porteiro diurno', null, 'Nome no Alterdata mudou; o nome do cargo foi mantido.'], // nome e nível do RH
      ['900120', 'alterada', 'GERENTE ADMINISTRATIVO', 'Sênior', null], // nunca renomeado: acompanha o Alterdata
    ],
  );
  const id = await submit(() => service.submitLoad(env.as('rh'), sheet, { fileName: 'f.csv' }, 'c'));
  await decide(env, 'rh2', id);
  const saved = await store.get(porter.id);
  assert.deepEqual(
    [saved.name, saved.data.alterdataName, saved.data.level, saved.data.cbo],
    ['Porteiro diurno', 'PORTEIRO PLENO', null, '517410'],
  );
  // Só o CBO muda no Alterdata: nome e nível continuam os do RH, sem aviso; voltar ao nome da carga faz acompanhar de novo.
  const cboOnly = await service.previewLoad(env.as('rh'), table(HEADER, ['900119', 'PORTEIRO PLENO', '5174-15']));
  assert.deepEqual(
    cboOnly.rows.map((row) => [row.status, row.name, row.level, row.warning]),
    [['alterada', 'Porteiro diurno', null, null]],
  );
  const latest = await store.get(porter.id);
  const back = await submit(() =>
    service.save(
      env.as('rh'),
      { id: porter.id, input: { departamento: 'Portaria', cargo: 'PORTEIRO', nivel: '' }, expectedVersion: latest.version },
      'c',
    ),
  );
  await decide(env, 'rh2', back);
  const follows = await service.previewLoad(env.as('rh'), table(HEADER, ['900119', 'PORTEIRO SENIOR', '5174-10']));
  assert.deepEqual(
    follows.rows.map((row) => [row.name, row.level, row.warning]),
    [['PORTEIRO', 'Sênior', null]],
  );
});
