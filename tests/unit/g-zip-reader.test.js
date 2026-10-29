// 1.1-G — leitor de .zip em memória (pacote do download do portal do eSocial) e separação dos eventos do pacote. Só arquivos
// FICTÍCIOS montados no teste (scripts/lib/zip-writer.js). Proteções: limites declarados antes de descompactar, tamanho e CRC
// conferidos depois, cifrado/ZIP64/método desconhecido/.zip dentro de .zip recusados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildZip } from '../../scripts/lib/zip-writer.js';
import { esocialPackageSamples, esocialSamples } from '../../scripts/lib/esocial-samples.js';
import { listZipEntries } from '../../src/server/adapters/zip/zip-reader.js';
import { NOT_XML, PACKAGE_LIMITS, readEsocialPackage } from '../../src/server/adapters/esocial-xml/esocial-package.js';
import { eventElementOf } from '../../src/server/adapters/esocial-xml/esocial-xml-reader.js';

const LIMITS = { maxEntries: 10, maxEntryBytes: 1024, maxTotalBytes: 2048 };
const reasonOf = (fn) => {
  try {
    fn();
  } catch (error) {
    return error.message;
  }

  return null;
};

test('G-TC-001 lê arquivos guardados e comprimidos, em pastas; diretório não é arquivo', () => {
  const zip = buildZip([
    { name: 'a/', content: '' },
    { name: 'a/b/um.xml', content: '<x>um</x>' },
    { name: 'dois.txt', content: 'dois', store: true },
  ]);
  const entries = listZipEntries(zip, LIMITS);
  assert.deepEqual(
    entries.map((entry) => [entry.name, entry.directory, entry.read().toString('utf8')]),
    [
      ['a/', true, ''],
      ['a/b/um.xml', false, '<x>um</x>'],
      ['dois.txt', false, 'dois'],
    ],
  );
});

test('G-TC-002 recusas: não é .zip, cifrado, método desconhecido, ZIP64, limites de quantidade e de tamanho declarado', () => {
  assert.equal(
    reasonOf(() => listZipEntries(Buffer.from('não sou zip'), LIMITS)),
    'O arquivo enviado não é um .zip.',
  );
  assert.match(
    reasonOf(() => listZipEntries(buildZip([{ name: 'a.xml', content: 'x', encrypted: true }]), LIMITS)),
    /cifrado/,
  );
  assert.match(
    reasonOf(() => listZipEntries(buildZip([{ name: 'a.xml', content: 'x', method: 12 }]), LIMITS)),
    /método de compressão/,
  );
  assert.match(
    reasonOf(() => listZipEntries(buildZip([{ name: 'a.xml', content: 'x' }], { zip64: true }), LIMITS)),
    /ZIP64/,
  );
  const many = buildZip(Array.from({ length: 11 }, (_, index) => ({ name: `${index}.xml`, content: 'x' })));
  assert.equal(
    reasonOf(() => listZipEntries(many, LIMITS)),
    'O .zip tem mais de 10 arquivos.',
  );
  assert.match(
    reasonOf(() => listZipEntries(buildZip([{ name: 'a.xml', content: 'x'.repeat(1025) }]), LIMITS)),
    /passa de 1 KB/,
  );
  const total = buildZip([1, 2, 3].map((index) => ({ name: `${index}.xml`, content: 'x'.repeat(1000) })));
  assert.match(
    reasonOf(() => listZipEntries(total, LIMITS)),
    /descompactado no total/,
  );
});

test('G-TC-003 .zip-bomba e forjado: tamanho declarado menor que o real e CRC errado param na leitura (sem descompactar além)', () => {
  const lying = listZipEntries(buildZip([{ name: 'a.xml', content: 'x'.repeat(1000), declaredSize: 10 }]), LIMITS);
  assert.match(
    reasonOf(() => lying[0].read()),
    /corrompido/,
  );
  const crc = listZipEntries(buildZip([{ name: 'a.xml', content: 'conteúdo', crc: 12345 }]), LIMITS);
  assert.match(
    reasonOf(() => crc[0].read()),
    /corrompido/,
  );
  const truncated = buildZip([{ name: 'a.xml', content: 'x'.repeat(500) }]).subarray(0, 40);
  assert.ok(reasonOf(() => listZipEntries(truncated, LIMITS)));
});

test('G-TC-004 tipo do evento pelo nome do elemento, solto ou embrulhado, com ou sem prefixo', () => {
  assert.equal(eventElementOf('<eSocial xmlns="x"><evtRemun Id="1"/></eSocial>'), 'evtRemun');
  assert.equal(eventElementOf('<a:eSocial><a:evtPgtos Id="1">'), 'evtPgtos');
  assert.equal(eventElementOf('<eSocial><retornoEvento/><evento><eSocial><evtAdmissao>'), 'evtAdmissao');
  assert.equal(eventElementOf('<raiz><qualquer/></raiz>'), null);
});

test('G-TC-005 pacote do portal (exemplo 20): comparados seguem; outros tipos e "não XML" ignorados por tipo; .zip dentro de .zip recusado', () => {
  const [portal, nested] = esocialPackageSamples();
  const result = readEsocialPackage(portal.bytes);
  assert.deepEqual(
    result.files.map((file) => file.fileName),
    ['eventos/2026-09/s2200-F-0002.xml', 'eventos/2026-09/s2200-F-0009.xml', 'eventos/2026-09/s2299-F-0009.xml'].map(
      // o nome tratado não tem pasta (safeFileName): só o arquivo
      (name) => name.split('/').pop(),
    ),
  );
  assert.deepEqual(result.ignored, { 'S-1210': 2, 'S-2205': 1, [NOT_XML]: 1 });
  assert.match(
    reasonOf(() => readEsocialPackage(nested.bytes)),
    /\.zip dentro de \.zip/,
  );
  // .zip disfarçado com outro nome também é recusado
  const disguised = buildZip([{ name: 'pacote.dat', content: portal.bytes, store: true }]);
  assert.match(
    reasonOf(() => readEsocialPackage(disguised)),
    /\.zip dentro de \.zip/,
  );
});

test('G-TC-006 pacote: limites dos comparados (1.000 e 100 KB cada), sem comparados, .zip grande demais', () => {
  const admission = esocialSamples()[0].files[0].bytes;
  const tooMany = buildZip(Array.from({ length: 1001 }, (_, index) => ({ name: `s2200-${index}.xml`, content: admission })));
  assert.match(
    reasonOf(() => readEsocialPackage(tooMany)),
    /mais de 1\.000 eventos S-2200, S-2299 e S-1200/,
  );
  const big = esocialSamples().find((sample) => sample.folder === '10-acima-de-100kb').files[0];
  assert.match(
    reasonOf(() => readEsocialPackage(buildZip([{ name: big.name, content: big.bytes }]))),
    /passa de 100 KB/,
  );
  // os ignorados não contam no limite dos comparados: 1.000 comparados + 1.000 de outro tipo passam
  const other = '<eSocial><evtPgtos Id="X"/></eSocial>';
  const mixed = buildZip([
    ...Array.from({ length: 1000 }, (_, index) => ({ name: `s2200-${index}.xml`, content: admission })),
    ...Array.from({ length: 1000 }, (_, index) => ({ name: `s1210-${index}.xml`, content: other })),
  ]);
  const result = readEsocialPackage(mixed);
  assert.deepEqual([result.files.length, result.ignored], [1000, { 'S-1210': 1000 }]);
  assert.match(
    reasonOf(() => readEsocialPackage(buildZip([{ name: 'a.xml', content: other }]))),
    /não tem eventos S-2200, S-2299 nem S-1200/,
  );
  assert.match(
    reasonOf(() => readEsocialPackage(Buffer.alloc(PACKAGE_LIMITS.zipBytes + 1))),
    /passa de 50 MB/,
  );
});

/** Revisão: duplica o registro do diretório central (duas entradas sobre os mesmos bytes), corrigindo o fim do diretório. */
function withOverlappingEntry(zip) {
  const end = zip.length - 22;
  const centralOffset = zip.readUInt32LE(end + 16);
  const centralSize = zip.readUInt32LE(end + 12);
  const central = zip.subarray(centralOffset, centralOffset + centralSize);
  const tail = Buffer.from(zip.subarray(end));
  tail.writeUInt16LE(2, 8);
  tail.writeUInt16LE(2, 10);
  tail.writeUInt32LE(centralSize * 2, 12);
  return Buffer.concat([zip.subarray(0, centralOffset), central, central, tail]);
}

test('G-TC-007 revisão: .zip-bomba de verdade (20 MB de zeros declarados como 1 KB) para no corte, sem descompactar além', () => {
  const bomb = listZipEntries(buildZip([{ name: 'a.xml', content: Buffer.alloc(20 * 1024 * 1024), declaredSize: 1000 }]), LIMITS);
  const before = process.memoryUsage().rss;
  assert.match(
    reasonOf(() => bomb[0].read()),
    /corrompido/,
  );
  assert.ok(process.memoryUsage().rss - before < 10 * 1024 * 1024, 'não alocou os 20 MB');
});

test('G-TC-008 revisão: entradas sobrepostas, dados fora da área de arquivos e "pasta" com dados', () => {
  const zip = buildZip([{ name: 'a.xml', content: '<x/>' }]);
  assert.match(
    reasonOf(() => listZipEntries(withOverlappingEntry(zip), LIMITS)),
    /sobrepostos/,
  );
  const pointingOutside = Buffer.from(zip);
  pointingOutside.writeUInt32LE(zip.length - 30, zip.readUInt32LE(zip.length - 22 + 16) + 42); // cabeçalho local "no fim"
  assert.match(
    reasonOf(() => listZipEntries(pointingOutside, LIMITS)),
    /corrompido/,
  );
  const [folderWithData] = listZipEntries(buildZip([{ name: 'x.xml/', content: '<x/>', store: true }]), LIMITS);
  assert.equal(folderWithData.directory, false); // não some em silêncio
});

test('G-TC-009 revisão: data descriptor (bit 3, .zip de Java/.NET) é lido pelos tamanhos do diretório central', () => {
  const [entry] = listZipEntries(buildZip([{ name: 'a.xml', content: '<eSocial/>', dataDescriptor: true }]), LIMITS);
  assert.equal(entry.read().toString('utf8'), '<eSocial/>');
});

test('G-TC-010 revisão: o evento comparado não vira "ignorado" (comentário ou outro evento antes dele); nome longo vira "outro evento"; ignorado fora do UTF-8 não derruba o .zip', () => {
  const admission = esocialSamples()[0].files[0].bytes.toString('utf8');
  const hidden = admission.replace('<eSocial', '<!-- <evtPgtos> --><eSocial');
  const twoEvents = admission.replace('<evtAdmissao', '<evtPgtos/><evtAdmissao');
  const result = readEsocialPackage(
    buildZip([
      { name: 'comentario.xml', content: hidden },
      { name: 'dois-eventos.xml', content: twoEvents },
      { name: 'longo.xml', content: `<eSocial><evt${'A'.repeat(5000)} Id="1"/></eSocial>` },
      { name: 's1210-latin1.xml', content: Buffer.from('<eSocial><evtPgtos Id="1">Ação</evtPgtos></eSocial>', 'latin1') },
    ]),
  );
  assert.deepEqual(
    result.files.map((file) => file.fileName),
    ['comentario.xml', 'dois-eventos.xml', 'longo.xml'], // o nome longo vai ao leitor completo (o núcleo conta "outro evento")
  );
  assert.deepEqual(result.ignored, { 'S-1210': 1 });
  // .zip com nome de .xml também é recusado
  assert.match(
    reasonOf(() => readEsocialPackage(buildZip([{ name: 'a.xml', content: buildZip([{ name: 'x.xml', content: 'x' }]), store: true }]))),
    /\.zip dentro de \.zip/,
  );
});
