// ADAPTADOR b9 (41; D39) — XML do eSocial → evento normalizado (core/esocial/esocial-event-model.js). Leitor REAL, sobre a
// biblioteca @xmldom/xmldom 0.9.12 (sem dependências; não resolve entidade externa; recusa XML malformado — motivo em
// docs/planos/b8b9-esocial.md). Proteções ANTES da biblioteca: tamanho, DOCTYPE/ENTITY recusados, caracteres proibidos do
// XML 1.0; depois: profundidade máxima. Formato do portal (P-108): o evento (evtAdmissao, evtDeslig, evtRemun) é procurado
// pelo nome local em qualquer nível, solto ou embrulhado (eSocial, pacote do download com recibo). Versão do leiaute pelo
// namespace (S-1.2 e S-1.3 conhecidas). Assinatura: presença informada, NÃO verificada (P-29).
import { DOMParser } from '@xmldom/xmldom';
import { ValidationError } from '../../core/shared/errors.js';
import { parseDate } from '../../core/shared/values.js';

export const APPROVED_FOR_REAL_ESOCIAL_XML = true;
export const MAX_XML_LENGTH = 2_000_000;
/** [DECISÃO TÉCNICA DE SEGURANÇA] profundidade máxima de aninhamento (eventos do eSocial têm poucos níveis). */
export const MAX_XML_DEPTH = 64;
/** Elemento do evento → código do evento (D39). */
export const SUPPORTED_EVENTS = Object.freeze({ evtAdmissao: 'S-2200', evtDeslig: 'S-2299', evtRemun: 'S-1200' });
/** Versões do leiaute reconhecidas (namespace .../evt/<evento>/v_S_01_0x_00). */
export const KNOWN_LAYOUT_VERSIONS = Object.freeze({ v_S_01_02_00: 'S-1.2', v_S_01_03_00: 'S-1.3' });

const FORBIDDEN_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/; // eslint-disable-line no-control-regex
const malformed = () => new ValidationError('xml-malformed', 'O arquivo não é um XML válido.', { field: 'arquivo' });
const incomplete = (element) =>
  new ValidationError('event-incomplete', `Evento do eSocial sem o elemento obrigatório "${element}".`, { field: element });

/** Filhos elemento, pelo nome local (ignora prefixos e namespaces). */
const childElements = (node, name) => {
  const result = [];
  for (let child = node?.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 1 && (name === undefined || child.localName === name)) result.push(child);
  }

  return result;
};
const childAt = (node, path) =>
  path.split('/').reduce((current, name) => (current ? (childElements(current, name)[0] ?? null) : null), node);
const textAt = (node, path) => {
  const found = childAt(node, path);
  const text = found?.textContent?.trim() ?? '';
  return text === '' ? null : text;
};

/** Primeiro elemento (em profundidade) que satisfaz o critério; confere a profundidade máxima no caminho. */
function findElement(root, predicate) {
  const stack = [{ node: root, depth: 1 }];
  while (stack.length > 0) {
    const { node, depth } = stack.pop();
    if (depth > MAX_XML_DEPTH) throw new ValidationError('xml-too-deep', 'O XML tem aninhamento demais.', { field: 'arquivo' });
    if (predicate(node)) return node;
    const children = childElements(node);
    for (let index = children.length - 1; index >= 0; index -= 1) stack.push({ node: children[index], depth: depth + 1 });
  }

  return null;
}

/** Texto → elemento raiz (DOM), com as proteções. Exportado para os testes de segurança. */
export function parseXml(xml) {
  if (typeof xml !== 'string' || xml.length === 0) throw malformed();
  if (xml.length > MAX_XML_LENGTH) throw new ValidationError('xml-too-large', 'O XML excede o tamanho máximo.', { field: 'arquivo' });
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) {
    throw new ValidationError('xml-dtd-forbidden', 'XML com DOCTYPE ou ENTITY não é aceito.', { field: 'arquivo' });
  }

  if (FORBIDDEN_CHARS.test(xml)) throw malformed();
  // "&" só como início de referência: as 5 entidades predefinidas ou numérica (a biblioteca aceitaria "&" solto).
  if (/&(?!(?:lt|gt|amp|quot|apos|#\d{1,9}|#x[0-9a-fA-F]{1,8});)/.test(xml)) throw malformed();
  // Referências numéricas só a caracteres válidos do XML 1.0 (a biblioteca apenas avisaria).
  for (const [, hex, decimal] of xml.matchAll(/&#(?:x([0-9a-fA-F]{1,8})|(\d{1,9}));/g)) {
    const code = hex ? parseInt(hex, 16) : Number(decimal);
    const valid =
      code === 0x9 ||
      code === 0xa ||
      code === 0xd ||
      (code >= 0x20 && code <= 0xd7ff) ||
      (code >= 0xe000 && code <= 0xfffd) ||
      (code >= 0x10000 && code <= 0x10ffff);
    if (!valid) throw malformed();
  }

  let document;
  try {
    document = new DOMParser({
      // Qualquer problema — inclusive o que a biblioteca trata como aviso (ex.: atributo sem aspas) — recusa o arquivo: o
      // XML do eSocial é gerado por sistema e deve ser bem formado.
      onError: () => {
        throw malformed();
      },
    }).parseFromString(xml, 'text/xml');
  } catch {
    throw malformed();
  }

  if (!document?.documentElement) throw malformed();
  findElement(document.documentElement, () => false); // confere a profundidade máxima de todo o documento
  return document.documentElement;
}

function required(node, path) {
  const value = textAt(node, path);
  if (value === null) throw incomplete(path.split('/').at(-1));
  return value;
}

function requiredDate(node, path) {
  const date = parseDate(required(node, path));
  if (!date) throw new ValidationError('event-invalid-date', `Data inválida no elemento "${path.split('/').at(-1)}".`, { field: path });
  return date;
}

function optionalAmount(node, path) {
  const value = textAt(node, path);
  if (value === null) return null;
  const amount = Number(value);
  if (!Number.isFinite(amount)) {
    throw new ValidationError('event-invalid-amount', `Valor inválido no elemento "${path.split('/').at(-1)}".`, { field: path });
  }

  return amount;
}

function readAdmission(event) {
  // P-108: só celetista nesta fase (estatutário/temporário a confirmar com o DP).
  if (!childAt(event, 'vinculo/infoRegimeTrab/infoCeletista')) {
    throw new ValidationError(
      'event-not-celetista',
      'S-2200 sem dados de celetista (infoCeletista): outros regimes ainda não são tratados (P-108).',
      { field: 'infoCeletista' },
    );
  }

  return {
    cpf: required(event, 'trabalhador/cpfTrab'),
    registration: required(event, 'vinculo/matricula'),
    admissionDate: requiredDate(event, 'vinculo/infoRegimeTrab/infoCeletista/dtAdm'),
    jobTitle: textAt(event, 'vinculo/infoContrato/nmCargo'), // P-109: função do cadastro × cargo do S-2200 (provisório)
    cbo: textAt(event, 'vinculo/infoContrato/CBOCargo'),
    // 1.1-A14: o estabelecimento (matriz ou filial; CAEPF do empregador pessoa física), quando vier.
    establishmentType: textAt(event, 'vinculo/infoContrato/localTrabalho/localTrabGeral/tpInsc'),
    establishment: textAt(event, 'vinculo/infoContrato/localTrabalho/localTrabGeral/nrInsc'),
    fixedSalary: optionalAmount(event, 'vinculo/infoContrato/remuneracao/vrSalFx'), // descartado logo depois (P-72)
  };
}

function readTermination(event) {
  return {
    cpf: required(event, 'ideVinculo/cpfTrab'),
    registration: required(event, 'ideVinculo/matricula'),
    terminationDate: requiredDate(event, 'infoDeslig/dtDeslig'),
    reasonCode: textAt(event, 'infoDeslig/mtvDeslig'),
  };
}

function readRemuneration(event) {
  const period = required(event, 'ideEvento/perApur');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
    throw new ValidationError('event-invalid-period', 'Período de apuração inválido.', { field: 'perApur' });
  }

  const items = [];
  let establishmentType = null; // 1.1-A14: o primeiro estabelecimento da remuneração
  let establishmentNumber = null;
  for (const demonstrative of childElements(event, 'dmDev')) {
    for (const establishment of childElements(childAt(demonstrative, 'infoPerApur'), 'ideEstabLot')) {
      // Revisão da A14: dois estabelecimentos diferentes no mesmo S-1200 → nenhum (casa pelo empregador, sem chutar).
      const [type, number] = [textAt(establishment, 'tpInsc'), textAt(establishment, 'nrInsc')];
      if (establishmentNumber === null && establishmentType === null) {
        [establishmentType, establishmentNumber] = [type, number];
      } else if (establishmentNumber !== number || establishmentType !== type) {
        [establishmentType, establishmentNumber] = ['', ''];
      }
      for (const remuneration of childElements(establishment, 'remunPerApur')) {
        const registration = required(remuneration, 'matricula');
        for (const item of childElements(remuneration, 'itensRemun')) {
          const amount = optionalAmount(item, 'vrRubr');
          if (amount === null) throw incomplete('vrRubr');
          items.push({ registration, rubric: required(item, 'codRubr'), rubricTable: textAt(item, 'ideTabRubr'), amount });
        }
      }
    }
  }

  return {
    cpf: required(event, 'ideTrabalhador/cpfTrab'),
    period,
    items,
    establishmentType: establishmentType || null,
    establishment: establishmentNumber || null,
  };
}

/**
 * @returns {{ type: string, eventId: string, employer: string|null, layoutVersion: string|null, hasSignature: boolean,
 *             signatureVerified: false } & object}
 */
export function parseEsocialEvent(xml) {
  const root = parseXml(xml);
  const event = findElement(root, (node) => Object.hasOwn(SUPPORTED_EVENTS, node.localName));
  if (!event) {
    const other = findElement(root, (node) => /^evt[A-Z]/.test(node.localName));
    // 1.1-G: outro evento do eSocial vai com o nome do elemento (o núcleo o ignora e conta por tipo); sem evento, é erro
    if (other) {
      throw new ValidationError('event-unsupported', 'Evento do eSocial não comparado nesta checagem.', {
        field: 'evento',
        event: other.localName,
      });
    }

    throw new ValidationError('event-missing', 'O arquivo não é um evento do eSocial.', { field: 'evento' });
  }

  const type = SUPPORTED_EVENTS[event.localName];
  const eventId = event.getAttribute('Id');
  if (!eventId) throw incomplete('Id');
  const version = /\/(v_S_\d{2}_\d{2}_\d{2})$/.exec(event.namespaceURI ?? '')?.[1] ?? null;
  const readers = { 'S-2200': readAdmission, 'S-2299': readTermination, 'S-1200': readRemuneration };
  return {
    type,
    eventId,
    employer: textAt(event, 'ideEmpregador/nrInsc'),
    employerType: textAt(event, 'ideEmpregador/tpInsc'), // 1.1-A14: 1 = CNPJ (raiz), 2 = CPF
    layoutVersion: version ? (KNOWN_LAYOUT_VERSIONS[version] ?? version) : null,
    hasSignature: findElement(root, (node) => node.localName === 'Signature') !== null,
    signatureVerified: false,
    ...readers[type](event),
  };
}

/**
 * 1.1-G — Nome do elemento do primeiro evento do eSocial no texto (evtRemun, evtPgtos…), sem montar o XML: serve para separar,
 * dentro do .zip do portal, os eventos comparados dos ignorados. Os comparados passam depois pelo leitor completo (que valida).
 * @returns {string|null}
 */
export function eventElementOf(xml) {
  // revisão: nome limitado (o resumo só usa os nomes da tabela; o resto vira "outro evento")
  return /<(?:[A-Za-z_][\w.-]{0,40}:)?(evt[A-Z][A-Za-z0-9]{0,40})[\s/>]/.exec(xml)?.[1] ?? null;
}

const COMPARED_ELEMENT = new RegExp(`<(?:[A-Za-z_][\\w.-]{0,40}:)?(?:${Object.keys(SUPPORTED_EVENTS).join('|')})[\\s/>]`);
const MARKUP_THAT_HIDES = /<!--|<!\[CDATA\[|<!DOCTYPE|<!ENTITY/i;

/**
 * 1.1-G (revisão) — Separação conservadora dos arquivos do .zip, sobre o texto em latin1 (os nomes de elemento são ASCII; o
 * UTF-8 só é exigido de quem vai para o leitor completo). Fica "ignorado" (sem leitura) só o que CERTAMENTE não tem evento
 * comparado: cita um evento de outro tipo, não cita evtAdmissao/evtDeslig/evtRemun em lugar nenhum e não tem comentário, CDATA
 * ou DOCTYPE (que poderiam esconder ou trocar o evento). Todo o resto vai para o leitor completo, que decide como nos soltos.
 * @param {string} text conteúdo em latin1
 * @returns {{ ignored: string } | { read: true }} ignored = nome do elemento do evento
 */
export function packageTriage(text) {
  if (COMPARED_ELEMENT.test(text) || MARKUP_THAT_HIDES.test(text)) return { read: true };
  const element = eventElementOf(text);
  return element ? { ignored: element } : { read: true };
}

/** Porta "leitor de eventos" para o serviço do núcleo (aprovado para XML real; dados reais exigem o registro LGPD, b7). */
export const esocialXmlEventReader = Object.freeze({
  approvedForRealData: APPROVED_FOR_REAL_ESOCIAL_XML,
  knownVersions: Object.values(KNOWN_LAYOUT_VERSIONS),
  read: parseEsocialEvent,
});
