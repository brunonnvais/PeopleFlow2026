// F41 / b8+b9 — XML FICTÍCIOS de eventos do eSocial gerados pelo projeto, no formato do portal (namespace do leiaute,
// assinatura fictícia; também embrulhado e na versão S-1.2). Nenhum dado real: CPF e empresa dos colaboradores do seed
// fictício (fictitious-collaborators.js: CPFs na faixa fictícia 000.0xx), raízes de CNPJ fictícias das empresas FIC-01 e
// FIC-02 ("Empresas do grupo" de dev/teste), valores inventados. Um cenário (pasta) por divergência, um sem divergência e
// os de recusa. Os valores do S-1200 existem só para o XML ser completo: o sistema os descarta (P-72).
import { FICTITIOUS_COMPANY_REGISTRY, FICTITIOUS_EMPLOYER_CPF, fictitiousCollaborators } from './fictitious-collaborators.js';
import { buildZip } from './zip-writer.js';

/** b8: raízes de CNPJ FICTÍCIAS das empresas do seed (cadastradas em "Empresas do grupo" em dev/teste). */
export const FICTITIOUS_EMPLOYERS = Object.freeze({ 'FIC-01': '99999991', 'FIC-02': '99999992' });
/** Raiz de CNPJ fictícia SEM código em "Empresas do grupo" (cenário de recusa). */
export const UNKNOWN_EMPLOYER = '99999999';

/** CPF fictício com dígito verificador inválido (nunca pertence a ninguém). */
export const FICTITIOUS_CPF = '12345678900';
const NS = 'http://www.esocial.gov.br/schema/evt';
const employerXml = (root, type = 1) => `<ideEmpregador><tpInsc>${type}</tpInsc><nrInsc>${root}</nrInsc></ideEmpregador>`;
/** 1.1-A14: CNPJ completo (estabelecimento) das empresas fictícias. */
const ESTABLISHMENT = Object.fromEntries(
  FICTITIOUS_COMPANY_REGISTRY.filter((company) => company.establishment).map((company) => [company.code, company.establishment]),
);
const workplaceXml = (cnpj) =>
  cnpj ? `<localTrabalho><localTrabGeral><tpInsc>1</tpInsc><nrInsc>${cnpj}</nrInsc></localTrabGeral></localTrabalho>` : '';
const SIGNATURE = '<Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignatureValue>RklDVElDSU8=</SignatureValue></Signature>';
const seed = Object.fromEntries(fictitiousCollaborators(30).map(({ input }) => [input.registration, input]));
const shiftDay = (iso) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

export function s2200({
  id,
  registration,
  admissionDate,
  jobTitle,
  cpf = FICTITIOUS_CPF,
  employer = FICTITIOUS_EMPLOYERS['FIC-01'],
  employerType = 1,
  establishment = null,
  version = 'v_S_01_03_00',
  regime,
  padding = '',
}) {
  const regimeXml = regime ?? `<infoCeletista><dtAdm>${admissionDate}</dtAdm></infoCeletista>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<eSocial xmlns="${NS}/evtAdmissao/${version}">
  <evtAdmissao Id="${id}">
    <ideEvento><indRetif>1</indRetif><tpAmb>2</tpAmb></ideEvento>
    ${employerXml(employer, employerType)}
    <trabalhador><cpfTrab>${cpf}</cpfTrab><nmTrab>Pessoa Fictícia</nmTrab></trabalhador>
    <vinculo>
      <matricula>${registration}</matricula>
      <tpRegTrab>1</tpRegTrab>
      <infoRegimeTrab>${regimeXml}</infoRegimeTrab>
      <infoContrato>
        <nmCargo>${jobTitle}</nmCargo>
        <CBOCargo>000000</CBOCargo>
        <remuneracao><vrSalFx>1234.56</vrSalFx><undSalFixo>5</undSalFixo></remuneracao>
        ${workplaceXml(establishment)}
      </infoContrato>
    </vinculo>${padding}
  </evtAdmissao>
  ${SIGNATURE}
</eSocial>
`;
}

export function s2299({
  id,
  registration,
  terminationDate = '2026-09-30',
  cpf = FICTITIOUS_CPF,
  employer = FICTITIOUS_EMPLOYERS['FIC-01'],
}) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<eSocial xmlns="${NS}/evtDeslig/v_S_01_03_00">
  <evtDeslig Id="${id}">
    <ideEvento><indRetif>1</indRetif><tpAmb>2</tpAmb></ideEvento>
    ${employerXml(employer)}
    <ideVinculo><cpfTrab>${cpf}</cpfTrab><matricula>${registration}</matricula></ideVinculo>
    <infoDeslig><mtvDeslig>02</mtvDeslig><dtDeslig>${terminationDate}</dtDeslig></infoDeslig>
  </evtDeslig>
  ${SIGNATURE}
</eSocial>
`;
}

export function s1200({
  id,
  registration,
  period = '2026-09',
  cpf = FICTITIOUS_CPF,
  employer = FICTITIOUS_EMPLOYERS['FIC-01'],
  establishment = ESTABLISHMENT['FIC-01'], // 1.1-A14: o CNPJ completo do estabelecimento, como no XML real
}) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<eSocial xmlns="${NS}/evtRemun/v_S_01_03_00">
  <evtRemun Id="${id}">
    <ideEvento><indRetif>1</indRetif><indApuracao>1</indApuracao><perApur>${period}</perApur><tpAmb>2</tpAmb></ideEvento>
    ${employerXml(employer)}
    <ideTrabalhador><cpfTrab>${cpf}</cpfTrab></ideTrabalhador>
    <dmDev>
      <ideDmDev>D1</ideDmDev><codCateg>101</codCateg>
      <infoPerApur><ideEstabLot><tpInsc>1</tpInsc><nrInsc>${establishment}</nrInsc><codLotacao>L1</codLotacao>
        <remunPerApur><matricula>${registration}</matricula>
          <itensRemun><codRubr>1000</codRubr><ideTabRubr>T1</ideTabRubr><vrRubr>2345.67</vrRubr></itensRemun>
          <itensRemun><codRubr>1100</codRubr><ideTabRubr>T1</ideTabRubr><vrRubr>321.09</vrRubr></itensRemun>
        </remunPerApur>
      </ideEstabLot></infoPerApur>
    </dmDev>
  </evtRemun>
  ${SIGNATURE}
</eSocial>
`;
}

/** CPF e empresa (raiz do CNPJ) do colaborador do seed: a chave da checagem (D55). */
const keyOf = (registration) => ({
  cpf: seed[registration].cpf,
  employer: FICTITIOUS_EMPLOYERS[seed[registration].companyCode],
  establishment: ESTABLISHMENT[seed[registration].companyCode], // 1.1-A14 (o S-2200 e o S-1200 trazem o estabelecimento)
});

/** S-2200 igual ao cadastro do seed (ou com função/data trocadas). */
const admissionOf = (registration, id, overrides = {}) =>
  s2200({
    id,
    registration,
    admissionDate: seed[registration].admissionDate,
    jobTitle: seed[registration].jobFunction,
    ...keyOf(registration),
    ...overrides,
  });

/** b9: "embrulho" genérico com recibo, como um pacote de download (formato a confirmar com o DP, P-108). */
const wrapped = (xml) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<pacoteDownloadFicticio>
  <evento>${xml.replace(/^<\?xml[^>]*>\s*/, '')}</evento>
  <recibo><nrRecibo>1.1.0000000000000000001</nrRecibo></recibo>
</pacoteDownloadFicticio>
`;

const utf8 = (text) => Buffer.from(text, 'utf8');
const file = (name, text) => ({ name, bytes: utf8(text) });

/** @returns {{ folder: string, description: string, expected: string, files: { name: string, bytes: Buffer }[] }[]} */
export function esocialSamples() {
  return [
    {
      folder: '01-sem-divergencia',
      description: 'S-2200 de F-0002 igual ao cadastro; S-2200 e S-2299 de F-0009 (desligado no cadastro).',
      expected: 'Nenhuma divergência, nenhum aviso.',
      files: [
        file('s2200-F-0002.xml', admissionOf('F-0002', 'ID-FIC-01-A')),
        file('s2200-F-0009.xml', admissionOf('F-0009', 'ID-FIC-01-B')),
        file('s2299-F-0009.xml', s2299({ id: 'ID-FIC-01-C', registration: 'F-0009', ...keyOf('F-0009') })),
      ],
    },
    {
      folder: '02-admitido-sem-s2200',
      description: 'Só o S-1200 de F-0003 (sem o S-2200 dele).',
      expected: 'Divergência "Admitido sem S-2200" (F-0003) e aviso de salário pendente (P-28).',
      files: [file('s1200-F-0003.xml', s1200({ id: 'ID-FIC-02-A', registration: 'F-0003', ...keyOf('F-0003') }))],
    },
    {
      folder: '03-desligado-sem-s2299',
      description: 'S-2200 de F-0018 (desligado no cadastro) sem o S-2299.',
      expected: 'Divergência "Desligado no cadastro sem S-2299" (F-0018).',
      files: [file('s2200-F-0018.xml', admissionOf('F-0018', 'ID-FIC-03-A'))],
    },
    {
      folder: '04-funcao-diferente',
      description: 'S-2200 de F-0004 com outra função.',
      expected: 'Divergência "Função diferente" (F-0004), sem mostrar as funções.',
      files: [file('s2200-F-0004.xml', admissionOf('F-0004', 'ID-FIC-04-A', { jobTitle: 'Supervisor Fictício' }))],
    },
    {
      folder: '05-data-admissao-diferente',
      description: 'S-2200 de F-0005 com a admissão um dia depois.',
      expected: 'Divergência "Data de admissão diferente" (F-0005), sem mostrar as datas.',
      files: [file('s2200-F-0005.xml', admissionOf('F-0005', 'ID-FIC-05-A', { admissionDate: shiftDay(seed['F-0005'].admissionDate) }))],
    },
    {
      folder: '06-salario-pendente-p28',
      description: 'S-2200 de F-0006 igual ao cadastro e o S-1200 dele.',
      expected: 'Nenhuma divergência; aviso "comparação de salário pendente (P-28)". Nenhum valor aparece.',
      files: [
        file('s2200-F-0006.xml', admissionOf('F-0006', 'ID-FIC-06-A')),
        file('s1200-F-0006.xml', s1200({ id: 'ID-FIC-06-B', registration: 'F-0006', ...keyOf('F-0006') })),
      ],
    },
    {
      folder: '07-avisos-p46',
      description: 'S-2200 de um CPF fora do cadastro (FIC-9999); S-2200 e S-2299 de F-0008 (ativo no cadastro).',
      expected: 'Avisos P-46: colaborador não encontrado (CPF + empresa) e S-2299 para colaborador ativo.',
      files: [
        file(
          's2200-FIC-9999.xml',
          s2200({ id: 'ID-FIC-07-A', registration: 'FIC-9999', admissionDate: '2024-01-10', jobTitle: 'Porteiro' }),
        ),
        file('s2200-F-0008.xml', admissionOf('F-0008', 'ID-FIC-07-B')),
        file('s2299-F-0008.xml', s2299({ id: 'ID-FIC-07-C', registration: 'F-0008', ...keyOf('F-0008') })),
      ],
    },
    {
      folder: '08-recusados-por-arquivo',
      description:
        'DOCTYPE com entidade externa (XXE), expansão de entidades, evento não suportado (S-2206), XML malformado, ' +
        'um evento repetido e um S-2200 válido.',
      expected: '4 arquivos recusados (Erro), 1 aviso de evento repetido; o S-2200 válido de F-0002 é lido.',
      files: [
        file(
          'xxe-entidade-externa.xml',
          '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE eSocial [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>\n<eSocial><evtAdmissao Id="X">&xxe;</evtAdmissao></eSocial>\n',
        ),
        file(
          'expansao-de-entidades.xml',
          '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE r [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]>\n<r>&b;</r>\n',
        ),
        file(
          'evento-nao-suportado-s2206.xml',
          `<?xml version="1.0" encoding="UTF-8"?>\n<eSocial xmlns="${NS}/evtAltContratual/v_S_01_03_00"><evtAltContratual Id="ID-FIC-08-X">${employerXml(FICTITIOUS_EMPLOYERS['FIC-01'])}</evtAltContratual></eSocial>\n`,
        ),
        file('xml-malformado.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<eSocial><evtAdmissao Id="ID-FIC-08-Y">\n'),
        file('s2200-F-0002.xml', admissionOf('F-0002', 'ID-FIC-08-A')),
        file('s2200-F-0002-copia.xml', admissionOf('F-0002', 'ID-FIC-08-A')),
      ],
    },
    {
      folder: '09-codificacao-iso-8859-1',
      description: 'XML salvo em ISO-8859-1.',
      expected: 'Envio recusado: "Salve o XML em UTF-8."',
      files: [
        {
          name: 's2200-iso-8859-1.xml',
          bytes: Buffer.from(
            admissionOf('F-0002', 'ID-FIC-09-A', { jobTitle: 'Função Fictícia' }).replace('encoding="UTF-8"', 'encoding="ISO-8859-1"'),
            'latin1',
          ),
        },
      ],
    },
    {
      folder: '10-acima-de-100kb',
      description: 'S-2200 com mais de 100 KB.',
      expected: 'Envio recusado: "passa de 100 KB".',
      files: [
        file(
          's2200-grande.xml',
          admissionOf('F-0002', 'ID-FIC-10-A', { padding: `\n    <!-- ${'preenchimento fictício '.repeat(5000)} -->` }),
        ),
      ],
    },
    {
      folder: '11-mais-de-1000-arquivos',
      description: '1.001 arquivos S-2200 pequenos (1.1-G: o limite é 1.000).',
      expected: 'Envio recusado: "Envie de 1 a 1.000 arquivos XML."',
      files: Array.from({ length: 1001 }, (_, index) =>
        file(`s2200-${String(index + 1).padStart(2, '0')}.xml`, admissionOf('F-0002', `ID-FIC-11-${index + 1}`)),
      ),
    },
    {
      folder: '12-empresa-sem-codigo',
      description: 'S-2200 com a raiz de CNPJ 99999999, que não está em "Empresas do grupo".',
      expected: 'Arquivo recusado: "Empresa do XML (CNPJ raiz 99999999) sem código cadastrado em Empresas do grupo (P-107)".',
      files: [
        file('s2200-empresa-sem-codigo.xml', admissionOf('F-0002', 'ID-FIC-12-A', { employer: UNKNOWN_EMPLOYER, establishment: null })),
      ],
    },
    {
      folder: '13-mesmo-cpf-outra-empresa',
      description: 'S-2200 com o CPF de F-0002 (da FIC-01), mas com o CNPJ da FIC-02: a chave é CPF + empresa (D55).',
      expected: 'Aviso: colaborador não encontrado no cadastro (CPF + empresa). Nenhuma divergência para F-0002.',
      files: [
        file(
          's2200-F-0002-outra-empresa.xml',
          admissionOf('F-0002', 'ID-FIC-13-A', {
            employer: FICTITIOUS_EMPLOYERS[seed['F-0002'].companyCode === 'FIC-01' ? 'FIC-02' : 'FIC-01'],
            establishment: ESTABLISHMENT[seed['F-0002'].companyCode === 'FIC-01' ? 'FIC-02' : 'FIC-01'],
          }),
        ),
      ],
    },
    {
      folder: '14-portal-embrulhado-s1-2',
      description: 'S-2200 de F-0002 na versão S-1.2, dentro de um pacote com recibo (como o download do portal, P-108).',
      expected: 'Lido normalmente: nenhuma divergência, nenhum aviso.',
      files: [file('pacote-s2200-F-0002-s1-2.xml', wrapped(admissionOf('F-0002', 'ID-FIC-14-A', { version: 'v_S_01_02_00' })))],
    },
    {
      folder: '15-versao-desconhecida',
      description: 'S-2200 de F-0002 com uma versão de leiaute que o sistema não conhece (v_S_01_09_00).',
      expected: 'Lido, com aviso "Versão do leiaute não reconhecida" (P-29, P-108).',
      files: [file('s2200-F-0002-versao-nova.xml', admissionOf('F-0002', 'ID-FIC-15-A', { version: 'v_S_01_09_00' }))],
    },
    {
      folder: '17-matriz-e-filial',
      description:
        'S-2200 da filial (FIC-04) e da matriz (FIC-03), mesma raiz fictícia, cada um com o CNPJ completo em localTrabGeral (1.1-A14).',
      expected:
        'Cada arquivo casa com o próprio código (FIC-04 e FIC-03): avisos "colaborador não encontrado no cadastro", nenhum "empresa ambígua".',
      files: [
        file(
          's2200-filial-FIC-04.xml',
          admissionOf('F-0002', 'ID-FIC-17-A', { employer: '99999993', establishment: ESTABLISHMENT['FIC-04'] }),
        ),
        file(
          's2200-matriz-FIC-03.xml',
          admissionOf('F-0002', 'ID-FIC-17-B', { employer: '99999993', establishment: ESTABLISHMENT['FIC-03'] }),
        ),
      ],
    },
    {
      folder: '18-raiz-com-dois-codigos-sem-estabelecimento',
      description: 'S-2200 com a raiz fictícia da FIC-03/FIC-04 e sem localTrabGeral (1.1-A14).',
      expected: 'Aviso "Empresa ambígua…"; o arquivo não é comparado (o sistema não chuta a empresa).',
      files: [file('s2200-sem-estabelecimento.xml', admissionOf('F-0002', 'ID-FIC-18-A', { employer: '99999993', establishment: null }))],
    },
    {
      folder: '19-empregador-pessoa-fisica',
      description: 'S-2200 de empregador pessoa física (tpInsc 2, CPF fictício da FIC-07), sem estabelecimento (1.1-A14).',
      expected: 'Casa com a FIC-07: aviso "colaborador não encontrado no cadastro"; o CPF do empregador não aparece no relatório.',
      files: [
        file(
          's2200-empregador-cpf.xml',
          admissionOf('F-0002', 'ID-FIC-19-A', { employer: FICTITIOUS_EMPLOYER_CPF, employerType: 2, establishment: null }),
        ),
      ],
    },
    {
      folder: '16-nao-celetista',
      description: 'S-2200 de F-0002 sem infoCeletista (regime estatutário fictício).',
      expected: 'Arquivo recusado: "S-2200 sem dados de celetista … (P-108)".',
      files: [
        file(
          's2200-F-0002-estatutario.xml',
          admissionOf('F-0002', 'ID-FIC-16-A', { regime: '<infoEstatutario><dtExercicio>2024-01-10</dtExercicio></infoEstatutario>' }),
        ),
      ],
    },
  ];
}

/** 1.1-G — evento FICTÍCIO de um tipo que a checagem não compara (ignorado sem erro, contado por tipo). */
const otherEvent = (element, version, id) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<eSocial xmlns="${NS}/${element}/${version}"><${element} Id="${id}">${employerXml(FICTITIOUS_EMPLOYERS['FIC-01'])}</${element}></eSocial>
`;

/**
 * 1.1-G (Bruno, 29/10) — pacotes .zip FICTÍCIOS como o download do portal: todos os eventos do período, em pastas. Ficam na raiz
 * de exemplos-esocial (envie o .zip sozinho).
 * @returns {{ name: string, description: string, expected: string, bytes: Buffer }[]}
 */
export function esocialPackageSamples() {
  const [first] = esocialSamples(); // 01-sem-divergencia: os três comparados
  const portal = buildZip([
    { name: 'eventos/', content: '' },
    ...first.files.map((item) => ({ name: `eventos/2026-09/${item.name}`, content: Buffer.from(item.bytes) })),
    { name: 'eventos/2026-09/s1210-F-0002.xml', content: otherEvent('evtPgtos', 'v_S_01_03_00', 'ID-FIC-20-A') },
    { name: 'eventos/2026-09/s1210-F-0009.xml', content: otherEvent('evtPgtos', 'v_S_01_03_00', 'ID-FIC-20-B') },
    { name: 'eventos/2026-09/s2205-F-0002.xml', content: otherEvent('evtAltCadastral', 'v_S_01_03_00', 'ID-FIC-20-C') },
    { name: 'LEIA-ME.txt', content: 'Pacote FICTÍCIO de teste (1.1-G).' },
  ]);
  const nested = buildZip([{ name: 'dentro.zip', content: portal, store: true }]);
  // 1.1-G2: o mês em dois .zip (como agosto no portal) — o S-2200 num, o S-1200 de setembro no outro; e um .zip de outro mês
  const firstPart = buildZip([
    { name: 's2200-F-0006.xml', content: admissionOf('F-0006', 'ID-FIC-22-A') },
    { name: 's1210-F-0006.xml', content: otherEvent('evtPgtos', 'v_S_01_03_00', 'ID-FIC-22-B') },
  ]);
  const secondPart = buildZip([
    { name: 's1200-F-0006.xml', content: s1200({ id: 'ID-FIC-22-C', registration: 'F-0006', period: '2026-09', ...keyOf('F-0006') }) },
    { name: 's2205-F-0006.xml', content: otherEvent('evtAltCadastral', 'v_S_01_03_00', 'ID-FIC-22-D') },
  ]);
  const otherMonth = buildZip([
    { name: 's1200-F-0006.xml', content: s1200({ id: 'ID-FIC-23-A', registration: 'F-0006', period: '2026-08', ...keyOf('F-0006') }) },
  ]);
  return [
    {
      name: '20-pacote-do-portal.zip',
      description: 'O cenário 01 (S-2200, S-2200 e S-2299) em pastas, mais 2 S-1210, 1 S-2205 e um LEIA-ME.txt.',
      expected: 'Como o 01 (nenhuma divergência); arquivos enviados 7; ignorados: S-1210: 2, S-2205: 1, não XML: 1.',
      bytes: portal,
    },
    {
      name: '21-zip-dentro-de-zip.zip',
      description: 'O pacote 20 dentro de outro .zip.',
      expected: 'Envio recusado: ".zip dentro de .zip não é aceito".',
      bytes: nested,
    },
    {
      name: '22-mes-em-dois-zips-parte-1.zip',
      description: '1.1-G2: 1ª parte do mês 09/2026 — S-2200 de F-0006 e 1 S-1210 (envie junto com a parte 2).',
      expected: 'Com a parte 2: nenhuma divergência; aviso de salário pendente; competência 09/2026; ignorados S-1210: 1, S-2205: 1.',
      bytes: firstPart,
    },
    {
      name: '22-mes-em-dois-zips-parte-2.zip',
      description: '1.1-G2: 2ª parte do mês 09/2026 — S-1200 de F-0006 (perApur 2026-09) e 1 S-2205.',
      expected: 'Sozinha: "Admitido sem S-2200" (F-0006), porque o S-2200 está na parte 1. Com a parte 1: como acima.',
      bytes: secondPart,
    },
    {
      name: '23-outro-mes.zip',
      description: '1.1-G2: S-1200 de F-0006 de 08/2026.',
      expected: 'Com a parte 2 do 22: recusado — "Os .zip são de meses diferentes (1º: 09/2026; 2º: 08/2026)…".',
      bytes: otherMonth,
    },
  ];
}
