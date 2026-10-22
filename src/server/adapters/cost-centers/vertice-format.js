// 1.1-B2 (D26 respondida, 22/10) — Formato real do Vértice ↔ contrato do núcleo. Usado pelo adaptador HTTP e pelo simulador
// (que passou a gerar exatamente o formato real), para que a conversão seja uma só e testada sempre.
// O Vértice manda datas SEM fuso, no horário local de São Paulo: aqui viram o instante real (e o checkpoint volta ao formato
// local). Centro de custo não é dado pessoal.
// Revisão: a amostra real ainda não chegou — a leitura tolera as variações prováveis (fração de segundo com 7 casas, fuso
// explícito, códigos numéricos, CNPJ com pontuação) para que um detalhe de formato não recuse todos os itens na carga de 04/11.
const TIME_ZONE = 'America/Sao_Paulo';
const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?$/;

const parts = (instantMs) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: TIME_ZONE,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(new Date(instantMs))
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value]),
  );

/** Diferença (ms) entre o relógio de São Paulo e o UTC num instante (ex.: −3 h). */
function offsetAt(instantMs) {
  const p = parts(instantMs);
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return asUtc - Math.floor(instantMs / 1000) * 1000;
}

/**
 * "AAAA-MM-DDTHH:MM:SS[.fração]" no horário de São Paulo → Date. Com fuso explícito ("Z" ou "-03:00"), vale o fuso que veio.
 * A fração pode ter qualquer número de casas (fica em milissegundos). Formato errado ou data/hora inexistente → null.
 */
export function localToInstant(text) {
  const match = LOCAL.exec(typeof text === 'string' ? text.trim() : '');
  if (!match) return null;
  const [, year, month, day, hour, minute, second, fraction = '0', zone] = match;
  if (Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) return null;
  const millis = Number(fraction.slice(0, 3).padEnd(3, '0'));
  const wall = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second), millis);
  const check = new Date(wall);
  if (check.getUTCMonth() !== Number(month) - 1 || check.getUTCDate() !== Number(day)) return null; // ex.: 31/02
  if (zone) {
    if (zone === 'Z') return new Date(wall);
    const sign = zone.startsWith('-') ? -1 : 1;
    const [hours, minutes] = [zone.slice(1, 3), zone.slice(-2)].map(Number);
    return new Date(wall - sign * (hours * 60 + minutes) * 60_000);
  }

  let instant = wall - offsetAt(wall);
  instant = wall - offsetAt(instant); // segunda volta: acerta perto de uma troca de horário
  return new Date(instant);
}

/** Instante (ISO ou Date) → "AAAA-MM-DDTHH:MM:SS" no horário de São Paulo (o formato do "alteradoDesde"). */
export function instantToLocal(instant) {
  const p = parts(new Date(instant).getTime());
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}

/** Data (AAAA-MM-DD) no horário de São Paulo de um instante — o dia que a tela mostra. */
export const localDay = (instant) => instantToLocal(instant).slice(0, 10);

const SITUATIONS = Object.freeze({ ativo: 'ATIVO', inativo: 'INATIVO' });
/** Código que veio como número (ex.: 1) vira texto; texto fica como está. */
const asText = (value) => (typeof value === 'number' && Number.isFinite(value) ? String(value) : value);
/** CNPJ com pontuação ou espaços (ex.: "00.000.001/0001-00") → só os 14 caracteres, em maiúsculas (1.1-A15: pode ter letras). */
const asCnpj = (value) => (typeof value === 'string' ? value.replace(/[\s./-]/g, '').toUpperCase() : asText(value));

/**
 * Item do Vértice (plano: codigo, empresaCodigo, empresaNome, filial…, local…, atividade…, situacao, ultimaAlteracao) → item do
 * contrato do núcleo (com os blocos de Empresa, Filial, Local e Atividade). Quem confere é o núcleo (parseCostCenter): aqui só
 * se traduz — valor estranho segue estranho e o núcleo recusa com o motivo.
 */
export function toContractItem(item) {
  if (item === null || typeof item !== 'object' || Array.isArray(item)) return item;
  const situation = typeof item.situacao === 'string' ? (SITUATIONS[item.situacao.trim().toLowerCase()] ?? item.situacao) : item.situacao;
  const updated = item.ultimaAlteracao;
  let alteradoEm = null; // sem data de alteração: só aparece na lista completa (aceito; fica fora do checkpoint)
  if (updated !== null && updated !== undefined && updated !== '') {
    alteradoEm = localToInstant(updated)?.toISOString() ?? 'data-invalida';
  }

  // campo que nem veio (código e nome ausentes) = bloco ausente: o núcleo diz "Empresa ausente." (não "código ausente")
  const block = (codigo, nome, extra = {}) =>
    codigo === undefined && nome === undefined ? null : { codigo: asText(codigo), nome, ...extra };
  return {
    codigo: asText(item.codigo),
    empresa: block(item.empresaCodigo, item.empresaNome),
    filial: block(item.filialCodigo, item.filialNome, { cnpj: asCnpj(item.filialCnpj) }),
    local: block(item.localCodigo, item.localNome),
    atividade: block(item.atividadeCodigo, item.atividadeNome),
    situacao: situation,
    alteradoEm,
  };
}
