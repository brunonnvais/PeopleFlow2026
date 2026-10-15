// F40 — motor de importação headless com CSV SINTÉTICO. Nenhum dado real, nenhum PDF, nenhuma IA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { acceptImportSource, safeFileName } from '../../../src/server/core/import/input-contract.js';
import { csvTableReader, decodeCsvBytes, parseCsv } from '../../../src/server/adapters/csv/csv-table-reader.js';
import { createImportEngine, headerKey } from '../../../src/server/core/import/import-engine.js';
import { COLLABORATOR_LAYOUT, createCollaboratorImportTarget } from '../../../src/server/core/import/collaborator-import.js';
import { createCollaboratorService } from '../../../src/server/core/collaborators/collaborator-service.js';
import { collaboratorKey } from '../../../src/server/core/collaborators/collaborator.js';
import { createApprovalRequiredGate } from '../../../src/server/core/audit/change-gate.js';
import { AccessDeniedError, ChangeNotApprovedError, PendingDecisionError } from '../../../src/server/core/shared/errors.js';
import { createLogger } from '../../../src/server/logger.js';
import { createMemoryCollaboratorStore } from '../../../src/server/adapters/memory/memory-collaborator-store.js';
import { createMemoryImportExecutionStore } from '../../../src/server/adapters/memory/memory-import-execution-store.js';
import { createAccessWorld } from '../../helpers/access-world.js';
import { fixedClock, sequentialIds } from '../../helpers/synthetic.js';
import { fictitiousCpf } from '../../helpers/collaborator-fixtures.js';

const FIXTURE = readFileSync(new URL('../../fixtures/import/colaboradores-sinteticos.csv', import.meta.url), 'utf8');
const PAYROLL_HEADER = 'cpf;código da empresa;nome;centro de custo;departamento;turno';
const HEADER = `${PAYROLL_HEADER};matrícula;admissão;função;vínculo;unidade`;
// Colunas da folha (b2) de cada linha: o CPF FICTÍCIO sai da matrícula (mesma matrícula, sem diferenciar maiúsculas e
// espaços → mesmo CPF), para os casos escritos pela matrícula manterem o sentido com a chave CPF + empresa (D55).
const cpfByRegistration = new Map();
const cpfFor = (registration) => {
  const folded = registration.trim().toLowerCase();
  if (!cpfByRegistration.has(folded)) cpfByRegistration.set(folded, fictitiousCpf(cpfByRegistration.size + 1));
  return cpfByRegistration.get(folded);
};
const withPayroll = (line, companyCode = 'FIC-01') =>
  `${cpfFor(line.split(';')[0])};${companyCode};Pessoa Fictícia;FIC.01.001;Armazenagem;1º turno;${line}`;
const csv = (...lines) => [HEADER, ...lines.map((line) => withPayroll(line))].join('\n');
const source = (content, overrides = {}) => ({ fileName: 'colaboradores.csv', format: 'csv', origin: 'synthetic', content, ...overrides });

async function setup(options = {}) {
  const { gate } = options;
  const commitPolicy = 'commitPolicy' in options ? options.commitPolicy : 'all-or-nothing'; // undefined = sem política (P-36)
  const world = await createAccessWorld();
  const store = world.track(createMemoryCollaboratorStore());
  const executions = world.track(createMemoryImportExecutionStore());
  const logLines = [];
  const collaborators = createCollaboratorService({
    store,
    authorizer: world.authorizer,
    gate: gate ?? world.gate,
    audit: world.audit,
    transaction: world.transaction,
    newId: sequentialIds('colab'),
    keyOf: collaboratorKey, // v2.4, D55
    unitRequired: false, // política de TESTE (P-34 em aberto)
  });
  const engine = createImportEngine({
    layout: COLLABORATOR_LAYOUT,
    target: createCollaboratorImportTarget(collaborators),
    commitPolicy,
    executions,
    tableReader: csvTableReader,
    authorizer: world.authorizer,
    gate: gate ?? world.gate,
    audit: world.audit,
    transaction: world.transaction,
    clock: fixedClock,
    newId: sequentialIds('exec'),
    logger: createLogger({ sink: (line) => logLines.push(line), now: fixedClock }),
  });
  return { world, store, executions, collaborators, engine, logLines, dp: world.identity('dp') };
}

/** Portão de TESTE que recusa a N-ésima escrita de um módulo (simula falha no meio do lote). */
function gateRefusingNth(module, n) {
  let count = 0;
  return {
    kind: 'test-refusing-nth',
    d10Compliant: false,
    async ensureCanApplyNow(request) {
      if (request.module === module && (count += 1) === n) {
        throw new ChangeNotApprovedError();
      }

      return { approvalRef: null };
    },
  };
}

test('F40-TC-018 "tudo ou nada" é atômico: falha no meio do lote desfaz linhas, auditoria e situação da execução', async () => {
  const { world, store, executions, engine, dp } = await setup({
    commitPolicy: 'all-or-nothing',
    gate: gateRefusingNth('collaborators', 3),
  });
  const { executionId } = await engine.preview(dp, source(FIXTURE));
  await assert.rejects(engine.confirm(dp, executionId, { declaredCount: 5, sampleReviewed: true }, 'c'), ChangeNotApprovedError);
  assert.equal((await store.list()).length, 0);
  assert.equal((await world.audit.list()).length, 0);
  assert.equal((await executions.get(executionId)).status, 'previewed');
});

test('F40-TC-019 "tudo ou nada" sem transação não monta (T-04)', async () => {
  const world = await createAccessWorld();
  const deps = {
    layout: COLLABORATOR_LAYOUT,
    target: {},
    executions: {},
    authorizer: world.authorizer,
    gate: world.gate,
    audit: world.audit,
    tableReader: csvTableReader,
  };
  assert.throws(() => createImportEngine({ ...deps, commitPolicy: 'all-or-nothing' }), { code: 'transaction-required' });
});

test('F40-TC-020 duas confirmações simultâneas da mesma prévia: só uma grava; relatório e auditoria não duplicam', async () => {
  const { world, store, engine, dp } = await setup({ commitPolicy: 'valid-rows-only' });
  const { executionId } = await engine.preview(dp, source(FIXTURE));
  const confirmation = { declaredCount: 5, sampleReviewed: true };
  const results = await Promise.allSettled([
    engine.confirm(dp, executionId, confirmation, 'c1'),
    engine.confirm(dp, executionId, confirmation, 'c2'),
  ]);
  const fulfilled = results.filter((result) => result.status === 'fulfilled');
  const rejected = results.filter((result) => result.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.code, 'already-committed');
  assert.deepEqual(fulfilled[0].value.failed, []);
  assert.equal((await store.list()).length, 5);
  assert.equal((await world.audit.list({ entityType: 'import-execution' })).length, 1);
});

test('F40-TC-021 confirmação revalida também as linhas "sem mudança" da prévia', async () => {
  const { store, engine, collaborators, dp } = await setup({ commitPolicy: 'all-or-nothing' });
  const first = await engine.preview(dp, source(csv('S-1;10/01/2026;Conferente;CLT;U')));
  await engine.confirm(dp, first.executionId, { declaredCount: 1, sampleReviewed: true }, 'c1');
  const again = await engine.preview(dp, source(csv('S-1;10/01/2026;Conferente;CLT;U')));
  assert.equal(again.totals.unchanged, 1);

  const [stored] = await store.list();
  await collaborators.update(dp, stored.id, { jobFunction: 'Supervisor' }, stored.version, 'c2');
  await assert.rejects(engine.confirm(dp, again.executionId, { declaredCount: 1, sampleReviewed: true }, 'c3'), {
    code: 'batch-has-errors',
  });
  assert.equal((await store.list())[0].jobFunction, 'Supervisor');
});

test('F40-TC-001 contrato de entrada: só CSV estruturado e sintético; Excel e dados reais pendentes', () => {
  assert.equal(acceptImportSource(source('a;b\n1;2')).origin, 'synthetic');
  assert.throws(
    () => acceptImportSource(source('x', { format: 'xlsx' })),
    (error) => error instanceof PendingDecisionError && error.code === 'excel-pending',
  );
  assert.throws(() => acceptImportSource(source('x', { format: 'pdf' })), { code: 'unsupported-format' });
  for (const origin of ['alterdata-ai-conversion', 'dp-spreadsheet']) {
    assert.throws(() => acceptImportSource(source('x', { origin })), { code: 'real-data-lgpd-pending' });
  }

  assert.throws(() => acceptImportSource(source('x', { origin: undefined })), { code: 'unknown-origin' });
  assert.throws(() => acceptImportSource(source('')), { code: 'empty-file' });
  assert.throws(() => acceptImportSource(source('x'.repeat(5_000_001))), { code: 'file-too-large' });
});

test('F40-TC-002 leitor CSV: aspas, aspas escapadas, quebra dentro de aspas, CRLF, BOM, separador e linhas em branco', () => {
  const parsed = parseCsv('﻿a;b;c\r\n1;"x;y";"diz ""oi"""\r\n\r\n2;"linha\nquebrada";3\r\n');
  assert.deepEqual(parsed.header, ['a', 'b', 'c']);
  assert.deepEqual(parsed.records, [
    { line: 2, values: ['1', 'x;y', 'diz "oi"'] },
    { line: 4, values: ['2', 'linha\nquebrada', '3'] },
  ]);
  assert.deepEqual(parsed.blankLines, [3]);
  // Separador: só ";" (Excel em pt-BR). Cabeçalho com "," e sem ";" é recusado com mensagem que diz o separador esperado.
  assert.throws(
    () => parseCsv('a,b\n1,2'),
    (error) => error.code === 'wrong-delimiter' && /ponto e vírgula \(;\)/.test(error.message),
  );
  assert.deepEqual(parseCsv('a;b\n"1,5";2').records[0].values, ['1,5', '2']); // vírgula dentro do campo é texto
  assert.throws(() => parseCsv('a;b\n1;"sem fim'), { code: 'csv-malformed' });
});

test('F40-TC-025 numeração como no Excel: quebra dentro de aspas não muda a linha; linhas em branco contam', () => {
  const parsed = parseCsv('a;b\r\n"um\r\ndois";1\r\n\r\n"três\nlinhas\naqui";2\r\n3;4');
  assert.deepEqual(
    parsed.records.map((record) => record.line),
    [2, 4, 5],
  );
  assert.deepEqual(parsed.blankLines, [3]);
  assert.equal(parsed.records[1].values[0], 'três\nlinhas\naqui');
  assert.throws(
    () => parseCsv('a;b\n1;2\n"x"yz;2'),
    (error) => error.code === 'csv-malformed' && error.details.line === 3 && /linha 3/.test(error.message),
  );
  assert.throws(() => parseCsv('\na;b\n1;2'), { code: 'empty-file' }); // cabeçalho tem de estar na linha 1
});

test('F40-TC-026 UTF-8 estrito (com ou sem BOM); outra codificação → "Salve o arquivo como CSV UTF-8."', () => {
  const text = 'matrícula;função\nFIC-1;Conferente';
  assert.equal(decodeCsvBytes(Buffer.from(text, 'utf8')), text);
  assert.equal(decodeCsvBytes(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, 'utf8')])), text);
  for (const bytes of [Buffer.from(text, 'latin1'), Buffer.from(`\uFEFF${text}`, 'utf16le')]) {
    assert.throws(
      () => decodeCsvBytes(bytes),
      (error) => error.code === 'not-utf8' && error.message === 'Salve o arquivo como CSV UTF-8.',
    );
  }
});

test('F40-TC-027 nome do arquivo é texto não confiável: sem caminho, sem controle, até 120 caracteres', () => {
  assert.equal(safeFileName('C:\\Users\\alguem\\Desktop\\carga.csv'), 'carga.csv');
  assert.equal(safeFileName('../../etc/passwd'), 'passwd');
  assert.equal(safeFileName('nome\u0000com\u001bcontrole\u202e.csv'), 'nomecomcontrole.csv');
  assert.equal(safeFileName(`${'a'.repeat(200)}.csv`).length, 120);
  assert.equal(safeFileName('   '), '');
  assert.equal(safeFileName(undefined), '');
  assert.throws(() => acceptImportSource(source('x', { fileName: '/' })), { code: 'invalid-file-name' });
  assert.equal(acceptImportSource(source('x', { fileName: 'pasta/arq.csv' })).fileName, 'arq.csv');
});

test('F40-TC-003 arquivo válido: prévia normalizada, colunas ignoradas listadas e NADA gravado', async () => {
  const { world, store, engine, dp } = await setup();
  const preview = await engine.preview(dp, source(FIXTURE));

  assert.deepEqual(preview.totals, { lines: 5, toCreate: 5, unchanged: 0, invalid: 0, blankLines: 0 });
  assert.deepEqual(preview.ignoredColumns, ['observação']);
  assert.deepEqual(preview.errors, []);
  assert.deepEqual(preview.previewRows[3], {
    line: 5,
    status: 'new',
    data: {
      cpf: '00000900427',
      companyCode: 'FIC-01',
      name: 'Fictícia, Pessoa 04',
      registration: 'S-0004',
      admissionDate: '2023-03-03',
      jobFunction: 'Líder de Turno "B"',
      employmentType: 'CLT (teste)',
      costCenter: 'FIC.01.002',
      department: 'Armazenagem',
      shift: '3º turno',
      unit: 'Unidade Sintética B',
      status: 'active',
    },
  });
  assert.equal(preview.previewRows[2].data.status, 'on-leave');
  assert.equal(preview.previewRows[1].data.cpf, '00000900265'); // CPF com ou sem pontuação: guardado só com os dígitos
  assert.ok(!JSON.stringify(preview).includes('Nota fictícia'), 'coluna fora do cadastro (observação) não entra na prévia');
  assert.equal((await store.list()).length, 0);
  assert.equal((await world.audit.list({ entityType: 'collaborator' })).length, 0);
});

test('F40-TC-004 colunas obrigatórias faltando: arquivo recusado inteiro, com a lista', async () => {
  const { engine, dp } = await setup();
  await assert.rejects(engine.preview(dp, source('matrícula;função\nS-1;Conferente')), (error) => {
    assert.equal(error.code, 'missing-columns');
    assert.deepEqual(error.details.columns, ['cpf', 'empresa', 'nome', 'admissão', 'vínculo', 'centro de custo', 'departamento', 'turno']);
    return true;
  });
  await assert.rejects(engine.preview(dp, source('matrícula;matricula;admissão;função;vínculo\n')), { code: 'duplicate-column' });
});

test('F40-TC-005 datas inválidas e obrigatórios vazios: erro por linha e coluna, sem o valor', async () => {
  const { engine, dp } = await setup();
  const preview = await engine.preview(
    dp,
    source(csv('S-1;31/02/2026;Conferente;CLT;U', 'S-2;10/01/2026;;CLT;U', 'S-3;ontem;Conferente;CLT;U')),
  );
  assert.deepEqual(
    preview.errors.map(({ line, column, code }) => [line, column, code]),
    [
      [2, 'admissão', 'invalid-date'],
      [3, 'função', 'required'],
      [4, 'admissão', 'invalid-date'],
    ],
  );
  assert.ok(!JSON.stringify(preview.errors).includes('31/02') && !JSON.stringify(preview.errors).includes('ontem'));
  assert.equal(preview.totals.invalid, 3);
});

test('F40-TC-006 CPF (v2.4): inválido apontado sem o valor; válido, com ou sem pontuação, gravado só com os dígitos', async () => {
  const { store, engine, dp } = await setup({ commitPolicy: 'valid-rows-only' });
  const rest = 'FIC-01;Pessoa Fictícia;FIC.01.001;Armazenagem;1º turno';
  const content = [
    HEADER,
    `000.000.001-91;${rest};S-1;10/01/2026;Conferente;CLT;U`,
    `123.456.789-00;${rest};S-2;10/01/2026;Conferente;CLT;U`,
    `00000000272;${rest};S-3;10/01/2026;Conferente;CLT;U`,
  ].join('\n');
  const preview = await engine.preview(dp, source(content));

  assert.deepEqual(
    preview.errors.map(({ line, column, code }) => [line, column, code]),
    [[3, 'cpf', 'invalid-cpf']],
  );
  assert.ok(!JSON.stringify(preview.errors).includes('123.456.789-00'));
  await engine.confirm(dp, preview.executionId, { declaredCount: 3, sampleReviewed: true }, 'corr-cpf');
  assert.deepEqual((await store.list()).map((stored) => stored.cpf).sort(), ['00000000191', '00000000272']);
});

test('F40-TC-007 duplicidade no arquivo e linhas repetidas apontadas com as linhas envolvidas', async () => {
  const { engine, dp } = await setup();
  const preview = await engine.preview(
    dp,
    source(
      csv(
        'S-1;10/01/2026;Conferente;CLT;U',
        'S-2;10/01/2026;Porteiro;CLT;U',
        'S-1;10/01/2026;Conferente;CLT;U',
        'S-2;11/01/2026;Porteiro;CLT;U',
      ),
    ),
  );
  const byLine = Object.fromEntries(preview.errors.map((error) => [error.line, error]));
  // R1: TODAS as linhas envolvidas vão para o relatório (nunca "fica a primeira").
  assert.equal(byLine[2].code, 'repeated-line');
  assert.equal(byLine[4].code, 'repeated-line');
  assert.match(byLine[2].message, /linhas 2, 4/);
  assert.equal(byLine[3].code, 'duplicate-in-file');
  assert.equal(byLine[5].code, 'duplicate-in-file');
  assert.match(byLine[5].message, /linhas 3, 5/);
  assert.deepEqual(preview.totals, { lines: 4, toCreate: 0, unchanged: 0, invalid: 4, blankLines: 0 });
});

test('F40-TC-008 conferência obrigatória: contagem declarada e amostra revisada; sem elas nada é gravado', async () => {
  const { store, engine, dp } = await setup();
  const { executionId } = await engine.preview(dp, source(FIXTURE));
  await assert.rejects(engine.confirm(dp, executionId, { declaredCount: 4, sampleReviewed: true }, 'c'), { code: 'count-mismatch' });
  await assert.rejects(engine.confirm(dp, executionId, { declaredCount: 5 }, 'c'), { code: 'sample-not-reviewed' });
  assert.equal((await store.list()).length, 0);

  const result = await engine.confirm(dp, executionId, { declaredCount: 5, sampleReviewed: true }, 'c');
  assert.equal(result.created, 5);
  assert.equal((await store.list()).length, 5);
});

test('F40-TC-009 política do lote: "tudo ou nada" não grava com erro; "só válidas" grava as válidas e relata as demais', async () => {
  const content = csv('S-1;10/01/2026;Conferente;CLT;U', 'S-2;99/99/2026;Porteiro;CLT;U', 'S-3;10/01/2026;Porteiro;CLT;U');

  const strict = await setup({ commitPolicy: 'all-or-nothing' });
  const strictPreview = await strict.engine.preview(strict.dp, source(content));
  await assert.rejects(strict.engine.confirm(strict.dp, strictPreview.executionId, { declaredCount: 3, sampleReviewed: true }, 'c'), {
    code: 'batch-has-errors',
  });
  assert.equal((await strict.store.list()).length, 0);

  const lenient = await setup({ commitPolicy: 'valid-rows-only' });
  const lenientPreview = await lenient.engine.preview(lenient.dp, source(content));
  const result = await lenient.engine.confirm(lenient.dp, lenientPreview.executionId, { declaredCount: 3, sampleReviewed: true }, 'c');
  assert.deepEqual({ created: result.created, invalid: result.invalid }, { created: 2, invalid: 1 });
  assert.deepEqual(
    (await lenient.store.list()).map((c) => c.registration),
    ['S-1', 'S-3'],
  );
});

test('F40-TC-010 reexecução idempotente: o mesmo arquivo de novo não duplica; a mesma prévia não grava duas vezes', async () => {
  const { store, engine, dp } = await setup();
  const first = await engine.preview(dp, source(FIXTURE));
  await engine.confirm(dp, first.executionId, { declaredCount: 5, sampleReviewed: true }, 'c1');
  await assert.rejects(engine.confirm(dp, first.executionId, { declaredCount: 5, sampleReviewed: true }, 'c2'), {
    code: 'already-committed',
  });

  const again = await engine.preview(dp, source(FIXTURE));
  assert.equal(again.alreadyCommittedExecutionId, first.executionId);
  assert.deepEqual(again.totals, { lines: 5, toCreate: 0, unchanged: 5, invalid: 0, blankLines: 0 });
  const result = await engine.confirm(dp, again.executionId, { declaredCount: 5, sampleReviewed: true }, 'c3');
  assert.equal(result.created, 0);
  assert.equal((await store.list()).length, 5);
});

test('F40-TC-011 registro já existente com dados diferentes: erro; nada é alterado em silêncio', async () => {
  const { store, engine, dp } = await setup();
  const first = await engine.preview(dp, source(csv('S-1;10/01/2026;Conferente;CLT;U')));
  await engine.confirm(dp, first.executionId, { declaredCount: 1, sampleReviewed: true }, 'c1');
  const changed = await engine.preview(dp, source(csv('S-1;10/01/2026;Supervisor;CLT;U')));
  assert.equal(changed.errors[0].code, 'exists-with-different-data');
  assert.equal((await store.list())[0].jobFunction, 'Conferente');
});

test('F40-TC-012 estado mudou entre prévia e confirmação: revalida e não duplica', async () => {
  const { store, engine, dp } = await setup({ commitPolicy: 'valid-rows-only' });
  const a = await engine.preview(dp, source(FIXTURE));
  const b = await engine.preview(dp, source(FIXTURE));
  await engine.confirm(dp, a.executionId, { declaredCount: 5, sampleReviewed: true }, 'c1');
  const result = await engine.confirm(dp, b.executionId, { declaredCount: 5, sampleReviewed: true }, 'c2');
  assert.equal(result.created, 0);
  assert.equal(result.unchanged, 5);
  assert.equal((await store.list()).length, 5);
});

test('F40-TC-013 portão D10: o lote e cada registro passam pelo portão com o id do lote; auditoria do lote só com contagens', async () => {
  const { world, engine, dp } = await setup();
  const { executionId } = await engine.preview(dp, source(FIXTURE));
  await engine.confirm(dp, executionId, { declaredCount: 5, sampleReviewed: true }, 'corr-lote');

  assert.equal(world.gateRequests.length, 6);
  assert.ok(world.gateRequests.every((request) => request.batchId === executionId));
  assert.deepEqual(
    world.gateRequests.map((request) => request.module),
    ['imports', 'collaborators', 'collaborators', 'collaborators', 'collaborators', 'collaborators'],
  );
  const [batch] = await world.audit.list({ entityType: 'import-execution' });
  assert.deepEqual(batch.after, {
    status: 'committed',
    layout: COLLABORATOR_LAYOUT.name,
    lines: 5,
    created: 5,
    unchanged: 0,
    invalid: 0,
    failed: 0,
  });
  const rows = await world.audit.list({ entityType: 'collaborator' });
  assert.equal(rows.length, 5);
  assert.ok(rows.every((entry) => entry.context.batchId === executionId && entry.correlationId === 'corr-lote'));
});

test('F40-TC-014 portão recusando o lote: nenhuma linha gravada', async () => {
  const { store, engine, dp } = await setup({ gate: createApprovalRequiredGate() });
  const { executionId } = await engine.preview(dp, source(FIXTURE));
  await assert.rejects(engine.confirm(dp, executionId, { declaredCount: 5, sampleReviewed: true }, 'c'), ChangeNotApprovedError);
  assert.equal((await store.list()).length, 0);
});

test('F40-TC-015 autorização: só quem tem permissão de importar faz prévia e confirma', async () => {
  const { world, engine, dp } = await setup();
  for (const key of ['gestor', 'colaborador', 'rh', 'admin']) {
    await assert.rejects(engine.preview(world.identity(key), source(FIXTURE)), AccessDeniedError);
  }

  const { executionId } = await engine.preview(dp, source(FIXTURE));
  await assert.rejects(
    engine.confirm(world.identity('rh'), executionId, { declaredCount: 5, sampleReviewed: true }, 'c'),
    AccessDeniedError,
  );
});

test('F40-TC-016 log técnico só com contagens: sem matrícula, função, CPF ou nome', async () => {
  const { engine, dp, logLines } = await setup();
  const { executionId } = await engine.preview(dp, source(FIXTURE));
  await engine.confirm(dp, executionId, { declaredCount: 5, sampleReviewed: true }, 'c');
  const log = logLines.join('\n');
  assert.equal(logLines.length, 2);
  for (const forbidden of ['S-0001', 'Conferente', 'Pessoa Fictícia', 'Unidade Sintética', '900184', 'FIC.01']) {
    assert.ok(!log.includes(forbidden), forbidden);
  }
});

test('F40-TC-017 política do lote (P-36) só é exigida na GRAVAÇÃO; situação desconhecida e colunas a mais são erros', async () => {
  // Sem política: a prévia funciona (F40 fase A) e a confirmação recusa por falta de decisão, sem gravar nada.
  const { store, engine: withoutPolicy, dp: dpUser } = await setup({ commitPolicy: undefined });
  const draft = await withoutPolicy.preview(dpUser, source(FIXTURE));
  assert.equal(draft.totals.toCreate, 5);
  await assert.rejects(withoutPolicy.confirm(dpUser, draft.executionId, { declaredCount: 5, sampleReviewed: true }, 'c'), {
    code: 'policy-required',
  });
  assert.equal((await store.list()).length, 0);

  const { engine, dp } = await setup();
  const preview = await engine.preview(
    dp,
    source(
      [
        `${PAYROLL_HEADER};matrícula;admissão;função;vínculo;situação`,
        withPayroll('S-1;10/01/2026;Conferente;CLT;aposentado'),
        withPayroll('S-2;10/01/2026;Conferente;CLT;ativo;sobra'),
        withPayroll('S-3;10/01/2026;Conferente;CLT;desligado'),
      ].join('\n'),
    ),
  );
  assert.deepEqual(
    preview.errors.map(({ line, code }) => [line, code]),
    [
      [2, 'invalid-status'],
      [3, 'column-count'],
      [4, 'initial-terminated-pending'],
    ],
  );
});

test('F40-TC-022 CSV: texto depois da aspa de fechamento é erro; espaço depois da aspa é ignorado; CR sozinho fecha a linha', () => {
  assert.throws(
    () => parseCsv('a;b\n"x"yz;2'),
    (error) => error.code === 'csv-malformed' && error.details.line === 2,
  );
  assert.deepEqual(parseCsv('a;b\n"x" ;2').records[0].values, ['x', '2']);
  const crOnly = parseCsv('a;b\r"um\rdois";1\r3;4');
  assert.deepEqual(
    crOnly.records.map((record) => record.line),
    [2, 3], // como no Excel: o CR dentro de aspas não abre outra linha
  );
});

test('F40-TC-023 fronteira: o núcleo recebe tabela pelo leitor injetado e não confia no formato que ele devolve', async () => {
  const world = await createAccessWorld();
  const base = {
    layout: COLLABORATOR_LAYOUT,
    target: {},
    executions: world.track(createMemoryImportExecutionStore()),
    authorizer: world.authorizer,
    gate: world.gate,
    audit: world.audit,
    commitPolicy: 'valid-rows-only',
  };
  assert.throws(() => createImportEngine(base), /Leitor de tabela/);

  const broken = createImportEngine({
    ...base,
    tableReader: { format: 'csv', read: () => ({ header: ['matrícula', 1], records: [], blankLines: [] }) },
  });
  await assert.rejects(broken.preview(world.identity('dp'), source('qualquer')), /formato inválido/);

  // Um leitor de outro formato (ex.: tabela vinda de outra fonte) funciona sem mudar o núcleo, se entregar a mesma tabela.
  const { engine: csvEngine, dp } = await setup();
  const viaCsv = await csvEngine.preview(dp, source(FIXTURE));
  assert.equal(viaCsv.totals.lines, 5);
});

test('F40-TC-024 tabela do leitor: buracos, linhas inválidas/repetidas e linhas em branco inválidas são recusados', async () => {
  const world = await createAccessWorld();
  const engineWith = (table) =>
    createImportEngine({
      layout: COLLABORATOR_LAYOUT,
      target: {},
      executions: world.track(createMemoryImportExecutionStore()),
      authorizer: world.authorizer,
      gate: world.gate,
      audit: world.audit,
      commitPolicy: 'valid-rows-only',
      tableReader: { format: 'csv', read: () => table },
    });
  const header = ['matrícula', 'admissão', 'função', 'vínculo', 'unidade'];
  const row = ['S-1', '10/01/2026', 'Conferente', 'CLT', 'U1'];
  const sparseHeader = [...header];
  delete sparseHeader[4];
  const sparseValues = [...row];
  delete sparseValues[4];
  const bad = [
    { header: sparseHeader, records: [{ line: 2, values: row }], blankLines: [] },
    { header, records: [{ line: 2, values: sparseValues }], blankLines: [] },
    { header, records: [{ line: -5, values: row }], blankLines: [] },
    {
      header,
      records: [
        { line: 3, values: row },
        { line: 3, values: row },
      ],
      blankLines: [],
    },
    { header, records: [{ line: 2, values: row }], blankLines: ['x', {}] },
  ];
  for (const table of bad) {
    await assert.rejects(engineWith(table).preview(world.identity('dp'), source('qualquer')), /formato inválido/);
  }
});

test('F40-TC-028 limites: só cabeçalho e linhas em branco → sem dados; acima de 10.000 linhas → recusado com o total', async () => {
  const { engine, dp } = await setup();
  await assert.rejects(engine.preview(dp, source(HEADER)), { code: 'no-data-rows' });
  await assert.rejects(engine.preview(dp, source(`${HEADER}\n\n\n`)), { code: 'no-data-rows' });
  const lines = Array.from({ length: 10_001 }, (_, n) => `FIC-${n};10/01/2026;Conferente;CLT;U`);
  await assert.rejects(engine.preview(dp, source(csv(...lines))), (error) => {
    assert.equal(error.code, 'too-many-rows');
    assert.match(error.message, /10\.001 linhas de dados; o limite é 10\.000/);
    return true;
  });
  const ok = await engine.preview(dp, source(csv(...lines.slice(0, 10_000))));
  assert.equal(ok.totals.lines, 10_000);
});

test('F40-TC-029 R1: chave CPF + empresa repetida no arquivo, inclusive só por maiúsculas na empresa ou pontuação no CPF', async () => {
  const { engine, dp } = await setup();
  const line = (cpf, companyCode, registration) =>
    `${cpf};${companyCode};Pessoa Fictícia;FIC.01.001;Armazenagem;1º turno;${registration};10/01/2026;Conferente;CLT;U`;
  const preview = await engine.preview(
    dp,
    source(
      [
        HEADER,
        line('000.000.001-91', 'FIC-01', 'R-1'),
        line('00000000191', 'fic-01', 'R-2'), // só maiúsculas na empresa: "com outra grafia"
        line('00000000272', 'FIC-01', 'R-3'),
        line('000.000.002-72', 'FIC-01', 'R-4'), // só a pontuação do CPF: a mesma grafia
        line('00000000353', 'FIC-01', 'R-5'),
        line('00000000353', 'FIC-02', 'R-6'), // mesmo CPF em outra empresa: outro vínculo (D55)
        line('00000000434', 'FIC-Á', 'R-7'),
        line('00000000434', 'FIC-A', 'R-8'), // acento conta (regra do banco)
      ].join('\n'),
    ),
  );
  const byLine = Object.fromEntries(preview.errors.map((error) => [error.line, [error.column, error.code, error.message]]));
  assert.deepEqual(byLine, {
    2: [null, 'duplicate-in-file', 'Chave repetida em outra linha do arquivo com outra grafia (linhas 2, 3).'],
    3: [null, 'duplicate-in-file', 'Chave repetida em outra linha do arquivo com outra grafia (linhas 2, 3).'],
    4: [null, 'duplicate-in-file', 'Chave repetida em outra linha do arquivo (linhas 4, 5).'],
    5: [null, 'duplicate-in-file', 'Chave repetida em outra linha do arquivo (linhas 4, 5).'],
  });
  assert.equal(preview.totals.toCreate, 4);
});

test('F40-TC-030 contra o banco: igual → AVISO (P-65); só maiúsculas diferentes → erro próprio; coluna ignorada → aviso', async () => {
  const { engine, dp } = await setup();
  const first = await engine.preview(dp, source(csv('FIC-1;10/01/2026;Conferente;CLT;U', 'FIC-2;10/01/2026;Porteiro;CLT;U')));
  await engine.confirm(dp, first.executionId, { declaredCount: 2, sampleReviewed: true }, 'c1');

  const again = await engine.preview(
    dp,
    source(
      [
        `${HEADER};=cmd`,
        `${withPayroll('FIC-1;10/01/2026;Conferente;CLT;U')};x`,
        `${withPayroll('FIC-2;10/01/2026;Porteiro;CLT;U', 'fic-01')};y`, // só maiúsculas na empresa
      ].join('\n'),
    ),
  );
  assert.deepEqual(again.totals, { lines: 2, toCreate: 0, unchanged: 1, invalid: 1, blankLines: 0 });
  assert.deepEqual(
    again.report.map(({ line, column, kind, code, message }) => [line, column, kind, code, message]),
    [
      [1, '=cmd', 'warning', 'ignored-column', 'Coluna fora do cadastro: foi ignorada.'],
      [2, null, 'warning', 'already-registered', 'Já cadastrado, igual: não será importado de novo.'],
      [3, null, 'error', 'key-other-spelling', 'Chave já cadastrada com outra grafia (maiúsculas/minúsculas).'],
    ],
  );
  assert.deepEqual(
    again.errors.map((error) => error.code),
    ['key-other-spelling'],
  ); // o aviso não conta como erro
});

test('F40-TC-031 relatório: só quem gerou a prévia consulta (outra pessoa com a mesma permissão recebe "não encontrado")', async () => {
  const { world, engine, dp } = await setup();
  const preview = await engine.preview(dp, source(csv('FIC-1;10/01/2026;Conferente;CLT;U', 'FIC-1;10/01/2026;Conferente;CLT;U')));
  const report = await engine.report(dp, preview.executionId);
  assert.equal(report.fileName, 'colaboradores.csv');
  assert.equal(report.items.length, 2); // as duas linhas idênticas (R1)
  await world.store.saveUser({ id: 'u-dp-2', active: true, profileIds: [world.profileIds.get('DP')] });
  await assert.rejects(engine.report({ userId: 'u-dp-2' }, preview.executionId), { code: 'not-found' });
  await assert.rejects(engine.report(world.identity('rh'), preview.executionId), (error) => error instanceof AccessDeniedError);
  await assert.rejects(engine.report(dp, 'nao-existe'), { code: 'not-found' });
});

test('F40-TC-032 nome de coluna: sem maiúsculas e acentos; "_", espaço, ponto e hífen iguais; "de/da/do" podem faltar', () => {
  const same = (a, b) => assert.equal(headerKey(a), headerKey(b), `${a} × ${b}`);
  same('codigo_empresa', 'Código da Empresa');
  same('COD. EMPRESA', 'cód. empresa');
  same('centro_custo', 'centro de custo');
  same('Centro-de-Custo', 'centro de custo');
  same('data_admissao', 'data de admissão');
  same(' Matricula ', 'matrícula');
  assert.notEqual(headerKey('empresa'), headerKey('código da empresa')); // nomes diferentes continuam diferentes (são aliases)
  assert.notEqual(headerKey('centro'), headerKey('centro de custo'));
});
