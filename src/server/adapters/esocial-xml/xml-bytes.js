// ADAPTADOR F41 — bytes de um XML enviado → texto. Confere a codificação NO SERVIDOR (nunca confia na tela): UTF-8 estrito,
// com ou sem BOM; declaração <?xml ... encoding="..."?> diferente de UTF-8 é recusada. Tamanho por arquivo: limite técnico.
import { ValidationError } from '../../core/shared/errors.js';

/** [DECISÃO TÉCNICA DE SEGURANÇA] tamanho máximo de cada XML enviado (um evento do eSocial tem poucos KB). */
export const MAX_XML_FILE_BYTES = 100 * 1024;

const decoder = new TextDecoder('utf-8', { fatal: true }); // ignoreBOM=false: o BOM do início é removido
const DECLARED_ENCODING = /^\s*<\?xml\b[^>]*\bencoding\s*=\s*["']([^"']+)["']/i;

/**
 * @param {Uint8Array} bytes
 * @param {string} fileName nome já tratado (texto não confiável), só para a mensagem
 */
export function decodeXmlBytes(bytes, fileName) {
  let text;
  try {
    text = decoder.decode(bytes);
  } catch {
    throw new ValidationError('not-utf8', `O arquivo "${fileName}" não está em UTF-8. Salve o XML em UTF-8.`, { field: 'arquivos' });
  }

  const declared = DECLARED_ENCODING.exec(text)?.[1];
  if (declared && !/^utf-?8$/i.test(declared.trim())) {
    throw new ValidationError('not-utf8', `O arquivo "${fileName}" declara outra codificação. Salve o XML em UTF-8.`, {
      field: 'arquivos',
    });
  }

  return text;
}
