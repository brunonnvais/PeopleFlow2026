// 1.2-esocial-custo — XML SINTÉTICOS do eSocial para os testes do custo de pessoal (nenhum dado real: CPFs gerados com dígito
// verificador, empresa e valores inventados). Montados pelos XSD oficiais S-1.3 (deploy/esocial-xsd) e conferidos por eles nos
// testes; o S-1.2 usa o mesmo formato com o namespace v_S_01_02_00 (sem XSD publicado: só a leitura estrutural).
// Formato do download do portal: <eSocial><retornoProcessamentoDownload><evento>…</evento><recibo>…</recibo>.
import { crc32 as zlibCrc32 } from 'node:zlib';

/** CPF fictício válido a partir de um número (9 dígitos de base + 2 verificadores). */
export function fakeCpf(n) {
  let digits = String(100000000 + n).slice(-9);
  for (const length of [9, 10]) {
    let sum = 0;
    for (let index = 0; index < length; index += 1) sum += Number(digits[index]) * (length + 1 - index);
    const rest = (sum * 10) % 11;
    digits += String(rest === 10 ? 0 : rest);
  }

  return digits;
}

const LAYOUT = { 'S-1.3': 'v_S_01_03_00', 'S-1.2': 'v_S_01_02_00' };
let sequence = 0;
const idOf = (root) => `ID1${root.padEnd(14, '0')}20261112090000${String((sequence += 1) % 100000).padStart(5, '0')}`;
const money = (cents) => (cents / 100).toFixed(2);
const employerXml = (root) => `<ideEmpregador><tpInsc>1</tpInsc><nrInsc>${root}</nrInsc></ideEmpregador>`;
/** Assinatura com a ESTRUTURA do xmldsig (o XSD exige o elemento; o valor não é verificado — P-29). */
const SIGNATURE =
  '<Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignedInfo><CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/><SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"/><Reference URI=""><Transforms><Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"/><Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/></Transforms><DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/><DigestValue>AAAA</DigestValue></Reference></SignedInfo><SignatureValue>AAAA</SignatureValue><KeyInfo><X509Data><X509Certificate>AAAA</X509Certificate></X509Data></KeyInfo></Signature>';

function eventXml(element, layout, body, { signed = true } = {}) {
  const ns = `http://www.esocial.gov.br/schema/evt/${element}/${LAYOUT[layout]}`;
  return `<eSocial xmlns="${ns}">${body}${signed ? SIGNATURE : ''}</eSocial>`;
}

/** Embrulho do download, com o recibo (e as rubricas aplicadas, no S-1200). */
function download(inner, { receipt, processedAt = '2026-09-05T10:00:00', code = '201', rubrics = [], root }) {
  const list = rubrics.length
    ? `<rubricas>${rubrics.map((r) => `<rubrica nrR="1.1.0000000000000000001" idE="${r.idE ?? ''}" prA="2026-08" idT="${r.table}" cdR="${r.code}" ntR="${r.nature}" tpR="${r.type}" inCP="${r.cp}" inFGTS="${r.fgts}"/>`).join('')}</rubricas>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8"?><eSocial><retornoProcessamentoDownload><evento>${inner}</evento><recibo><eSocial><retornoEvento><ideEmpregador><tpInsc>1</tpInsc><nrInsc>${root}</nrInsc></ideEmpregador><recepcao><tpAmb>2</tpAmb><dhRecepcao>${processedAt}</dhRecepcao><versaoAppRecepcao>1</versaoAppRecepcao></recepcao><processamento><cdResposta>${code}</cdResposta><descResposta>Sucesso.</descResposta><versaoAppProcessamento>1</versaoAppProcessamento><dhProcessamento>${processedAt}</dhProcessamento></processamento><recibo><nrRecibo>${receipt}</nrRecibo><hash>AAAA</hash>${list}</recibo></retornoEvento></eSocial></recibo></retornoProcessamentoDownload></eSocial>`;
}

/** Rubricas fictícias (código, natureza, tipo, incidências CP e FGTS). */
export const RUBRICS = Object.freeze({
  salario: { code: '0001', table: 'TAB1', nature: '1000', type: '1', cp: '11', fgts: '11', description: 'SALARIO FICTICIO' },
  horaExtra: { code: '0050', table: 'TAB1', nature: '1003', type: '1', cp: '11', fgts: '11', description: 'HORA EXTRA 50%' },
  noturno: { code: '0060', table: 'TAB1', nature: '1205', type: '1', cp: '11', fgts: '11', description: 'ADIC NOTURNO' },
  insalubridade: { code: '0070', table: 'TAB1', nature: '1202', type: '1', cp: '11', fgts: '11', description: 'INSALUBRIDADE' },
  periculosidade: { code: '0071', table: 'TAB1', nature: '1203', type: '1', cp: '11', fgts: '11', description: 'PERICULOSIDADE' },
  dsr: { code: '0080', table: 'TAB1', nature: '1002', type: '1', cp: '11', fgts: '11', description: 'DSR' },
  premio: { code: '0090', table: 'TAB1', nature: '1099', type: '1', cp: '11', fgts: '11', description: 'OUTRA VERBA' },
  inss: { code: '9001', table: 'TAB1', nature: '9201', type: '2', cp: '31', fgts: '00', description: 'INSS' },
  vale: { code: '9100', table: 'TAB1', nature: '9216', type: '2', cp: '00', fgts: '00', description: 'DESCONTO VT' },
  baseInfo: { code: '9901', table: 'TAB1', nature: '9901', type: '3', cp: '00', fgts: '00', description: 'BASE INFORMATIVA' },
});

/**
 * S-1200 no formato do download.
 * @param {{ cpf: string, registration: string, items: { rubric: object, cents: number }[], period?: string, root?: string,
 *           receipt: string, layout?: string, retifies?: string|null, category?: string, receiptRubrics?: object[]|null }} input
 */
export function s1200({
  cpf,
  registration,
  items,
  period = '2026-08',
  root = '12345678',
  receipt,
  layout = 'S-1.3',
  retifies = null,
  category = '101',
  receiptRubrics = null,
  processedAt,
  establishment = `${root}000190`, // CNPJ do estabelecimento (matriz 0001, filial 0002…)
}) {
  const itens = items
    .map(
      ({ rubric, cents }) =>
        `<itensRemun><codRubr>${rubric.code}</codRubr><ideTabRubr>${rubric.table}</ideTabRubr><vrRubr>${money(cents)}</vrRubr></itensRemun>`,
    )
    .join('');
  const body = `<evtRemun Id="${idOf(root)}"><ideEvento><indRetif>${retifies ? 2 : 1}</indRetif>${retifies ? `<nrRecibo>${retifies}</nrRecibo>` : ''}<indApuracao>1</indApuracao><perApur>${period}</perApur><tpAmb>2</tpAmb><procEmi>1</procEmi><verProc>PF-TESTE</verProc></ideEvento>${employerXml(root)}<ideTrabalhador><cpfTrab>${cpf}</cpfTrab></ideTrabalhador><dmDev><ideDmDev>FOLHA1</ideDmDev><codCateg>${category}</codCateg><infoPerApur><ideEstabLot><tpInsc>1</tpInsc><nrInsc>${establishment}</nrInsc><codLotacao>LOT01</codLotacao><remunPerApur><matricula>${registration}</matricula>${itens}</remunPerApur></ideEstabLot></infoPerApur></dmDev></evtRemun>`;
  const rubrics = receiptRubrics ?? [...new Map(items.map(({ rubric }) => [rubric.code, rubric])).values()];
  return download(eventXml('evtRemun', layout, body), { receipt, rubrics, root, processedAt });
}

/** S-1010 (inclusão) no formato do download. */
export function s1010({ rubric, root = '12345678', receipt = '1.9.0000000000000000001', layout = 'S-1.3', withNature = true }) {
  const body = `<evtTabRubrica Id="${idOf(root)}"><ideEvento><tpAmb>2</tpAmb><procEmi>1</procEmi><verProc>PF-TESTE</verProc></ideEvento>${employerXml(root)}<infoRubrica><inclusao><ideRubrica><codRubr>${rubric.code}</codRubr><ideTabRubr>${rubric.table}</ideTabRubr><iniValid>2026-01</iniValid></ideRubrica><dadosRubrica><dscRubr>${rubric.description}</dscRubr><natRubr>${withNature ? rubric.nature : '9999'}</natRubr><tpRubr>${rubric.type}</tpRubr><codIncCP>${rubric.cp}</codIncCP><codIncIRRF>9</codIncIRRF><codIncFGTS>${rubric.fgts}</codIncFGTS></dadosRubrica></inclusao></infoRubrica></evtTabRubrica>`;
  return download(eventXml('evtTabRubrica', layout, body), { receipt, root });
}

/** S-5001 (retorno do S-1200: bases e contribuição do segurado). */
export function s5001({
  cpf,
  registration,
  baseReceipt,
  baseCents,
  discountCents,
  period = '2026-08',
  root = '12345678',
  layout = 'S-1.3',
  category = '101',
}) {
  const body = `<evtBasesTrab Id="${idOf(root)}"><ideEvento><nrRecArqBase>${baseReceipt}</nrRecArqBase><indApuracao>1</indApuracao><perApur>${period}</perApur></ideEvento>${employerXml(root)}<ideTrabalhador><cpfTrab>${cpf}</cpfTrab></ideTrabalhador><infoCpCalc><tpCR>108201</tpCR><vrCpSeg>${money(discountCents)}</vrCpSeg><vrDescSeg>${money(discountCents)}</vrDescSeg></infoCpCalc><infoCp><classTrib>99</classTrib><ideEstabLot><tpInsc>1</tpInsc><nrInsc>${root}000190</nrInsc><codLotacao>LOT01</codLotacao><infoCategIncid><matricula>${registration}</matricula><codCateg>${category}</codCateg><infoBaseCS><ind13>0</ind13><tpValor>11</tpValor><valor>${money(baseCents)}</valor></infoBaseCS></infoCategIncid></ideEstabLot></infoCp></evtBasesTrab>`;
  return download(eventXml('evtBasesTrab', layout, body), { receipt: `${baseReceipt}1`, root });
}

/** S-5003 (retorno do S-1200: base e depósito do FGTS). */
export function s5003({
  cpf,
  registration,
  baseReceipt,
  baseCents,
  depositCents,
  period = '2026-08',
  root = '12345678',
  layout = 'S-1.3',
  category = '101',
}) {
  const body = `<evtBasesFGTS Id="${idOf(root)}"><ideEvento><nrRecArqBase>${baseReceipt}</nrRecArqBase><indApuracao>1</indApuracao><perApur>${period}</perApur></ideEvento>${employerXml(root)}<ideTrabalhador><cpfTrab>${cpf}</cpfTrab></ideTrabalhador><infoFGTS><ideEstab><tpInsc>1</tpInsc><nrInsc>${root}000190</nrInsc><ideLotacao><codLotacao>LOT01</codLotacao><tpLotacao>01</tpLotacao><infoTrabFGTS><matricula>${registration}</matricula><codCateg>${category}</codCateg><tpRegTrab>1</tpRegTrab><infoBaseFGTS><basePerApur><tpValor>11</tpValor><indIncid>1</indIncid><remFGTS>${money(baseCents)}</remFGTS><dpsFGTS>${money(depositCents)}</dpsFGTS></basePerApur></infoBaseFGTS></infoTrabFGTS></ideLotacao></ideEstab></infoFGTS></evtBasesFGTS>`;
  return download(eventXml('evtBasesFGTS', layout, body), { receipt: `${baseReceipt}3`, root });
}

/** S-5011 (totais do empregador na competência). */
export function s5011({
  baseCents,
  discountCents,
  period = '2026-08',
  root = '12345678',
  layout = 'S-1.3',
  processedAt = '2026-09-06T10:00:00',
  maternityCents = 0,
}) {
  const body = `<evtCS Id="${idOf(root)}"><ideEvento><indApuracao>1</indApuracao><perApur>${period}</perApur></ideEvento>${employerXml(root)}<infoCS><nrRecArqBase>1.8.0000000000000000001</nrRecArqBase><indExistInfo>1</indExistInfo><infoCPSeg><vrDescCP>${money(discountCents)}</vrDescCP><vrCpSeg>${money(discountCents)}</vrCpSeg></infoCPSeg><infoContrib><classTrib>99</classTrib><infoPJ><indCoop>0</indCoop><indConstr>0</indConstr></infoPJ></infoContrib><ideEstab><tpInsc>1</tpInsc><nrInsc>${root}000190</nrInsc><infoEstab><cnaePrep>5211701</cnaePrep><aliqRat>3</aliqRat><fap>1.0000</fap><aliqRatAjust>3.0000</aliqRatAjust></infoEstab><ideLotacao><codLotacao>LOT01</codLotacao><fpas>507</fpas><codTercs>0115</codTercs><basesRemun><indIncid>1</indIncid><codCateg>101</codCateg><basesCp><vrBcCp00>${money(baseCents)}</vrBcCp00><vrBcCp15>0.00</vrBcCp15><vrBcCp20>0.00</vrBcCp20><vrBcCp25>0.00</vrBcCp25><vrSuspBcCp00>0.00</vrSuspBcCp00><vrSuspBcCp15>0.00</vrSuspBcCp15><vrSuspBcCp20>0.00</vrSuspBcCp20><vrSuspBcCp25>0.00</vrSuspBcCp25><vrDescSest>0.00</vrDescSest><vrCalcSest>0.00</vrCalcSest><vrDescSenat>0.00</vrDescSenat><vrCalcSenat>0.00</vrCalcSenat><vrSalFam>0.00</vrSalFam><vrSalMat>${money(maternityCents)}</vrSalMat></basesCp></basesRemun></ideLotacao></ideEstab><infoCRContrib><tpCR>108201</tpCR><vrCR>${money(discountCents)}</vrCR></infoCRContrib></infoCS></evtCS>`;
  return download(eventXml('evtCS', layout, body), { receipt: receiptOf(Number(period.replace('-', '')), '5.1'), root, processedAt });
}

/** S-3000 que exclui um S-1200 pelo recibo. */
export function s3000({ cpf, excludedReceipt, period = '2026-08', root = '12345678', layout = 'S-1.3' }) {
  const body = `<evtExclusao Id="${idOf(root)}"><ideEvento><tpAmb>2</tpAmb><procEmi>1</procEmi><verProc>PF-TESTE</verProc></ideEvento>${employerXml(root)}<infoExclusao><tpEvento>S-1200</tpEvento><nrRecEvt>${excludedReceipt}</nrRecEvt><ideTrabalhador><cpfTrab>${cpf}</cpfTrab></ideTrabalhador><ideFolhaPagto><indApuracao>1</indApuracao><perApur>${period}</perApur></ideFolhaPagto></infoExclusao></evtExclusao>`;
  return download(eventXml('evtExclusao', layout, body), { receipt: `${excludedReceipt}0`, root });
}

/**
 * S-2299 (desligamento) com as verbas rescisórias, no formato do download. A competência é o mês do desligamento.
 * tsv: S-2399 (término de TSVE) no lugar do S-2299.
 */
export function s2299({
  cpf,
  registration,
  items,
  date = '2026-08-20',
  root = '12345678',
  receipt,
  layout = 'S-1.3',
  retifies = null,
  tsv = false,
  category = '701',
}) {
  const verbas = items
    .map(
      ({ rubric, cents }) =>
        `<detVerbas><codRubr>${rubric.code}</codRubr><ideTabRubr>${rubric.table}</ideTabRubr><vrRubr>${money(cents)}</vrRubr></detVerbas>`,
    )
    .join('');
  const establishment = `<ideEstabLot><tpInsc>1</tpInsc><nrInsc>${root}000190</nrInsc><codLotacao>LOT01</codLotacao>${verbas}</ideEstabLot>`;
  const ideEvento = `<ideEvento><indRetif>${retifies ? 2 : 1}</indRetif>${retifies ? `<nrRecibo>${retifies}</nrRecibo>` : ''}<tpAmb>2</tpAmb><procEmi>1</procEmi><verProc>PF-TESTE</verProc></ideEvento>`;
  const body = tsv
    ? `<evtTSVTermino Id="${idOf(root)}">${ideEvento}${employerXml(root)}<ideTrabSemVinculo><cpfTrab>${cpf}</cpfTrab><codCateg>${category}</codCateg></ideTrabSemVinculo><infoTSVTermino><dtTerm>${date}</dtTerm><verbasResc><dmDev><ideDmDev>RESC1</ideDmDev>${establishment}</dmDev></verbasResc></infoTSVTermino></evtTSVTermino>`
    : `<evtDeslig Id="${idOf(root)}">${ideEvento}${employerXml(root)}<ideVinculo><cpfTrab>${cpf}</cpfTrab><matricula>${registration}</matricula></ideVinculo><infoDeslig><mtvDeslig>02</mtvDeslig><dtDeslig>${date}</dtDeslig><indPagtoAPI>N</indPagtoAPI><verbasResc><dmDev><ideDmDev>RESC1</ideDmDev><infoPerApur>${establishment}</infoPerApur></dmDev></verbasResc></infoDeslig></evtDeslig>`;
  const rubrics = [...new Map(items.map(({ rubric }) => [rubric.code, rubric])).values()];
  return download(eventXml(tsv ? 'evtTSVTermino' : 'evtDeslig', layout, body), { receipt, rubrics, root });
}

/** Rubricas fictícias de rescisão. */
export const RESCISSION_RUBRICS = Object.freeze({
  saldo: { code: '6000', table: 'TAB1', nature: '6000', type: '1', cp: '11', fgts: '11', description: 'SALDO DE SALARIO' },
  aviso: { code: '6003', table: 'TAB1', nature: '6003', type: '1', cp: '00', fgts: '21', description: 'AVISO PREVIO INDENIZADO' },
  inss: { code: '9002', table: 'TAB1', nature: '9201', type: '2', cp: '31', fgts: '00', description: 'INSS RESCISAO' },
});

/** Número de recibo fictício no formato do eSocial ("1.1." + 19 dígitos). */
export const receiptOf = (n, prefix = '1.1') => `${prefix}.${String(n).padStart(19, '0')}`;

/** Um evento de outro tipo (ignorado e contado). */
export const s2200Stub = () =>
  '<?xml version="1.0" encoding="UTF-8"?><eSocial xmlns="http://www.esocial.gov.br/schema/evt/evtAdmissao/v_S_01_03_00"><evtAdmissao Id="ID1000000000000002026111209000000001"/></eSocial>';

/**
 * Um trabalhador completo (S-1200 + S-5001 + S-5003), com valores coerentes: base INSS = proventos com incidência CP;
 * INSS 9% da base; FGTS 8%.
 */
export function worker(
  n,
  {
    root = '12345678',
    period = '2026-08',
    layout = 'S-1.3',
    registration = `M${String(n).padStart(4, '0')}`,
    items = null,
    receipt = receiptOf(n),
    establishment = `${root}000190`,
  } = {},
) {
  const cpf = fakeCpf(n);
  const list = items ?? [
    { rubric: RUBRICS.salario, cents: 300000 + n * 100 },
    { rubric: RUBRICS.horaExtra, cents: 25000 },
    { rubric: RUBRICS.dsr, cents: 5000 },
    { rubric: RUBRICS.inss, cents: Math.round((330000 + n * 100) * 0.09) },
  ];
  const base = list
    .filter(({ rubric }) => rubric.cp === '11')
    .reduce((sum, { rubric, cents }) => sum + (rubric.type === '2' ? -cents : cents), 0);
  const discount = list.filter(({ rubric }) => rubric.cp === '31').reduce((sum, { cents }) => sum + cents, 0);
  const fgtsBase = list
    .filter(({ rubric }) => rubric.fgts === '11')
    .reduce((sum, { rubric, cents }) => sum + (rubric.type === '2' ? -cents : cents), 0);
  return {
    cpf,
    registration,
    receipt,
    base,
    discount,
    fgtsBase,
    fgts: Math.round(fgtsBase * 0.08),
    items: list,
    files: [
      { name: `S-1200-${n}.xml`, text: s1200({ cpf, registration, items: list, period, root, receipt, layout, establishment }) },
      {
        name: `S-5001-${n}.xml`,
        text: s5001({ cpf, registration, baseReceipt: receipt, baseCents: base, discountCents: discount, period, root, layout }),
      },
      {
        name: `S-5003-${n}.xml`,
        text: s5003({
          cpf,
          registration,
          baseReceipt: receipt,
          baseCents: fgtsBase,
          depositCents: Math.round(fgtsBase * 0.08),
          period,
          root,
          layout,
        }),
      },
    ],
  };
}

/** .zip (método "guardado", sem compressão) com os arquivos — como o pacote do portal, para os testes do envio. */
export function zipOf(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const data = Buffer.isBuffer(file.text) ? file.text : Buffer.from(file.text, 'utf8');
    const crc = zlibCrc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + data.length;
  }

  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}
