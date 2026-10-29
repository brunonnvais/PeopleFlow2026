// ADAPTADOR 1.1-G — Pacote .zip do download do portal do eSocial → arquivos XML para a checagem (Bruno, 29/10; resposta da Meire,
// 28/10: o download vem em .zip e traz TODOS os eventos do período). Só os XML são lidos, em qualquer pasta; .zip dentro de .zip
// é recusado (o cifrado, pelo leitor do .zip). Os eventos comparados (S-2200, S-2299, S-1200) seguem para o núcleo; os demais são
// ignorados e contados por tipo, sem passar pelo leitor completo. Nada é gravado; o conteúdo nunca vai para o log.
// 1.1-G2 (Meire e Bruno, 30/10): o mês vem em MAIS DE UM .zip — até 10 .zip do mesmo mês numa comparação única, com os limites
// medidos no pacote real de agosto (plano docs/planos/1.1-g2-esocial-varios-zips.md). Recusas dizem o limite e o valor
// encontrado, citando o .zip pela posição (nunca nome de arquivo nem conteúdo).
import { ValidationError } from '../../core/shared/errors.js';
import { eventCodeOf } from '../../core/esocial/esocial-event-model.js';
import { MAX_PACKAGE_EVENTS, MAX_PACKAGE_EVENT_BYTES } from '../../core/esocial/esocial-preview-service.js';
import { safeFileName } from '../../core/import/input-contract.js';
import { declaredEntryCount, formatCount, formatKilobytes, formatMegabytes, listZipEntries, zipLabel } from '../zip/zip-reader.js';
import { MAX_XML_FILE_BYTES, decodeXmlBytes } from './xml-bytes.js';
import { eventElementOf, packageTriage } from './esocial-xml-reader.js';

/**
 * [DECISÃO TÉCNICA DE SEGURANÇA] limites do envio de pacotes — aprovados pelo Bruno (30/10) com a medição do pacote real de
 * agosto (2 .zip, 38,6 MB, 9.900 arquivos, 77 MB descompactados, maior XML 143 KB) e a estimativa de setembro (~45 mil XML).
 * Tamanhos descompactados, exceto os dos próprios .zip.
 */
export const PACKAGE_LIMITS = Object.freeze({
  zips: 10,
  zipBytes: 100 * 1024 * 1024,
  requestBytes: 250 * 1024 * 1024,
  entries: 60_000,
  entryBytes: 1024 * 1024,
  totalBytes: 700 * 1024 * 1024,
  comparedFiles: MAX_PACKAGE_EVENTS,
  comparedBytes: MAX_PACKAGE_EVENT_BYTES,
});
/** Rótulo dos arquivos do .zip que não são XML (contados junto com os ignorados). */
export const NOT_XML = 'não XML';

const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const isXmlName = (name) => /\.xml$/i.test(name);
/** Nome para o relatório: só o nome do arquivo, sem a pasta do .zip (safeFileName), tratado como texto não confiável. */
const reportName = (name) => safeFileName(name.replace(/\\/g, '/'));
/** 1.1-G2 (P-147): mês de apuração do S-1200 (competência da folha), lido só para dizer de que mês é cada .zip. */
const PAYROLL_PERIOD = /<(?:[A-Za-z_][\w.-]{0,40}:)?perApur>\s*(\d{4}-\d{2})\s*</;
const tooLarge = (message) => new ValidationError('package-limit', message, { field: 'arquivo' });
/** "2026-08" → "08/2026" */
export const competenceLabel = (month) => `${month.slice(5, 7)}/${month.slice(0, 4)}`;

/**
 * Confere quantidade e tamanho dos .zip de um envio (antes de ler qualquer um). Também usado pela rota, antes de receber o corpo.
 * @param {number[]} sizes tamanho de cada .zip, na ordem do envio
 */
export function checkPackageSizes(sizes) {
  if (sizes.length > PACKAGE_LIMITS.zips) {
    throw tooLarge(`O envio tem ${formatCount(sizes.length)} arquivos .zip; limite ${formatCount(PACKAGE_LIMITS.zips)}.`);
  }

  sizes.forEach((size, index) => {
    if (size > PACKAGE_LIMITS.zipBytes) {
      const { subject } = zipLabel(sizes.length > 1 ? index + 1 : null);
      throw tooLarge(`${subject} tem ${formatMegabytes(size)}; limite ${formatMegabytes(PACKAGE_LIMITS.zipBytes)}.`);
    }
  });
  const total = sizes.reduce((sum, size) => sum + size, 0);
  if (total > PACKAGE_LIMITS.requestBytes) {
    throw tooLarge(`O envio tem ${formatMegabytes(total)}; limite ${formatMegabytes(PACKAGE_LIMITS.requestBytes)}.`);
  }
}

/** O mês mais frequente; empate → o mais recente (P-147). */
function predominant(months) {
  let best = null;
  for (const [month, count] of months) {
    if (!best || count > best[1] || (count === best[1] && month > best[0])) best = [month, count];
  }

  return best?.[0] ?? null;
}

/**
 * Um .zip do portal (como na 1.1-G).
 * @param {Buffer} buffer
 */
export function readEsocialPackage(buffer) {
  return readEsocialPackages([buffer]);
}

/**
 * 1.1-G2: os .zip de um mesmo mês, numa comparação única.
 * @param {Buffer[]} buffers
 * @returns {{ files: { fileName: string, content: string }[], ignored: Record<string, number>, competence: string|null }}
 */
export function readEsocialPackages(buffers) {
  checkPackageSizes(buffers.map((buffer) => buffer.length));
  const several = buffers.length > 1;
  const ordinalOf = (index) => (several ? index + 1 : null);

  // 1º: só os índices (nada descompactado) — quantidade (pelo fim do índice, antes de listar) e tamanho declarado do envio
  if (several) {
    const entries = buffers.reduce((sum, buffer) => sum + declaredEntryCount(buffer), 0);
    if (entries > PACKAGE_LIMITS.entries) {
      throw tooLarge(`O envio tem ${formatCount(entries)} arquivos; limite ${formatCount(PACKAGE_LIMITS.entries)}.`);
    }
  }

  const listed = buffers.map((buffer, index) =>
    listZipEntries(buffer, {
      maxEntries: PACKAGE_LIMITS.entries,
      maxEntryBytes: PACKAGE_LIMITS.entryBytes,
      maxTotalBytes: PACKAGE_LIMITS.totalBytes,
      ordinal: ordinalOf(index),
    }),
  );
  if (several) {
    const total = listed.reduce((sum, list) => sum + list.reduce((size, entry) => size + entry.size, 0), 0);
    if (total > PACKAGE_LIMITS.totalBytes) {
      throw tooLarge(`O envio tem ${formatMegabytes(total)} descompactados; limite ${formatMegabytes(PACKAGE_LIMITS.totalBytes)}.`);
    }
  }

  // 2º: um arquivo por vez
  const files = [];
  const ignored = {};
  const competences = [];
  let comparedCount = 0;
  let comparedBytes = 0;
  const count = (type) => {
    ignored[type] = (ignored[type] ?? 0) + 1;
  };

  listed.forEach((entries, index) => {
    const label = zipLabel(ordinalOf(index));
    const months = new Map();
    for (const entry of entries) {
      if (entry.directory) continue;
      if (/\.zip$/i.test(entry.name)) throw nested();
      if (!isXmlName(entry.name)) {
        // um .zip disfarçado com outro nome também é recusado (assinatura do arquivo)
        if (entry.size >= 4 && entry.read().subarray(0, 4).equals(ZIP_SIGNATURE)) throw nested();
        count(NOT_XML);
        continue;
      }

      const bytes = entry.read();
      if (bytes.subarray(0, 4).equals(ZIP_SIGNATURE)) throw nested(); // .zip com nome de .xml
      // revisão: separação nos bytes (latin1) e conservadora — na dúvida, vai para o leitor completo (packageTriage)
      const text = bytes.toString('latin1');
      const triage = packageTriage(text);
      if (triage.ignored) {
        count(eventCodeOf(triage.ignored)); // ignorado sem erro (e sem exigir UTF-8): não passa pelo leitor completo
        continue;
      }

      // para o leitor completo (comparados, ou o que ele vai apontar como erro/ignorado): mesmos 100 KB e UTF-8 dos soltos
      if (bytes.length > MAX_XML_FILE_BYTES) {
        throw tooLarge(
          `Um evento S-2200, S-2299 ou S-1200 ${label.of} tem ${formatKilobytes(bytes.length)}; limite ${formatKilobytes(MAX_XML_FILE_BYTES)}.`,
        );
      }

      if (eventElementOf(text) === 'evtRemun') {
        const month = PAYROLL_PERIOD.exec(text)?.[1];
        if (month) months.set(month, (months.get(month) ?? 0) + 1);
      }

      // 1.1-G2: passou do limite, continua só contando (a recusa diz o total encontrado); nada mais é guardado
      comparedCount += 1;
      comparedBytes += bytes.length;
      if (comparedCount <= PACKAGE_LIMITS.comparedFiles && comparedBytes <= PACKAGE_LIMITS.comparedBytes) {
        const fileName = reportName(entry.name);
        files.push({ fileName, content: decodeXmlBytes(bytes, fileName) });
      }
    }

    competences.push(predominant(months));
  });

  if (comparedCount > PACKAGE_LIMITS.comparedFiles) {
    throw tooLarge(
      `O envio tem ${formatCount(comparedCount)} eventos S-2200, S-2299 e S-1200; limite ${formatCount(PACKAGE_LIMITS.comparedFiles)}.`,
    );
  }

  if (comparedBytes > PACKAGE_LIMITS.comparedBytes) {
    throw tooLarge(
      `Os eventos S-2200, S-2299 e S-1200 do envio têm ${formatMegabytes(comparedBytes)}; limite ${formatMegabytes(PACKAGE_LIMITS.comparedBytes)}.`,
    );
  }

  // 1.1-G2 (P-147): .zip de meses diferentes não entram na mesma comparação; .zip sem S-1200 não tem mês e não recusa
  const known = competences.map((month, index) => [index, month]).filter(([, month]) => month);
  if (new Set(known.map(([, month]) => month)).size > 1) {
    const list = known.map(([index, month]) => `${index + 1}º: ${competenceLabel(month)}`).join('; ');
    throw new ValidationError('package-months', `Os .zip são de meses diferentes (${list}). Envie só os .zip de um mesmo mês.`, {
      field: 'arquivo',
    });
  }

  if (files.length === 0) {
    // QA da 1.1-G: diz o que havia no .zip (por tipo, como na tela: códigos S-xxxx primeiro, "não XML" no fim)
    const found = Object.entries(ignored)
      .sort(([a], [b]) => Number(!a.startsWith('S-')) - Number(!b.startsWith('S-')) || a.localeCompare(b, 'pt-BR'))
      .map(([type, total]) => `${type}: ${total.toLocaleString('pt-BR')}`)
      .join('; ');
    throw new ValidationError(
      'package-without-events',
      `${several ? 'Os .zip não têm' : 'O .zip não tem'} eventos S-2200, S-2299 nem S-1200 para comparar.${found ? ` Ignorados: ${found}.` : ''}`,
      { field: 'arquivo' },
    );
  }

  return { files, ignored, competence: known[0]?.[1] ?? null };
}

function nested() {
  return new ValidationError('zip-nested', '.zip dentro de .zip não é aceito. Envie o pacote do portal como ele vem.', {
    field: 'arquivo',
  });
}
