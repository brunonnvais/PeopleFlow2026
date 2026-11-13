// F40 — Motor genérico de importação (headless). F40 [DEF]: "prévia, validação linha a linha (CPF, datas, duplicidade), relatório de erros
// e gravação só depois da conferência do DP; pode ser reexecutado sem duplicar". Seção 11: conferência por contagem e amostra obrigatória.
// Fluxo: fonte estruturada → leitor (adaptador) → tabela → normalização → prévia/validação → relatório → conferência → gravação.
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { SOURCE_ORIGINS, acceptImportSource, originLabel } from './input-contract.js';
import { applyChange } from '../shared/apply-change.js';
import {
  AccessDeniedError,
  ConcurrencyError,
  DomainError,
  NotFoundError,
  PendingApprovalError,
  PendingDecisionError,
  ValidationError,
  requirePolicy,
} from '../shared/errors.js';
import { comparableText, cpfDigits, isValidCpf, parseDate } from '../shared/values.js';
import { SALARY_PERMISSION, SALARY_WAITING, parseMoney } from '../job-titles/job-title-definitions.js';
import { SCRAMBLE_KEY_MISSING } from '../lgpd/scrambler.js';

const MODULE = 'imports';
// 6.8 C3 [DEF] (P-36 respondida): tudo ou nada — a política "grava só as válidas" saiu (b4).
export const COMMIT_POLICIES = Object.freeze(['all-or-nothing']);

/** Mensagens do relatório: nunca contêm o valor da célula (P4). */
const ROW_MESSAGES = Object.freeze({
  'column-count': 'Quantidade de colunas diferente do cabeçalho.',
  required: 'Campo obrigatório vazio.',
  'invalid-date': 'Data inválida (use dd/mm/aaaa).',
  'invalid-cpf': 'CPF inválido.',
  'invalid-money': 'Valor inválido (em reais, com até 2 casas decimais, ex.: 4.500,00).', // 1.1-A6
  'repeated-line': 'Linha repetida: idêntica a outra linha do arquivo.',
  'duplicate-in-file': 'Chave repetida em outra linha do arquivo.',
  'exists-with-different-data': 'Já existe cadastro com a mesma chave e dados diferentes; nada é alterado pela importação.',
  'key-other-spelling': 'Chave já cadastrada com outra grafia (maiúsculas/minúsculas).',
  // b3 (P-99): problemas de célula do Excel.
  'merged-cell': 'Célula mesclada: desfaça a mesclagem para cada linha ter o próprio valor.',
  'formula-no-value': 'Fórmula sem valor calculado — abra no Excel, salve e envie de novo.',
  'formula-error': 'Fórmula com erro do Excel (ex.: #REF!, #DIV/0!) — corrija no Excel e envie de novo.',
  'cell-error': 'Célula com erro do Excel (ex.: #N/D).',
  // 1.2.2 (revisão de 07/11, P-62: zeros à esquerda contam)
  'numeric-code':
    'Célula com número no Excel: os zeros à esquerda se perdem. Formate a coluna como texto e digite o código como no sistema de origem (ex.: 00001).',
});

const CELL_PROBLEMS = new Set(['merged-cell', 'formula-no-value', 'formula-error', 'cell-error']);
/** Metadado de célula aceito do leitor (o núcleo não confia no adaptador). */
const isCellMeta = (item) =>
  typeof item === 'object' &&
  Object.keys(item).every((key) => ['number', 'dateText', 'formattedText', 'problem'].includes(key)) &&
  (item.number === undefined || Number.isFinite(item.number)) &&
  (item.dateText === undefined || typeof item.dateText === 'string') &&
  (item.formattedText === undefined || typeof item.formattedText === 'string') &&
  (item.problem === undefined || CELL_PROBLEMS.has(item.problem));

/** Aviso (não é erro) do relatório: registro já cadastrado igual (P-65, decisão provisória do Bruno). */
export const ALREADY_REGISTERED_WARNING = 'Já cadastrado, igual: não será importado de novo.';
/** Aviso do relatório: coluna do arquivo que não faz parte do leiaute. */
export const IGNORED_COLUMN_WARNING = 'Coluna fora do cadastro: foi ignorada.';
/** 1.1-S1 (P-139): já cadastrado sem salário e a carga traz salário — entra no lote e preenche o salário. */
export const SALARY_FILL_WARNING = 'Salário será preenchido pela carga.';
/** 1.1-carga-cc: já cadastrado sem centro de custo e o DE → PARA aprovado tem a correspondência — a carga preenche. */
export const COST_CENTER_FILL_WARNING = 'Centro de custo vazio será preenchido pelo DE → PARA.';
/** Campos que a linha "preencher" preenche (o alvo diz quais; um alvo antigo que devolve true = só o salário). */
const fillFieldsOf = (row) => row.fillFields ?? ['salary'];
/** 1.1-S1 (N-3): quais campos diferem — só os nomes, nunca os valores. */
export const differentDataMessage = (fields) =>
  fields.length > 0
    ? `Já existe cadastro com a mesma chave e dados diferentes em: ${fields.join(', ')}.`
    : 'Já existe cadastro com a mesma chave e dados diferentes; nada é alterado pela importação.';
/** 1.1-S1 (N-1): carga com salário — a etapa "Importador × aprovar" exige também "Salário × ver" (alcance total). */
const LOAD_SALARY_STEP = Object.freeze({
  kind: 'load',
  label: 'Importador com "Salário × ver"',
  requires: Object.freeze({ ...SALARY_PERMISSION, waiting: SALARY_WAITING }),
});
/** Linhas que a carga grava: novas e as que só preenchem o salário (P-139). */
const WRITES = new Set(['new', 'fill']);

/** 1.1-carga-cc: quantas linhas preenchem o salário e quantas o centro de custo (só os que existem). */
function fillCounts(rows) {
  const fills = rows.filter((row) => row.status === 'fill');
  const salary = fills.filter((row) => fillFieldsOf(row).includes('salary')).length;
  const costCenter = fills.filter((row) => fillFieldsOf(row).includes('costCenter')).length;
  return { ...(salary > 0 ? { toFillSalary: salary } : {}), ...(costCenter > 0 ? { toFillCostCenter: costCenter } : {}) };
}

/** Rótulo do pedido: quantos preenchem o salário e quantos o centro de custo (1.1-carga-cc). */
function fillSummary(rows) {
  const { toFillSalary: salary = 0, toFillCostCenter: costCenter = 0 } = fillCounts(rows);
  return `${salary > 0 ? `, ${salary} com salário a preencher` : ''}${costCenter > 0 ? `, ${costCenter} com centro de custo a preencher` : ''}`;
}

/** Aviso (não bloqueia) — b10, P-110: admissão depois de hoje. */
export const FUTURE_ADMISSION_WARNING = 'Admissão em data futura: confira (não impede a carga; P-110).';
/** Aviso (não bloqueia) — QA da C, P-128: centro de custo que não está ativo na cópia dos centros de custo. */
export const COST_CENTER_OUTSIDE_COPY_WARNING = 'Centro de custo fora da cópia dos centros de custo: confira (não impede a carga; P-128).';

/** [DECISÃO TÉCNICA DE SEGURANÇA] máximo de linhas de dados por arquivo (o mesmo limite do CSV do F38, P-52). */
export const MAX_IMPORT_ROWS = 10_000;

/** b4 (6.8 C5 [DEF]): conferência humana de 20% das linhas, dividida entre as empresas (sorteio por empresa: P-100). */
export const SAMPLE_RATE = 0.2;
/** Origem gravada na trilha de cada colaborador da carga (R2 do F40): o histórico mostra "Carga inicial". */
export const INITIAL_LOAD_ORIGIN = 'initial-load';
const REVIEW_STATUSES = new Set(['in-review', 'committing', 'committed', 'rejected']);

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
 *   layout: { name: string, columns: { key: string, header: string, aliases?: string[], required: boolean, type: 'text'|'date'|'cpf'|'money', validateOnly?: boolean, scramble?: 'cpf'|'salary' }[] },
 *   target: { module: string, validate(input: object): { data: object, key: string }, findExisting(identity: object, key: string): Promise<object|null>,
 *             isSame(existing: object, data: object): boolean, create(identity: object, data: object, correlationId: string, options: { batchId: string }): Promise<object> },
 *   commitPolicy: 'all-or-nothing', executions: object, authorizer: object, gate: object, audit: object,
 *   transaction?: Function, clock?: () => Date, newId?: () => string, logger?: object, previewSize?: number, pickIndex?: (n: number) => number,
 *   tableReader?: object, tableReaders?: { format: string, read(content: string|Uint8Array): { header: string[],
 *     records: { line: number, values: string[], meta?: (null|{ number?: number, dateText?: string, problem?: string })[] }[],
 *     blankLines: number[] } }[] }} deps
 *   tableReaders: um leitor por formato (CSV, b3: Excel); `tableReader` = um só (compatibilidade).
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
  pickIndex = randomInt, // b4: sorteio da amostra (injetável nos testes)
  realDataGate = null, // b7: () => Promise<{ ready: boolean, missing: string[] }> — registro LGPD completo?
  // 1.1-A5 (P-112): fora de produção, origem com dado real só entra embaralhada (colunas com "scramble" no leiaute).
  scrambling = { required: false, scrambler: null },
  tableReader,
  tableReaders = tableReader ? [tableReader] : [],
}) {
  // Fronteira: o núcleo recebe TABELA (cabeçalho + registros com a linha física); a sintaxe do arquivo fica no adaptador.
  if (tableReaders.length === 0 || tableReaders.some((reader) => typeof reader?.read !== 'function')) {
    throw new TypeError('Leitor de tabela não informado.');
  }

  // A política do lote (P-36, item 9 da pauta) só é exigida na GRAVAÇÃO: a prévia funciona sem ela (F40 fase A).
  if (commitPolicy !== undefined && !COMMIT_POLICIES.includes(commitPolicy)) {
    throw new TypeError(`Política de gravação desconhecida: ${commitPolicy}`);
  }

  // 1.1-A5: o salário embaralhado é calculado do CPF — o leiaute com "scramble: salary" precisa da coluna do CPF guardada.
  if (
    layout.columns.some((column) => column.scramble === 'salary') &&
    !layout.columns.some((column) => column.scramble === 'cpf' && !column.validateOnly)
  ) {
    throw new TypeError('Leiaute com salário embaralhado exige a coluna de CPF embaralhada (e guardada).');
  }

  // AA-17: mascarar o salário sem a chave deixaria o salário real entrar — falha fechada (a configuração já recusa).
  if (scrambling.salaryOnly === true && !scrambling.scrambler) {
    throw new TypeError('Máscara do salário (AA-17) sem a chave do embaralhamento.');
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
    const tableReader = tableReaders.find((reader) => reader.format === source.format);
    if (!tableReader) {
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
      const values = dense(record.values, isText);
      // b3: metadado opcional por célula (Excel): problema conhecido, número da célula e a data do Excel equivalente.
      if (record.meta === undefined) return { line, values };
      const meta = dense(record.meta, (item) => item === null || isCellMeta(item));
      if (meta.length !== values.length) throw invalidTable();
      return { line, values, meta };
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
  function readRow(record, columns, masking = null) {
    const { line, values, meta = [] } = record;
    if (values.length !== columns.length) {
      return { line, status: 'invalid', errors: [rowError(line, null, 'column-count')] };
    }

    const errors = [];
    const input = {};
    columns.forEach((column, index) => {
      const cell = meta[index] ?? null;
      let raw = values[index];
      if (!column) {
        return;
      }

      // b3 (P-99): célula mesclada ou fórmula sem valor/com erro — nunca se inventa o valor.
      if (cell?.problem) {
        errors.push(rowError(line, column.header, cell.problem));
        return;
      }

      // 1.2.2 (revisão de 07/11, P-62): coluna de código (empresa, matrícula) nunca vira número — "00001" ≠ "1". Número com
      // formato próprio: vale o texto que a célula mostra; no formato Geral, os zeros já se perderam no Excel → recusa.
      if (column.keepsLeadingZeros && Number.isFinite(cell?.number)) {
        if (typeof cell.formattedText !== 'string' || cell.formattedText.trim() === '') {
          errors.push(rowError(line, column.header, 'numeric-code'));
          return;
        }

        raw = cell.formattedText.trim();
      }

      // CPF digitado como número no Excel perde o zero à esquerda: volta a ter 11 dígitos antes de validar.
      if (column.type === 'cpf' && Number.isSafeInteger(cell?.number) && cell.number >= 0 && raw.length < 11) {
        raw = raw.padStart(11, '0');
      }

      if (raw === '') {
        if (column.required) {
          errors.push(rowError(line, column.header, 'required'));
        }

        return;
      }

      if (column.type === 'date') {
        const date = parseDate(cell?.dateText ?? raw); // número do Excel numa coluna de data = a data equivalente
        if (date) {
          input[column.key] = date;
        } else {
          errors.push(rowError(line, column.header, 'invalid-date'));
        }
      } else if (column.type === 'money') {
        // 1.1-A6: número do Excel = o valor; texto como no F8 (1.234,56). Nunca o valor na mensagem.
        const value = parseMoney(Number.isFinite(cell?.number) ? cell.number : raw, column.key, column.header, []);
        if (value === null) errors.push(rowError(line, column.header, 'invalid-money'));
        else input[column.key] = value;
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

    if (masking) scrambleInput(input, columns, masking);

    try {
      const { data, key } = target.validate(input);
      // b10 (P-110, assunção): admissão em data futura é aviso, não erro (pode ser admissão já lançada para começar depois).
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(clock());
      const warnings = [
        ...(data.admissionDate && data.admissionDate > today
          ? [{ code: 'future-admission', column: 'admissão', message: FUTURE_ADMISSION_WARNING }]
          : []),
        ...(target.warningsOf?.(data) ?? []), // avisos do alvo (ex.: centro de custo fora da cópia)
      ];
      return { line, status: 'valid', data, key, signature: values.join('\u0001'), errors: [], warnings };
    } catch (error) {
      if (error instanceof DomainError) {
        return { line, status: 'invalid', errors: [rowError(line, error.details.field ?? null, error.code, error.message)] };
      }

      throw error;
    }
  }

  /**
   * 1.1-A5 (P-112, variante A): troca o CPF e o salário lidos pelos valores embaralhados ANTES de validar e guardar a prévia
   * — as linhas guardadas (para sempre, Q-T11), o pedido, a trilha e o cadastro nunca recebem os valores reais. O salário
   * fictício é calculado do CPF original (a mesma pessoa tem sempre o mesmo valor).
   * 1.1-mascara-salario (AA-17): com `salaryOnly`, só o salário é trocado; o CPF fica o do arquivo.
   */
  function scrambleInput(input, columns, { scrambler, salaryOnly = false }) {
    const cpfColumn = columns.find((column) => column?.scramble === 'cpf');
    const originalCpf = cpfColumn ? input[cpfColumn.key] : undefined;
    if (originalCpf === undefined) {
      // Falha fechada: sem o CPF para calcular, o salário real nunca segue.
      for (const column of columns.filter((candidate) => candidate?.scramble === 'salary')) delete input[column.key];
      return;
    }
    const digits = cpfDigits(originalCpf);
    for (const column of columns.filter((candidate) => candidate?.scramble === 'salary')) {
      if (input[column.key] !== undefined) input[column.key] = scrambler.salary(digits);
    }

    if (!salaryOnly) input[cpfColumn.key] = scrambler.cpf(digits);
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

    // 1.2.2 (revisão de 07/11, item 2.5): outras unicidades do alvo (ex.: empresa + matrícula, P-62). Entram todas as
    // linhas lidas (também as já marcadas por chave repetida): o erro é somado, nunca desempata.
    for (const rule of target.uniqueWithin ?? []) {
      const groups = new Map();
      for (const row of rows.filter((candidate) => candidate.data)) {
        const key = rule.keyOf(row.data);
        groups.set(key, [...(groups.get(key) ?? []), row]);
      }

      for (const group of groups.values()) {
        if (new Set(group.map((row) => rule.identityOf(row.data))).size < 2) continue;
        const message = rule.message(group.map((row) => row.line).join(', '));
        for (const row of group) {
          row.status = 'invalid';
          row.errors = [...(row.errors ?? []), rowError(row.line, rule.column, rule.code, message)];
        }
      }
    }
  }

  /**
   * Compara com o que já está gravado: idêntico → "sem mudança" (aviso; reexecução não duplica, P-65); mesma chave com
   * outra grafia (ex.: só maiúsculas) → erro próprio (R1); só o salário vazio no cadastro e preenchido na carga →
   * "preencher" (P-139, aviso, entra no lote); outros dados diferentes → erro com os nomes dos campos (N-3).
   */
  async function classifyAgainstExisting(identity, rows) {
    const conflictOf = typeof target.conflictChecker === 'function' ? await target.conflictChecker() : () => null; // 1.2.2
    for (const row of rows.filter((candidate) => ['valid', 'new', 'fill'].includes(candidate.status))) {
      delete row.existingId;
      const conflict = conflictOf(row.data);
      if (conflict) {
        row.status = 'invalid';
        row.errors = [rowError(row.line, conflict.column, conflict.code, conflict.message)];
        continue;
      }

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
      } else if (typeof target.fillsOnly === 'function' && target.fillsOnly(existing, row.data)) {
        const fills = target.fillsOnly(existing, row.data);
        row.status = 'fill';
        row.existingId = existing.id;
        row.fillFields = Array.isArray(fills) ? fills : ['salary']; // 1.1-carga-cc: salário e/ou centro de custo
      } else {
        row.status = 'invalid';
        const fields = typeof target.differences === 'function' ? target.differences(existing, row.data) : [];
        row.errors = [rowError(row.line, keyColumn?.header ?? null, 'exists-with-different-data', differentDataMessage(fields))];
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
      // P-139: só aparece quando há linha que preenche o salário de quem já está cadastrado.
      ...(count('fill') > 0 ? { toFill: count('fill') } : {}),
      // 1.1-carga-cc: quantas preenchem o salário e quantas o centro de custo (a mesma linha pode preencher os dois)
      ...fillCounts(rows),
    };
  }

  /**
   * b7 (D56) + 1.1-F2: origem com dado real só com o registro LGPD completo para ela (a carga por IA exige também o tratamento
   * dela). Revisão da 1.1-F2: conferido na prévia, no envio para conferência e na aprovação (o registro pode mudar no meio).
   * @returns {Promise<boolean>} true = origem com dado real e liberada
   */
  async function ensureRealDataAllowed(origin) {
    if (!SOURCE_ORIGINS[origin]?.realData || !realDataGate) return false;
    const readiness = await realDataGate({ origin });
    if (!readiness.ready) {
      // revisão: registro geral completo e só falta o tratamento da origem (carga por IA) — a mensagem diz isso
      const general = await realDataGate();
      throw new PendingDecisionError(
        'real-data-lgpd-pending',
        general.ready
          ? `A origem "${SOURCE_ORIGINS[origin].label}" exige também: ${readiness.missing.join('; ')}.`
          : `Dados reais só com o registro LGPD completo. Falta: ${readiness.missing.join('; ')}.`,
        'D56',
      );
    }

    return true;
  }

  return Object.freeze({
    /** Prévia: lê, normaliza e valida linha a linha. NADA é gravado no destino. */
    async preview(identity, source) {
      await authorizer.ensure(identity, MODULE, 'create');
      // b7 (D56): origem com dado real só com o registro LGPD completo (base legal confirmada em todo tratamento).
      const allowRealData = await ensureRealDataAllowed(source?.origin);

      // 1.1-A5 (P-112): dado real fora de produção só entra embaralhado; sem a chave no servidor, é recusado. Revisão da
      // entrega: com a chave configurada, TODA carga é embaralhada, qualquer que seja a origem declarada (a origem vem do
      // navegador: um arquivo real marcado como "fictício" não pode escapar).
      if (allowRealData && scrambling.required === true && !scrambling.scrambler) {
        throw new PendingDecisionError('scramble-key-missing', SCRAMBLE_KEY_MISSING, 'P-112');
      }

      const scrambleNow = scrambling.required === true && Boolean(scrambling.scrambler);
      // 1.1-mascara-salario (AA-17): na homologação com dado real, só o salário é trocado (CPF e nome reais) — em TODA carga,
      // qualquer que seja a origem declarada (como na 1.1-A5).
      const maskSalaryNow = !scrambleNow && scrambling.salaryOnly === true;
      const masking = scrambleNow || maskSalaryNow ? { scrambler: scrambling.scrambler, salaryOnly: maskSalaryNow } : null;

      const accepted = acceptImportSource(source, { allowRealData });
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

      // 1.1-B: o destino carrega o que precisa uma vez antes das linhas (ex.: as etiquetas de regime ativas, 46).
      if (target.prepare) await target.prepare();
      const rows = records.map((record) => readRow(record, columns, masking));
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
        totals: {
          ...totalsOf(rows, blankLines),
          ignoredColumns,
          ...(scrambleNow ? { scrambled: true } : {}),
          ...(maskSalaryNow ? { salaryMasked: true } : {}), // AA-17: a prévia, o pedido e a conferência avisam
        },
      };
      await executions.insert(execution);
      const totals = totalsOf(rows, blankLines);
      logger.info('Importação: prévia gerada.', { executionId: execution.id, layout: layout.name, ...totals });

      return {
        executionId: execution.id,
        fileName: execution.fileName,
        origin: originLabel(execution.origin),
        totals,
        ignoredColumns,
        errors: execution.rows.flatMap((row) => row.errors),
        report: reportItems(execution),
        previewRows: previewRowsOf(execution),
        alreadyCommittedExecutionId: previous?.id ?? null,
        scrambled: scrambleNow,
        salaryMasked: maskSalaryNow,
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

      const { ignoredColumns = [], scrambled = false, salaryMasked = false, ...totals } = execution.totals;
      return {
        fileName: execution.fileName,
        origin: originLabel(execution.origin),
        totals,
        ignoredColumns,
        scrambled,
        salaryMasked,
        previewRows: previewRowsOf(execution),
        items: reportItems(execution),
        // b4: situação da carga (prévia, em conferência, gravada, reprovada) e o pedido de aprovação, quando enviada.
        status: execution.status,
        requestId: execution.review?.requestId ?? null,
      };
    },

    /**
     * b4 — Enviar a carga para conferência e aprovação (6.8 C3, C5, C6). Quem gerou a prévia envia; com qualquer erro,
     * nada segue (tudo ou nada). Vira UM pedido na fila (o arquivo inteiro); a amostra de 20% por empresa é sorteada
     * agora, no servidor (P-100). Responde PendingApprovalError (a API devolve 202 com o número do pedido).
     */
    async submitForReview(identity, executionId, correlationId) {
      await authorizer.ensure(identity, MODULE, 'create');
      requirePolicy(commitPolicy, 'política de gravação do lote', 'P-36');
      if (gate.kind !== 'approval-queue') {
        throw new TypeError('A carga exige a fila de aprovação (conferência e aprovação por outra pessoa, 6.8 C7).');
      }

      const execution = await requirePreviewed(executionId);
      if (execution.createdBy !== identity.userId) throw new NotFoundError(); // a prévia é de quem a gerou (P-69)
      await ensureRealDataAllowed(execution.origin); // revisão da 1.1-F2: o registro LGPD pode ter mudado depois da prévia
      const { rows, totals } = await reclassify(identity, execution);
      assertCommittable(totals);
      const newRows = rows.filter((row) => WRITES.has(row.status)); // novas e as que só preenchem o salário (P-139)
      const fillCount = newRows.filter((row) => row.status === 'fill').length;
      // N-1: com ao menos um salário preenchido, só quem vê salário (alcance total) aprova.
      const withSalary = newRows.some((row) => row.data?.salary !== null && row.data?.salary !== undefined);
      if (newRows.length === 0) {
        throw new ValidationError('nothing-to-create', 'Nada novo para gravar: todas as linhas já estão cadastradas, iguais.', {
          field: 'importação',
        });
      }

      const { companies, sampleLines } = drawSample(newRows);
      const proposal = {
        label: `Carga inicial: ${execution.fileName} (${newRows.length - fillCount} colaboradores novos${fillSummary(newRows)})`,
        lockKey: `import-file:${execution.fingerprint}`, // o mesmo arquivo não tem dois pedidos pendentes
        before: null,
        after: {
          fileName: execution.fileName,
          origin: originLabel(execution.origin),
          lines: execution.totals.lines,
          toCreate: newRows.length - fillCount,
          ...(fillCount > 0 ? { toFill: fillCount } : {}),
          ...fillCounts(newRows), // 1.1-carga-cc
          sample: sampleLines.length,
          ...(execution.totals.scrambled ? { scrambled: true } : {}), // 1.1-A5: o pedido diz que CPF e salário são embaralhados
          ...(execution.totals.salaryMasked ? { salaryMasked: true } : {}), // AA-17: o pedido diz que o salário é mascarado
          ...(withSalary ? { withSalary: true } : {}),
        },
        routing: { steps: [withSalary ? LOAD_SALARY_STEP : { kind: 'load' }] },
        replay: { action: 'commit-load', args: { executionId } },
      };
      try {
        await applyChange(
          { gate, audit, transaction },
          { ...batchChange(identity, executionId), correlationId, batchId: executionId, proposal },
          async () => {
            throw new TypeError('A fila de aprovação não aplica a carga no envio.');
          },
        );
      } catch (error) {
        if (!(error instanceof PendingApprovalError)) throw error;
        const review = {
          requestId: error.details.requestId,
          submittedBy: identity.userId,
          submittedByLogin: identity.login ?? null,
          submittedAt: clock().toISOString(),
          newLines: newRows.map((row) => row.line),
          fillLines: newRows.filter((row) => row.status === 'fill').map((row) => row.line),
          withSalary, // N-1: a aprovação só grava salário se o pedido nasceu com a etapa de salário
          companies,
          sampleLines,
          full: false,
          checks: {},
        };
        await executions.update({ ...execution, status: 'in-review', review, version: (execution.version ?? 1) + 1 }, 'previewed');
        logger.info('Importação: carga enviada para conferência.', { executionId, toCreate: newRows.length, sample: sampleLines.length });
        throw error;
      }

      throw new TypeError('A fila de aprovação não devolveu o pedido.');
    },

    /**
     * Conferência da carga (6.8 C5): as linhas exigidas (a amostra; todas as novas depois de uma errada), com os dados lidos
     * e quem conferiu cada uma. Vê quem gerou (só acompanha) e quem tem "Importador × aprovar"; os demais, 404.
     */
    async reviewView(identity, executionId) {
      const execution = await requireReview(executionId);
      const isGenerator = execution.createdBy === identity.userId;
      const canApprove = await authorizer.can(identity, MODULE, 'approve');
      if (!isGenerator && !canApprove) throw new NotFoundError();
      const { review } = execution;
      const required = requiredLines(review);
      const byLine = new Map(execution.rows.map((row) => [row.line, row]));
      const checks = Object.values(review.checks);
      return {
        executionId,
        fileName: execution.fileName,
        origin: originLabel(execution.origin),
        status: execution.status,
        generatedBy: execution.createdBy,
        generatedByLogin: review.submittedByLogin,
        submittedAt: review.submittedAt,
        requestId: review.requestId,
        companies: review.companies,
        full: review.full,
        totals: {
          toCreate: review.newLines.length - (review.fillLines?.length ?? 0),
          toFill: review.fillLines?.length ?? 0, // P-139
          required: required.length,
          checked: checks.filter((c) => required.includes(c.line)).length,
          wrong: checks.filter((c) => !c.correct).length,
        },
        canCheck: execution.status === 'in-review' && !isGenerator && canApprove,
        isGenerator,
        scrambled: execution.totals.scrambled === true, // 1.1-A5
        salaryMasked: execution.totals.salaryMasked === true, // AA-17
        lines: required.map((line) => ({ line, data: byLine.get(line)?.data ?? null, check: review.checks[line] ?? null })),
        result: execution.result ?? null,
      };
    },

    /**
     * Marca uma linha exigida como correta ou errada (6.8 C5). Quem gerou não confere (C7). Linha errada na amostra →
     * passa a exigir TODAS as linhas novas; "errada" não volta a "correta" (P-101). Registra quem conferiu e quando.
     */
    async checkLine(identity, executionId, line, { correct } = {}) {
      await authorizer.ensure(identity, MODULE, 'approve');
      if (typeof correct !== 'boolean') {
        throw new ValidationError('invalid-check', 'Informe se a linha está correta ou errada.', { field: 'correta' });
      }

      for (let attempt = 0; ; attempt += 1) {
        const execution = await requireReview(executionId);
        if (execution.createdBy === identity.userId) {
          throw new AccessDeniedError('Quem gerou a carga não confere nem aprova o próprio arquivo (6.8 C7).');
        }

        if (execution.status !== 'in-review') {
          throw new ValidationError('review-closed', 'Esta carga não está mais em conferência.', { field: 'importação' });
        }

        const { review } = execution;
        if (!requiredLines(review).includes(line)) {
          throw new ValidationError('line-not-required', 'Esta linha não faz parte da conferência.', { field: 'linha' });
        }

        const previous = review.checks[line];
        if (previous && previous.correct === false && correct) {
          throw new ValidationError(
            'wrong-is-final',
            'Linha conferida como errada não volta a correta: reprove o pedido e envie o arquivo corrigido (tudo ou nada).',
            { field: 'linha' },
          );
        }

        if (previous && previous.correct === correct) return previous;
        const check = { line, correct, by: identity.userId, byLogin: identity.login ?? null, at: clock().toISOString() };
        const next = {
          ...execution,
          review: { ...review, full: review.full || !correct, checks: { ...review.checks, [line]: check } },
          version: execution.version + 1,
        };
        try {
          await executions.update(next, 'in-review', execution.version);
          return check;
        } catch (error) {
          // Outra conferência gravou ao mesmo tempo: relê e tenta de novo (poucas vezes).
          if (!(error instanceof ConcurrencyError) || attempt >= 4) throw error;
        }
      }
    },

    /** Gancho da fila, antes de aprovar (6.8 C6): só com a conferência exigida completa e sem linha errada. */
    async assertReviewComplete(executionId) {
      const execution = await requireReview(executionId);
      if (execution.status !== 'in-review') {
        throw new ValidationError('review-closed', 'Esta carga não está mais em conferência.', { field: 'importação' });
      }

      const { review } = execution;
      const wrong = Object.values(review.checks).filter((check) => !check.correct).length;
      if (wrong > 0) {
        throw new ValidationError(
          'review-has-wrong-lines',
          `Há ${wrong === 1 ? '1 linha conferida como errada' : `${wrong} linhas conferidas como erradas`}: reprove o pedido e envie o arquivo corrigido (tudo ou nada).`,
          { field: 'conferencia' },
        );
      }

      const missing = requiredLines(review).filter((line) => !review.checks[line]).length;
      if (missing > 0) {
        throw new ValidationError(
          'review-incomplete',
          `Falta conferir ${missing === 1 ? '1 linha' : `${missing} linhas`}${review.full ? '' : ' da amostra'} antes de aprovar.`,
          { field: 'conferencia' },
        );
      }
    },

    /**
     * Executor da fila: a carga aprovada é gravada como quem a gerou, NA transação da decisão (tudo ou nada). Cada
     * colaborador vai para a trilha com a origem "Carga inicial", o nome do arquivo e quem aprovou (R2, C8).
     */
    async commitApproved(request, approval) {
      const identity = { userId: request.requestedBy, login: request.requestedByLogin };
      const executionId = request.replay.args.executionId;
      // revisão da 1.1-F2: na aprovação, de novo (uma base legal retirada depois do envio impede a gravação)
      await ensureRealDataAllowed((await requireReview(executionId)).origin);
      return applyChange(
        { gate, audit, transaction },
        { ...batchChange(identity, executionId), correlationId: request.correlationId, batchId: executionId, approval },
        async () => {
          const current = await requireReview(executionId);
          if (current.status !== 'in-review') {
            throw new ValidationError('review-closed', 'Esta carga não está mais em conferência.', { field: 'importação' });
          }

          await executions.update({ ...current, status: 'committing', version: current.version + 1 }, 'in-review', current.version);
          const origin = { kind: INITIAL_LOAD_ORIGIN, fileName: current.fileName, dataOrigin: originLabel(current.origin) };
          const committed = await commitRows(identity, { ...current, version: current.version + 1 }, request.correlationId, {
            approval,
            origin,
            expectedStatus: 'committing',
            approvedBy: approval.approvedBy ?? null,
          });
          return { ...committed, result: { ...committed.result, id: executionId } };
        },
      );
    },

    /** Gancho da fila ao reprovar: a carga sai de conferência (o arquivo corrigido é uma nova carga). */
    async rejectLoad(request) {
      const executionId = request.replay.args.executionId;
      const current = await requireReview(executionId);
      if (current.status !== 'in-review') return;
      await executions.update({ ...current, status: 'rejected', version: current.version + 1 }, 'in-review', current.version);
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

      if (row.status === 'fill' && fillFieldsOf(row).includes('salary')) {
        items.push({ line: row.line, column: 'salário', kind: 'warning', code: 'salary-fill', message: SALARY_FILL_WARNING });
      }

      if (row.status === 'fill' && fillFieldsOf(row).includes('costCenter')) {
        items.push({
          line: row.line,
          column: 'departamento',
          kind: 'warning',
          code: 'cost-center-fill',
          message: COST_CENTER_FILL_WARNING,
        });
      }

      if (row.status !== 'invalid') {
        for (const warning of row.warnings ?? []) {
          // Execuções gravadas antes do QA da C guardaram só o código (a admissão futura era o único aviso).
          const message = warning.message ?? FUTURE_ADMISSION_WARNING;
          items.push({ line: row.line, column: warning.column, kind: 'warning', code: warning.code, message });
        }
      }
    }

    return items;
  }

  /** Primeiras linhas válidas (novas ou já cadastradas iguais) para a prévia na tela. */
  function previewRowsOf(execution) {
    return (
      execution.rows
        .filter((row) => WRITES.has(row.status) || row.status === 'unchanged')
        .slice(0, previewSize)
        // 1.1-carga-cc: a linha "preencher" leva o que preenche (salário e/ou centro de custo)
        .map(({ line, status, data, fillFields }) => ({
          line,
          status,
          data,
          ...(status === 'fill' ? { fillFields: fillFieldsOf({ fillFields }) } : {}),
        }))
    );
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

  /** Execução em conferência ou já decidida (b4). */
  async function requireReview(executionId) {
    const execution = typeof executionId === 'string' ? await executions.get(executionId) : null;
    if (!execution || execution.layout !== layout.name || !REVIEW_STATUSES.has(execution.status) || !execution.review) {
      throw new NotFoundError();
    }

    return execution;
  }

  /** Linhas que a conferência exige: a amostra; depois de uma linha errada, todas as novas (6.8 C5). */
  function requiredLines(review) {
    return review.full ? review.newLines : review.sampleLines;
  }

  /** Mudança do lote (registro da carga na trilha). */
  function batchChange(identity, executionId) {
    return {
      actorUserId: identity.userId,
      actorLogin: identity.login,
      module: MODULE,
      operation: 'import',
      entityType: 'import-execution',
      entityId: executionId,
    };
  }

  /**
   * Amostra de 20% das linhas novas EM CADA EMPRESA, arredondada para cima (C5; P-100), sorteada sem repetição.
   * @returns {{ companies: { company: string, total: number, sample: number }[], sampleLines: number[] }}
   */
  function drawSample(newRows) {
    const byCompany = new Map();
    for (const row of newRows) {
      const company = row.data.companyCode ?? '—';
      byCompany.set(company, [...(byCompany.get(company) ?? []), row.line]);
    }

    const companies = [];
    const sampleLines = [];
    for (const [company, lines] of [...byCompany.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const size = Math.ceil(lines.length * SAMPLE_RATE);
      const pool = [...lines];
      for (let picked = 0; picked < size; picked += 1) {
        const index = pickIndex(pool.length);
        sampleLines.push(pool.splice(index, 1)[0]);
      }

      companies.push({ company, total: lines.length, sample: size });
    }

    return { companies, sampleLines: sampleLines.sort((a, b) => a - b) };
  }

  async function commitRows(identity, execution, correlationId, { approval, origin, expectedStatus = 'committing', approvedBy } = {}) {
    const executionId = execution.id;
    const { rows, totals } = await reclassify(identity, execution);
    assertCommittable(totals);
    // 1.1-S1 (revisão): na aprovação, grava só linhas que foram enviadas (e conferidas por amostra) e só grava salário se o
    // pedido nasceu exigindo "Salário × ver". Se o cadastro mudou e a carga ficou diferente, reprove e envie de novo.
    if (execution.review) {
      const sent = new Set(execution.review.newLines);
      const writes = rows.filter((row) => WRITES.has(row.status));
      const salaryNow = writes.some((row) => row.data?.salary !== null && row.data?.salary !== undefined);
      if (writes.some((row) => !sent.has(row.line)) || (salaryNow && execution.review.withSalary === false)) {
        throw new ValidationError('load-changed', 'O cadastro mudou desde o envio e a carga ficou diferente: reprove e envie de novo.', {
          field: 'importação',
        });
      }
    }

    let created = 0;
    let filled = 0;
    // Tudo ou nada (6.8 C3): qualquer recusa numa linha interrompe o lote e a transação desfaz o que já foi gravado.
    for (const row of rows.filter((candidate) => WRITES.has(candidate.status))) {
      if (row.status === 'fill') {
        await target.fill(identity, row.existingId, row.data, correlationId, { batchId: executionId, approval, origin }, fillFieldsOf(row)); // P-139
        filled += 1;
      } else {
        await target.create(identity, row.data, correlationId, { batchId: executionId, approval, origin });
        created += 1;
      }
    }

    const result = {
      executionId,
      created,
      ...(filled > 0 ? { filled } : {}),
      unchanged: totals.unchanged,
      invalid: totals.invalid,
      ...(approvedBy ? { approvedBy } : {}),
    };
    const committed = { ...execution, status: 'committed', committedAt: clock().toISOString(), committedBy: identity.userId, result };
    await executions.update(committed, expectedStatus);
    const summary = {
      lines: execution.totals.lines,
      created,
      ...(filled > 0 ? { filled } : {}),
      unchanged: totals.unchanged,
      invalid: totals.invalid,
    };
    // C8: o registro da carga na trilha leva o arquivo, a amostra por empresa e quem conferiu (sem os dados das linhas).
    const review = execution.review
      ? {
          fileName: execution.fileName,
          fingerprint: execution.fingerprint,
          companies: execution.review.companies,
          sampleSize: execution.review.sampleLines.length,
          fullReview: execution.review.full,
          checkedBy: [...new Set(Object.values(execution.review.checks).map((check) => check.byLogin ?? check.by))],
        }
      : {};
    logger.info('Importação: gravada.', { executionId, ...summary });
    return {
      before: { status: execution.review ? 'in-review' : 'previewed' },
      after: { status: 'committed', layout: layout.name, ...summary, ...review },
      result,
    };
  }
}

/**
 * b4 — Executor da fila para a carga (módulo "imports"): grava a carga aprovada; antes de aprovar, exige a conferência
 * completa; ao reprovar, tira a carga de conferência. Registrado na composição: approvals.registerExecutor('imports', ...).
 */
export function initialLoadExecutor(engine) {
  return {
    execute: (request, approval) => engine.commitApproved(request, approval),
    hooks: {
      beforeApprove: (request) => engine.assertReviewComplete(request.replay.args.executionId),
      onReject: (request) => engine.rejectLoad(request),
    },
  };
}
