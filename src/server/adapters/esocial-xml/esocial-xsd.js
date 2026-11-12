// ADAPTADOR 1.2-esocial-custo — Validação dos eventos pelos XSD OFICIAIS do eSocial (gov.br), com a xmllint-wasm 5.3.0
// (libxml2 em WebAssembly, sem código nativo; aprovada pelo Bruno em 12/11). Os esquemas ficam versionados em
// deploy/esocial-xsd/<conjunto>/ (sem alteração; origem e data em deploy/esocial-xsd/README.md). Versão do leiaute pelo
// namespace (.../evt/<evento>/v_S_01_0x_00). Um evento é válido se passar em QUALQUER conjunto da sua versão (o leiaute S-1.3
// teve mais de um pacote de XSD em produção). Versão sem esquema disponível (S-1.2: o gov.br não publica mais): não valida
// e o resultado diz isso — a leitura estrutural continua valendo.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { validateXML } from 'xmllint-wasm';

const ROOT = fileURLToPath(new URL('../../../../deploy/esocial-xsd/', import.meta.url));
/** Conjuntos por versão do namespace, do mais novo para o mais antigo. */
const SETS = Object.freeze({ v_S_01_03_00: ['s-1.3-2026-10-26', 's-1.3-2026-07-01'], v_S_01_02_00: ['s-1.2'] });
/** [DECISÃO TÉCNICA] tamanho do lote por chamada (medido: ~5.500 eventos de agosto em ~1 s). */
const BATCH = 2000;

const cache = new Map();
function schemaSet(name) {
  if (!cache.has(name)) {
    const dir = join(ROOT, name);
    cache.set(
      name,
      existsSync(dir)
        ? readdirSync(dir)
            .filter((file) => file.endsWith('.xsd'))
            .map((file) => ({ fileName: file, contents: readFileSync(join(dir, file), 'utf8') }))
        : null,
    );
  }

  return cache.get(name);
}

/** Versões com algum conjunto de esquemas disponível. */
export const availableVersions = () => Object.keys(SETS).filter((version) => SETS[version].some((name) => schemaSet(name)));

/** Texto do evento que o XSD descreve: o <eSocial> de dentro do embrulho do download, ou o arquivo inteiro (solto). */
export function eventXmlOf(text) {
  return /<evento>\s*(<eSocial\b[\s\S]*?<\/eSocial>)\s*<\/evento>/.exec(text)?.[1] ?? text;
}

/** Mensagem do xmllint sem valores (só elemento e regra): o conteúdo do XML nunca vai para a tela nem para o log. */
const redact = (message) =>
  message
    .replace(/^.*?Schemas validity error : /, '')
    // fica só o nome de elemento com namespace ('{...}vrRubr' → 'vrRubr'); qualquer outro trecho entre aspas pode ser valor
    .replace(/'[^']*'/g, (quoted) => (/^'\{[^}]*\}[A-Za-z]\w{0,40}'$/.test(quoted) ? quoted.replace(/\{[^}]*\}/, '') : "'…'"))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);

/**
 * @param {{ key: string, element: string, version: string|null, xml: string }[]} items
 * @returns {Promise<Map<string, string|null>>} key → motivo (null = válido; 'sem-esquema' = versão sem XSD disponível)
 */
export async function validateEsocialXsd(items) {
  const result = new Map();
  const groups = new Map();
  for (const item of items) {
    const sets = SETS[item.version] ?? [];
    const available = sets.filter((name) => schemaSet(name)?.some((schema) => schema.fileName === `${item.element}.xsd`));
    if (available.length === 0) {
      result.set(item.key, 'sem-esquema');
      continue;
    }

    const group = `${item.element}|${item.version}`;
    if (!groups.has(group)) groups.set(group, { element: item.element, sets: available, items: [] });
    groups.get(group).items.push(item);
  }

  for (const { element, sets, items: pending } of groups.values()) {
    let remaining = pending;
    let lastReasons = new Map();
    for (const name of sets) {
      if (remaining.length === 0) break;
      const schemas = schemaSet(name);
      const schema = schemas.find((file) => file.fileName === `${element}.xsd`);
      const preload = schemas.filter((file) => file !== schema);
      const failed = [];
      for (let start = 0; start < remaining.length; start += BATCH) {
        const batch = remaining.slice(start, start + BATCH);
        const outcome = await validateXML({
          xml: batch.map((item, index) => ({ fileName: `e${index}.xml`, contents: item.xml })),
          schema,
          preload,
          maxMemoryPages: 16384,
        });
        const reasons = new Map();
        for (const error of outcome.errors) {
          const index = Number(/^e(\d+)\.xml$/.exec(error.loc?.fileName ?? '')?.[1]);
          if (Number.isInteger(index) && !reasons.has(index)) reasons.set(index, redact(error.message));
        }

        batch.forEach((item, index) => {
          if (reasons.has(index)) {
            failed.push(item);
            lastReasons.set(item.key, reasons.get(index));
          } else {
            result.set(item.key, null);
          }
        });
      }

      remaining = failed;
    }

    for (const item of remaining) result.set(item.key, lastReasons.get(item.key) ?? 'XML fora do esquema oficial.');
    lastReasons = null;
  }

  return result;
}
