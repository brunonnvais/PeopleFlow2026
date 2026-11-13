// F40 — motor de importação headless com CSV SINTÉTICO. Nenhum dado real, nenhum PDF, nenhuma IA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { acceptImportSource, safeFileName } from '../../../src/server/core/import/input-contract.js';
import { csvTableReader, decodeCsvBytes, parseCsv } from '../../../src/server/adapters/csv/csv-table-reader.js';
import { xlsxTableReader } from '../../../src/server/adapters/xlsx/xlsx-table-reader.js';
import { buildXlsx, dateCell, formula } from '../../helpers/xlsx-fixtures.js';
import { createImportEngine, headerKey, initialLoadExecutor } from '../../../src/server/core/import/import-engine.js';
import { COLLABORATOR_LAYOUT, createCollaboratorImportTarget } from '../../../src/server/core/import/collaborator-import.js';
import { collaboratorExecutor, createCollaboratorService } from '../../../src/server/core/collaborators/collaborator-service.js';
import { collaboratorKey, registrationConflicts } from '../../../src/server/core/collaborators/collaborator.js';
import { AccessDeniedError, ChangeNotApprovedError, NotFoundError, PendingApprovalError } from '../../../src/server/core/shared/errors.js';
import { createLogger } from '../../../src/server/logger.js';
import { createMemoryCollaboratorStore } from '../../../src/server/adapters/memory/memory-collaborator-store.js';
import { createMemoryImportExecutionStore } from '../../../src/server/adapters/memory/memory-import-execution-store.js';
import { createAccessWorld } from '../../helpers/access-world.js';
import { createApprovalWorld } from '../../helpers/approval-world.js';
import { createApprovalQueueGate } from '../../../src/server/core/approvals/approval-queue-gate.js';
import { historyItemBase } from '../../../src/server/core/audit/entity-history.js';
import { fixedClock, sequentialIds, testRegimeTags, testCostCenters } from '../../helpers/synthetic.js';
import { fictitiousCpf, insertChoiceReferences } from '../../helpers/collaborator-fixtures.js';
import {
  createScrambler,
  SCRAMBLE_KEY_MISSING,
  SCRAMBLED_SALARY_RANGE,
  SALARY_MASKED_NOTICE,
} from '../../../src/server/core/lgpd/scrambler.js';
import { presentChanges } from '../../../src/server/core/approvals/approval-presenter.js';
import { foldedName } from '../../../src/server/core/shared/values.js';
import { FICTITIOUS_DEPARTMENTS, deParaSamples, fictitiousMapping } from '../../../scripts/lib/de-para-samples.js';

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

/**
 * Motor sobre a FILA de aprovação (b4: a carga só grava conferida e aprovada por outra pessoa, 6.8 C5–C7).
 * options: commitPolicy (undefined = sem política, P-36), refuseNthWrite (portão que recusa a N-ésima gravação aprovada
 * de colaborador: simula falha no meio do lote), pickIndex (sorteio da amostra).
 */
async function setup(options = {}) {
  const commitPolicy = 'commitPolicy' in options ? options.commitPolicy : 'all-or-nothing';
  const approvalWorld = await createApprovalWorld();
  const { world, approvals, as } = approvalWorld;
  const queueGate = createApprovalQueueGate({ approvals });
  const gateRequests = [];
  let approvedWrites = 0;
  const gate = {
    kind: queueGate.kind,
    d10Compliant: true,
    async ensureCanApplyNow(request) {
      gateRequests.push(request);
      if (request.approval && request.module === 'collaborators' && (approvedWrites += 1) === options.refuseNthWrite) {
        throw new ChangeNotApprovedError();
      }

      return queueGate.ensureCanApplyNow(request);
    },
  };
  const store = world.track(createMemoryCollaboratorStore());
  const executions = world.track(createMemoryImportExecutionStore());
  const logLines = [];
  const collaborators = createCollaboratorService({
    store,
    authorizer: world.authorizer,
    gate,
    audit: world.audit,
    transaction: world.transaction,
    newId: sequentialIds('colab'),
    keyOf: collaboratorKey, // v2.4, D55
    unitRequired: false, // política de TESTE (P-34 em aberto)
    regimeTags: testRegimeTags, // 1.1-B (46)
    costCenters: testCostCenters, // QA da C: a cópia dos centros de custo
    ...(options.companies ? { companies: options.companies } : {}), // 1.2.2: "Empresas do grupo"
  });
  const engine = createImportEngine({
    layout: COLLABORATOR_LAYOUT,
    target: createCollaboratorImportTarget(collaborators, { departmentMappings: options.departmentMappings }), // 1.1-A10
    commitPolicy,
    executions,
    tableReaders: [csvTableReader, xlsxTableReader],
    authorizer: world.authorizer,
    gate,
    audit: world.audit,
    transaction: world.transaction,
    clock: fixedClock,
    newId: sequentialIds('exec'),
    logger: createLogger({ sink: (line) => logLines.push(line), now: fixedClock }),
    ...(options.pickIndex ? { pickIndex: options.pickIndex } : {}),
    ...(options.realDataGate ? { realDataGate: options.realDataGate } : {}), // 1.1-A5
    ...(options.scrambling ? { scrambling: options.scrambling } : {}),
  });
  const load = initialLoadExecutor(engine);
  approvals.registerExecutor('imports', load.execute, load.hooks);
  approvals.registerExecutor('collaborators', collaboratorExecutor(collaborators));
  const ctx = { world, approvals, store, executions, collaborators, engine, logLines, gateRequests, as, dp: as('dp'), rh: as('rh') };
  return ctx;
}

/** Envia a carga para conferência; devolve o número do pedido (a fila responde "pendente"). */
async function submit(ctx, executionId, who = ctx.rh) {
  try {
    await ctx.engine.submitForReview(who, executionId, 'corr-envio');
  } catch (error) {
    if (error instanceof PendingApprovalError) return error.details.requestId;
    throw error;
  }

  throw new Error('A carga deveria virar pedido.');
}

/** Confere todas as linhas exigidas (a amostra, ou todas depois de uma errada). */
async function checkAll(ctx, executionId, checker = ctx.dp, correct = true) {
  for (const { line } of (await ctx.engine.reviewView(checker, executionId)).lines) {
    await ctx.engine.checkLine(checker, executionId, line, { correct });
  }
}

async function decide(ctx, requestId, who = ctx.dp, decision = 'approve', reason) {
  const { request } = await ctx.approvals.get(who, requestId);
  return ctx.approvals.decide(who, requestId, { decision, reason, expectedVersion: request.version }, 'corr-decisao');
}

/** Carga completa: o RH envia, o DP confere a amostra e aprova (1.1-A1, Q-T1). */
async function commitLoad(ctx, executionId) {
  const requestId = await submit(ctx, executionId);
  await checkAll(ctx, executionId);
  await decide(ctx, requestId);
  return requestId;
}

test('F40-TC-018 "tudo ou nada" é atômico: falha no meio da carga aprovada desfaz linhas e auditoria; a carga segue em conferência', async () => {
  const ctx = await setup({ refuseNthWrite: 3 });
  const { executionId } = await ctx.engine.preview(ctx.rh, source(FIXTURE));
  const requestId = await submit(ctx, executionId);
  await checkAll(ctx, executionId);
  await assert.rejects(decide(ctx, requestId), ChangeNotApprovedError);
  assert.equal((await ctx.store.list()).length, 0);
  assert.equal((await ctx.world.audit.list({ entityType: 'collaborator' })).length, 0);
  assert.equal((await ctx.executions.get(executionId)).status, 'in-review');
  assert.equal((await ctx.approvals.get(ctx.dp, requestId)).request.status, 'pending');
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

test('F40-TC-020 dois envios simultâneos da mesma prévia: um só pedido; a carga fica em conferência uma vez', async () => {
  const ctx = await setup();
  const { executionId } = await ctx.engine.preview(ctx.rh, source(FIXTURE));
  const results = await Promise.allSettled([submit(ctx, executionId), submit(ctx, executionId)]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter((result) => result.status === 'rejected').length, 1);
  assert.equal((await ctx.approvals.listForDecision(ctx.dp)).length, 1);
  assert.equal((await ctx.executions.get(executionId)).status, 'in-review');
});

test('F40-TC-021 o envio revalida também as linhas "sem mudança" da prévia', async () => {
  const ctx = await setup();
  const first = await ctx.engine.preview(ctx.rh, source(csv('S-1;10/01/2026;Conferente;CLT;U')));
  await commitLoad(ctx, first.executionId);
  const again = await ctx.engine.preview(ctx.rh, source(csv('S-1;10/01/2026;Conferente;CLT;U')));
  assert.equal(again.totals.unchanged, 1);

  const [stored] = await ctx.store.list();
  await insertChoiceReferences(ctx.store, ctx.collaborators.keyOf, { jobFunctions: ['Supervisor'] }); // 1.1-ajustes-rh
  await assert.rejects(
    ctx.collaborators.update(ctx.rh, stored.id, { jobFunction: 'Supervisor' }, stored.version, 'c2'),
    PendingApprovalError,
  );
  const [pending] = await ctx.approvals.listForDecision(ctx.dp);
  await decide(ctx, pending.id);
  await assert.rejects(submit(ctx, again.executionId), { code: 'batch-has-errors' });
  assert.equal((await ctx.store.findById(stored.id)).jobFunction, 'Supervisor');
});

test('F40-TC-001 contrato de entrada: CSV (texto) ou Excel .xlsx (bytes, b3), só sintético; dados reais pendentes', () => {
  assert.equal(acceptImportSource(source('a;b\n1;2')).origin, 'synthetic');
  assert.equal(acceptImportSource(source(new Uint8Array([1]), { format: 'xlsx' })).format, 'xlsx');
  assert.throws(() => acceptImportSource(source('x', { format: 'xlsx' })), { code: 'empty-file' }); // planilha vem em bytes
  assert.throws(() => acceptImportSource(source('x', { format: 'pdf' })), { code: 'unsupported-format' });
  for (const origin of ['hr-spreadsheet', 'alterdata-ai-conversion', 'dp-spreadsheet']) {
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
  const { world, store, engine, rh } = await setup();
  const preview = await engine.preview(rh, source(FIXTURE));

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
      level: null, // 1.1-C2: sem sufixo de nível na função
      levelOrigin: 'function-suffix',
      employmentType: 'CLT (teste)',
      costCenter: 'FIC.01.002',
      department: 'Armazenagem',
      shift: '3º turno',
      unit: 'Unidade Sintética B',
      provider: null, // 1.1-F2
      status: 'active',
      salary: null, // 1.1-A6: coluna "salário" opcional
      regimeTagId: 'tag-clt-teste', // 1.1-B (46): o regime vira a etiqueta já na prévia
    },
  });
  assert.equal(preview.previewRows[2].data.status, 'on-leave');
  assert.equal(preview.previewRows[1].data.cpf, '00000900265'); // CPF com ou sem pontuação: guardado só com os dígitos
  assert.ok(!JSON.stringify(preview).includes('Nota fictícia'), 'coluna fora do cadastro (observação) não entra na prévia');
  assert.equal((await store.list()).length, 0);
  assert.equal((await world.audit.list({ entityType: 'collaborator' })).length, 0);
});

test('F40-TC-004 colunas obrigatórias faltando: arquivo recusado inteiro, com a lista', async () => {
  const { engine, rh } = await setup();
  await assert.rejects(engine.preview(rh, source('matrícula;função\nS-1;Conferente')), (error) => {
    assert.equal(error.code, 'missing-columns');
    // 1.1-B (P-126): a coluna do regime (vínculo) é opcional. 1.1-A10 (DP-4): o centro de custo também (vem do DE → PARA).
    assert.deepEqual(error.details.columns, ['cpf', 'empresa', 'nome', 'admissão', 'departamento', 'turno']);
    return true;
  });
  await assert.rejects(engine.preview(rh, source('matrícula;matricula;admissão;função;vínculo\n')), { code: 'duplicate-column' });
});

test('F40-TC-005 datas inválidas e obrigatórios vazios: erro por linha e coluna, sem o valor', async () => {
  const { engine, rh } = await setup();
  const preview = await engine.preview(
    rh,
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
  const ctx = await setup();
  const rest = 'FIC-01;Pessoa Fictícia;FIC.01.001;Armazenagem;1º turno';
  const invalid = [HEADER, `123.456.789-00;${rest};S-2;10/01/2026;Conferente;CLT;U`].join('\n');
  const preview = await ctx.engine.preview(ctx.rh, source(invalid));
  assert.deepEqual(
    preview.errors.map(({ line, column, code }) => [line, column, code]),
    [[2, 'cpf', 'invalid-cpf']],
  );
  assert.ok(!JSON.stringify(preview.errors).includes('123.456.789-00'));

  const valid = [
    HEADER,
    `000.000.001-91;${rest};S-1;10/01/2026;Conferente;CLT;U`,
    `00000000272;${rest};S-3;10/01/2026;Conferente;CLT;U`,
  ].join('\n');
  await commitLoad(ctx, (await ctx.engine.preview(ctx.rh, source(valid))).executionId);
  assert.deepEqual((await ctx.store.list()).map((stored) => stored.cpf).sort(), ['00000000191', '00000000272']);
});

test('F40-TC-007 duplicidade no arquivo e linhas repetidas apontadas com as linhas envolvidas', async () => {
  const { engine, rh } = await setup();
  const preview = await engine.preview(
    rh,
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

test('F40-TC-009 tudo ou nada (6.8 C3): com qualquer linha errada, a carga não segue e nada é gravado', async () => {
  const ctx = await setup();
  const content = csv('S-1;10/01/2026;Conferente;CLT;U', 'S-2;99/99/2026;Porteiro;CLT;U', 'S-3;10/01/2026;Porteiro;CLT;U');
  const preview = await ctx.engine.preview(ctx.rh, source(content));
  await assert.rejects(submit(ctx, preview.executionId), { code: 'batch-has-errors' });
  assert.equal((await ctx.store.list()).length, 0);
  assert.equal((await ctx.approvals.listForDecision(ctx.dp)).length, 0);
});

test('F40-TC-010 reenviar o mesmo arquivo depois de gravado não duplica: "nada novo para gravar"; a carga gravada não é reenviada', async () => {
  const ctx = await setup();
  const first = await ctx.engine.preview(ctx.rh, source(FIXTURE));
  await commitLoad(ctx, first.executionId);
  await assert.rejects(submit(ctx, first.executionId), { code: 'already-committed' });

  const again = await ctx.engine.preview(ctx.rh, source(FIXTURE));
  assert.equal(again.alreadyCommittedExecutionId, first.executionId);
  assert.deepEqual(again.totals, { lines: 5, toCreate: 0, unchanged: 5, invalid: 0, blankLines: 0 });
  await assert.rejects(submit(ctx, again.executionId), { code: 'nothing-to-create' });
  assert.equal((await ctx.store.list()).length, 5);
});

test('F40-TC-011 registro já existente com dados diferentes: erro; nada é alterado em silêncio', async () => {
  const ctx = await setup();
  await commitLoad(ctx, (await ctx.engine.preview(ctx.rh, source(csv('S-1;10/01/2026;Conferente;CLT;U')))).executionId);
  const changed = await ctx.engine.preview(ctx.rh, source(csv('S-1;10/01/2026;Supervisor;CLT;U')));
  assert.equal(changed.errors[0].code, 'exists-with-different-data');
  assert.equal((await ctx.store.list())[0].jobFunction, 'Conferente');
});

test('F40-TC-012 estado mudou entre a prévia e o envio: revalida e não duplica', async () => {
  const ctx = await setup();
  const a = await ctx.engine.preview(ctx.rh, source(FIXTURE));
  const b = await ctx.engine.preview(ctx.rh, source(FIXTURE));
  await commitLoad(ctx, a.executionId);
  await assert.rejects(submit(ctx, b.executionId), { code: 'nothing-to-create' });
  assert.equal((await ctx.store.list()).length, 5);
});

test('F40-TC-013 trilha: o lote e cada registro passam pelo portão com o id do lote; cada colaborador como "Carga inicial", arquivo e quem aprovou', async () => {
  const ctx = await setup();
  const { executionId } = await ctx.engine.preview(ctx.rh, source(FIXTURE));
  const requestId = await commitLoad(ctx, executionId);

  assert.ok(ctx.gateRequests.every((request) => request.batchId === executionId));
  assert.deepEqual(
    ctx.gateRequests.map((request) => request.module),
    ['imports', 'imports', 'collaborators', 'collaborators', 'collaborators', 'collaborators', 'collaborators'],
  );
  const [batch] = await ctx.world.audit.list({ entityType: 'import-execution' });
  const { companies, sampleSize, checkedBy, fullReview, fileName, fingerprint, ...counts } = batch.after;
  assert.deepEqual(counts, { status: 'committed', layout: COLLABORATOR_LAYOUT.name, lines: 5, created: 5, unchanged: 0, invalid: 0 });
  assert.deepEqual([fileName, fullReview, checkedBy, sampleSize], ['colaboradores.csv', false, ['dp.ficticio'], 2]);
  assert.deepEqual(companies, [
    { company: 'FIC-01', total: 3, sample: 1 },
    { company: 'FIC-02', total: 2, sample: 1 },
  ]);
  assert.match(fingerprint, /^[0-9a-f]{64}$/);
  const rows = await ctx.world.audit.list({ entityType: 'collaborator' });
  assert.equal(rows.length, 5);
  for (const entry of rows) {
    assert.equal(entry.context.batchId, executionId);
    assert.deepEqual(
      [entry.context.origin, entry.context.fileName, entry.context.approvalRef, entry.context.approvedBy, entry.context.actorLogin],
      ['initial-load', 'colaboradores.csv', requestId, 'dp.ficticio', 'rh.ficticio'],
    );
    assert.deepEqual(historyItemBase(entry, 'rh.ficticio').cargaInicial, { arquivo: 'colaboradores.csv', origem: 'Dados fictícios' });
  }
});

test('F40-TC-015 autorização: só o RH gera (1.1-A1, Q-T1); os demais não; a prévia é só de quem a gerou', async () => {
  const ctx = await setup();
  // 1.1-A1 (Q-T1): a carga é importada pelo RH; o DP só aprova o lote.
  for (const key of ['dp', 'gestor', 'diretoria', 'admin']) {
    await assert.rejects(ctx.engine.preview(ctx.as(key), source(FIXTURE)), AccessDeniedError);
  }

  const { executionId } = await ctx.engine.preview(ctx.rh, source(FIXTURE));
  await assert.rejects(submit(ctx, executionId, ctx.as('rh2')), NotFoundError); // outra pessoa do RH
});

test('F40-TC-016 log técnico só com contagens: sem matrícula, função, CPF ou nome', async () => {
  const ctx = await setup();
  const { executionId } = await ctx.engine.preview(ctx.rh, source(FIXTURE));
  await commitLoad(ctx, executionId);
  const log = ctx.logLines.join('\n');
  assert.equal(ctx.logLines.length, 3); // prévia, envio para conferência, gravação
  for (const forbidden of ['S-0001', 'Conferente', 'Pessoa Fictícia', 'Unidade Sintética', '900184', 'FIC.01']) {
    assert.ok(!log.includes(forbidden), forbidden);
  }
});

test('F40-TC-017 política do lote (P-36) só é exigida na GRAVAÇÃO; situação desconhecida e colunas a mais são erros', async () => {
  // Sem política: a prévia funciona e o envio recusa por falta de decisão, sem gravar nada.
  const bare = await setup({ commitPolicy: undefined });
  const draft = await bare.engine.preview(bare.rh, source(FIXTURE));
  assert.equal(draft.totals.toCreate, 5);
  await assert.rejects(submit(bare, draft.executionId), { code: 'policy-required' });
  assert.equal((await bare.store.list()).length, 0);

  const { engine, rh } = await setup();
  const preview = await engine.preview(
    rh,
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
  };
  assert.throws(() => createImportEngine(base), /Leitor de tabela/);

  const broken = createImportEngine({
    ...base,
    tableReader: { format: 'csv', read: () => ({ header: ['matrícula', 1], records: [], blankLines: [] }) },
  });
  await assert.rejects(broken.preview(world.identity('rh'), source('qualquer')), /formato inválido/);

  // Um leitor de outro formato (ex.: tabela vinda de outra fonte) funciona sem mudar o núcleo, se entregar a mesma tabela.
  const { engine: csvEngine, rh } = await setup();
  const viaCsv = await csvEngine.preview(rh, source(FIXTURE));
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
    await assert.rejects(engineWith(table).preview(world.identity('rh'), source('qualquer')), /formato inválido/);
  }
});

test('F40-TC-028 limites: só cabeçalho e linhas em branco → sem dados; acima de 10.000 linhas → recusado com o total', async () => {
  const { engine, rh } = await setup();
  await assert.rejects(engine.preview(rh, source(HEADER)), { code: 'no-data-rows' });
  await assert.rejects(engine.preview(rh, source(`${HEADER}\n\n\n`)), { code: 'no-data-rows' });
  const lines = Array.from({ length: 10_001 }, (_, n) => `FIC-${n};10/01/2026;Conferente;CLT;U`);
  await assert.rejects(engine.preview(rh, source(csv(...lines))), (error) => {
    assert.equal(error.code, 'too-many-rows');
    assert.match(error.message, /10\.001 linhas de dados; o limite é 10\.000/);
    return true;
  });
  const ok = await engine.preview(rh, source(csv(...lines.slice(0, 10_000))));
  assert.equal(ok.totals.lines, 10_000);
});

test('F40-TC-029 R1: chave CPF + empresa repetida no arquivo, inclusive só por maiúsculas na empresa ou pontuação no CPF', async () => {
  const { engine, rh } = await setup();
  const line = (cpf, companyCode, registration) =>
    `${cpf};${companyCode};Pessoa Fictícia;FIC.01.001;Armazenagem;1º turno;${registration};10/01/2026;Conferente;CLT;U`;
  const preview = await engine.preview(
    rh,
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
  const ctx = await setup();
  const { engine, rh } = ctx;
  const first = await engine.preview(rh, source(csv('FIC-1;10/01/2026;Conferente;CLT;U', 'FIC-2;10/01/2026;Porteiro;CLT;U')));
  await commitLoad(ctx, first.executionId);

  const again = await engine.preview(
    rh,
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
  const { world, engine, rh } = await setup();
  const preview = await engine.preview(rh, source(csv('FIC-1;10/01/2026;Conferente;CLT;U', 'FIC-1;10/01/2026;Conferente;CLT;U')));
  const report = await engine.report(rh, preview.executionId);
  assert.equal(report.fileName, 'colaboradores.csv');
  assert.equal(report.items.length, 2); // as duas linhas idênticas (R1)
  await assert.rejects(engine.report(world.identity('rh2'), preview.executionId), { code: 'not-found' });
  // 1.1-A1 (Q-T1): o DP não gera carga (só aprova o lote), como o Gestor: sem a permissão, negado.
  await assert.rejects(engine.report(world.identity('dp'), preview.executionId), (error) => error instanceof AccessDeniedError);
  await assert.rejects(engine.report(world.identity('gestor'), preview.executionId), (error) => error instanceof AccessDeniedError);
  await assert.rejects(engine.report(rh, 'nao-existe'), { code: 'not-found' });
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

test('B3-TC-010 Excel com as regras do CSV: número do Excel na data, CPF numérico, fórmula pelo valor; mesclagem e fórmula sem valor = erro', async () => {
  const { engine, rh } = await setup();
  const header = [
    'cpf',
    'código da empresa',
    'nome',
    'centro de custo',
    'departamento',
    'turno',
    'matrícula',
    'admissão',
    'função',
    'vínculo',
  ];
  const cpf = (n) => fictitiousCpf(n);
  const row = (n, overrides = {}) => {
    const base = [cpf(n), 'FIC-01', `Pessoa ${n}`, 'FIC.01.001', 'Armazenagem', '1º turno', `X-${n}`, dateCell(45383), 'Conferente', 'CLT'];
    for (const [index, value] of Object.entries(overrides)) base[index] = value;
    return base;
  };
  const numericCpf = Number(cpf(3)); // CPF fictício com zeros à esquerda digitado como número
  const bytes = buildXlsx(
    [
      header,
      row(1, { 7: 45383 }), // número do Excel sem formato de data
      row(2, { 2: formula('CONCATENATE("Pessoa ","Dois")', 'Pessoa Dois') }),
      row(3, { 0: numericCpf }),
      row(4, { 2: formula('A1&"x"') }), // fórmula sem valor salvo
      row(5, { 1: 'FIC-01' }),
      row(6, { 1: '' }),
    ],
    { merges: ['B6:B7'] },
  );
  const preview = await engine.preview(rh, source(new Uint8Array(bytes), { format: 'xlsx', fileName: 'colaboradores.xlsx' }));
  assert.equal(preview.totals.toCreate, 3);
  assert.deepEqual(
    preview.report.map((item) => [item.line, item.column, item.code]),
    [
      [5, 'nome', 'formula-no-value'],
      [6, 'empresa', 'merged-cell'],
      [7, 'empresa', 'merged-cell'],
    ],
  );
  const created = preview.previewRows.map((item) => [item.line, item.data.admissionDate, item.data.name, item.data.cpf]);
  assert.deepEqual(created, [
    [2, '2024-04-01', 'Pessoa 1', cpf(1).replace(/\D/g, '')],
    [3, '2024-04-01', 'Pessoa Dois', cpf(2).replace(/\D/g, '')],
    [4, '2024-04-01', 'Pessoa 3', cpf(3).replace(/\D/g, '')],
  ]);
});

const twoCompanies = () =>
  [
    HEADER,
    ...[1, 2, 3, 4, 5, 6, 7].map(
      (n) => `${fictitiousCpf(100 + n)};FIC-01;Pessoa Fictícia;FIC.01.001;Armazenagem;1º turno;A-${n};10/01/2026;Conferente;CLT;U`,
    ),
    ...[1, 2, 3].map(
      (n) => `${fictitiousCpf(200 + n)};FIC-02;Pessoa Fictícia;FIC.01.001;Armazenagem;1º turno;B-${n};10/01/2026;Conferente;CLT;U`,
    ),
  ].join('\n');

test('B4-TC-001 amostra (C5; P-100): 20% das linhas novas EM CADA EMPRESA, arredondado para cima, sorteada no envio', async () => {
  const ctx = await setup({ pickIndex: () => 0 }); // sorteio determinístico: sempre o primeiro que sobra
  const { executionId } = await ctx.engine.preview(ctx.rh, source(twoCompanies()));
  await submit(ctx, executionId);
  const view = await ctx.engine.reviewView(ctx.dp, executionId);
  assert.deepEqual(view.companies, [
    { company: 'FIC-01', total: 7, sample: 2 },
    { company: 'FIC-02', total: 3, sample: 1 },
  ]);
  assert.deepEqual(
    view.lines.map((item) => [item.line, item.data.companyCode]),
    [
      [2, 'FIC-01'],
      [3, 'FIC-01'],
      [9, 'FIC-02'],
    ],
  );
  assert.deepEqual(view.totals, { toCreate: 10, toFill: 0, required: 3, checked: 0, wrong: 0 }); // toFill: P-139 (1.1-S1)
  assert.equal(view.canCheck, true);
});

test('B4-TC-002 quem gerou não confere nem aprova (C7; D51): acompanha a conferência; quem não tem "Importador × aprovar" não vê', async () => {
  const ctx = await setup();
  const { executionId } = await ctx.engine.preview(ctx.rh, source(FIXTURE));
  const requestId = await submit(ctx, executionId);
  const own = await ctx.engine.reviewView(ctx.rh, executionId);
  assert.deepEqual([own.isGenerator, own.canCheck], [true, false]);
  await assert.rejects(ctx.engine.checkLine(ctx.rh, executionId, own.lines[0].line, { correct: true }), AccessDeniedError);
  await assert.rejects(ctx.approvals.decide(ctx.rh, requestId, { decision: 'approve', expectedVersion: 1 }, 'c'), AccessDeniedError);
  await assert.rejects(ctx.engine.reviewView(ctx.as('gestor'), executionId), NotFoundError);
  await assert.rejects(ctx.engine.checkLine(ctx.as('gestor'), executionId, own.lines[0].line, { correct: true }), AccessDeniedError);
});

test('B4-TC-003 aprovar antes de conferir a amostra inteira é recusado; nada é gravado e o pedido continua pendente', async () => {
  const ctx = await setup({ pickIndex: () => 0 });
  const { executionId } = await ctx.engine.preview(ctx.rh, source(twoCompanies()));
  const requestId = await submit(ctx, executionId);
  await ctx.engine.checkLine(ctx.dp, executionId, 2, { correct: true });
  await assert.rejects(decide(ctx, requestId), {
    code: 'review-incomplete',
    message: 'Falta conferir 2 linhas da amostra antes de aprovar.',
  });
  await assert.rejects(ctx.engine.checkLine(ctx.dp, executionId, 4, { correct: true }), { code: 'line-not-required' });
  assert.equal((await ctx.store.list()).length, 0);
  assert.equal((await ctx.approvals.get(ctx.dp, requestId)).request.status, 'pending');
  const view = await ctx.engine.reviewView(ctx.dp, executionId);
  assert.deepEqual(view.lines[0].check, {
    line: 2,
    correct: true,
    by: ctx.dp.userId,
    byLogin: 'dp.ficticio',
    at: fixedClock().toISOString(),
  });
});

test('B4-TC-004 linha errada na amostra obriga a conferir todas; "errada" não volta; com erro não aprova; reprovar libera reenviar', async () => {
  const ctx = await setup({ pickIndex: () => 0 });
  const { executionId } = await ctx.engine.preview(ctx.rh, source(twoCompanies()));
  const requestId = await submit(ctx, executionId);
  await ctx.engine.checkLine(ctx.dp, executionId, 3, { correct: false });
  const view = await ctx.engine.reviewView(ctx.dp, executionId);
  assert.equal(view.full, true);
  assert.deepEqual(view.totals, { toCreate: 10, toFill: 0, required: 10, checked: 1, wrong: 1 });
  await assert.rejects(ctx.engine.checkLine(ctx.dp, executionId, 3, { correct: true }), { code: 'wrong-is-final' });
  await checkAll(ctx, executionId, ctx.dp, true).catch(() => {}); // a linha 3 continua errada (as demais ficam corretas)
  await assert.rejects(decide(ctx, requestId), { code: 'review-has-wrong-lines' });
  assert.equal((await ctx.store.list()).length, 0);

  await decide(ctx, requestId, ctx.dp, 'reject', 'Linha 3 diferente do PDF.');
  assert.equal((await ctx.executions.get(executionId)).status, 'rejected');
  const again = await ctx.engine.preview(ctx.rh, source(twoCompanies()));
  assert.ok(await submit(ctx, again.executionId)); // o mesmo arquivo pode ser enviado de novo (outra carga)
});

// 1.1-A1 (Q-T1): não há mais "o contrário" (C7) — o DP não gera a carga e o RH não aprova o lote.
test('B4-TC-005 só o RH gera e só o DP confere e aprova (Q-T1); gravado como "Carga inicial" aprovada pelo DP', async () => {
  const ctx = await setup();
  await assert.rejects(ctx.engine.preview(ctx.dp, source(FIXTURE)), AccessDeniedError);
  const { executionId } = await ctx.engine.preview(ctx.rh, source(FIXTURE));
  const requestId = await submit(ctx, executionId, ctx.rh);
  await assert.rejects(ctx.engine.checkLine(ctx.rh, executionId, 2, { correct: true }), AccessDeniedError);
  await assert.rejects(ctx.engine.checkLine(ctx.as('rh2'), executionId, 2, { correct: true }), AccessDeniedError); // outra pessoa do RH
  await checkAll(ctx, executionId, ctx.dp);
  await decide(ctx, requestId, ctx.dp);
  assert.equal((await ctx.store.list()).length, 5);
  const view = await ctx.engine.reviewView(ctx.dp, executionId);
  assert.deepEqual([view.status, view.result.created, view.result.approvedBy], ['committed', 5, 'dp.ficticio']);
  const rows = await ctx.world.audit.list({ entityType: 'collaborator' });
  assert.ok(rows.every((entry) => entry.context.actorLogin === 'rh.ficticio' && entry.context.approvedBy === 'dp.ficticio'));
});

test('B10-TC-001 (P-110) admissão em data futura: aviso na prévia, sem bloquear a carga', async () => {
  const ctx = await setup();
  const preview = await ctx.engine.preview(ctx.rh, source(csv('S-1;10/01/2026;Conferente;CLT;U', 'S-2;10/01/2099;Porteiro;CLT;U')));
  assert.equal(preview.totals.toCreate, 2);
  assert.deepEqual(
    preview.report.map((item) => [item.line, item.kind, item.code, item.column]),
    [[3, 'warning', 'future-admission', 'admissão']],
  );
  assert.ok(await submit(ctx, preview.executionId)); // o aviso não impede o envio para conferência
});

// 1.1-A5 + A6 — salário na carga (Q-T3) e embaralhamento do CPF e do salário com dado real (P-112, variante A).
const TEST_KEY = 'chave-de-teste-ficticia-com-32-caracteres!';
const READY = async () => ({ ready: true, missing: [] });
const withSalary = (...rows) =>
  [`${HEADER};salário`, ...rows.map(([line, salary, company]) => `${withPayroll(line, company)};${salary}`)].join('\n');

test('A6-TC-001 coluna "salário" (opcional): 1.234,56 ou número; vazio = sem salário; inválido é erro sem o valor; grava pela fila', async () => {
  const ctx = await setup();
  const content = withSalary(
    ['S-1;01/03/2024;Conferente;CLT;U', '4.500,00'],
    ['S-2;01/03/2024;Conferente;CLT;U', ''],
    ['S-3;01/03/2024;Conferente;CLT;U', '9.070,47'],
  );
  const preview = await ctx.engine.preview(ctx.rh, source(content));
  assert.deepEqual(
    preview.previewRows.map((row) => row.data.salary),
    [4500, null, 9070.47],
  );
  assert.equal(preview.scrambled, false); // dados fictícios: nada embaralhado
  await commitLoad(ctx, preview.executionId);
  const saved = Object.fromEntries((await ctx.store.list()).map((record) => [record.registration, record.salary]));
  assert.deepEqual(saved, { 'S-1': 4500, 'S-2': null, 'S-3': 9070.47 });
  const [entry] = await ctx.world.audit.list({ entityType: 'collaborator' });
  assert.deepEqual(entry.sensitiveFields, ['salary']); // mascarado na leitura da trilha para quem não vê salário

  const bad = await ctx.engine.preview(ctx.rh, source(withSalary(['S-9;01/03/2024;Conferente;CLT;U', 'R$ 12,345'])));
  assert.deepEqual(
    bad.errors.map(({ code, column }) => ({ code, column })),
    [{ code: 'invalid-money', column: 'salário' }],
  );
  assert.ok(!JSON.stringify(bad.errors).includes('12,345'), 'a mensagem nunca repete o valor');
  // Excel: número na célula = o valor.
  const xlsx = buildXlsx([
    [...HEADER.split(';'), 'salário'],
    [...withPayroll('S-10;01/03/2024;Conferente;CLT;U').split(';'), 3200.5],
  ]);
  const fromExcel = await ctx.engine.preview(ctx.rh, source(xlsx, { fileName: 'carga.xlsx', format: 'xlsx' }));
  assert.equal(fromExcel.previewRows[0].data.salary, 3200.5);
});

test('A5-TC-007 dado real fora de produção: sem a chave, recusado (P-112); em produção não embaralha', async () => {
  const missing = await setup({ realDataGate: READY, scrambling: { required: true, scrambler: null } });
  const content = withSalary(['R-1;01/03/2024;Conferente;CLT;U', '4.500,00']);
  await assert.rejects(missing.engine.preview(missing.rh, source(content, { origin: 'dp-spreadsheet' })), (error) => {
    assert.equal(error.code, 'scramble-key-missing');
    assert.equal(error.message, SCRAMBLE_KEY_MISSING);
    assert.equal(error.details.question, 'P-112');
    return true;
  });

  const production = await setup({ realDataGate: READY, scrambling: { required: false, scrambler: null } });
  const plain = await production.engine.preview(production.rh, source(content, { origin: 'dp-spreadsheet' }));
  assert.equal(plain.scrambled, false);
  assert.equal(plain.previewRows[0].data.cpf, cpfFor('R-1'));
});

test('A5-TC-008 dado real embaralhado: CPF e salário trocados ANTES de guardar a prévia; a mesma pessoa nas duas empresas segue a mesma; o pedido e o cadastro só têm os embaralhados', async () => {
  const scrambler = createScrambler(TEST_KEY);
  const ctx = await setup({ realDataGate: READY, scrambling: { required: true, scrambler } });
  const content = withSalary(
    ['R-1;01/03/2024;Conferente;CLT;U', '4.500,00', 'FIC-01'],
    ['R-1;01/03/2024;Conferente;CLT;U', '4.500,00', 'FIC-02'], // a mesma pessoa na outra empresa (D55)
    ['R-2;01/03/2024;Conferente;CLT;U', '', 'FIC-01'],
  );
  const original = cpfFor('R-1');
  const preview = await ctx.engine.preview(ctx.rh, source(content, { origin: 'alterdata-ai-conversion' }));
  assert.equal(preview.scrambled, true);
  assert.deepEqual(preview.errors, []);
  const [first, second, third] = preview.previewRows.map((row) => row.data);
  assert.equal(first.cpf, scrambler.cpf(original));
  assert.equal(second.cpf, first.cpf, 'mesma pessoa, mesmo CPF embaralhado: a chave CPF + empresa continua valendo');
  assert.notEqual(first.cpf, original);
  assert.equal(first.salary, scrambler.salary(original));
  assert.ok(first.salary >= SCRAMBLED_SALARY_RANGE.min && first.salary <= SCRAMBLED_SALARY_RANGE.max);
  assert.notEqual(first.salary, 4500);
  assert.equal(third.salary, null, 'sem salário no arquivo, continua sem');
  assert.equal(third.cpf, scrambler.cpf(cpfFor('R-2')));

  // O que fica guardado (prévia para sempre, Q-T11): nem o CPF nem o salário reais.
  const stored = JSON.stringify(await ctx.executions.get(preview.executionId));
  assert.ok(!stored.includes(original), 'CPF real fora da prévia guardada');
  assert.ok(!stored.includes('4500'), 'salário real fora da prévia guardada');
  assert.equal((await ctx.engine.report(ctx.rh, preview.executionId)).scrambled, true);

  const requestId = await submit(ctx, preview.executionId);
  assert.equal((await ctx.engine.reviewView(ctx.dp, preview.executionId)).scrambled, true);
  const { request } = await ctx.approvals.get(ctx.dp, requestId);
  assert.ok(
    presentChanges(request).some(
      (change) => change.campo === 'Embaralhamento' && /CPF e salário embaralhados \(P-112\)/.test(change.depois),
    ),
  );
  await checkAll(ctx, preview.executionId);
  await decide(ctx, requestId);
  const saved = await ctx.store.list();
  assert.equal(saved.length, 3);
  assert.ok(!JSON.stringify(saved).includes(original));
  assert.ok(saved.every((record) => record.salary === null || record.salary === scrambler.salary(original)));

  // Reenviar o mesmo arquivo não duplica: a mesma chave dá os mesmos valores.
  const again = await ctx.engine.preview(ctx.rh, source(content, { origin: 'alterdata-ai-conversion' }));
  assert.equal(again.totals.unchanged, 3);
  assert.equal(again.totals.toCreate, 0);
});

test('A5-TC-009 revisão: com a chave configurada, TODA carga é embaralhada (arquivo real marcado como "fictício" não escapa)', async () => {
  const scrambler = createScrambler(TEST_KEY);
  const ctx = await setup({ realDataGate: READY, scrambling: { required: true, scrambler } });
  const preview = await ctx.engine.preview(ctx.rh, source(withSalary(['F-1;01/03/2024;Conferente;CLT;U', '4.500,00'])));
  assert.equal(preview.scrambled, true);
  assert.equal(preview.previewRows[0].data.cpf, scrambler.cpf(cpfFor('F-1')));
  assert.equal(preview.previewRows[0].data.salary, scrambler.salary(cpfFor('F-1')));
  // Sem a chave (desenvolvimento e testes), o fictício segue como veio.
  const plain = await setup({ realDataGate: READY, scrambling: { required: true, scrambler: null } });
  const raw = await plain.engine.preview(plain.rh, source(withSalary(['F-1;01/03/2024;Conferente;CLT;U', '4.500,00'])));
  assert.equal(raw.scrambled, false);
  assert.equal(raw.previewRows[0].data.salary, 4500);
});

test('A6-TC-005 reenviar um arquivo sem a coluna "salário" depois de uma carga com salário: "já cadastrado, igual" (não bloqueia)', async () => {
  const ctx = await setup();
  const first = await ctx.engine.preview(ctx.rh, source(withSalary(['G-1;01/03/2024;Conferente;CLT;U', '4.500,00'])));
  await commitLoad(ctx, first.executionId);
  const again = await ctx.engine.preview(ctx.rh, source(csv('G-1;01/03/2024;Conferente;CLT;U')));
  assert.deepEqual([again.totals.unchanged, again.totals.invalid], [1, 0]);
  // Com salário diferente no arquivo: dados diferentes, nada é alterado em silêncio (P-139 para o caso sem salário cadastrado).
  const changed = await ctx.engine.preview(ctx.rh, source(withSalary(['G-1;01/03/2024;Conferente;CLT;U', '5.000,00'])));
  assert.equal(changed.errors[0].code, 'exists-with-different-data');
});

test('A5-TC-010 leiaute com salário embaralhado sem a coluna de CPF guardada não monta (falha fechada)', () => {
  const layout = { name: 'x', columns: [{ key: 'salary', header: 'salário', required: false, type: 'money', scramble: 'salary' }] };
  assert.throws(
    () => createImportEngine({ layout, target: {}, executions: {}, tableReaders: [csvTableReader], authorizer: {}, gate: {}, audit: {} }),
    /exige a coluna de CPF/,
  );
});

// 1.1-A10 (DP-4/DP-5/DP-6): Departamento do Alterdata → centro de custo do Vértice pelo DE → PARA, na carga.
const MAPPED_HEADER = 'cpf;código da empresa;nome;departamento;turno;matrícula;admissão;função;vínculo;unidade';
const mappedRow = (registration, department) =>
  `${cpfFor(registration)};FIC-01;Pessoa Fictícia;${department};1º turno;${registration};10/01/2026;Conferente;CLT;U`;

test('A10-TC-020 carga sem a coluna "centro de custo": convertido pelo DE → PARA (nome normalizado); sem correspondência = aviso, gravado sem centro de custo', async () => {
  const ctx = await setup({ departmentMappings: async () => new Map([['ARMAZENAGEM', 'FIC.02.001']]) });
  const content = [
    MAPPED_HEADER,
    mappedRow('M-1', 'Armazenagem'),
    mappedRow('M-2', '  ARMAZÉNAGEM '),
    mappedRow('M-3', 'Setor Sem Par'),
  ].join('\n');
  const preview = await ctx.engine.preview(ctx.rh, source(content));
  assert.deepEqual([preview.totals.toCreate, preview.totals.invalid], [3, 0]); // só avisa, não bloqueia (Q5)
  assert.deepEqual(
    preview.previewRows.map((row) => [row.data.department, row.data.costCenter, row.data.costCenterOrigin ?? null]),
    [
      ['Armazenagem', 'FIC.02.001', 'department-mapping'],
      ['ARMAZÉNAGEM', 'FIC.02.001', 'department-mapping'], // o Departamento fica como veio (DP-6)
      ['Setor Sem Par', null, 'department-unmapped'], // nunca chuta
    ],
  );
  assert.deepEqual(
    preview.report.filter((item) => item.kind === 'warning').map((item) => [item.line, item.code, item.column]),
    [[4, 'department-without-mapping', 'departamento']],
  );
  await commitLoad(ctx, preview.executionId);
  const saved = (await ctx.store.list()).map((person) => [person.registration, person.costCenter, person.department]).sort();
  assert.deepEqual(saved, [
    ['M-1', 'FIC.02.001', 'Armazenagem'],
    ['M-2', 'FIC.02.001', 'ARMAZÉNAGEM'],
    ['M-3', null, 'Setor Sem Par'], // vira pendência "Sem centro de custo" (A9)
  ]);
  // A trilha de cada colaborador guarda o Departamento de origem (DP-6) e não guarda o marcador da conversão.
  const trail = await ctx.world.audit.list({ entityType: 'collaborator' });
  assert.deepEqual(trail.map((entry) => entry.after.department).sort(), ['ARMAZÉNAGEM', 'Armazenagem', 'Setor Sem Par']);
  assert.ok(trail.every((entry) => !('costCenterOrigin' in entry.after)));
});

test('A10-TC-021 com a coluna "centro de custo" preenchida, vale o que veio (sem conversão); vazia na linha, converte; o cadastro pela tela continua exigindo centro de custo', async () => {
  const ctx = await setup({ departmentMappings: async () => new Map([['ARMAZENAGEM', 'FIC.02.001']]) });
  const preview = await ctx.engine.preview(
    ctx.rh,
    source(
      [
        'cpf;código da empresa;nome;centro de custo;departamento;turno;matrícula;admissão;função;vínculo;unidade',
        `${cpfFor('N-1')};FIC-01;Pessoa Fictícia;FIC.01.001;Armazenagem;1º turno;N-1;10/01/2026;Conferente;CLT;U`,
        `${cpfFor('N-2')};FIC-01;Pessoa Fictícia;;Armazenagem;1º turno;N-2;10/01/2026;Conferente;CLT;U`,
      ].join('\n'),
    ),
  );
  assert.deepEqual(
    preview.previewRows.map((row) => [row.data.costCenter, row.data.costCenterOrigin ?? null]),
    [
      ['FIC.01.001', null],
      ['FIC.02.001', 'department-mapping'],
    ],
  );
  const input = { cpf: cpfFor('N-9'), companyCode: 'FIC-01', name: 'Pessoa', registration: 'N-9', admissionDate: '2026-01-10' };
  assert.throws(() => ctx.collaborators.validate({ ...input, jobFunction: 'Conferente', department: 'Armazenagem', shift: '1º turno' }), {
    code: 'required',
    message: 'Informe o centro de custo.',
  }); // R-a: só a carga inicial grava sem centro de custo
});

test('A10-TC-022 amostra fictícia "carga-pelo-departamento.xlsx" com o DE → PARA de exemplo: 8 convertidas, 2 sem correspondência (aviso)', async () => {
  const mappings = new Map(FICTITIOUS_DEPARTMENTS.map((department, index) => [foldedName(department), fictitiousMapping(index)]));
  const ctx = await setup({ departmentMappings: async () => mappings });
  const sample = deParaSamples().find((item) => item.name === 'carga-pelo-departamento.xlsx');
  const preview = await ctx.engine.preview(ctx.rh, source(new Uint8Array(sample.bytes), { fileName: sample.name, format: 'xlsx' }));
  assert.deepEqual([preview.totals.toCreate, preview.totals.invalid], [10, 0]);
  assert.equal(preview.previewRows.filter((row) => row.data.costCenterOrigin === 'department-mapping').length, 8);
  assert.equal(preview.report.filter((item) => item.code === 'department-without-mapping').length, 2);
});

test('A10-TC-023 (revisão) reenviar a planilha do Alterdata continua "já cadastrado, igual" depois de a pendência ser resolvida; salário preenchido em quem entrou sem centro de custo', async () => {
  const ctx = await setup({ departmentMappings: async () => new Map() });
  const content = [MAPPED_HEADER, mappedRow('P-1', 'Setor Sem Par')].join('\n');
  await commitLoad(ctx, (await ctx.engine.preview(ctx.rh, source(content))).executionId);
  const [person] = await ctx.store.list();
  assert.equal(person.costCenter, null);
  // O RH completa o centro de custo (Pendências): a mesma planilha não vira "dados diferentes" (DP-7).
  await ctx.store.update(
    { ...person, costCenter: 'FIC.01.001', version: person.version + 1 },
    ctx.collaborators.keyOf(person),
    person.version,
  );
  const again = await ctx.engine.preview(ctx.rh, source(content));
  assert.deepEqual([again.totals.unchanged, again.totals.invalid], [1, 0]);

  // Outro colaborador sem correspondência e sem salário: a mesma linha com salário preenche o salário (P-139) e a aprovação grava.
  const plain = [MAPPED_HEADER, mappedRow('P-2', 'Setor Sem Par')].join('\n');
  await commitLoad(ctx, (await ctx.engine.preview(ctx.rh, source(plain))).executionId);
  const withPay = [`${MAPPED_HEADER};salário`, `${mappedRow('P-2', 'Setor Sem Par')};4.500,00`].join('\n');
  const fill = await ctx.engine.preview(ctx.rh, source(withPay));
  assert.equal(fill.totals.toFill, 1);
  await commitLoad(ctx, fill.executionId);
  const filled = (await ctx.store.list()).find((item) => item.registration === 'P-2');
  assert.deepEqual([filled.costCenter, filled.salary], [null, 4500]);
});

test('C2-TC-010 (C2-b) carga: nível pelo sufixo da função (M-02); a coluna "nível" vale no lugar; reenviar continua "já cadastrado, igual"', async () => {
  const ctx = await setup();
  const header = 'cpf;código da empresa;nome;centro de custo;departamento;turno;matrícula;admissão;função;vínculo;unidade;nível';
  const line = (registration, jobFunction, level) =>
    `${cpfFor(registration)};FIC-01;Pessoa Fictícia;FIC.01.001;Armazenagem;1º turno;${registration};10/01/2026;${jobFunction};CLT;U;${level}`;
  const content = [
    header,
    line('L-1', 'AUXILIAR ADMINISTRATIVO JUNIOR', ''),
    line('L-2', 'CONFERENTE', ''),
    line('L-3', 'ANALISTA SR', 'Pleno'),
  ].join('\n');
  const preview = await ctx.engine.preview(ctx.rh, source(content));
  assert.deepEqual(
    preview.previewRows.map((row) => [row.data.registration, row.data.level, row.data.levelOrigin ?? null]),
    [
      ['L-1', 'Júnior', 'function-suffix'],
      ['L-2', null, 'function-suffix'],
      ['L-3', 'Pleno', null], // a coluna vale no lugar do sufixo
    ],
  );
  await commitLoad(ctx, preview.executionId);
  const saved = Object.fromEntries((await ctx.store.list()).map((person) => [person.registration, person.level]));
  assert.deepEqual(saved, { 'L-1': 'Júnior', 'L-2': null, 'L-3': 'Pleno' });
  // Quem foi gravado sem nível (antes do campo) e volta na mesma planilha: igual (o nível do sufixo não entra na comparação).
  const before = (await ctx.store.list()).find((person) => person.registration === 'L-1');
  await ctx.store.update({ ...before, level: null, version: before.version + 1 }, ctx.collaborators.keyOf(before), before.version);
  const again = await ctx.engine.preview(ctx.rh, source([header, line('L-1', 'AUXILIAR ADMINISTRATIVO JUNIOR', '')].join('\n')));
  assert.deepEqual([again.totals.unchanged, again.totals.invalid], [1, 0]);
  const invalid = await ctx.engine.preview(ctx.rh, source([header, line('L-9', 'CONFERENTE', 'Master')].join('\n')));
  assert.equal(invalid.errors[0].code, 'invalid-level');
});

test('C2-TC-011 (revisão) coluna "nível" com a grafia da folha: JUNIOR, JR, SENIOR, SR viram Júnior e Sênior', async () => {
  const ctx = await setup();
  const header = 'cpf;código da empresa;nome;centro de custo;departamento;turno;matrícula;admissão;função;vínculo;unidade;nível';
  const line = (registration, level) =>
    `${cpfFor(registration)};FIC-01;Pessoa Fictícia;FIC.01.001;Armazenagem;1º turno;${registration};10/01/2026;CONFERENTE;CLT;U;${level}`;
  const preview = await ctx.engine.preview(
    ctx.rh,
    source([header, line('G-1', 'JUNIOR'), line('G-2', 'Jr'), line('G-3', 'SR'), line('G-4', 'Sênior')].join('\n')),
  );
  assert.deepEqual(
    preview.previewRows.map((row) => row.data.level),
    ['Júnior', 'Júnior', 'Sênior', 'Sênior'],
  );
});

// ---------------------------------------------------------------- 1.1-carga-cc (Bruno, 11/11)
// A carga da folha preenche o centro de custo VAZIO pelo DE → PARA aprovado, num único pedido (como a P-139 com o salário).
// Nunca substitui um centro de custo já preenchido. Dados FICTÍCIOS.

test('CC-TC-001 cadastrado sem centro de custo + correspondência aprovada: a mesma planilha vira "preencher", um pedido, e grava o código da cópia', async () => {
  let mappings = new Map();
  const ctx = await setup({ departmentMappings: async () => mappings });
  const content = [MAPPED_HEADER, mappedRow('K-1', 'Setor Fictício'), mappedRow('K-2', 'Outro Setor')].join('\n');
  await commitLoad(ctx, (await ctx.engine.preview(ctx.rh, source(content))).executionId);
  assert.deepEqual(
    (await ctx.store.list()).map((person) => person.costCenter),
    [null, null],
  );

  mappings = new Map([['SETOR FICTICIO', 'FIC.02.001']]); // o DE → PARA aprovado depois da primeira carga
  const fill = await ctx.engine.preview(ctx.rh, source(content));
  assert.deepEqual([fill.totals.toFill, fill.totals.unchanged, fill.totals.invalid], [1, 1, 0]);
  assert.deepEqual(
    fill.report.filter((item) => item.code === 'cost-center-fill').map((item) => [item.line, item.column, item.message]),
    [[2, 'departamento', 'Centro de custo vazio será preenchido pelo DE → PARA.']],
  );
  assert.equal(fill.report.filter((item) => item.code === 'salary-fill').length, 0); // não fala de salário
  const requestId = await submit(ctx, fill.executionId);
  const { request } = await ctx.approvals.get(ctx.rh, requestId);
  assert.match(request.label, /0 colaboradores novos, 1 com centro de custo a preencher\)$/);
  assert.equal((await ctx.store.list()).find((person) => person.registration === 'K-1').costCenter, null); // nada antes de aprovar
  await checkAll(ctx, fill.executionId);
  await decide(ctx, requestId);
  const saved = Object.fromEntries((await ctx.store.list()).map((person) => [person.registration, person.costCenter]));
  assert.deepEqual(saved, { 'K-1': 'FIC.02.001', 'K-2': null });
  const [entry] = (await ctx.world.audit.list({ entityType: 'collaborator' })).filter(
    (item) => item.operation === 'update' && item.after?.costCenter === 'FIC.02.001',
  );
  assert.deepEqual([entry.before.costCenter, entry.after.costCenter], [null, 'FIC.02.001']);
  assert.ok(entry.context.approvalRef); // dentro do pedido da carga, aprovado
  // reenviar depois de preenchido: "já cadastrado, igual"
  const again = await ctx.engine.preview(ctx.rh, source(content));
  assert.deepEqual([again.totals.toFill ?? 0, again.totals.unchanged], [0, 2]);
});

test('CC-TC-002 nunca substitui: centro de custo já preenchido (outro código) continua; a linha fica "já cadastrado, igual"', async () => {
  let mappings = new Map();
  const ctx = await setup({ departmentMappings: async () => mappings });
  const content = [MAPPED_HEADER, mappedRow('K-3', 'Setor Fictício')].join('\n');
  await commitLoad(ctx, (await ctx.engine.preview(ctx.rh, source(content))).executionId);
  const [person] = await ctx.store.list();
  await ctx.store.update(
    { ...person, costCenter: 'FIC.01.001', version: person.version + 1 },
    ctx.collaborators.keyOf(person),
    person.version,
  );
  mappings = new Map([['SETOR FICTICIO', 'FIC.02.001']]);
  const again = await ctx.engine.preview(ctx.rh, source(content));
  assert.deepEqual([again.totals.toFill ?? 0, again.totals.unchanged, again.totals.invalid], [0, 1, 0]);
  assert.equal((await ctx.store.list())[0].costCenter, 'FIC.01.001');
});

test('CC-TC-003 salário e centro de custo vazios na mesma linha: os dois são preenchidos no mesmo pedido; o rótulo conta os dois', async () => {
  let mappings = new Map();
  const ctx = await setup({ departmentMappings: async () => mappings });
  await commitLoad(
    ctx,
    (await ctx.engine.preview(ctx.rh, source([MAPPED_HEADER, mappedRow('K-4', 'Setor Fictício')].join('\n')))).executionId,
  );
  mappings = new Map([['SETOR FICTICIO', 'FIC.02.001']]);
  const withPay = [`${MAPPED_HEADER};salário`, `${mappedRow('K-4', 'Setor Fictício')};3.200,00`].join('\n');
  const fill = await ctx.engine.preview(ctx.rh, source(withPay));
  assert.equal(fill.totals.toFill, 1);
  assert.deepEqual(
    fill.report.filter((item) => item.code.endsWith('-fill')).map((item) => item.code),
    ['salary-fill', 'cost-center-fill'],
  );
  const requestId = await submit(ctx, fill.executionId);
  const { request } = await ctx.approvals.get(ctx.rh, requestId);
  assert.match(request.label, /1 com salário a preencher, 1 com centro de custo a preencher\)$/);
  await checkAll(ctx, fill.executionId);
  await decide(ctx, requestId);
  const [saved] = await ctx.store.list();
  assert.deepEqual([saved.costCenter, saved.salary], ['FIC.02.001', 3200]);
});

test('CC-TC-004 o caso de uso recusa: sem pedido aprovado; centro de custo já preenchido; código fora da cópia ou inativo; desligado', async () => {
  const ctx = await setup();
  await commitLoad(ctx, (await ctx.engine.preview(ctx.rh, source([MAPPED_HEADER, mappedRow('K-5', 'Setor')].join('\n')))).executionId);
  const [person] = await ctx.store.list();
  const load = { origin: { kind: 'initial-load' }, approval: { requestId: 'pedido', approvedBy: 'u-dp' } };
  await assert.rejects(ctx.collaborators.fillFromLoad(ctx.rh, person.id, { costCenter: 'FIC.02.001' }, 'c', {}), TypeError);
  for (const code of ['FIC.09.999', 'NAO.EXISTE']) {
    await assert.rejects(ctx.collaborators.fillFromLoad(ctx.rh, person.id, { costCenter: code }, 'c', load), {
      code: 'cost-center-not-in-copy',
    });
  }
  await ctx.store.update(
    { ...person, costCenter: 'FIC.01.001', version: person.version + 1 },
    ctx.collaborators.keyOf(person),
    person.version,
  );
  await assert.rejects(ctx.collaborators.fillFromLoad(ctx.rh, person.id, { costCenter: 'FIC.02.001' }, 'c', load), {
    code: 'cost-center-filled',
  });
  const filled = (await ctx.store.list())[0];
  await ctx.store.update(
    { ...filled, costCenter: null, status: 'terminated', version: filled.version + 1 },
    ctx.collaborators.keyOf(filled),
    filled.version,
  );
  await assert.rejects(ctx.collaborators.fillFromLoad(ctx.rh, person.id, { costCenter: 'FIC.02.001' }, 'c', load), {
    code: 'terminated-collaborator',
  });
  assert.equal((await ctx.store.list())[0].costCenter, null);
});

// ---------------------------------------------------------------- 1.1-mascara-salario (AA-17, Bruno, 10/11)
// Na homologação, só o SALÁRIO é mascarado na leitura da carga; CPF e nome continuam os do arquivo. Dados FICTÍCIOS.
const SALARY_ONLY = (scrambler) => ({ required: false, salaryOnly: true, scrambler });

test('MS-TC-001 só o salário é trocado na leitura: CPF e nome do arquivo; o salário real nunca na prévia guardada, no pedido, no log nem no cadastro', async () => {
  const scrambler = createScrambler(TEST_KEY);
  const ctx = await setup({ realDataGate: READY, scrambling: SALARY_ONLY(scrambler) });
  const content = withSalary(['M-1;01/03/2024;Conferente;CLT;U', '7.654,32'], ['M-2;01/03/2024;Conferente;CLT;U', '']);
  const preview = await ctx.engine.preview(ctx.rh, source(content, { origin: 'dp-spreadsheet' }));
  assert.deepEqual([preview.scrambled, preview.salaryMasked], [false, true]);
  const [first, second] = preview.previewRows.map((row) => row.data);
  assert.equal(first.cpf, cpfFor('M-1'), 'CPF do arquivo (AA-2)');
  assert.equal(first.name, 'Pessoa Fictícia', 'nome do arquivo');
  assert.equal(first.salary, scrambler.salary(cpfFor('M-1')));
  assert.notEqual(first.salary, 7654.32);
  assert.equal(second.salary, null, 'sem salário no arquivo, continua sem');

  assert.ok(!JSON.stringify(await ctx.executions.get(preview.executionId)).includes('7654'), 'fora da prévia guardada');
  assert.equal((await ctx.engine.report(ctx.rh, preview.executionId)).salaryMasked, true);
  const requestId = await submit(ctx, preview.executionId);
  assert.equal((await ctx.engine.reviewView(ctx.dp, preview.executionId)).salaryMasked, true);
  const { request } = await ctx.approvals.get(ctx.dp, requestId);
  const changes = presentChanges(request);
  assert.ok(changes.some((change) => change.campo === 'Salário mascarado' && change.depois === SALARY_MASKED_NOTICE));
  assert.ok(!changes.some((change) => change.campo === 'Embaralhamento'), 'não diz que o CPF foi embaralhado');
  await checkAll(ctx, preview.executionId);
  await decide(ctx, requestId);
  const saved = Object.fromEntries((await ctx.store.list()).map((person) => [person.registration, person]));
  assert.equal(saved['M-1'].cpf, cpfFor('M-1').replace(/\D/g, ''));
  assert.equal(saved['M-1'].salary, scrambler.salary(cpfFor('M-1')));
  const everything = JSON.stringify([await ctx.store.list(), await ctx.world.audit.list(), ctx.logLines, request]);
  assert.ok(!everything.includes('7654'), 'nem no cadastro, na trilha, no log ou no pedido');

  // Reenviar o mesmo arquivo: o mesmo valor mascarado (a mesma pessoa) — "já cadastrado, igual".
  const again = await ctx.engine.preview(ctx.rh, source(content, { origin: 'dp-spreadsheet' }));
  assert.deepEqual([again.totals.unchanged, again.totals.toCreate, again.totals.invalid], [2, 0, 0]);
});

test('MS-TC-002 carga de 16/11 (P-139 + 1.1-carga-cc): já cadastrado sem salário e sem centro de custo — a folha preenche os dois num pedido, com o salário mascarado na trilha', async () => {
  const scrambler = createScrambler(TEST_KEY);
  let mappings = new Map();
  const ctx = await setup({ realDataGate: READY, scrambling: SALARY_ONLY(scrambler), departmentMappings: async () => mappings });
  await commitLoad(
    ctx,
    (await ctx.engine.preview(ctx.rh, source([MAPPED_HEADER, mappedRow('M-3', 'Setor Fictício')].join('\n')))).executionId,
  );
  mappings = new Map([['SETOR FICTICIO', 'FIC.02.001']]);
  const withPay = [`${MAPPED_HEADER};salário`, `${mappedRow('M-3', 'Setor Fictício')};5.432,10`].join('\n');
  const fill = await ctx.engine.preview(ctx.rh, source(withPay, { origin: 'dp-spreadsheet' }));
  assert.deepEqual([fill.totals.toFill, fill.salaryMasked], [1, true]);
  const requestId = await submit(ctx, fill.executionId);
  await checkAll(ctx, fill.executionId);
  await decide(ctx, requestId);
  const [saved] = await ctx.store.list();
  assert.deepEqual([saved.costCenter, saved.salary], ['FIC.02.001', scrambler.salary(cpfFor('M-3'))]);
  const [entry] = (await ctx.world.audit.list({ entityType: 'collaborator' })).filter(
    (item) => item.after?.salary !== undefined && item.after?.salary !== null,
  );
  assert.deepEqual([entry.before.salary ?? null, entry.after.salary], [null, scrambler.salary(cpfFor('M-3'))]);
  assert.ok(!JSON.stringify(await ctx.world.audit.list()).includes('5432'));
});

test('MS-TC-003 sem a máscara (homologação com "nao"), o salário do arquivo entra como está; a máscara sem a chave não monta (falha fechada)', async () => {
  const ctx = await setup({
    realDataGate: READY,
    scrambling: { required: false, salaryOnly: false, scrambler: createScrambler(TEST_KEY) },
  });
  const preview = await ctx.engine.preview(
    ctx.rh,
    source(withSalary(['M-4;01/03/2024;Conferente;CLT;U', '7.654,32']), { origin: 'dp-spreadsheet' }),
  );
  assert.deepEqual([preview.salaryMasked, preview.previewRows[0].data.salary], [false, 7654.32]);
  await assert.rejects(setup({ realDataGate: READY, scrambling: { required: false, salaryOnly: true, scrambler: null } }), /sem a chave/);
});

// 1.2.2 (revisão de 07/11, item 1.2; P-62: zeros à esquerda contam). Planilhas e códigos FICTÍCIOS.
const GROUP = async () =>
  ['00001', '00002', '00003', '00004', '00005', '00006'].map((code) => ({ code, name: `Empresa fictícia ${code}` }));
const excelRow = (company, registration, cpf = cpfFor(String(registration))) => [
  cpf,
  company,
  'Pessoa Fictícia',
  'FIC.01.001',
  'Armazenagem',
  '1º turno',
  registration,
  '01/03/2024',
  'Conferente',
  'CLT',
  'U',
];
const numberCell = (value, format) => ({ t: 'n', v: value, ...(format ? { z: format } : {}) });

test('ZEROS-TC-001 Excel: empresa e matrícula digitadas como número no formato Geral são recusadas ("formate a coluna como texto"); com formato próprio (00000), vale o que a célula mostra', async () => {
  const ctx = await setup({ companies: GROUP });
  const general = buildXlsx([HEADER.split(';'), excelRow(numberCell(1), numberCell(123))]);
  const refused = await ctx.engine.preview(ctx.rh, source(general, { fileName: 'carga.xlsx', format: 'xlsx' }));
  assert.deepEqual(
    refused.errors.map(({ code, column, message }) => ({ code, column, message })),
    [
      {
        code: 'numeric-code',
        column: 'empresa',
        message:
          'Célula com número no Excel: os zeros à esquerda se perdem. Formate a coluna como texto e digite o código como no sistema de origem (ex.: 00001).',
      },
      {
        code: 'numeric-code',
        column: 'matrícula',
        message:
          'Célula com número no Excel: os zeros à esquerda se perdem. Formate a coluna como texto e digite o código como no sistema de origem (ex.: 00001).',
      },
    ],
  );

  const formatted = buildXlsx([
    HEADER.split(';'),
    excelRow(numberCell(1, '00000'), numberCell(123, '000000')),
    excelRow('00002', '000124'), // texto: como está
  ]);
  const accepted = await ctx.engine.preview(ctx.rh, source(formatted, { fileName: 'carga.xlsx', format: 'xlsx' }));
  assert.deepEqual(accepted.errors, []);
  assert.deepEqual(
    accepted.previewRows.map(({ data }) => [data.companyCode, data.registration]),
    [
      ['00001', '000123'],
      ['00002', '000124'],
    ],
  );
});

test('ZEROS-TC-002 empresa fora de "Empresas do grupo": erro na linha da carga; o código vai gravado como está no cadastro das empresas', async () => {
  const ctx = await setup({ companies: GROUP });
  const content = [
    HEADER,
    withPayroll('Z-1;01/03/2024;Conferente;CLT;U', '00007'),
    withPayroll('Z-2;01/03/2024;Conferente;CLT;U', '1'),
    withPayroll('Z-3;01/03/2024;Conferente;CLT;U', '00001'),
  ].join('\n');
  const preview = await ctx.engine.preview(ctx.rh, source(content));
  assert.deepEqual(
    preview.errors.map(({ line, code, column }) => ({ line, code, column })),
    [
      { line: 2, code: 'company-not-registered', column: 'empresa' },
      { line: 3, code: 'company-not-registered', column: 'empresa' }, // "1" não é "00001"
    ],
  );
  assert.ok(!JSON.stringify(preview.errors).includes('00007'), 'a mensagem nunca repete o valor');
  assert.deepEqual(
    preview.previewRows.map(({ data }) => data.companyCode),
    ['00001'],
  );
});

test('ZEROS-TC-003 cadastro manual: empresa fora de "Empresas do grupo" é recusada; a de lá é aceita; sem nenhuma empresa cadastrada (ambiente novo), não se confere', async () => {
  let registry = await GROUP();
  const ctx = await setup({ companies: async () => registry });
  const input = (companyCode) => ({
    cpf: fictitiousCpf(901),
    companyCode,
    registration: 'Z-10',
    name: 'Pessoa Fictícia',
    admissionDate: '2024-03-01',
    jobFunction: 'Conferente',
    costCenter: 'FIC.01.001',
    department: 'Armazenagem',
    shift: '1º turno',
    employmentType: 'CLT',
  });
  await assert.rejects(ctx.collaborators.register(ctx.rh, input('7'), 'corr-z'), (error) => {
    assert.equal(error.code, 'company-not-registered');
    assert.equal(error.details.field, 'empresa');
    return true;
  });
  assert.equal(
    ctx.collaborators.validate(input('00003'), new Map(), { companies: await ctx.collaborators.companyCatalog() }).data.companyCode,
    '00003',
  );
  // Ambiente sem nenhuma empresa cadastrada: a conferência não se aplica.
  registry = [];
  assert.equal(
    ctx.collaborators.validate(input('qualquer'), new Map(), { companies: await ctx.collaborators.companyCatalog() }).data.companyCode,
    'qualquer',
  );
});

// 1.2.2 (revisão de 07/11, item 2.5; P-62 e P-32): matrícula única dentro da empresa. CPFs e matrículas FICTÍCIOS.
const lineOf = (cpf, company, registration) =>
  `${cpf};${company};Pessoa Fictícia;FIC.01.001;Armazenagem;1º turno;${registration};01/03/2024;Conferente;CLT;U`;

test('MATR-TC-001 no arquivo: a mesma empresa + matrícula com CPFs diferentes (inclusive só por maiúsculas ou espaços nas pontas) marca TODAS as linhas; noutra empresa pode repetir (P-32)', async () => {
  const ctx = await setup();
  const content = [
    HEADER,
    lineOf(fictitiousCpf(801), 'FIC-01', 'M-1'),
    lineOf(fictitiousCpf(802), 'fic-01', ' m-1 '), // mesma empresa e matrícula, outra grafia, outro CPF
    lineOf(fictitiousCpf(803), 'FIC-02', 'M-1'), // outra empresa: pode
    lineOf(fictitiousCpf(804), 'FIC-01', 'M-2'),
    lineOf(fictitiousCpf(804), 'FIC-01', 'M-2'), // linha idêntica: "linha repetida", não é conflito de matrícula
    lineOf(fictitiousCpf(805), 'FIC-01', 'M-3'),
    lineOf(fictitiousCpf(805), 'FIC-01', 'M-4'), // mesma chave CPF + empresa (já era erro)
    lineOf(fictitiousCpf(806), 'FIC-01', 'm-3'), // matrícula de outra linha com outro CPF
  ].join('\n');
  const preview = await ctx.engine.preview(ctx.rh, source(content));
  const byLine = (line) => preview.errors.filter((error) => error.line === line).map(({ code, column }) => `${code}@${column}`);
  assert.deepEqual(byLine(2), ['duplicate-registration-in-file@matrícula']);
  assert.deepEqual(byLine(3), ['duplicate-registration-in-file@matrícula']);
  assert.match(preview.errors.find((error) => error.line === 2).message, /linhas 2, 3\)/);
  assert.deepEqual(byLine(4), [], 'outra empresa');
  assert.deepEqual(byLine(5), ['repeated-line@null']);
  // a linha 7 tem a chave da 8 e a matrícula da 9: os dois erros, somados
  assert.deepEqual(byLine(7), ['duplicate-in-file@null', 'duplicate-registration-in-file@matrícula']);
  assert.deepEqual(byLine(8), ['duplicate-in-file@null']);
  assert.deepEqual(byLine(9), ['duplicate-registration-in-file@matrícula']);
  assert.ok(!JSON.stringify(preview.errors).includes('M-1'), 'a mensagem não repete a matrícula');
  assert.deepEqual(
    preview.previewRows.map(({ line }) => line),
    [4],
  );
});

test('MATR-TC-002 contra a base: matrícula já usada por OUTRO CPF na mesma empresa é erro na linha (também na reconferência do envio); o mesmo CPF segue normal', async () => {
  const ctx = await setup();
  const first = await ctx.engine.preview(ctx.rh, source([HEADER, lineOf(fictitiousCpf(811), 'FIC-01', 'M-50')].join('\n')));
  await commitLoad(ctx, first.executionId);
  const content = [
    HEADER,
    lineOf(fictitiousCpf(812), 'fic-01', ' m-50'), // outra pessoa com a matrícula dela
    lineOf(fictitiousCpf(813), 'FIC-02', 'M-50'), // outra empresa: pode
  ].join('\n');
  const preview = await ctx.engine.preview(ctx.rh, source(content));
  assert.deepEqual(
    preview.errors.map(({ line, code, column, message }) => ({ line, code, column, message })),
    [
      {
        line: 2,
        code: 'registration-in-use',
        column: 'matrícula',
        message: 'Matrícula já usada por outro CPF nesta empresa (P-62): confira antes de carregar.',
      },
    ],
  );
  assert.equal(preview.totals.toCreate, 1);
  const same = await ctx.engine.preview(ctx.rh, source([HEADER, lineOf(fictitiousCpf(811), 'FIC-01', 'M-50')].join('\n')));
  assert.deepEqual([same.errors, same.totals.unchanged], [[], 1], 'a mesma pessoa: já cadastrada, igual');

  // Entre a prévia e o envio, outra carga grava a matrícula com outro CPF: o envio reconfere e recusa.
  const late = await ctx.engine.preview(ctx.rh, source([HEADER, lineOf(fictitiousCpf(821), 'FIC-03', 'M-60')].join('\n')));
  const other = await ctx.engine.preview(ctx.rh, source([HEADER, lineOf(fictitiousCpf(822), 'FIC-03', 'M-60')].join('\n')));
  await commitLoad(ctx, other.executionId);
  await assert.rejects(ctx.engine.submitForReview(ctx.rh, late.executionId, 'corr-envio'), { code: 'batch-has-errors' });
});

test('MATR-TC-003 a mesma conferência sobre a base já carregada (registrationConflicts): só os grupos com mais de um CPF; sem diferenciar maiúsculas nem espaços nas pontas', () => {
  const people = [
    { cpf: '1', companyCode: '00001', registration: '000123' },
    { cpf: '2', companyCode: '00001', registration: ' 000123 ' },
    { cpf: '3', companyCode: '00002', registration: '000123' },
    { cpf: '4', companyCode: '00001', registration: 'a-9' },
    { cpf: '4', companyCode: '00001', registration: 'A-9' },
    { cpf: '5', companyCode: '00001', registration: '000124' },
  ];
  assert.deepEqual(
    registrationConflicts(people).map(({ key, members }) => [key, members.map((person) => person.cpf)]),
    [['00001|000123', ['1', '2']]],
  );
});
