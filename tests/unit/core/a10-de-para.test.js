// 1.1-A10 (M-06; plano 1.1-de-para-centros-de-custo.md) — DE → PARA "Departamento do Alterdata → centro de custo do Vértice":
// cadastro pela fila (o DP mantém, o RH aprova — Q2), chave pelo nome normalizado (M-01), centro de custo ativo da cópia
// (DP-2), carga por planilha com UM pedido para o lote (DP-3) e o catálogo usado na carga dos colaboradores (DP-4).
// Dados FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { sequentialIds, testCostCenters } from '../../helpers/synthetic.js';
import { createMemoryHrRecordStore } from '../../../src/server/adapters/memory/memory-hr-record-store.js';
import { createHrRegisterService, hrRegisterExecutor } from '../../../src/server/core/hr-registers/hr-register-service.js';
import { HR_REGISTER_MODULES } from '../../../src/server/core/hr-registers/hr-register-definitions.js';
import { presentChanges } from '../../../src/server/core/approvals/approval-presenter.js';
import { foldedName } from '../../../src/server/core/shared/values.js';
import { AccessDeniedError, PendingApprovalError } from '../../../src/server/core/shared/errors.js';
import { csvTableReader, decodeCsvBytes } from '../../../src/server/adapters/csv/csv-table-reader.js';
import { xlsxTableReader } from '../../../src/server/adapters/xlsx/xlsx-table-reader.js';
import { deParaSamples } from '../../../scripts/lib/de-para-samples.js';

const MAPPINGS = 'cost-center-mappings';

async function setup() {
  const env = await createApprovalWorld();
  const store = env.world.track(createMemoryHrRecordStore());
  const service = createHrRegisterService({
    store,
    authorizer: env.world.authorizer,
    gate: env.gate,
    audit: env.world.audit,
    transaction: env.world.transaction,
    scopeOptions: async () => ({ empresa: [], filial: [], local: [] }),
    costCenters: testCostCenters,
    newId: sequentialIds('item'),
  });
  for (const module of HR_REGISTER_MODULES) env.approvals.registerExecutor(module, hrRegisterExecutor(service));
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

const decide = async (env, key, id, decision = 'approve') => {
  const { version } = await env.approvalStore.get(id);
  return env.approvals.decide(
    env.as(key),
    id,
    { decision, reason: decision === 'reject' ? 'Teste' : null, expectedVersion: version },
    `corr-${key}`,
  );
};

/** Tabela como a dos leitores CSV/Excel do importador (linha 1 = cabeçalho). */
const table = (header, ...rows) => ({ header, records: rows.map((values, index) => ({ line: index + 2, values })) });

/** O DP pede, o RH aprova; devolve o item gravado. */
async function createApproved({ env, store, service }, nome, centroCusto) {
  const id = await submit(() => service.save(env.as('dp'), MAPPINGS, { input: { nome, centroCusto } }, 'c-pedido'));
  await decide(env, 'rh', id);
  return (await store.list(MAPPINGS)).find((record) => record.name === nome);
}

test('A10-TC-001 nome normalizado (M-01): maiúsculas, sem acento, sem espaço duplo nem nas pontas', () => {
  assert.equal(foldedName('  Armazenágem   e  Expedição '), 'ARMAZENAGEM E EXPEDICAO');
  assert.equal(foldedName(null), '');
});

test('A10-TC-002 cadastro pela fila (Q2): o DP pede, nada muda antes, o RH aprova; o DP não aprova; a trilha fica legível', async () => {
  const ctx = await setup();
  const { env, store, service } = ctx;
  const id = await submit(() => service.save(env.as('dp'), MAPPINGS, { input: { nome: 'Armazenagem', centroCusto: 'fic.02.001' } }, 'c1'));
  assert.deepEqual(await store.list(MAPPINGS), []); // D10: só depois de aprovado
  await assert.rejects(decide(env, 'dp', id), AccessDeniedError); // a etapa é do RH (e quem gerou não aprova)
  assert.deepEqual(presentChanges((await env.approvals.get(env.as('rh'), id)).request), [
    { campo: 'Departamento (Alterdata)', antes: null, depois: 'Armazenagem' },
    { campo: 'Centro de custo (Vértice)', antes: null, depois: 'FIC.02.001 — Sede Fictícia · Operação (fictícia)' },
    { campo: 'Situação', antes: null, depois: 'Ativo' },
  ]);
  await decide(env, 'rh', id);
  const [record] = await store.list(MAPPINGS);
  assert.deepEqual([record.name, record.data.costCenter], ['Armazenagem', 'FIC.02.001']); // código como na cópia
  assert.equal(record.active, true);
});

test('A10-TC-003 permissões (Q2): DP edita; RH só vê e exporta (aprova pela fila); Gestor nem vê', async () => {
  const { env, service } = await setup();
  await assert.rejects(service.save(env.as('rh'), MAPPINGS, { input: { nome: 'X', centroCusto: 'FIC.01.001' } }, 'c'), AccessDeniedError);
  await assert.rejects(service.grid(env.as('gestor'), MAPPINGS, new URLSearchParams()), AccessDeniedError);
  assert.equal((await service.grid(env.as('rh'), MAPPINGS, new URLSearchParams())).canEdit, false);
  assert.equal((await service.grid(env.as('dp'), MAPPINGS, new URLSearchParams())).canEdit, true);
  await assert.rejects(
    service.previewMappings(env.as('rh'), table(['Departamento', 'Centro de custo'], ['A', 'FIC.01.001'])),
    AccessDeniedError,
  );
});

test('A10-TC-004 conferência (DP-2): centro de custo ativo da cópia; acento/espaço não criam outro Departamento; vários Departamentos no mesmo código', async () => {
  const ctx = await setup();
  const { env, service } = ctx;
  const save = (nome, centroCusto) => service.save(env.as('dp'), MAPPINGS, { input: { nome, centroCusto } }, 'c');
  await assert.rejects(save('Armazenagem', 'FIC.09.999'), {
    code: 'invalid-hr-record',
    message: 'Escolha um centro de custo ativo da cópia do Vértice.',
  }); // inativo
  await assert.rejects(save('Armazenagem', 'NAO.EXISTE'), { code: 'invalid-hr-record' });
  await assert.rejects(save('', 'FIC.01.001'), { code: 'invalid-hr-record' });
  await createApproved(ctx, 'Armazenagem', 'FIC.02.001');
  await assert.rejects(save('  ARMAZÉNAGEM ', 'FIC.01.001'), { code: 'duplicate-hr-record' }); // o mesmo Departamento
  await createApproved(ctx, 'Expedição', 'FIC.02.001'); // outro Departamento no mesmo código: pode
  assert.deepEqual(
    [...(await service.departmentMappings()).entries()],
    [
      ['ARMAZENAGEM', 'FIC.02.001'],
      ['EXPEDICAO', 'FIC.02.001'],
    ],
  );
});

test('A10-TC-005 catálogo da carga (DP-4): só as correspondências ATIVAS; mudar a tabela não mexe em nada para trás (DP-7)', async () => {
  const ctx = await setup();
  const { env, service } = ctx;
  const record = await createApproved(ctx, 'Armazenagem', 'FIC.02.001');
  const id = await submit(() => service.setActive(env.as('dp'), MAPPINGS, record.id, false, record.version, 'c'));
  await decide(env, 'rh', id);
  assert.deepEqual([...(await service.departmentMappings()).entries()], []);
});

test('A10-TC-010 planilha (DP-3): colunas pelo nome em qualquer ordem; nova, alterada, igual e erro por linha; nada gravado', async () => {
  const ctx = await setup();
  const { env, store, service } = ctx;
  await createApproved(ctx, 'Armazenagem', 'FIC.02.001');
  await createApproved(ctx, 'Expedição', 'FIC.02.001');
  const preview = await service.previewMappings(
    env.as('dp'),
    table(
      ['Observação', 'Código do Vértice', 'DEPARTAMENTO DO ALTERDATA'],
      ['', 'FIC.02.001', 'ARMAZENAGEM'], // igual (grafia não importa)
      ['', 'fic.03.001', 'Expedicao'], // alterada
      ['', 'FIC.01.001', 'Recursos Humanos'], // nova
      ['', 'FIC.09.999', 'Portaria'], // centro de custo inativo
      ['', 'FIC.01.001', ''], // sem Departamento
    ),
  );
  assert.deepEqual(preview.totals, { linhas: 5, novas: 1, alteradas: 1, iguais: 1, erros: 2 });
  assert.deepEqual(
    preview.rows.map((row) => [row.line, row.departamento, row.centroCusto, row.anterior, row.status]),
    [
      [2, 'ARMAZENAGEM', 'FIC.02.001', 'FIC.02.001', 'igual'],
      [3, 'Expedicao', 'FIC.03.001', 'FIC.02.001', 'alterada'],
      [4, 'Recursos Humanos', 'FIC.01.001', null, 'nova'],
      [5, 'Portaria', 'FIC.09.999', null, 'erro'],
      [6, '', 'FIC.01.001', null, 'erro'],
    ],
  );
  assert.equal(preview.rows[3].error, 'Escolha um centro de custo ativo da cópia do Vértice.');
  assert.equal((await store.list(MAPPINGS)).length, 2); // a prévia não grava
  await assert.rejects(
    service.submitMappings(env.as('dp'), table(['Departamento', 'Centro de custo'], ['Portaria', 'FIC.09.999']), 'x.csv', 'c'),
    { code: 'batch-has-errors' },
  );
});

test('A10-TC-011 planilha recusada inteira: coluna faltando, sem linhas, Departamento repetido no arquivo (pelo nome normalizado)', async () => {
  const { env, service } = await setup();
  await assert.rejects(service.previewMappings(env.as('dp'), table(['Departamento'], ['A'])), {
    code: 'missing-columns',
    message: 'Faltam colunas na planilha: Centro de custo.',
  });
  await assert.rejects(service.previewMappings(env.as('dp'), table(['Departamento', 'Centro de custo'])), { code: 'no-data-rows' });
  const preview = await service.previewMappings(
    env.as('dp'),
    table(['Departamento', 'Centro de custo'], ['Portaria', 'FIC.01.001'], ['Limpeza', 'FIC.01.001'], [' PORTÁRIA ', 'FIC.02.001']),
  );
  assert.deepEqual(
    preview.rows.map((row) => [row.status, row.error]),
    [
      ['erro', 'Departamento repetido na planilha (linhas 2, 4).'],
      ['nova', null],
      ['erro', 'Departamento repetido na planilha (linhas 2, 4).'],
    ],
  );
});

test('A10-TC-012 planilha vira UM pedido (o RH aprova): fila legível; aprovado grava cada correspondência com trilha; reenviar não duplica', async () => {
  const ctx = await setup();
  const { env, store, service } = ctx;
  const inactive = await createApproved(ctx, 'Portaria', 'FIC.01.001');
  const off = await submit(() => service.setActive(env.as('dp'), MAPPINGS, inactive.id, false, inactive.version, 'c'));
  await decide(env, 'rh', off);
  await createApproved(ctx, 'Expedição', 'FIC.02.001');
  const sheet = table(
    ['Departamento', 'Centro de custo'],
    ['Recursos Humanos', 'FIC.01.001'], // nova
    ['Expedição', 'FIC.03.001'], // alterada
    ['Portaria', 'FIC.01.001'], // inativa → reativada
  );
  const id = await submit(() => service.submitMappings(env.as('dp'), sheet, 'C:\\pasta\\de-para.xlsx', 'c-planilha'));
  assert.equal((await env.approvals.listForDecision(env.as('rh'))).length, 1); // um pedido para o lote
  const { request } = await env.approvals.get(env.as('rh'), id);
  assert.equal(request.operation, 'import');
  assert.deepEqual(presentChanges(request), [
    { campo: 'Arquivo', antes: null, depois: 'de-para.xlsx' }, // sem o caminho
    { campo: 'Correspondências novas', antes: null, depois: '1' },
    { campo: 'Correspondências alteradas', antes: null, depois: '2' },
    { campo: 'Linhas iguais (nada muda)', antes: null, depois: '0' },
    { campo: 'Departamento Recursos Humanos', antes: null, depois: 'FIC.01.001' },
    { campo: 'Departamento Expedição', antes: 'FIC.02.001', depois: 'FIC.03.001' },
    { campo: 'Departamento Portaria', antes: 'FIC.01.001 (inativa)', depois: 'FIC.01.001' },
  ]);
  assert.equal((await store.list(MAPPINGS)).find((record) => record.name === 'Expedição').data.costCenter, 'FIC.02.001'); // nada antes
  await assert.rejects(decide(env, 'dp', id), AccessDeniedError);
  await decide(env, 'rh', id);
  assert.deepEqual([...(await service.departmentMappings()).entries()].sort(), [
    ['EXPEDICAO', 'FIC.03.001'],
    ['PORTARIA', 'FIC.01.001'],
    ['RECURSOS HUMANOS', 'FIC.01.001'],
  ]);
  const trail = await env.world.audit.list({ entityType: 'hr-record' });
  const fromSheet = trail.filter((entry) => entry.correlationId === 'c-planilha' || entry.context?.approvalRequestId === id);
  assert.ok(fromSheet.length >= 3, 'cada correspondência da planilha tem a sua trilha');
  await assert.rejects(service.submitMappings(env.as('dp'), sheet, 'de-para.xlsx', 'c'), { code: 'nothing-to-change' }); // reenviar
});

test('A10-TC-013 o DE → PARA mudou depois do envio: a aprovação é recusada (o "antes" conferido não vale mais) e nada é gravado', async () => {
  const ctx = await setup();
  const { env, store, service } = ctx;
  const id = await submit(() =>
    service.submitMappings(env.as('dp'), table(['Departamento', 'Centro de custo'], ['Limpeza', 'FIC.01.001']), 'a.csv', 'c'),
  );
  await createApproved(ctx, 'Limpeza', 'FIC.02.001'); // entrou pela tela enquanto a planilha esperava
  await assert.rejects(decide(env, 'rh', id), { code: 'mappings-changed' });
  assert.equal((await store.list(MAPPINGS))[0].data.costCenter, 'FIC.02.001');
});

test('A10-TC-014 amostra fictícia do QA (npm run import:exemplos): 20 Departamentos inventados → 20 novas; a com erro tem 2 linhas em erro', async () => {
  const { env, service } = await setup();
  const byName = Object.fromEntries(deParaSamples().map((sample) => [sample.name, sample]));
  const full = await service.previewMappings(
    env.as('dp'),
    xlsxTableReader.read(new Uint8Array(byName['de-para-20-departamentos.xlsx'].bytes)),
  );
  assert.deepEqual(full.totals, { linhas: 20, novas: 20, alteradas: 0, iguais: 0, erros: 0 });
  const broken = await service.previewMappings(env.as('dp'), csvTableReader.read(decodeCsvBytes(byName['de-para-com-erro.csv'].bytes)));
  assert.deepEqual(broken.totals, { linhas: 3, novas: 0, alteradas: 0, iguais: 0, erros: 3 }); // código inexistente + repetido (2 linhas)
});

test('A10-TC-015 (revisão) planilha sobre correspondência inativa com outro código: troca e reativa na mesma aprovação; a grafia cadastrada continua', async () => {
  const ctx = await setup();
  const { env, store, service } = ctx;
  const record = await createApproved(ctx, 'Logística', 'FIC.01.001');
  const off = await submit(() => service.setActive(env.as('dp'), MAPPINGS, record.id, false, record.version, 'c'));
  await decide(env, 'rh', off);
  const id = await submit(() =>
    service.submitMappings(env.as('dp'), table(['Departamento', 'Centro de custo'], ['LOGISTICA', 'FIC.02.001']), 'a.csv', 'c'),
  );
  await decide(env, 'rh', id);
  const [saved] = await store.list(MAPPINGS);
  assert.deepEqual([saved.name, saved.data.costCenter, saved.active], ['Logística', 'FIC.02.001', true]);
});

test('A10-TC-016 (revisão) Departamento com até 200 caracteres (o limite do cadastro do colaborador)', async () => {
  const { env, service } = await setup();
  const preview = await service.previewMappings(
    env.as('dp'),
    table(['Departamento', 'Centro de custo'], ['D'.repeat(200), 'FIC.01.001'], ['D'.repeat(201), 'FIC.01.001']),
  );
  assert.deepEqual(
    preview.rows.map((row) => row.status),
    ['nova', 'erro'],
  );
});
