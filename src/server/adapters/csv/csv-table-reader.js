// ADAPTADOR F40 — CSV (RFC 4180) → tabela (cabeçalho + registros com a linha física). O núcleo não conhece a sintaxe do arquivo.
// Sem dependência: aspas, "" escapado, quebra dentro de aspas, CRLF/LF/CR, BOM, separador vírgula ou ponto e vírgula (Excel pt-BR).
// [ASSUNÇÃO TÉCNICA TEMPORÁRIA] substituível pelo leitor do padrão da casa; Excel continua pendente (T-06).
import { ValidationError } from '../../core/shared/errors.js';

/** Escolhe o separador pela linha de cabeçalho: ';' se houver mais ';' que ','. */
export function detectDelimiter(text) {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  return (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
}

/**
 * @param {string} text
 * @param {{ delimiter?: ',' | ';' }} [options]
 * @returns {{ header: string[], records: { line: number, values: string[] }[], blankLines: number[] }}
 */
export function parseCsv(text, { delimiter } = {}) {
  const content = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const separator = delimiter ?? detectDelimiter(content);
  const records = [];
  const blankLines = [];
  let values = [];
  let field = '';
  let inQuotes = false;
  let fieldWasQuoted = false;
  let line = 1;
  let recordLine = 1;

  const endField = () => {
    values.push(fieldWasQuoted ? field : field.trim());
    field = '';
    fieldWasQuoted = false;
  };

  const endRecord = () => {
    endField();
    if (values.length === 1 && values[0] === '') {
      blankLines.push(recordLine);
    } else {
      records.push({ line: recordLine, values });
    }

    values = [];
  };

  for (let index = 0; index < content.length; index += 1) {
    const char = content[index];
    if (inQuotes) {
      if (char === '"' && content[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        // Quebra dentro de aspas (LF, CRLF ou CR sozinho) avança a contagem de linhas físicas.
        if (char === '\n' || (char === '\r' && content[index + 1] !== '\n')) {
          line += 1;
        }

        field += char;
      }
    } else if (fieldWasQuoted && char !== separator && char !== '\n' && char !== '\r') {
      // Depois da aspa de fechamento só pode vir espaço, separador ou fim de linha.
      if (char !== ' ' && char !== '\t') {
        throw new ValidationError('csv-malformed', 'Arquivo CSV inválido: texto depois da aspa de fechamento.', { line: recordLine });
      }
    } else if (char === '"' && field.trim() === '') {
      inQuotes = true;
      fieldWasQuoted = true;
      field = '';
    } else if (char === separator) {
      endField();
    } else if (char === '\r' && content[index + 1] === '\n') {
      // CRLF: o \n fecha o registro.
    } else if (char === '\n' || char === '\r') {
      endRecord();
      line += 1;
      recordLine = line;
    } else {
      field += char;
    }
  }

  if (inQuotes) {
    throw new ValidationError('csv-malformed', 'Arquivo CSV inválido: aspas sem fechamento.', { line: recordLine });
  }

  if (field !== '' || values.length > 0) {
    endRecord();
  }

  const [headerRecord, ...dataRecords] = records;
  if (!headerRecord) {
    throw new ValidationError('empty-file', 'O arquivo não tem cabeçalho.', { field: 'arquivo' });
  }

  return { header: headerRecord.values, records: dataRecords, blankLines };
}

/** Porta "leitor de tabela" para o motor de importação do núcleo. */
export const csvTableReader = Object.freeze({ format: 'csv', read: (content) => parseCsv(content) });
