// ADAPTADOR 1.2-esocial-custo — XML do eSocial → eventos normalizados do CUSTO DE PESSOAL (S-1200, S-1010, S-5001, S-5003,
// S-5011 e S-3000). Mesmas proteções do leitor da checagem (parseXml: tamanho, DOCTYPE/ENTITY, caracteres, profundidade).
// Formato do portal (medido no pacote real de agosto/2026, só estrutura): <eSocial><retornoProcessamentoDownload><evento>
// <eSocial><evt…/></eSocial></evento><recibo>…<retornoEvento><processamento><cdResposta/><dhProcessamento/></processamento>
// <recibo><nrRecibo/>…<rubricas><rubrica cdR idT ntR tpR inCP inFGTS …/></rubricas></recibo></retornoEvento></recibo>.
// O evento solto (sem o embrulho) também é aceito (sem recibo). Nada é gravado; o conteúdo nunca vai para o log.
import { ValidationError } from '../../core/shared/errors.js';
import { KNOWN_LAYOUT_VERSIONS, parseXml } from './esocial-xml-reader.js';

/** Elemento do evento → código. */
export const COST_EVENTS = Object.freeze({
  evtRemun: 'S-1200',
  evtTabRubrica: 'S-1010',
  evtBasesTrab: 'S-5001',
  evtBasesFGTS: 'S-5003',
  evtCS: 'S-5011',
  evtExclusao: 'S-3000',
  // verbas rescisórias (Bruno, 12/11; atrás da opção "Incluir verbas rescisórias"): desligamento e término de TSVE
  evtDeslig: 'S-2299',
  evtTSVTermino: 'S-2399',
});

const children = (node, name) => {
  const result = [];
  for (let child = node?.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 1 && (name === undefined || child.localName === name)) result.push(child);
  }

  return result;
};
const at = (node, path) => path.split('/').reduce((current, name) => (current ? (children(current, name)[0] ?? null) : null), node);
const all = (node, path) => {
  const [head, ...rest] = path.split('/');
  const found = children(node, head);
  return rest.length === 0 ? found : found.flatMap((child) => all(child, rest.join('/')));
};
const text = (node, path) => {
  const value = (path ? at(node, path) : node)?.textContent?.trim() ?? '';
  return value === '' ? null : value;
};
const incomplete = (element) =>
  new ValidationError('event-incomplete', `Evento do eSocial sem o elemento obrigatório "${element}".`, { field: element });
const required = (node, path) => {
  const value = text(node, path);
  if (value === null) throw incomplete(path.split('/').at(-1));
  return value;
};

/** Valor monetário do XML (ponto decimal) em centavos inteiros: somas exatas, sem erro de ponto flutuante. */
export function toCents(value, field = 'valor') {
  if (value === null || value === undefined) return 0;
  if (!/^-?\d{1,14}(\.\d{1,2})?$/.test(value)) {
    throw new ValidationError('event-invalid-amount', `Valor inválido no elemento "${field}".`, { field });
  }

  const [whole, fraction = ''] = value.replace('-', '').split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return value.startsWith('-') ? -cents : cents;
}

const amount = (node, path) => toCents(text(node, path), path.split('/').at(-1));

/** Primeiro elemento (em profundidade) com nome de evento conhecido; o embrulho do download é percorrido. */
function findEvent(root) {
  const stack = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (Object.hasOwn(COST_EVENTS, node.localName)) return node;
    const list = children(node);
    for (let index = list.length - 1; index >= 0; index -= 1) stack.push(list[index]);
  }

  return null;
}

/** Recibo do download (retornoEvento), quando houver. */
function receiptOf(root) {
  const download = root.localName === 'eSocial' ? at(root, 'retornoProcessamentoDownload') : null;
  const ret = download ? at(download, 'recibo/eSocial/retornoEvento') : null;
  if (!ret) return null;
  const code = text(ret, 'processamento/cdResposta');
  return {
    number: text(ret, 'recibo/nrRecibo'),
    processedAt: text(ret, 'processamento/dhProcessamento'),
    // 201 = sucesso; 202 = sucesso com advertência (Manual do eSocial); o resto não vale
    accepted: code === '201' || code === '202',
    responseCode: code,
    rubrics: all(ret, 'recibo/rubricas/rubrica').map((node) => ({
      code: node.getAttribute('cdR') || null,
      table: node.getAttribute('idT') || null,
      nature: node.getAttribute('ntR') || null,
      type: node.getAttribute('tpR') || null,
      cpIncidence: node.getAttribute('inCP') || null,
      fgtsIncidence: node.getAttribute('inFGTS') || null,
    })),
  };
}

const employerOf = (event, path = 'ideEmpregador') => ({ type: text(event, `${path}/tpInsc`), number: text(event, `${path}/nrInsc`) });

function readRemuneration(event) {
  const period = required(event, 'ideEvento/perApur');
  const items = [];
  let priorPeriodItems = 0;
  for (const demonstrative of children(event, 'dmDev')) {
    const category = text(demonstrative, 'codCateg');
    for (const establishment of all(demonstrative, 'infoPerApur/ideEstabLot')) {
      // estabelecimento (CNPJ completo, CAEPF…): resolve a empresa do grupo (matriz e filial têm a mesma raiz)
      const place = { type: text(establishment, 'tpInsc'), number: text(establishment, 'nrInsc') };
      for (const remuneration of children(establishment, 'remunPerApur')) {
        const registration = text(remuneration, 'matricula'); // TSV sem matrícula: vem vazia
        for (const item of children(remuneration, 'itensRemun')) {
          items.push({
            registration,
            category,
            establishment: place,
            code: required(item, 'codRubr'),
            table: text(item, 'ideTabRubr'),
            cents: amount(item, 'vrRubr'),
          });
        }
      }
    }

    // diferenças de períodos anteriores (acordo/dissídio): contadas, não somadas à competência (assunção da fase 1)
    // S-1.3: infoPerAnt/ideADC/idePeriodo; S-1.2: infoPerAnt/idePeriodo (as duas formas são contadas)
    priorPeriodItems +=
      all(demonstrative, 'infoPerAnt/ideADC/idePeriodo/ideEstabLot/remunPerAnt/itensRemun').length +
      all(demonstrative, 'infoPerAnt/idePeriodo/ideEstabLot/remunPerAnt/itensRemun').length;
  }

  return {
    retification: text(event, 'ideEvento/indRetif') === '2',
    rectifiedReceipt: text(event, 'ideEvento/nrRecibo'),
    annual: text(event, 'ideEvento/indApuracao') === '2', // 13º (perApur AAAA)
    period,
    cpf: required(event, 'ideTrabalhador/cpfTrab'),
    items,
    priorPeriodItems,
  };
}

function readRubricTable(event) {
  const info = at(event, 'infoRubrica');
  const operation = ['inclusao', 'alteracao', 'exclusao'].find((name) => at(info, name));
  if (!operation) throw incomplete('infoRubrica');
  const node = at(info, operation);
  const data = at(node, 'dadosRubrica');
  const validity = operation === 'alteracao' && at(node, 'novaValidade') ? at(node, 'novaValidade') : at(node, 'ideRubrica');
  return {
    operation,
    rubric: {
      code: required(node, 'ideRubrica/codRubr'),
      table: text(node, 'ideRubrica/ideTabRubr'),
      validFrom: text(validity, 'iniValid'),
      validTo: text(validity, 'fimValid'),
      description: text(data, 'dscRubr'),
      nature: text(data, 'natRubr'),
      type: text(data, 'tpRubr'),
      cpIncidence: text(data, 'codIncCP'),
      fgtsIncidence: text(data, 'codIncFGTS'),
    },
  };
}

function readWorkerBases(event) {
  const bases = [];
  for (const establishment of all(event, 'infoCp/ideEstabLot')) {
    for (const incidence of children(establishment, 'infoCategIncid')) {
      const registration = text(incidence, 'matricula');
      const category = text(incidence, 'codCateg');
      for (const base of children(incidence, 'infoBaseCS')) {
        bases.push({
          registration,
          category,
          thirteenth: text(base, 'ind13') === '1',
          valueType: text(base, 'tpValor'),
          cents: amount(base, 'valor'),
        });
      }
    }
  }

  const calc = children(event, 'infoCpCalc');
  return {
    baseReceipt: text(event, 'ideEvento/nrRecArqBase'),
    period: required(event, 'ideEvento/perApur'),
    cpf: required(event, 'ideTrabalhador/cpfTrab'),
    bases,
    // contribuição do segurado calculada pelo eSocial (vrCpSeg) e a descontada pelo empregador (vrDescSeg)
    contributionCents: calc.reduce((sum, node) => sum + amount(node, 'vrCpSeg'), 0),
    discountedCents: calc.reduce((sum, node) => sum + amount(node, 'vrDescSeg'), 0),
  };
}

function readFgtsBases(event) {
  const workers = [];
  for (const worker of all(event, 'infoFGTS/ideEstab/ideLotacao/infoTrabFGTS')) {
    const bases = all(worker, 'infoBaseFGTS/basePerApur').map((base) => ({
      valueType: text(base, 'tpValor'),
      baseCents: amount(base, 'remFGTS'),
      depositCents: amount(base, 'dpsFGTS'),
    }));
    workers.push({ registration: text(worker, 'matricula'), category: text(worker, 'codCateg'), bases });
  }

  return {
    baseReceipt: text(event, 'ideEvento/nrRecArqBase'),
    period: required(event, 'ideEvento/perApur'),
    cpf: required(event, 'ideTrabalhador/cpfTrab'),
    workers,
  };
}

function readEmployerContributions(event) {
  const info = at(event, 'infoCS');
  let basesCents = 0;
  let maternityCents = 0;
  for (const bases of all(info, 'ideEstab/ideLotacao/basesRemun/basesCp')) {
    for (const name of ['vrBcCp00', 'vrBcCp15', 'vrBcCp20', 'vrBcCp25']) basesCents += amount(bases, name);
    // salário-maternidade: no S-5011 vem à parte (vrSalMat); no S-5001, como tpValor 32 da base do segurado
    maternityCents += amount(bases, 'vrSalMat');
  }

  return {
    baseReceipt: text(info, 'nrRecArqBase'),
    period: required(event, 'ideEvento/perApur'),
    annual: text(event, 'ideEvento/indApuracao') === '2',
    basesCents,
    maternityCents,
    discountedCents: amount(info, 'infoCPSeg/vrDescCP'),
    contributionCents: amount(info, 'infoCPSeg/vrCpSeg'),
  };
}

function readExclusion(event) {
  return {
    excludedType: required(event, 'infoExclusao/tpEvento'),
    excludedReceipt: required(event, 'infoExclusao/nrRecEvt'),
    period: text(event, 'infoExclusao/ideFolhaPagto/perApur'),
  };
}

/**
 * S-2299 (verbasResc/dmDev/infoPerApur/ideEstabLot/detVerbas) e S-2399 (verbasResc/dmDev/ideEstabLot/detVerbas): as verbas
 * rescisórias, com a mesma forma dos itens do S-1200. A competência é o mês do desligamento/término (é nele que o eSocial
 * soma a rescisão no S-5001/S-5003).
 */
function readTermination(event, { tsv }) {
  const who = at(event, tsv ? 'ideTrabSemVinculo' : 'ideVinculo');
  const date = required(event, tsv ? 'infoTSVTermino/dtTerm' : 'infoDeslig/dtDeslig');
  const registration = text(who, 'matricula');
  const category = text(who, 'codCateg');
  const items = [];
  let priorPeriodItems = 0;
  for (const demonstrative of all(event, tsv ? 'infoTSVTermino/verbasResc/dmDev' : 'infoDeslig/verbasResc/dmDev')) {
    for (const establishment of all(demonstrative, tsv ? 'ideEstabLot' : 'infoPerApur/ideEstabLot')) {
      const place = { type: text(establishment, 'tpInsc'), number: text(establishment, 'nrInsc') };
      for (const item of children(establishment, 'detVerbas')) {
        items.push({
          registration,
          category,
          establishment: place,
          code: required(item, 'codRubr'),
          table: text(item, 'ideTabRubr'),
          cents: amount(item, 'vrRubr'),
        });
      }
    }

    priorPeriodItems += all(demonstrative, 'infoPerAnt/idePeriodo/ideEstabLot/detVerbas').length;
  }

  return {
    retification: text(event, 'ideEvento/indRetif') === '2',
    rectifiedReceipt: text(event, 'ideEvento/nrRecibo'),
    cpf: required(who, 'cpfTrab'),
    registration,
    date,
    period: date.slice(0, 7),
    items,
    priorPeriodItems,
  };
}

const READERS = {
  'S-1200': readRemuneration,
  'S-1010': readRubricTable,
  'S-5001': readWorkerBases,
  'S-5003': readFgtsBases,
  'S-5011': readEmployerContributions,
  'S-3000': readExclusion,
  'S-2299': (event) => readTermination(event, { tsv: false }),
  'S-2399': (event) => readTermination(event, { tsv: true }),
};

/**
 * Elemento <eSocial> do EVENTO (o que o XSD descreve): o de dentro do embrulho do download, ou a raiz quando solto.
 * @returns {Element|null}
 */
export function eventDocumentOf(root) {
  const inner = at(root, 'retornoProcessamentoDownload/evento/eSocial');
  return inner ?? (root.localName === 'eSocial' ? root : null);
}

/**
 * @param {string} xml
 * @returns {{ type: string, element: string, eventId: string|null, layoutVersion: string|null, namespace: string|null,
 *             employer: { type: string|null, number: string|null }, receipt: object|null } & object}
 */
export function parseCostEvent(xml) {
  const root = parseXml(xml);
  const event = findEvent(root);
  if (!event) throw new ValidationError('event-unsupported', 'Evento do eSocial não usado no custo de pessoal.', { field: 'evento' });
  const type = COST_EVENTS[event.localName];
  const version = /\/(v_S_\d{2}_\d{2}_\d{2})$/.exec(event.namespaceURI ?? '')?.[1] ?? null;
  return {
    type,
    element: event.localName,
    eventId: event.getAttribute('Id') || null,
    namespace: event.namespaceURI || null,
    layoutVersion: version ? (KNOWN_LAYOUT_VERSIONS[version] ?? version) : null,
    employer: employerOf(event),
    receipt: receiptOf(root),
    ...READERS[type](event),
  };
}
