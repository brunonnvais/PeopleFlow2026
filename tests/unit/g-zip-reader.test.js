// 1.1-G — leitor de .zip em memória (pacote do download do portal do eSocial) e separação dos eventos do pacote. Só arquivos
// FICTÍCIOS montados no teste (scripts/lib/zip-writer.js). Proteções: limites declarados antes de descompactar, tamanho e CRC
// conferidos depois, cifrado/ZIP64/método desconhecido/.zip dentro de .zip recusados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildZip } from '../../scripts/lib/zip-writer.js';
import { esocialPackageSamples, esocialSamples, s1200 } from '../../scripts/lib/esocial-samples.js';
import { listZipEntries } from '../../src/server/adapters/zip/zip-reader.js';
import {
  NOT_XML,
  PACKAGE_LIMITS,
  checkPackageSizes,
  readEsocialPackage,
  readEsocialPackages,
} from '../../src/server/adapters/esocial-xml/esocial-package.js';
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
  // 1.1-G2: ZIP64 explicado; limites com o valor encontrado e o limite (condição 2 do Bruno)
  assert.equal(
    reasonOf(() => listZipEntries(buildZip([{ name: 'a.xml', content: 'x' }], { zip64: true }), LIMITS)),
    'O .zip está no formato ZIP64 (usado com mais de 65.535 arquivos ou 4 GB), que não é aceito. Baixe o período em partes menores no portal.',
  );
  const many = buildZip(Array.from({ length: 11 }, (_, index) => ({ name: `${index}.xml`, content: 'x' })));
  assert.equal(
    reasonOf(() => listZipEntries(many, LIMITS)),
    'O .zip tem 11 arquivos; limite 10.',
  );
  assert.equal(
    reasonOf(() => listZipEntries(buildZip([{ name: 'a.xml', content: 'x'.repeat(1025) }]), { ...LIMITS, ordinal: 2 })),
    'Um arquivo do 2º .zip tem 2 KB descompactado; limite 1 KB.',
  );
  const total = buildZip([1, 2, 3].map((index) => ({ name: `${index}.xml`, content: 'x'.repeat(1000) })));
  assert.equal(
    reasonOf(() => listZipEntries(total, { maxEntries: 10, maxEntryBytes: 1024, maxTotalBytes: 1024 * 1024 * 2 - 1 })),
    null,
  );
  assert.equal(
    reasonOf(() => listZipEntries(total, LIMITS)),
    'O .zip tem 0,1 MB descompactados; limite 0,1 MB.', // 3.000 bytes; limite 2.048 (os dois arredondados para cima)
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

test('G-TC-006 pacote: limites dos comparados (1.1-G2: 10.000 e 100 KB cada), sem comparados, .zip grande demais', () => {
  const admission = esocialSamples()[0].files[0].bytes;
  const tooMany = buildZip(Array.from({ length: 10_001 }, (_, index) => ({ name: `s2200-${index}.xml`, content: admission })));
  assert.equal(
    reasonOf(() => readEsocialPackage(tooMany)),
    'O envio tem 10.001 eventos S-2200, S-2299 e S-1200; limite 10.000.',
  );
  const big = esocialSamples().find((sample) => sample.folder === '10-acima-de-100kb').files[0];
  assert.match(
    reasonOf(() => readEsocialPackage(buildZip([{ name: big.name, content: big.bytes }]))),
    /^Um evento S-2200, S-2299 ou S-1200 do \.zip tem \d+ KB; limite 100 KB\.$/,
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
  assert.equal(
    reasonOf(() => readEsocialPackage(Buffer.alloc(PACKAGE_LIMITS.zipBytes + 1))),
    'O .zip tem 100,1 MB; limite 100 MB.',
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

// ---------------------------------------------------------------- 1.1-G2: vários .zip do mesmo mês
const monthZip = (period, id, registration = 'F-0006') =>
  buildZip([{ name: `s1200-${id}.xml`, content: s1200({ id, registration, period }) }]);

test('G2-TC-001 vários .zip numa comparação: comparados e ignorados somados; competência = mês predominante dos S-1200', () => {
  const [, , firstPart, secondPart] = esocialPackageSamples();
  const result = readEsocialPackages([firstPart.bytes, secondPart.bytes]);
  assert.deepEqual(
    result.files.map((file) => file.fileName),
    ['s2200-F-0006.xml', 's1200-F-0006.xml'],
  );
  assert.deepEqual(result.ignored, { 'S-1210': 1, 'S-2205': 1 });
  assert.equal(result.competence, '2026-09');
  // o mês é o mais frequente dos S-1200 do .zip (retificação de outro mês não muda o mês do .zip)
  const mostlySeptember = buildZip([
    { name: 'a.xml', content: s1200({ id: 'ID-G2-A', registration: 'F-0006', period: '2026-09' }) },
    { name: 'b.xml', content: s1200({ id: 'ID-G2-B', registration: 'F-0003', period: '2026-09' }) },
    { name: 'c.xml', content: s1200({ id: 'ID-G2-C', registration: 'F-0002', period: '2026-08' }) },
  ]);
  assert.equal(readEsocialPackages([mostlySeptember, monthZip('2026-09', 'ID-G2-D')]).competence, '2026-09');
  // .zip sem S-1200 não tem mês e não recusa; sem nenhum S-1200, competência null
  assert.equal(readEsocialPackages([firstPart.bytes]).competence, null);
});

test('G2-TC-002 .zip de meses diferentes no mesmo envio → recusa, com o mês de cada um (pela posição, sem nome)', () => {
  const [, , , secondPart, otherMonth] = esocialPackageSamples();
  assert.equal(
    reasonOf(() => readEsocialPackages([secondPart.bytes, otherMonth.bytes])),
    'Os .zip são de meses diferentes (1º: 09/2026; 2º: 08/2026). Envie só os .zip de um mesmo mês.',
  );
});

test('G2-TC-003 limites do envio com o valor encontrado: quantidade de .zip, tamanho de cada um e do envio (antes de ler)', () => {
  const mb = 1024 * 1024;
  assert.equal(
    reasonOf(() => checkPackageSizes(Array.from({ length: 11 }, () => 1))),
    'O envio tem 11 arquivos .zip; limite 10.',
  );
  assert.equal(
    reasonOf(() => checkPackageSizes([1, 120.3 * mb])),
    'O 2º .zip tem 120,3 MB; limite 100 MB.',
  );
  assert.equal(
    reasonOf(() => checkPackageSizes([90 * mb, 90 * mb, 82.1 * mb])),
    'O envio tem 262,1 MB; limite 250 MB.',
  );
  assert.equal(
    reasonOf(() => checkPackageSizes([100 * mb, 100 * mb, 50 * mb])),
    null,
  );
});

test('G2-TC-004 arquivos e descompactado somados entre os .zip, pelos índices (nada descompactado)', () => {
  // dois .zip de 30.001 arquivos (vazios: nada a descompactar) = 60.002 > 60.000
  const half = buildZip(Array.from({ length: 30_001 }, (_, index) => ({ name: `${index}.txt`, content: '' })));
  assert.equal(
    reasonOf(() => readEsocialPackages([half, half])),
    'O envio tem 60.002 arquivos; limite 60.000.',
  );
  // descompactado declarado: 2 × 400 arquivos de 1 MB (sem descompactar: o tamanho vem do índice) > 700 MB
  const entries = Array.from({ length: 400 }, (_, index) => ({ name: `${index}.xml`, content: 'x', store: true }));
  const declared = withDeclaredSize(buildZip(entries), 1024 * 1024);
  assert.equal(
    reasonOf(() => readEsocialPackages([declared, declared])),
    'O envio tem 800 MB descompactados; limite 700 MB.',
  );
});

/** Muda o tamanho descompactado declarado de cada arquivo no índice (central) — o .zip "mente"; a recusa vem antes de descompactar. */
function withDeclaredSize(zip, size) {
  const copy = Buffer.from(zip);
  const end = copy.length - 22;
  let offset = copy.readUInt32LE(end + 16);
  for (let index = 0; index < copy.readUInt16LE(end + 10); index += 1) {
    copy.writeUInt32LE(size, offset + 24);
    offset += 46 + copy.readUInt16LE(offset + 28) + copy.readUInt16LE(offset + 30) + copy.readUInt16LE(offset + 32);
  }

  return copy;
}
