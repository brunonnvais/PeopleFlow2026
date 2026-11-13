// ADAPTADOR b3 (40: "o sistema lê Excel direto") — planilha .xlsx → tabela (cabeçalho + registros com a linha do Excel),
// a mesma porta do CSV: as regras ficam no núcleo. Biblioteca: SheetJS CE 0.20.3, do pacote oficial do fornecedor (T-06;
// motivo em docs/planos/b3b4-carga-excel.md). Regras (P-99):
// - só a PRIMEIRA aba; cabeçalho na linha 1 (como no CSV); linhas em branco contam; numeração = linhas do Excel;
// - fórmula vale pelo valor que o Excel SALVOU (o PeopleFlow nunca calcula); sem valor salvo → "formula-no-value" (texto vazio
//   ou célula sem valor, que só aparece com sheetStubs); com erro (#REF!, #DIV/0!…) → "formula-error";
// - célula mesclada na área de dados → problema em cada célula da mesclagem (nunca copia o valor); no cabeçalho → recusa;
// - número com formato de data → "dd/mm/aaaa"; número inteiro → também a data do Excel equivalente (meta.dateText), que o
//   núcleo só usa em coluna de data (sistema 1900, com o dia 29/02/1900 inexistente, ou 1904);
// - .xls (Excel 97-2003) e outros formatos são recusados com mensagem clara.
// Proteções [DECISÃO TÉCNICA DE SEGURANÇA]: antes de abrir, o índice do zip é conferido (número de partes, tamanho
// descompactado declarado, ZIP64 recusado, partes obrigatórias do .xlsx); macros, outras abas e estilos não são lidos.
import * as XLSX from 'xlsx';
import { ValidationError } from '../../core/shared/errors.js';

/** [DECISÃO TÉCNICA DE SEGURANÇA] limites do conteúdo descompactado declarado no índice do zip. */
export const XLSX_LIMITS = Object.freeze({ maxEntries: 500, maxEntryBytes: 30 * 1024 * 1024, maxTotalBytes: 60 * 1024 * 1024 });
/** Linhas lidas no máximo (cabeçalho + o limite do importador + folga para acusar "linhas demais"). */
export const XLSX_MAX_SHEET_ROWS = 10_002;

const NOT_XLSX = 'O arquivo não é uma planilha Excel (.xlsx) válida.';
const XLS_LEGACY = 'Formato .xls não aceito. Abra no Excel e salve como .xlsx.';
const invalid = (code, message) => new ValidationError(code, message, { field: 'arquivo' });

/**
 * Confere o índice (diretório central) do zip SEM descompactar: tamanho declarado, quantidade de partes e as partes de
 * um .xlsx. Barra "zip bomb" e arquivo que não é planilha antes de qualquer descompressão.
 * @param {Uint8Array} bytes
 */
export function inspectXlsxZip(bytes, limits = XLSX_LIMITS) {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (data.length >= 8 && data.readUInt32BE(0) === 0xd0cf11e0) throw invalid('xls-legacy', XLS_LEGACY);
  if (data.length < 22 || data.readUInt32LE(0) !== 0x04034b50) throw invalid('not-xlsx', NOT_XLSX);

  // Fim do diretório central: assinatura 0x06054b50 nos últimos 22 + 65535 (comentário) bytes.
  let end = -1;
  for (let at = data.length - 22; at >= Math.max(0, data.length - 22 - 0xffff); at -= 1) {
    if (data.readUInt32LE(at) === 0x06054b50) {
      end = at;
      break;
    }
  }

  if (end === -1) throw invalid('not-xlsx', NOT_XLSX);
  const entries = data.readUInt16LE(end + 10);
  const directorySize = data.readUInt32LE(end + 12);
  const directoryOffset = data.readUInt32LE(end + 16);
  if (entries === 0xffff || directoryOffset === 0xffffffff || directorySize === 0xffffffff) throw invalid('not-xlsx', NOT_XLSX); // ZIP64
  if (entries > limits.maxEntries) throw invalid('xlsx-too-complex', 'A planilha tem partes demais para ser lida.');
  if (directoryOffset + directorySize > end) throw invalid('not-xlsx', NOT_XLSX);

  const names = new Set();
  let total = 0;
  let at = directoryOffset;
  for (let index = 0; index < entries; index += 1) {
    if (at + 46 > end || data.readUInt32LE(at) !== 0x02014b50) throw invalid('not-xlsx', NOT_XLSX);
    const size = data.readUInt32LE(at + 24);
    const nameLength = data.readUInt16LE(at + 28);
    const extraLength = data.readUInt16LE(at + 30);
    const commentLength = data.readUInt16LE(at + 32);
    if (size === 0xffffffff) throw invalid('not-xlsx', NOT_XLSX); // ZIP64
    if (size > limits.maxEntryBytes) throw invalid('xlsx-too-large', 'A planilha descompactada é grande demais para ser lida.');
    total += size;
    if (total > limits.maxTotalBytes) throw invalid('xlsx-too-large', 'A planilha descompactada é grande demais para ser lida.');
    names.add(data.toString('latin1', at + 46, at + 46 + nameLength));
    at += 46 + nameLength + extraLength + commentLength;
  }

  if (!names.has('[Content_Types].xml') || !names.has('xl/workbook.xml')) throw invalid('not-xlsx', NOT_XLSX);
}

/** "dd/mm/aaaa" de um número de série do Excel, ou null fora da faixa de datas do Excel. */
function serialToDateText(serial, date1904) {
  if (!Number.isFinite(serial) || serial < 1 || serial >= 2_958_466) return null;
  const parts = XLSX.SSF.parse_date_code(Math.floor(serial), { date1904 });
  if (!parts || !parts.y) return null;
  return `${String(parts.d).padStart(2, '0')}/${String(parts.m).padStart(2, '0')}/${String(parts.y).padStart(4, '0')}`;
}

/**
 * Uma célula → { value, meta }. value é sempre texto (como no CSV); meta só quando há algo que o núcleo precisa saber.
 * @returns {{ value: string, meta: null|{ number?: number, dateText?: string, formattedText?: string, problem?: string } }}
 */
function readCell(cell, date1904) {
  // Fórmula sem valor salvo (nunca calculada, ou gravada por outro programa sem o resultado): célula vazia de "stub", sem
  // valor, ou texto vazio. O valor nunca é calculado aqui (QA do b3/b4).
  if (cell?.f && (cell.t === 'z' || cell.v === undefined || cell.v === null || (cell.t === 's' && cell.v === ''))) {
    return { value: '', meta: { problem: 'formula-no-value' } };
  }

  if (!cell || cell.t === 'z' || cell.v === undefined || cell.v === null) return { value: '', meta: null };
  if (cell.t === 'e') return { value: '', meta: { problem: cell.f ? 'formula-error' : 'cell-error' } };
  if (cell.t === 'n') {
    const dateText = serialToDateText(cell.v, date1904);
    if (cell.z && XLSX.SSF.is_date(cell.z)) {
      return dateText ? { value: dateText, meta: null } : { value: String(cell.v), meta: { number: cell.v } };
    }

    // 1.2.2 (revisão de 07/11, P-62): número com formato próprio (ex.: "00000") — o texto que a célula MOSTRA, para as
    // colunas de código (empresa, matrícula) não perderem os zeros à esquerda. No formato Geral, o Excel já perdeu os zeros.
    const formatted = cell.z && cell.z !== 'General' && typeof cell.w === 'string' && cell.w !== String(cell.v);
    return {
      value: String(cell.v),
      meta: {
        number: cell.v,
        ...(dateText && Number.isInteger(cell.v) ? { dateText } : {}),
        ...(formatted ? { formattedText: cell.w } : {}),
      },
    };
  }

  return { value: String(cell.v), meta: null };
}

/**
 * @param {Uint8Array} bytes
 * @returns {{ header: string[], records: { line: number, values: string[], meta?: (object|null)[] }[], blankLines: number[] }}
 */
export function parseXlsx(bytes) {
  inspectXlsxZip(bytes);
  let workbook;
  try {
    workbook = XLSX.read(bytes, {
      type: 'buffer',
      dense: true,
      sheets: 0, // só a primeira aba
      sheetRows: XLSX_MAX_SHEET_ROWS,
      cellFormula: true,
      sheetStubs: true, // fórmula sem valor salvo chega como célula vazia com a fórmula (senão some)
      cellNF: true,
      cellDates: false,
      cellHTML: false,
      cellStyles: false,
      bookVBA: false,
      WTF: false,
    });
  } catch {
    throw invalid('not-xlsx', NOT_XLSX);
  }

  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw invalid('empty-file', 'A planilha não tem nenhuma aba.');
  const date1904 = Boolean(workbook.Workbook?.WBProps?.date1904);
  const rows = sheet['!data'] ?? [];
  const merges = sheet['!merges'] ?? [];

  // Células cobertas por mesclagem: "linha:coluna" (0-based). Mesclagem tocando o cabeçalho → recusa o arquivo.
  const merged = new Set();
  for (const range of merges) {
    if (range.s.r === 0) throw invalid('merged-header', 'O cabeçalho (linha 1) tem células mescladas: desfaça a mesclagem.');
    for (let r = range.s.r; r <= range.e.r; r += 1) {
      for (let c = range.s.c; c <= range.e.c; c += 1) merged.add(`${r}:${c}`);
    }
  }

  const headerRow = rows[0] ?? [];
  const headerCells = Array.from({ length: headerRow.length }, (_, c) => readCell(headerRow[c], date1904).value.trim());
  while (headerCells.length > 0 && headerCells.at(-1) === '') headerCells.pop();
  if (headerCells.length === 0) throw invalid('empty-file', 'O arquivo não tem cabeçalho na linha 1.');

  const records = [];
  const blankLines = [];
  for (let r = 1; r < rows.length; r += 1) {
    const row = rows[r] ?? [];
    const width = Math.max(row.length, ...[...merged].filter((key) => key.startsWith(`${r}:`)).map((key) => Number(key.split(':')[1]) + 1));
    const values = [];
    const meta = [];
    for (let c = 0; c < width; c += 1) {
      const { value, meta: cellMeta } = readCell(row[c], date1904);
      values.push(value);
      meta.push(merged.has(`${r}:${c}`) ? { ...(cellMeta ?? {}), problem: 'merged-cell' } : cellMeta);
    }

    // Colunas vazias à direita do cabeçalho não contam (o Excel guarda células formatadas sem valor).
    while (values.length > headerCells.length && values.at(-1) === '' && meta.at(-1) === null) {
      values.pop();
      meta.pop();
    }

    if (values.every((value) => value === '') && meta.every((item) => item === null)) {
      blankLines.push(r + 1);
      continue;
    }

    while (values.length < headerCells.length) {
      values.push('');
      meta.push(null);
    }

    records.push({ line: r + 1, values, ...(meta.some((item) => item !== null) ? { meta } : {}) });
  }

  // Linhas em branco no fim da planilha não contam (o Excel costuma guardar linhas formatadas vazias).
  const lastRecord = records.at(-1)?.line ?? 1;
  return { header: headerCells, records, blankLines: blankLines.filter((line) => line < lastRecord) };
}

/** Porta "leitor de tabela" para o motor de importação do núcleo. */
export const xlsxTableReader = Object.freeze({ format: 'xlsx', read: (content) => parseXlsx(content) });
