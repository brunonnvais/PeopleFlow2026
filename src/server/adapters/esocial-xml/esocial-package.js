// ADAPTADOR 1.1-G — Pacote .zip do download do portal do eSocial → arquivos XML para a checagem (Bruno, 29/10; resposta da Meire,
// 28/10: o download vem em .zip e traz TODOS os eventos do período). Só os XML são lidos, em qualquer pasta; .zip dentro de .zip
// é recusado (o cifrado, pelo leitor do .zip). Os eventos comparados (S-2200, S-2299, S-1200) seguem para o núcleo, com os
// mesmos limites dos XML soltos (1.000 arquivos, 100 KB cada, 20 MB no total); os demais são ignorados e contados por tipo, sem
// passar pelo leitor completo. Nada é gravado; o conteúdo nunca vai para o log.
import { ValidationError } from '../../core/shared/errors.js';
import { eventCodeOf } from '../../core/esocial/esocial-event-model.js';
import { MAX_CHECK_TOTAL_BYTES, MAX_FILES_PER_CHECK } from '../../core/esocial/esocial-preview-service.js';
import { safeFileName } from '../../core/import/input-contract.js';
import { listZipEntries } from '../zip/zip-reader.js';
import { MAX_XML_FILE_BYTES, decodeXmlBytes } from './xml-bytes.js';
import { packageTriage } from './esocial-xml-reader.js';

/**
 * [ASSUNÇÃO TÉCNICA TEMPORÁRIA] limites do .zip inteiro (plano 1.1-G, seção 6), até medir o .zip de um mês real da Meire.
 * Tamanhos descompactados, exceto o do próprio .zip.
 */
export const PACKAGE_LIMITS = Object.freeze({
  zipBytes: 50 * 1024 * 1024,
  entries: 20_000,
  entryBytes: 1024 * 1024,
  totalBytes: 200 * 1024 * 1024,
});
/** Rótulo dos arquivos do .zip que não são XML (contados junto com os ignorados). */
export const NOT_XML = 'não XML';

const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const isXmlName = (name) => /\.xml$/i.test(name);
/** Nome para o relatório: só o nome do arquivo, sem a pasta do .zip (safeFileName), tratado como texto não confiável. */
const reportName = (name) => safeFileName(name.replace(/\\/g, '/'));

/**
 * @param {Buffer} buffer o .zip
 * @returns {{ files: { fileName: string, content: string }[], ignored: Record<string, number> }}
 */
export function readEsocialPackage(buffer) {
  if (buffer.length > PACKAGE_LIMITS.zipBytes) {
    throw new ValidationError('package-too-large', `O .zip passa de ${PACKAGE_LIMITS.zipBytes / 1024 / 1024} MB.`, { field: 'arquivo' });
  }

  const entries = listZipEntries(buffer, {
    maxEntries: PACKAGE_LIMITS.entries,
    maxEntryBytes: PACKAGE_LIMITS.entryBytes,
    maxTotalBytes: PACKAGE_LIMITS.totalBytes,
  });
  const files = [];
  const ignored = {};
  let comparedBytes = 0;
  const count = (type) => {
    ignored[type] = (ignored[type] ?? 0) + 1;
  };

  for (const entry of entries) {
    if (entry.directory) continue;
    if (/\.zip$/i.test(entry.name)) throw nested();
    if (!isXmlName(entry.name)) {
      // um .zip disfarçado com outro nome também é recusado (assinatura do arquivo)
      if (entry.size >= 4 && entry.read().subarray(0, 4).equals(ZIP_SIGNATURE)) throw nested();
      count(NOT_XML);
      continue;
    }

    const fileName = reportName(entry.name);
    const bytes = entry.read();
    if (bytes.subarray(0, 4).equals(ZIP_SIGNATURE)) throw nested(); // .zip com nome de .xml
    // revisão: separação nos bytes (latin1) e conservadora — na dúvida, vai para o leitor completo (packageTriage)
    const triage = packageTriage(bytes.toString('latin1'));
    if (triage.ignored) {
      count(eventCodeOf(triage.ignored)); // ignorado sem erro (e sem exigir UTF-8): não passa pelo leitor completo
      continue;
    }

    // para o leitor completo (comparados, ou o que ele vai apontar como erro/ignorado): mesmos limites e UTF-8 dos soltos
    if (bytes.length > MAX_XML_FILE_BYTES) {
      throw new ValidationError('file-too-large', `O arquivo "${fileName}" do .zip passa de 100 KB.`, { field: 'arquivo' });
    }

    comparedBytes += bytes.length;
    files.push({ fileName, content: decodeXmlBytes(bytes, fileName) });
    if (files.length > MAX_FILES_PER_CHECK) {
      throw new ValidationError(
        'file-count',
        `O .zip tem mais de ${MAX_FILES_PER_CHECK.toLocaleString('pt-BR')} eventos S-2200, S-2299 e S-1200. Baixe um período menor no portal.`,
        { field: 'arquivo' },
      );
    }

    if (comparedBytes > MAX_CHECK_TOTAL_BYTES) {
      throw new ValidationError(
        'total-too-large',
        'Os eventos S-2200, S-2299 e S-1200 do .zip passam de 20 MB no total. Baixe um período menor no portal.',
        { field: 'arquivo' },
      );
    }
  }

  if (files.length === 0) {
    // QA da 1.1-G: diz o que havia no .zip (por tipo, como na tela: códigos S-xxxx primeiro, "não XML" no fim)
    const found = Object.entries(ignored)
      .sort(([a], [b]) => Number(!a.startsWith('S-')) - Number(!b.startsWith('S-')) || a.localeCompare(b, 'pt-BR'))
      .map(([type, total]) => `${type}: ${total.toLocaleString('pt-BR')}`)
      .join('; ');
    throw new ValidationError(
      'package-without-events',
      `O .zip não tem eventos S-2200, S-2299 nem S-1200 para comparar.${found ? ` Ignorados: ${found}.` : ''}`,
      { field: 'arquivo' },
    );
  }

  return { files, ignored };
}

function nested() {
  return new ValidationError('zip-nested', '.zip dentro de .zip não é aceito. Envie o pacote do portal como ele vem.', {
    field: 'arquivo',
  });
}
