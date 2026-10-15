// F40 — Motor genérico de importação (headless). F40 [DEF]: "prévia, validação linha a linha (CPF, datas, duplicidade), relatório de erros
// e gravação só depois da conferência do DP; pode ser reexecutado sem duplicar". Seção 11: conferência por contagem e amostra obrigatória.
// Fluxo: fonte estruturada → leitor (adaptador) → tabela → normalização → prévia/validação → relatório → conferência → gravação.
import { createHash, randomUUID } from 'node:crypto';
import { acceptImportSource } from './input-contract.js';
import { applyChange } from '../shared/apply-change.js';
import { DomainError, NotFoundError, PendingDecisionError, ValidationError, requirePolicy } from '../shared/errors.js';
import { comparableText, isValidCpf, parseDate } from '../shared/values.js';

const MODULE = 'imports';
export const COMMIT_POLICIES = Object.freeze(['all-or-nothing', 'valid-rows-only']);

/** Mensagens do relatório: nunca contêm o valor da célula (P4). */
const ROW_MESSAGES = Object.freeze({
  'column-count': 'Quantidade de colunas diferente do cabeçalho.',
  required: 'Campo obrigatório vazio.',
  'invalid-date': 'Data inválida (use dd/mm/aaaa).',
  'invalid-cpf': 'CPF inválido.',
  'repeated-line': 'Linha repetida: idêntica a outra linha do arquivo.',
  'duplicate-in-file': 'Chave repetida em outra linha do arquivo.',
  'exists-with-different-data': 'Já existe cadastro com a mesma chave e dados diferentes; nada é alterado pela importação.',
  'key-other-spelling': 'Chave já cadastrada com outra grafia (maiúsculas/minúsculas).',
});

/** Aviso (não é erro) do relatório: registro já cadastrado igual (P-65, decisão provisória do Bruno). */
export const ALREADY_REGISTERED_WARNING = 'Já cadastrado, igual: não será importado de novo.';
/** Aviso do relatório: coluna do arquivo que não faz parte do leiaute. */
export const IGNORED_COLUMN_WARNING = 'Coluna fora do cadastro: foi ignorada.';

/** [DECISÃO TÉCNICA DE SEGURANÇA] máximo de linhas de dados por arquivo (o mesmo limite do CSV do F38, P-52). */
export const MAX_IMPORT_ROWS = 10_000;

const rowError = (line, column, code, message = ROW_MESSAGES[code]) => ({ line, column, code, message });

const CONNECTORS = new Set(['DE', 'DA', 'DO', 'DOS', 'DAS']);
/**
 * Nome de coluna comparável (QA do b2, 15/10/2026): sem diferenciar maiúsculas e acentos; "_", espaço, ponto e hífen
 * equivalem; "de/da/do" podem faltar. Assim "codigo_empresa" = "Código da empresa" e "centro_custo" = "centro de custo".
 */
export const headerKey = (text) =>
  comparableText(text)
    .split(/[\s_.-]+/)
    .filter((word) => word !== '' && !CONNECTORS.has(word))
    .join(' ');

/** Nome a escrever no cabeçalho, com a descrição quando for diferente: "empresa (código da empresa)". */
export const describeColumn = (column) =>
  column.label && column.label !== column.header ? `${column.header} (${column.label})` : column.header;

/** Nomes aceitos de cada coluna do leiaute (para o LEIA-ME dos exemplos e a ajuda da tela). */
export const acceptedHeaders = (layout) =>
  layout.columns.map((column) => ({
    column: describeColumn(column),
    required: column.required,
    names: [column.header, ...(column.aliases ?? [])],
  }));
const noopLogger = { info() {}, warn() {} };

/**
 * @param {{
 *   layout: { name: string, columns: { key: string, header: string, aliases?: string[], required: boolean, type: 'text'|'date'|'cpf', validateOnly?: boolean }[] },
 *   target: { module: string, validate(input: object): { data: object, key: string }, findExisting(identity: object, key: string): Promise<object|null>,
 *             isSame(existing: object, data: object): boolean, create(identity: object, data: object, correlationId: string, options: { batchId: string }): Promise<object> },
 *   commitPolicy: 'all-or-nothing'|'valid-rows-only', executions: object, authorizer: object, gate: object, audit: object,
 *   transaction?: Function, clock?: () => Date, newId?: () => string, logger?: object, previewSize?: number,
 *   tableReader: { format: string, read(content: string): { header: string[], records: { line: number, values: string[] }[], blankLines: number[] } } }} deps
 */
export function createImportEngine({
  layout,
  target,
  commitPolicy,
  executions,
  authorizer,
  gate,
  audit,
  transaction,
  clock = () => new Date(),
  newId = randomUUID,
  logger = noopLogger,
  previewSize = 20,
  tableReader,
}) {
  // Fronteira: o núcleo recebe TABELA (cabeçalho + registros com a linha física); a sintaxe do arquivo fica no adaptador.
  if (typeof tableReader?.read !== 'function') {
    throw new TypeError('Leitor de tabela não informado.');
  }

  // A política do lote (P-36, item 9 da pauta) só é exigida na GRAVAÇÃO: a prévia funciona sem ela (F40 fase A).
  if (commitPolicy !== undefined && !COMMIT_POLICIES.includes(commitPolicy)) {
    throw new TypeError(`Política de gravação desconhecida: ${commitPolicy}`);
  }

  // A chave do arquivo é comparada com a mesma regra do banco (ex.: sem diferenciar maiúsculas); sem regra, exata.
  const comparableKey = typeof target.comparableKey === 'function' ? target.comparableKey : (key) => key;
  // Coluna do arquivo que forma a chave (ex.: "cpf"), quando o destino a informa: vai na coluna do relatório.
  const keyColumn = layout.columns.find((column) => column.key === target.keyField) ?? null;
  const keyLabel = target.keyLabel ?? 'Chave';

  /**
   * "Chave repetida em outra linha do arquivo com outra grafia (linhas 2, 3)." A grafia é a da chave JÁ normalizada pelo
   * destino (espaços e pontuação do CPF não contam); "outra grafia" = só maiúsculas diferentes (QA de 13/10/2026; b2).
   */
  const duplicateKeyMessage = (group) => {
    const spellings = new Set(group.map((row) => row.key));
    const lines = group.map((row) => row.line).join(', ');
    return `${keyLabel} repetida em outra linha do arquivo${spellings.size > 1 ? ' com outra grafia' : ''} (linhas ${lines}).`;
  };

  // "Tudo ou nada" só é verdade com transação: sem ela, uma falha no meio do lote deixaria linhas gravadas (T-04).
  if (commitPolicy === 'all-or-nothing' && typeof transaction !== 'function') {
    throw new PendingDecisionError('transaction-required', 'A política "tudo ou nada" exige transação (mecanismo de dados, T-04).', 'T-04');
  }

  /** Lê a fonte aceita pelo leitor injetado e confere a forma da tabela (o núcleo não confia no adaptador). */
  function readTable(source) {
    if (tableReader.format !== source.format) {
      throw new ValidationError('unsupported-format', 'Formato não suportado.', { field: 'formato' });
    }

    const table = tableReader.read(source.content);
    const invalidTable = () => new TypeError('Leitor de tabela devolveu formato inválido.');
    // Copia para listas novas e densas (sem buracos nem getters), checando cada posição — every() pularia buracos.
    const dense = (list, check) => {
      if (!Array.isArray(list)) throw invalidTable();
      const copy = [];
      for (let index = 0; index < list.length; index += 1) {
        if (!Object.hasOwn(list, index) || !check(list[index])) throw invalidTable();
        copy.push(list[index]);
      }

      return copy;
    };
    const isText = (value) => typeof value === 'string';
    const isLine = (value) => Number.isSafeInteger(value) && value > 0;

    const header = dense(table?.header, isText);
    let previousLine = 0;
    const records = dense(table.records, (record) => record && typeof record === 'object').map((record) => {
      const line = record.line;
      if (!isLine(line) || line <= previousLine) throw invalidTable(); // linhas físicas positivas e crescentes
      previousLine = line;
      return { line, values: dense(record.values, isText) };
    });
    return { header, records, blankLines: dense(table.blankLines, isLine) };
  }

  /** Associa cada coluna do arquivo a uma coluna do leiaute (sem diferenciar maiúsculas/acentos). */
  function mapHeader(header) {
    const columns = [];
    const found = new Set();
    const ignoredColumns = [];
    for (const name of header) {
      const column = layout.columns.find((candidate) =>
        [candidate.header, ...(candidate.aliases ?? [])].some((alias) => headerKey(alias) === headerKey(name)),
      );
      if (column && found.has(column.key)) {
        throw new ValidationError('duplicate-column', `A coluna "${describeColumn(column)}" aparece mais de uma vez.`, {
          field: column.header,
        });
      }

      if (column) {
        found.add(column.key);
      } else {
        ignoredColumns.push(name);
      }

      columns.push(column ?? null);
    }

    const absent = layout.columns.filter((column) => column.required && !found.has(column.key));
    if (absent.length > 0) {
      // Nome exato a escrever no cabeçalho, com a descrição quando diferente: "empresa (código da empresa)" (QA do b2).
      const missing = absent.map((column) => column.header);
      const message = `Colunas obrigatórias ausentes: ${absent.map(describeColumn).join(', ')}.`;
      throw new ValidationError('missing-columns', message, { columns: missing });
    }

    return { columns, ignoredColumns };
  }

  /** Normaliza e valida uma linha. Colunas "validateOnly" (ex.: CPF) são verificadas e descartadas: nunca vão para o destino. */
  function readRow(record, columns) {
    const { line, values } = record;
    if (values.length !== columns.length) {
      return { line, status: 'invalid', errors: [rowError(line, null, 'column-count')] };
    }

    const errors = [];
    const input = {};
    columns.forEach((column, index) => {
      const raw = values[index];
      if (!column) {
        return;
      }

      if (raw === '') {
        if (column.required) {
          errors.push(rowError(line, column.header, 'required'));
        }

        return;
      }

      if (column.type === 'date') {
        const date = parseDate(raw);
        if (date) {
          input[column.key] = date;
        } else {
          errors.push(rowError(line, column.header, 'invalid-date'));
        }
      } else if (column.type === 'cpf') {
        if (isValidCpf(raw)) {
          input[column.key] = raw; // o destino guarda os dígitos; coluna "validateOnly" é descartada logo abaixo
        } else {
          errors.push(rowError(line, column.header, 'invalid-cpf'));
        }
      } else {
        input[column.key] = raw;
      }

      if (column.validateOnly) {
        delete input[column.key];
      }
    });

    if (errors.length > 0) {
      return { line, status: 'invalid', errors };
    }

    try {
      const { data, key } = target.validate(input);
      return { line, status: 'valid', data, key, signature: values.join('\u0001'), errors: [] };
    } catch (error) {
      if (error instanceof DomainError) {
        return { line, status: 'invalid', errors: [rowError(line, error.details.field ?? null, error.code, error.message)] };
      }

      throw error;
    }
  }

  /**
   * Linhas idênticas repetidas e chaves repetidas no arquivo. TODAS as linhas envolvidas vão para o relatório: nunca há
   * desempate automático, nem "fica a primeira" (R1, Bruno, 09/10/2026).
   */
  function flagDuplicates(rows) {
    const bySignature = new Map();
    for (const row of rows.filter((candidate) => candidate.status === 'valid')) {
      bySignature.set(row.signature, [...(bySignature.get(row.signature) ?? []), row]);
    }

    for (const group of bySignature.values()) {
      if (group.length > 1) {
        const lines = group.map((row) => row.line).join(', ');
        for (const row of group) {
          row.status = 'invalid';
          row.errors = [rowError(row.line, null, 'repeated-line', `${ROW_MESSAGES['repeated-line']} (linhas ${lines})`)];
        }
      }
    }

    const byKey = new Map();
    for (const row of rows.filter((candidate) => candidate.status === 'valid')) {
      const key = comparableKey(row.key);
      byKey.set(key, [...(byKey.get(key) ?? []), row]);
    }

    for (const group of byKey.values()) {
      if (group.length > 1) {
        const message = duplicateKeyMessage(group);
        for (const row of group) {
          row.status = 'invalid';
          row.errors = [rowError(row.line, keyColumn?.header ?? null, 'duplicate-in-file', message)];
        }
      }
    }
  }

  /**
   * Compara com o que já está gravado: idêntico → "sem mudança" (aviso; reexecução não duplica, P-65); mesma chave com
   * outra grafia (ex.: só maiúsculas) → erro próprio (R1); dados diferentes → erro.
   */
  async function classifyAgainstExisting(identity, rows) {
    for (const row of rows.filter((candidate) => candidate.status === 'valid' || candidate.status === 'new')) {
      const existing = await target.findExisting(identity, row.key);
      if (!existing) {
        row.status = 'new';
      } else if (typeof target.keyOf === 'function' && target.keyOf(existing) !== row.key) {
        row.status = 'invalid';
        row.errors = [
          rowError(
            row.line,
            keyColumn?.header ?? null,
            'key-other-spelling',
            target.otherSpellingMessage ?? ROW_MESSAGES['key-other-spelling'],
          ),
        ];
      } else if (target.isSame(existing, row.data)) {
        row.status = 'unchanged';
      } else {
        row.status = 'invalid';
        row.errors = [rowError(row.line, keyColumn?.header ?? null, 'exists-with-different-data')];
      }
    }
  }

  function totalsOf(rows, blankLines) {
    const count = (status) => rows.filter((row) => row.status === status).length;
    return {
      lines: rows.length,
      toCreate: count('new'),
      unchanged: count('unchanged'),
      invalid: count('invalid'),
      blankLines: blankLines.length,
    };
  }

  return Object.freeze({
    /** Prévia: lê, normaliza e valida linha a linha. NADA é gravado no destino. */
    async preview(identity, source) {
      await authorizer.ensure(identity, MODULE, 'create');
      const accepted = acceptImportSource(source);
      const { header, records, blankLines } = readTable(accepted);
      const { columns, ignoredColumns } = mapHeader(header); // problema no cabeçalho é apontado primeiro
      if (records.length === 0) {
        throw new ValidationError('no-data-rows', 'O arquivo não tem linhas de dados (só o cabeçalho).', { field: 'arquivo' });
      }

      if (records.length > MAX_IMPORT_ROWS) {
        throw new ValidationError(
          'too-many-rows',
          `O arquivo tem ${records.length.toLocaleString('pt-BR')} linhas de dados; o limite é ${MAX_IMPORT_ROWS.toLocaleString('pt-BR')}.`,
          { field: 'arquivo', total: records.length, limit: MAX_IMPORT_ROWS },
        );
      }

      const rows = records.map((record) => readRow(record, columns));
      flagDuplicates(rows);
      await classifyAgainstExisting(identity, rows);

      const fingerprint = createHash('sha256').update(accepted.content).digest('hex');
      const previous = await executions.findCommittedByFingerprint(fingerprint, layout.name);
      const execution = {
        id: newId(),
        layout: layout.name,
        fileName: accepted.fileName,
        origin: accepted.origin,
        fingerprint,
        createdBy: identity.userId,
        createdAt: clock().toISOString(),
        status: 'previewed',
        rows: rows.map(({ signature: _signature, ...row }) => row),
        // As colunas ignoradas ficam junto dos totais (só nomes de cabeçalho, para o relatório); nunca vão para o log.
        totals: { ...totalsOf(rows, blankLines), ignoredColumns },
      };
      await executions.insert(execution);
      const totals = totalsOf(rows, blankLines);
      logger.info('Importação: prévia gerada.', { executionId: execution.id, layout: layout.name, ...totals });

      return {
        executionId: execution.id,
        fileName: execution.fileName,
        totals,
        ignoredColumns,
        errors: execution.rows.flatMap((row) => row.errors),
        report: reportItems(execution),
        previewRows: previewRowsOf(execution),
        alreadyCommittedExecutionId: previous?.id ?? null,
      };
    },

    /**
     * Relatório (erros e avisos) de uma prévia. [DECISÃO TÉCNICA DE SEGURANÇA] só quem gerou a prévia o consulta; para
     * qualquer outra pessoa a prévia "não existe" (404), sem revelar que existe.
     * @returns {Promise<{ fileName: string, totals: object, ignoredColumns: string[], previewRows: object[], items: object[] }>}
     */
    async report(identity, executionId) {
      await authorizer.ensure(identity, MODULE, 'create');
      const execution = typeof executionId === 'string' ? await executions.get(executionId) : null;
      if (!execution || execution.layout !== layout.name || execution.createdBy !== identity.userId) {
        throw new NotFoundError();
      }

      const { ignoredColumns = [], ...totals } = execution.totals;
      return { fileName: execution.fileName, totals, ignoredColumns, previewRows: previewRowsOf(execution), items: reportItems(execution) };
    },

    /**
     * Conferência do DP e gravação. Exige a contagem declarada (igual ao total de linhas do arquivo) e a amostra revisada.
     * A gravação passa pelo portão D10 do lote e, por registro, pelo caso de uso do destino (F35 + D10 + F37).
     */
    async confirm(identity, executionId, { declaredCount, sampleReviewed } = {}, correlationId) {
      await authorizer.ensure(identity, MODULE, 'create');
      requirePolicy(commitPolicy, 'política de gravação do lote', 'P-36');
      const execution = await requirePreviewed(executionId);
      if (declaredCount !== execution.totals.lines) {
        throw new ValidationError('count-mismatch', 'A contagem informada não confere com o total de linhas do arquivo.', {
          field: 'contagem',
        });
      }

      if (sampleReviewed !== true) {
        throw new ValidationError('sample-not-reviewed', 'Confirme que a amostra foi conferida.', { field: 'amostra' });
      }

      // Falha rápida antes do portão; a mesma verificação é refeita dentro da transação.
      assertCommittable((await reclassify(identity, execution)).totals);

      const batch = {
        actorUserId: identity.userId,
        actorLogin: identity.login,
        module: MODULE,
        operation: 'import',
        entityType: 'import-execution',
        entityId: executionId,
      };
      return applyChange({ gate, audit, transaction }, { ...batch, correlationId, batchId: executionId }, async () => {
        // Dentro da transação: toma posse da execução (compare-and-set: duas confirmações simultâneas não gravam duas vezes)
        // e revalida TODAS as linhas não inválidas contra o estado atual (inclusive as "sem mudança" da prévia).
        const current = await requirePreviewed(executionId);
        await executions.update({ ...current, status: 'committing' }, 'previewed');
        try {
          return await commitRows(identity, current, correlationId);
        } catch (error) {
          // Sem transação real (T-04), devolve a execução para nova tentativa; com transação, o rollback já faz isso.
          await executions.update({ ...current, status: 'previewed' }, 'committing').catch(() => {});
          throw error;
        }
      });
    },
  });

  /**
   * Relatório da prévia: um item por erro de linha e um AVISO por linha já cadastrada igual (P-65) e por coluna ignorada
   * (linha 1 = cabeçalho). Nunca o valor da célula (F40-RN-007); o nome de coluna ignorada vem do arquivo (texto não
   * confiável: a exportação CSV neutraliza fórmulas).
   */
  function reportItems(execution) {
    const items = (execution.totals.ignoredColumns ?? []).map((name) => ({
      line: 1,
      column: name,
      kind: 'warning',
      code: 'ignored-column',
      message: IGNORED_COLUMN_WARNING,
    }));
    for (const row of execution.rows) {
      for (const error of row.errors ?? []) {
        items.push({ line: error.line, column: error.column, kind: 'error', code: error.code, message: error.message });
      }

      if (row.status === 'unchanged') {
        items.push({ line: row.line, column: null, kind: 'warning', code: 'already-registered', message: ALREADY_REGISTERED_WARNING });
      }
    }

    return items;
  }

  /** Primeiras linhas válidas (novas ou já cadastradas iguais) para a prévia na tela. */
  function previewRowsOf(execution) {
    return execution.rows
      .filter((row) => row.status === 'new' || row.status === 'unchanged')
      .slice(0, previewSize)
      .map(({ line, status, data }) => ({ line, status, data }));
  }

  async function requirePreviewed(executionId) {
    const execution = await executions.get(executionId);
    if (!execution || execution.layout !== layout.name) {
      throw new NotFoundError();
    }

    if (execution.status !== 'previewed') {
      throw new ValidationError('already-committed', 'Esta importação já foi gravada ou está sendo gravada.', { field: 'importação' });
    }

    return execution;
  }

  /** Reclassifica contra o estado atual tudo o que não era inválido na prévia. */
  async function reclassify(identity, execution) {
    const rows = execution.rows.map((row) => ({ ...row, status: row.status === 'invalid' ? 'invalid' : 'valid' }));
    await classifyAgainstExisting(identity, rows);
    return { rows, totals: totalsOf(rows, []) };
  }

  function assertCommittable(totals) {
    if (commitPolicy === 'all-or-nothing' && totals.invalid > 0) {
      throw new ValidationError('batch-has-errors', 'O arquivo tem linhas com erro; nada foi gravado.', { field: 'importação' });
    }
  }

  async function commitRows(identity, execution, correlationId) {
    const executionId = execution.id;
    const { rows, totals } = await reclassify(identity, execution);
    assertCommittable(totals);
    let created = 0;
    const failed = [];
    for (const row of rows.filter((candidate) => candidate.status === 'new')) {
      try {
        await target.create(identity, row.data, correlationId, { batchId: executionId });
        created += 1;
      } catch (error) {
        // Erro de regra numa linha só é tolerado em "valid-rows-only"; recusa do portão (D10) ou de acesso interrompe tudo.
        if (!(commitPolicy === 'valid-rows-only' && error instanceof ValidationError)) {
          throw error;
        }

        failed.push(rowError(row.line, error.details.field ?? null, error.code, error.message));
      }
    }

    const result = { executionId, created, unchanged: totals.unchanged, invalid: totals.invalid, failed };
    const committed = { ...execution, status: 'committed', committedAt: clock().toISOString(), committedBy: identity.userId, result };
    await executions.update(committed, 'committing');
    const summary = { lines: execution.totals.lines, created, unchanged: totals.unchanged, invalid: totals.invalid, failed: failed.length };
    logger.info('Importação: gravada.', { executionId, ...summary });
    return { before: { status: 'previewed' }, after: { status: 'committed', layout: layout.name, ...summary }, result };
  }
}
