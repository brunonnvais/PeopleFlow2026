// b3 — Planilhas .xlsx FICTÍCIAS para os testes, montadas em memória com a mesma biblioteca do leitor (SheetJS).
// Cada célula pode ser texto/número simples ou um objeto de célula da SheetJS (fórmula, formato de data, erro).
import * as XLSX from 'xlsx';

/**
 * @param {unknown[][]} rows linhas da 1ª aba (a 1ª é o cabeçalho)
 * @param {{ merges?: string[], date1904?: boolean, extraSheets?: Record<string, unknown[][]> }} [options]
 *   merges em notação do Excel (ex.: "B3:B4").
 * @returns {Buffer}
 */
export function buildXlsx(rows, { merges = [], date1904 = false, extraSheets = {} } = {}) {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  if (merges.length > 0) sheet['!merges'] = merges.map((range) => XLSX.utils.decode_range(range));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Colaboradores');
  for (const [name, extra] of Object.entries(extraSheets)) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(extra), name);
  if (date1904) book.Workbook = { ...(book.Workbook ?? {}), WBProps: { date1904: true } };
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
}

/** Fórmula com o valor que o Excel teria salvo (v) — ou sem valor salvo, quando `value` é undefined. */
export const formula = (expression, value) =>
  value === undefined ? { t: 'n', f: expression } : { t: typeof value === 'number' ? 'n' : 's', f: expression, v: value };

/**
 * Troca o XML da 1ª aba (ex.: célula com fórmula sem valor salvo, como gravam outros programas; a SheetJS não escreve isso).
 * @param {Buffer} bytes @param {(xml: string) => string} transform
 */
export function withSheetXml(bytes, transform) {
  const container = XLSX.CFB.read(bytes, { type: 'buffer' });
  const entry = XLSX.CFB.find(
    container,
    container.FullPaths.find((path) => path.endsWith('worksheets/sheet1.xml')),
  );
  entry.content = Buffer.from(transform(Buffer.from(entry.content).toString('utf8')));
  return XLSX.CFB.write(container, { type: 'buffer', fileType: 'zip' });
}

/** Número com formato de data (como o Excel guarda uma data digitada). */
export const dateCell = (serial) => ({ t: 'n', v: serial, z: 'dd/mm/yyyy' });
