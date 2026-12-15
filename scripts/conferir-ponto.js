// Onda 2 / B2 — Pendência técnica AEJ3: confere o LAYOUT de um AFD ou AEJ (Portaria 671) REAL na máquina de quem tem o arquivo,
// sem tirar nada dele. Imprime SÓ totais, tamanhos de linha, códigos de erro e números de linha. Nunca imprime CPF, nome,
// horário, CNPJ, número do REP, hash nem trecho do arquivo. Não grava nada, não chama a rede, não toca no banco.
// [DECISÃO TÉCNICA DE SEGURANÇA]
//
// Uso (PowerShell, na pasta do projeto):
//   node scripts/conferir-ponto.js "C:\caminho\do\arquivo.txt" ["C:\outro\arquivo.txt" ...]
// A saída pode ser colada no chat: são só números e códigos.
import { readFileSync, statSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { readAfd, afdText, cpfOfField } from '../src/server/core/time-clock/afd-reader.js';
import { readAej } from '../src/server/core/time-clock/aej-reader.js';
import { detectKind, MAX_PUNCH_FILE_BYTES } from '../src/server/core/time-clock/punch-import.js';

/** Tamanhos esperados pela leitura da norma (Anexo V), para comparar com o arquivo real. */
const AFD_EXPECTED_LENGTHS = Object.freeze({ 1: [302], 2: [331], 3: [50, 46], 4: [73], 5: [118], 6: [36], 7: [137], trailer: [64] });
/** Quantidade de campos esperada por registro do AEJ (Anexo VI), pela leitura atual do leitor. */
const AEJ_RECORDS = Object.freeze(['01', '02', '03', '04', '05', '06', '07', '08', '99']);

const histogram = () => new Map();
const add = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
const showHistogram = (map) =>
  [...map.entries()]
    .sort((a, b) => (a[0] > b[0] ? 1 : -1))
    .map(([key, total]) => `${key}×${total}`)
    .join(', ') || '—';

/** Erros e avisos agrupados por código, com no máximo 5 números de linha (nunca a mensagem, por cautela). */
function groupByCode(list) {
  const groups = new Map();
  for (const item of list) {
    const group = groups.get(item.code) ?? { total: 0, lines: [] };
    group.total += 1;
    if (item.line !== undefined && item.line !== null && group.lines.length < 5) group.lines.push(item.line);
    groups.set(item.code, group);
  }

  return [...groups.entries()].map(
    ([code, g]) => `  - ${code}: ${g.total}${g.lines.length ? ` (linhas ${g.lines.join(', ')}${g.total > 5 ? ', …' : ''})` : ''}`,
  );
}

function lineStats(text) {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  const lf = (text.match(/\n/g) ?? []).length - crlf;
  const lines = text.split(/\r?\n/);
  while (lines.length > 0 && lines.at(-1) === '') lines.pop();
  return { lines, eol: `CRLF×${crlf}, LF sozinho×${lf}` };
}

function checkAfd(text) {
  const { lines, eol } = lineStats(text);
  const lengths = new Map();
  let trailerLength = null;
  let signatureLines = 0;
  let other = 0;
  const cpfForms = histogram();
  const hashForms = histogram();
  const collectors = histogram();
  for (const line of lines) {
    if (line.startsWith('999999999')) {
      trailerLength = line.length;
      continue;
    }

    const type = /^\d{10}/.test(line) ? line[9] : null;
    if (type === null) {
      if (/^[0-9]/.test(line)) other += 1;
      else signatureLines += 1;
      continue;
    }

    if (!lengths.has(type)) lengths.set(type, histogram());
    add(lengths.get(type), line.length);
    if (type === '3' || type === '7') {
      const field = line.slice(34, 46);
      add(
        cpfForms,
        /^0\d{11}$/.test(field)
          ? '12 dígitos com zero'
          : /^\d{11} $/.test(field)
            ? '11 dígitos + espaço'
            : cpfOfField(field)
              ? 'outro aceito'
              : 'fora do formato',
      );
    }

    if (type === '7') {
      add(collectors, line.slice(70, 72));
      const hash = line.slice(73, 137);
      add(hashForms, /^[0-9a-fA-F]{64}$/.test(hash) ? 'hex 64' : `outro (${hash.length} posições)`);
    }
  }

  const parsed = readAfd(text);
  const out = ['Tipo: AFD', `Linhas: ${lines.length} (${eol})`];
  for (const type of ['1', '2', '3', '4', '5', '6', '7']) {
    if (!lengths.has(type)) continue;
    out.push(
      `Registro tipo ${type}: tamanhos ${showHistogram(lengths.get(type))} (esperado pela norma: ${AFD_EXPECTED_LENGTHS[type].join(' ou ')})`,
    );
  }

  out.push(`Trailer: ${trailerLength === null ? 'ausente' : `${trailerLength} posições`} (esperado: 64; a validação de 04/11 anotou 81)`);
  out.push(`Linhas da assinatura (não numéricas): ${signatureLines}; outras linhas numéricas sem tipo: ${other}`);
  out.push(`Campo do CPF nas marcações: ${showHistogram(cpfForms)}`);
  if (hashForms.size) out.push(`Hash do tipo 7: ${showHistogram(hashForms)}`);
  if (collectors.size) out.push(`Coletor do tipo 7 (código): ${showHistogram(collectors)}`);
  out.push(`Leitor: marcações lidas ${parsed.punches.length}; totais por tipo ${JSON.stringify(parsed.counts)}`);
  out.push(
    `Cabeçalho reconhecido: ${parsed.header ? 'sim' : 'não'}; empregador: ${parsed.header?.employer?.idType ?? '—'}; versão do layout: ${parsed.header?.layoutVersion ?? '—'}`,
  );
  out.push(`Assinatura reconhecida: ${parsed.signature ? 'sim' : 'não'}`);
  out.push(`Erros: ${parsed.errors.length}`, ...groupByCode(parsed.errors));
  out.push(`Avisos: ${parsed.notices.length}`, ...groupByCode(parsed.notices));
  return out;
}

function checkAej(text) {
  const { lines, eol } = lineStats(text);
  const fieldCounts = new Map();
  let unknown = 0;
  const markKinds = histogram();
  const markSources = histogram();
  for (const line of lines) {
    const fields = line.split('|');
    const record = fields[0];
    if (!AEJ_RECORDS.includes(record)) {
      unknown += 1;
      continue;
    }

    if (!fieldCounts.has(record)) fieldCounts.set(record, histogram());
    add(fieldCounts.get(record), fields.length);
  }

  const parsed = readAej(text);
  for (const punch of parsed.punches) {
    add(markKinds, punch.kind ?? '—');
    add(markSources, punch.source ?? '—');
  }

  const out = ['Tipo: AEJ', `Linhas: ${lines.length} (${eol})`];
  for (const record of AEJ_RECORDS) {
    if (fieldCounts.has(record)) out.push(`Registro ${record}: quantidade de campos ${showHistogram(fieldCounts.get(record))}`);
  }

  out.push(`Linhas que não começam por um registro conhecido (assinatura ou outro): ${unknown}`);
  out.push(
    `Leitor: marcações ${parsed.punches.length}; ausências ${parsed.absences.length}; matrículas ${Object.keys(parsed.registrations).length}`,
  );
  out.push(`Totais por registro: ${JSON.stringify(parsed.counts)}`);
  // 04 e 07 (P-150, 10/12): só quantidades — nunca o horário nem a data
  const pairs = new Map();
  for (const schedule of parsed.schedules ?? [])
    pairs.set(`${schedule.pairs.length} par(es)`, (pairs.get(`${schedule.pairs.length} par(es)`) ?? 0) + 1);
  out.push(
    `Horários contratuais (04): ${(parsed.schedules ?? []).length} (${showHistogram(pairs) || 'nenhum'}); dias com horário pela 1ª entrada: ${(parsed.days ?? []).length}`,
  );
  if (parsed.bonds)
    out.push(
      `Vínculos (03): ${parsed.bonds.total}; sem marcação no período: ${parsed.bonds.withoutPunches}; com CPF de dígito errado: ${parsed.bonds.invalidCpf}`,
    );
  const codes = new Map();
  for (const absence of parsed.absences) codes.set(`código ${absence.code}`, (codes.get(`código ${absence.code}`) ?? 0) + 1);
  out.push(`Ausências (07) por código (1 DSR, 2 falta, 3 banco de horas, 4 folga de feriado): ${showHistogram(codes) || 'nenhuma'}`);
  if (markKinds.size) out.push(`Marcações por tipo (E/S/D): ${showHistogram(markKinds)}; por fonte: ${showHistogram(markSources)}`);
  out.push(`Cabeçalho reconhecido: ${parsed.header ? 'sim' : 'não'}; assinatura reconhecida: ${parsed.signature ? 'sim' : 'não'}`);
  out.push(`Erros: ${parsed.errors.length}`, ...groupByCode(parsed.errors));
  out.push(`Avisos: ${parsed.notices.length}`, ...groupByCode(parsed.notices));
  return out;
}

/** @returns {string[]} linhas da conferência (só totais e códigos) */
export function conferirPonto(bytes) {
  if (bytes.length > MAX_PUNCH_FILE_BYTES) return ['Arquivo maior que o limite da importação (20 MB).'];
  const text = afdText(bytes).replace(/^\uFEFF|^ï»¿/, '');
  const kind = detectKind(text);
  if (kind === 'afd') return checkAfd(text);
  if (kind === 'aej') return checkAej(text);
  return ['Tipo: não reconhecido (o AFD começa por "0000000001" e o AEJ por "01|").'];
}

if (process.argv[1] && basename(process.argv[1]) === 'conferir-ponto.js') {
  const files = process.argv.slice(2);
  if (files.length === 0) {
    console.log('Uso: node scripts/conferir-ponto.js "C:\\caminho\\do\\arquivo.txt" [outros arquivos]');
    process.exitCode = 1;
  }

  files.forEach((file, index) => {
    // o nome do arquivo pode ter nome de empresa ou de pessoa: só a posição e a extensão
    console.log(
      `\n=== Arquivo ${index + 1} de ${files.length} (${extname(basename(file)) || 'sem extensão'}, ${statSync(file).size} bytes) ===`,
    );
    try {
      for (const line of conferirPonto(readFileSync(file))) console.log(line);
    } catch (error) {
      console.log(`Falha na conferência: ${error?.code ?? error?.name ?? 'erro'}`); // nunca a mensagem (pode citar o conteúdo)
      process.exitCode = 1;
    }
  });
}
