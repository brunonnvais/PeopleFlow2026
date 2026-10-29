// 1.1-G — Monta um .zip em memória para os testes e os exemplos FICTÍCIOS (pacote do download do portal do eSocial). Só zlib do
// Node; métodos "guardado" e "deflate". As opções por arquivo permitem forjar casos de proteção (cifrado, tamanho mentido, CRC).
import { crc32, deflateRawSync } from 'node:zlib';

/**
 * @param {{ name: string, content: string|Buffer, store?: boolean, encrypted?: boolean, method?: number,
 *           declaredSize?: number, crc?: number, dataDescriptor?: boolean }[]} files
 *   dataDescriptor: tamanhos e CRC só depois dos dados (bit 3), como fazem os .zip gerados por Java/.NET
 * @param {{ zip64?: boolean }} [options] zip64: marca o fim do diretório como ZIP64 (para testar a recusa)
 * @returns {Buffer}
 */
export function buildZip(files, { zip64 = false } = {}) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const raw = Buffer.isBuffer(file.content) ? file.content : Buffer.from(file.content, 'utf8');
    const directory = file.name.endsWith('/');
    const method = file.method ?? (file.store || directory ? 0 : 8);
    const data = method === 8 ? deflateRawSync(raw) : raw;
    const crc = file.crc ?? crc32(raw);
    const size = file.declaredSize ?? raw.length;
    const flags = 0x800 | (file.encrypted ? 0x1 : 0) | (file.dataDescriptor ? 0x8 : 0);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    if (!file.dataDescriptor) {
      local.writeUInt32LE(crc, 14);
      local.writeUInt32LE(data.length, 18);
      local.writeUInt32LE(size, 22);
    }
    local.writeUInt16LE(name.length, 26);
    const descriptor = Buffer.alloc(file.dataDescriptor ? 16 : 0);
    if (file.dataDescriptor) {
      descriptor.writeUInt32LE(0x08074b50, 0);
      descriptor.writeUInt32LE(crc, 4);
      descriptor.writeUInt32LE(data.length, 8);
      descriptor.writeUInt32LE(size, 12);
    }
    locals.push(local, name, data, descriptor);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(size, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + data.length + descriptor.length;
  }

  const centralBuffer = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(zip64 ? 0xffff : files.length, 8);
  end.writeUInt16LE(zip64 ? 0xffff : files.length, 10);
  end.writeUInt32LE(centralBuffer.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuffer, end]);
}
