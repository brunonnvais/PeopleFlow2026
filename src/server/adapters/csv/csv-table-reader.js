// ADAPTADOR F40 — CSV (RFC 4180) → tabela (cabeçalho + registros com o número da linha). O núcleo não conhece a sintaxe
// do arquivo. Sem dependência. [ASSUNÇÃO TÉCNICA TEMPORÁRIA] substituível pelo leitor do padrão da casa; Excel: T-06.
// Regras da fase A (plano docs/planos/f40-importador.md, cuidados 4, 5 e 7):
// - bytes em UTF-8 ESTRITO, com ou sem BOM (decodeCsvBytes); qualquer outra codificação é recusada;
// - separador ";" (Excel em pt-BR); cabeçalho com "," e sem ";" é recusado com mensagem clara;
// - campo entre aspas pode ter ";", aspas duplicadas ("") e quebra de linha; texto depois da aspa de fechamento e aspas
//   sem fechamento são erro;
// - numeração como no Excel: linha 1 = cabeçalho, linha 2 = primeiro registro; uma quebra de linha dentro de aspas não
//   muda a numeração (o Excel mostra o registro numa linha só); linhas em branco contam.
import { ValidationError } from '../../core/shared/errors.js';

const SEPARATOR = ';';
const NOT_UTF8 = 'Salve o arquivo como CSV UTF-8.';
const decoder = new TextDecoder('utf-8', { fatal: true }); // ignoreBOM=false: o BOM do início é removido

/**
 * Bytes do arquivo enviado → texto. Nunca confia na tela: confere a codificação aqui também.
 * @param {Uint8Array} bytes
 */
export function decodeCsvBytes(bytes) {
  try {
    return decoder.decode(bytes);
  } catch {
    throw new ValidationError('not-utf8', NOT_UTF8, { field: 'arquivo' });
  }
}

/** Primeira linha do arquivo (o cabeçalho), sem o BOM. */
function headerLine(content) {
  const end = content.search(/\r|\n/);
  return end === -1 ? content : content.slice(0, end);
}

/**
 * @param {string} text
 * @returns {{ header: string[], records: { line: number, values: string[] }[], blankLines: number[] }}
 */
export function parseCsv(text) {
  const content = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const firstLine = headerLine(content);
  if (firstLine.includes(',') && !firstLine.includes(SEPARATOR)) {
    throw new ValidationError(
      'wrong-delimiter',
      'O arquivo usa vírgula como separador. Salve como CSV com ponto e vírgula (;), o padrão do Excel em português.',
      { field: 'arquivo' },
    );
  }

  const records = [];
  const blankLines = [];
  let values = [];
  let field = '';
  let inQuotes = false;
  let fieldWasQuoted = false;
  let line = 1; // número da linha como no Excel (um registro por linha)

  const endField = () => {
    values.push(fieldWasQuoted ? field : field.trim());
    field = '';
    fieldWasQuoted = false;
  };

  const endRecord = () => {
    endField();
    if (values.length === 1 && values[0] === '') {
      blankLines.push(line);
    } else {
      records.push({ line, values });
    }

    values = [];
    line += 1;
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
        field += char; // quebra de linha dentro de aspas faz parte do campo e não muda a numeração
      }
    } else if (fieldWasQuoted && char !== SEPARATOR && char !== '\n' && char !== '\r') {
      // Depois da aspa de fechamento só pode vir espaço, separador ou fim de linha.
      if (char !== ' ' && char !== '\t') {
        throw new ValidationError('csv-malformed', `Arquivo CSV inválido na linha ${line}: texto depois da aspa de fechamento.`, {
          line,
        });
      }
    } else if (char === '"' && field.trim() === '') {
      inQuotes = true;
      fieldWasQuoted = true;
      field = '';
    } else if (char === SEPARATOR) {
      endField();
    } else if (char === '\r' && content[index + 1] === '\n') {
      // CRLF: o \n fecha o registro.
    } else if (char === '\n' || char === '\r') {
      endRecord();
    } else {
      field += char;
    }
  }

  if (inQuotes) {
    throw new ValidationError('csv-malformed', `Arquivo CSV inválido na linha ${line}: aspas sem fechamento.`, { line });
  }

  if (field !== '' || values.length > 0) {
    endRecord();
  }

  const [headerRecord, ...dataRecords] = records;
  if (!headerRecord || headerRecord.line !== 1) {
    throw new ValidationError('empty-file', 'O arquivo não tem cabeçalho na linha 1.', { field: 'arquivo' });
  }

  return { header: headerRecord.values, records: dataRecords, blankLines };
}

/** Porta "leitor de tabela" para o motor de importação do núcleo. */
export const csvTableReader = Object.freeze({ format: 'csv', read: (content) => parseCsv(content) });
