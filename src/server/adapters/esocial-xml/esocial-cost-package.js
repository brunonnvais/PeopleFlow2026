// ADAPTADOR 1.2-esocial-custo — Envio do DP (um ou mais .zip do portal do eSocial, ou XML soltos) → eventos do custo de
// pessoal. Um arquivo por vez (o .zip é lido do índice e cada XML é descompactado sob demanda, com as proteções do leitor de
// .zip da 1.1-G). Usa só S-1200, S-1010, S-5001, S-5003, S-5011 e S-3000; os demais são contados por tipo e ignorados. XML
// inválido (estrutura ou XSD oficial) vai para a lista de rejeitados com o motivo, sem derrubar o resto. Nada é gravado em
// disco; o XML não é guardado (só o nome do pacote e o SHA-256); o conteúdo nunca vai para o log.
import { createHash } from 'node:crypto';
import { ValidationError } from '../../core/shared/errors.js';
import { eventCodeOf } from '../../core/esocial/esocial-event-model.js';
import { safeFileName } from '../../core/import/input-contract.js';
import { formatCount, formatKilobytes, formatMegabytes, listZipEntries } from '../zip/zip-reader.js';
import { decodeXmlBytes } from './xml-bytes.js';
import { eventElementOf, parseEsocialEvent } from './esocial-xml-reader.js';
import { COST_EVENTS, parseCostEvent } from './esocial-cost-reader.js';
import { eventXmlOf, validateEsocialXsd } from './esocial-xsd.js';

/**
 * [DECISÃO TÉCNICA DE SEGURANÇA] limites do envio; o total do envio é configurável (PF_COST_MAX_UPLOAD_MB). Os demais seguem a
 * medição do pacote real de agosto (1.1-G2: 9.900 arquivos, maior XML 143 KB) com folga para ~45 mil XML.
 */
export const COST_PACKAGE_LIMITS = Object.freeze({
  files: 20,
  entries: 60_000,
  entryBytes: 1024 * 1024,
  totalBytes: 900 * 1024 * 1024,
  xmlBytes: 512 * 1024,
});
export const NOT_XML = 'não XML';

const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const tooLarge = (message) => new ValidationError('package-limit', message, { field: 'arquivo' });
const nested = () =>
  new ValidationError('zip-nested', '.zip dentro de .zip não é aceito. Envie o pacote do portal como ele vem.', { field: 'arquivo' });
const reportName = (name) => safeFileName(String(name).replace(/\\/g, '/'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/**
 * @param {{ name: string, bytes: Buffer }[]} uploads
 * @param {{ maxUploadBytes: number, onProgress?: (done: number, total: number, phase: string) => void,
 *           validateXsd?: typeof validateEsocialXsd }} options
 * @returns {Promise<{ packages: { name: string, sha256: string, bytes: number }[], events: object[], ignored: Record<string, number>,
 *           counts: Record<string, number>, rejected: { file: string, reason: string }[], withoutSchema: number, files: number }>}
 */
export async function readCostPackage(uploads, { maxUploadBytes, onProgress = () => {}, validateXsd = validateEsocialXsd }) {
  if (uploads.length === 0)
    throw new ValidationError('required', 'Envie ao menos um .zip ou XML do portal do eSocial.', { field: 'arquivo' });
  if (uploads.length > COST_PACKAGE_LIMITS.files) {
    throw tooLarge(`O envio tem ${formatCount(uploads.length)} arquivos; limite ${formatCount(COST_PACKAGE_LIMITS.files)} (.zip ou XML).`);
  }

  const sent = uploads.reduce((sum, upload) => sum + upload.bytes.length, 0);
  if (sent > maxUploadBytes) throw tooLarge(`O envio tem ${formatMegabytes(sent)}; limite ${formatMegabytes(maxUploadBytes)}.`);

  // 1º: os índices de todos os .zip (nada descompactado): quantidade e tamanho declarados
  const sources = uploads.map((upload, index) => {
    const isZip = upload.bytes.subarray(0, 4).equals(ZIP_SIGNATURE);
    const entries = isZip
      ? listZipEntries(upload.bytes, {
          maxEntries: COST_PACKAGE_LIMITS.entries,
          maxEntryBytes: COST_PACKAGE_LIMITS.entryBytes,
          maxTotalBytes: COST_PACKAGE_LIMITS.totalBytes,
          ordinal: uploads.length > 1 ? index + 1 : null,
        }).filter((entry) => !entry.directory)
      : [{ name: upload.name, size: upload.bytes.length, read: () => upload.bytes }];
    return { upload, entries };
  });
  const total = sources.reduce((sum, source) => sum + source.entries.length, 0);
  if (total > COST_PACKAGE_LIMITS.entries) {
    throw tooLarge(`O envio tem ${formatCount(total)} arquivos; limite ${formatCount(COST_PACKAGE_LIMITS.entries)}.`);
  }

  const declared = sources.reduce((sum, source) => sum + source.entries.reduce((size, entry) => size + entry.size, 0), 0);
  if (declared > COST_PACKAGE_LIMITS.totalBytes) {
    throw tooLarge(`O envio tem ${formatMegabytes(declared)} descompactados; limite ${formatMegabytes(COST_PACKAGE_LIMITS.totalBytes)}.`);
  }

  // 2º: um arquivo por vez
  const ignored = {};
  const counts = {};
  const rejected = [];
  const parsed = [];
  const terminations = [];
  const admissions = [];
  let done = 0;
  const bump = (bag, key) => {
    bag[key] = (bag[key] ?? 0) + 1;
  };
  for (const { entries } of sources) {
    for (const entry of entries) {
      done += 1;
      if (done % 500 === 0) onProgress(done, total, 'leitura');
      const file = reportName(entry.name);
      if (/\.zip$/i.test(entry.name)) throw nested();
      const bytes = entry.read();
      if (bytes.subarray(0, 4).equals(ZIP_SIGNATURE)) throw nested();
      if (!/\.xml$/i.test(entry.name) && !/^\s*</.test(bytes.subarray(0, 64).toString('latin1'))) {
        bump(ignored, NOT_XML);
        continue;
      }

      const element = eventElementOf(bytes.toString('latin1'));
      if (!element || !Object.hasOwn(COST_EVENTS, element)) {
        bump(ignored, element ? eventCodeOf(element) : 'sem evento');
        // S-2299 e S-2200 continuam ignorados no custo, mas ficam como referência: quem ficou fora do cadastro foi desligado
        // no pacote? (S-2299); data de admissão para o desempate de vínculos (S-2200). Só CPF, matrícula e data.
        if ((element === 'evtDeslig' || element === 'evtAdmissao') && bytes.length <= COST_PACKAGE_LIMITS.xmlBytes) {
          try {
            const event = parseEsocialEvent(decodeXmlBytes(bytes, file));
            (element === 'evtDeslig' ? terminations : admissions).push({
              cpf: event.cpf,
              registration: event.registration,
              date: event.terminationDate ?? event.admissionDate ?? null,
            });
          } catch (error) {
            if (!(error instanceof ValidationError)) throw error; // referência: o inválido só não entra
          }
        }

        continue;
      }

      bump(counts, COST_EVENTS[element]);
      if (bytes.length > COST_PACKAGE_LIMITS.xmlBytes) {
        rejected.push({
          file,
          reason: `XML com ${formatKilobytes(bytes.length)}; limite ${formatKilobytes(COST_PACKAGE_LIMITS.xmlBytes)}.`,
        });
        continue;
      }

      try {
        const text = decodeXmlBytes(bytes, file);
        const event = parseCostEvent(text);
        parsed.push({ file, event, xml: eventXmlOf(text) });
      } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        rejected.push({ file, reason: error.message });
      }
    }
  }

  onProgress(total, total, 'leitura');
  // 3º: XSD oficial, em lotes por evento e versão
  onProgress(0, parsed.length, 'esquema');
  const verdicts = await validateXsd(
    parsed.map((item, index) => ({
      key: String(index),
      element: item.event.element,
      version: /\/(v_S_\d{2}_\d{2}_\d{2})$/.exec(item.event.namespace ?? '')?.[1] ?? null,
      xml: item.xml,
    })),
  );
  const events = [];
  let withoutSchema = 0;
  parsed.forEach((item, index) => {
    const verdict = verdicts.get(String(index));
    if (verdict === 'sem-esquema') withoutSchema += 1;
    if (verdict && verdict !== 'sem-esquema') {
      rejected.push({ file: item.file, reason: `Fora do XSD oficial do eSocial: ${verdict}` });
      return;
    }

    events.push(item.event);
  });
  onProgress(parsed.length, parsed.length, 'esquema');

  return {
    packages: uploads.map((upload) => ({ name: reportName(upload.name), sha256: sha256(upload.bytes), bytes: upload.bytes.length })),
    events,
    ignored,
    counts,
    rejected,
    withoutSchema,
    files: total,
    terminations,
    admissions,
  };
}
