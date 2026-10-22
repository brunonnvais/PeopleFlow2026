// 1.1-B2 (D26 respondida, 22/10) — Formato real do Vértice ↔ contrato do núcleo. Usado pelo adaptador HTTP e pelo simulador
// (que passou a gerar exatamente o formato real), para que a conversão seja uma só e testada sempre.
// O Vértice manda datas SEM fuso, no horário local de São Paulo: aqui viram o instante real (e o checkpoint volta ao formato
// local). Centro de custo não é dado pessoal.
const TIME_ZONE = 'America/Sao_Paulo';
const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?$/;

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

/** "AAAA-MM-DDTHH:MM:SS[.mmm]" no horário de São Paulo → Date; formato errado ou data inexistente → null. */
export function localToInstant(text) {
  const match = LOCAL.exec(typeof text === 'string' ? text.trim() : '');
  if (!match) return null;
  const [, year, month, day, hour, minute, second, millis = '0'] = match;
  const wall = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
    Number(millis.padEnd(3, '0')),
  );
  const check = new Date(wall);
  if (check.getUTCMonth() !== Number(month) - 1 || check.getUTCDate() !== Number(day)) return null; // ex.: 31/02
  let instant = wall - offsetAt(wall);
  instant = wall - offsetAt(instant); // segunda volta: acerta perto de uma troca de horário
  return new Date(instant);
}

/** Instante (ISO ou Date) → "AAAA-MM-DDTHH:MM:SS" no horário de São Paulo (o formato do "alteradoDesde"). */
export function instantToLocal(instant) {
  const p = parts(new Date(instant).getTime());
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}

const SITUATIONS = Object.freeze({ ativo: 'ATIVO', inativo: 'INATIVO' });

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
  const block = (codigo, nome, extra = {}) => (codigo === undefined && nome === undefined ? null : { codigo, nome, ...extra });
  return {
    codigo: item.codigo,
    empresa: block(item.empresaCodigo, item.empresaNome),
    filial: block(item.filialCodigo, item.filialNome, { cnpj: item.filialCnpj }),
    local: block(item.localCodigo, item.localNome),
    atividade: block(item.atividadeCodigo, item.atividadeNome),
    situacao: situation,
    alteradoEm,
  };
}
