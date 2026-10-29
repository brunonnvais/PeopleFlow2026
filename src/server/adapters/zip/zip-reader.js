// ADAPTADOR 1.1-G — Leitura de um .zip em memória (o pacote do download do portal do eSocial), sem biblioteca nova: só o zlib do
// Node. [DECISÃO TÉCNICA DE SEGURANÇA] proteções contra .zip-bomba e arquivo forjado: limites de quantidade e de tamanho
// DECLARADO conferidos antes de descompactar; descompactação limitada ao tamanho declarado e conferida de novo (tamanho e CRC);
// só os métodos "guardado" (0) e "deflate" (8); cifrado, ZIP64 e .zip em partes recusados. Nada é gravado em disco: os nomes
// servem só para o relatório. O chamador decide o que ler (os arquivos são descompactados um a um, sob demanda).
import { crc32, inflateRawSync } from 'node:zlib';
import { ValidationError } from '../../core/shared/errors.js';

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const MAX_COMMENT = 0xffff;

const invalid = (message) => new ValidationError('zip-invalid', message, { field: 'arquivo' });
/** 1.1-G2: números nas mensagens (quantidade e tamanho encontrados x limite), em pt-BR. */
export const formatCount = (value) => value.toLocaleString('pt-BR');
// arredondado para cima (1 casa): um envio de 100 MB + 1 byte aparece como "100,1 MB", nunca igual ao limite
export const formatMegabytes = (bytes) => `${(Math.ceil((bytes / 1024 / 1024) * 10) / 10).toLocaleString('pt-BR')} MB`;
export const formatKilobytes = (bytes) => `${Math.ceil(bytes / 1024).toLocaleString('pt-BR')} KB`;
/** 1.1-G2: no envio com vários .zip, o .zip é citado pela posição ("2º .zip"), nunca pelo nome. */
export const zipLabel = (ordinal) =>
  ordinal ? { subject: `O ${ordinal}º .zip`, of: `do ${ordinal}º .zip` } : { subject: 'O .zip', of: 'do .zip' };
const zip64 = (label) =>
  invalid(
    `${label.subject} está no formato ZIP64 (usado com mais de 65.535 arquivos ou 4 GB), que não é aceito. Baixe o período em partes menores no portal.`,
  );
const corrupt = () => invalid('O .zip está corrompido ou incompleto. Baixe o pacote de novo no portal.');

/** Fim do diretório central (procurado de trás para a frente, depois do comentário opcional). */
function findEnd(buffer) {
  const stop = Math.max(0, buffer.length - 22 - MAX_COMMENT);
  for (let offset = buffer.length - 22; offset >= stop; offset -= 1) {
    if (buffer.readUInt32LE(offset) === EOCD) return offset;
  }

  return -1;
}

/**
 * 1.1-G2 (revisão): quantidade de arquivos declarada no fim do índice (pastas incluídas, como no limite de cada .zip), sem listar
 * nada — o envio com vários .zip é recusado pela soma antes de montar a lista de cada um. Não é .zip: 0 (a listagem recusa).
 * @param {Buffer} buffer
 */
export function declaredEntryCount(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) return 0;
  const end = findEnd(buffer);
  return end < 0 ? 0 : buffer.readUInt16LE(end + 10);
}

/**
 * Lista os arquivos do .zip (sem descompactar). Cada item traz `read()`, que descompacta e confere aquele arquivo.
 * @param {Buffer} buffer
 * @param {{ maxEntries: number, maxEntryBytes: number, maxTotalBytes: number, ordinal?: number }} limits tamanhos descompactados;
 *   ordinal: posição do .zip no envio, para as mensagens (1.1-G2)
 * @returns {{ name: string, directory: boolean, size: number, read: () => Buffer }[]}
 */
export function listZipEntries(buffer, { maxEntries, maxEntryBytes, maxTotalBytes, ordinal = null }) {
  const label = zipLabel(ordinal);
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) throw invalid('O arquivo enviado não é um .zip.');
  const end = findEnd(buffer);
  if (end < 0) throw invalid('O arquivo enviado não é um .zip.');
  const disk = buffer.readUInt16LE(end + 4);
  const centralDisk = buffer.readUInt16LE(end + 6);
  const count = buffer.readUInt16LE(end + 10);
  const centralSize = buffer.readUInt32LE(end + 12);
  const centralOffset = buffer.readUInt32LE(end + 16);
  if (disk !== 0 || centralDisk !== 0) throw invalid('.zip dividido em partes não é aceito. Envie o pacote inteiro.');
  if (count === 0xffff || centralOffset === 0xffffffff || centralSize === 0xffffffff) {
    throw zip64(label);
  }

  if (count > maxEntries) {
    throw invalid(`${label.subject} tem ${formatCount(count)} arquivos; limite ${formatCount(maxEntries)}.`);
  }

  if (centralOffset + centralSize > end) throw corrupt();

  const entries = [];
  const ranges = [];
  let total = 0;
  let offset = centralOffset;
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > end || buffer.readUInt32LE(offset) !== CENTRAL) throw corrupt();
    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const crc = buffer.readUInt32LE(offset + 16);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const size = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const nameBytes = buffer.subarray(offset + 46, offset + 46 + nameLength);
    // bit 11: nome em UTF-8; senão, CP437 (os nomes do portal são ASCII; latin1 basta para o relatório)
    const name = nameBytes.toString(flags & 0x800 ? 'utf8' : 'latin1');
    offset += 46 + nameLength + extraLength + commentLength;
    if (offset > end) throw corrupt();

    // revisão: só é pasta se estiver vazia (um "x.xml/" com dados não some em silêncio: vira arquivo e é contado)
    const directory = (name.endsWith('/') || name.endsWith('\\')) && size === 0 && compressedSize === 0;
    if (directory) {
      entries.push({ name, directory: true, size: 0, read: () => Buffer.alloc(0) });
      continue;
    }

    if (flags & 0x1) throw invalid('.zip cifrado (com senha) não é aceito. Envie o pacote sem senha.');
    if (method !== 0 && method !== 8) throw invalid('O .zip usa um método de compressão não suportado.');
    if (compressedSize === 0xffffffff || size === 0xffffffff) throw zip64(label);
    if (size > maxEntryBytes) {
      throw invalid(`Um arquivo ${label.of} tem ${formatKilobytes(size)} descompactado; limite ${formatKilobytes(maxEntryBytes)}.`);
    }

    // 1.1-G2: o total é conferido depois de ler o índice inteiro (só o índice, nada descompactado), para dizer o valor encontrado
    total += size;

    // onde estão os dados (cabeçalho local), conferido já na listagem: dentro da área de arquivos, antes do diretório central
    if (localOffset + 30 > centralOffset || buffer.readUInt32LE(localOffset) !== LOCAL) throw corrupt();
    const start = localOffset + 30 + buffer.readUInt16LE(localOffset + 26) + buffer.readUInt16LE(localOffset + 28);
    if (start + compressedSize > centralOffset) throw corrupt();
    ranges.push([localOffset, start + compressedSize]);

    entries.push({
      name,
      directory: false,
      size,
      read() {
        const data = buffer.subarray(start, start + compressedSize);
        let bytes;
        if (method === 0) {
          bytes = data;
        } else {
          try {
            // descompacta só até o tamanho declarado: um .zip que mente o tamanho para no limite (RangeError)
            bytes = size === 0 ? Buffer.alloc(0) : inflateRawSync(data, { maxOutputLength: size });
          } catch {
            throw corrupt();
          }
        }

        if (bytes.length !== size || crc32(bytes) !== crc) throw corrupt();
        return bytes;
      },
    });
  }

  if (total > maxTotalBytes) {
    throw invalid(`${label.subject} tem ${formatMegabytes(total)} descompactados; limite ${formatMegabytes(maxTotalBytes)}.`);
  }

  // revisão: entradas sobrepostas (várias apontando para os mesmos bytes) são a forma clássica de .zip-bomba sem recursão
  ranges.sort((a, b) => a[0] - b[0]);
  for (let index = 1; index < ranges.length; index += 1) {
    if (ranges[index][0] < ranges[index - 1][1]) throw invalid('O .zip tem arquivos sobrepostos (formato forjado) e não é aceito.');
  }

  return entries;
}
