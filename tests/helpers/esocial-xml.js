// Geradores de XML SINTÉTICO do eSocial (estrutura do leiaute S-1.x, só os elementos usados na checagem).
// CPFs com dígitos repetidos (inválidos de propósito: não pertencem a ninguém), empregador e valores fictícios.

const NS = 'http://www.esocial.gov.br/schema/evt';
const SIGNATURE = '<Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignatureValue>U0lOVEVUSUNP</SignatureValue></Signature>';
// b8: raiz de CNPJ fictícia da FIC-01 ("Empresas do grupo" dos testes); outra empresa: troque com employerOf().
const EMPLOYER = '<ideEmpregador><tpInsc>1</tpInsc><nrInsc>99999991</nrInsc></ideEmpregador>';

export function s2200({ id, cpf, registration, admissionDate, jobTitle, salary }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<eSocial xmlns="${NS}/evtAdmissao/v_S_01_03_00">
  <evtAdmissao Id="${id}">
    <ideEvento><indRetif>1</indRetif><tpAmb>2</tpAmb></ideEvento>
    ${EMPLOYER}
    <trabalhador><cpfTrab>${cpf}</cpfTrab><nmTrab>Pessoa Sintética</nmTrab></trabalhador>
    <vinculo>
      <matricula>${registration}</matricula>
      <tpRegTrab>1</tpRegTrab>
      <infoRegimeTrab><infoCeletista><dtAdm>${admissionDate}</dtAdm></infoCeletista></infoRegimeTrab>
      <infoContrato>
        <nmCargo>${jobTitle}</nmCargo>
        <CBOCargo>000000</CBOCargo>
        <remuneracao><vrSalFx>${salary}</vrSalFx><undSalFixo>5</undSalFixo></remuneracao>
      </infoContrato>
    </vinculo>
  </evtAdmissao>
  ${SIGNATURE}
</eSocial>`;
}

export function s2299({ id, cpf, registration, terminationDate }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<eSocial xmlns="${NS}/evtDeslig/v_S_01_03_00">
  <evtDeslig Id="${id}">
    <ideEvento><indRetif>1</indRetif><tpAmb>2</tpAmb></ideEvento>
    ${EMPLOYER}
    <ideVinculo><cpfTrab>${cpf}</cpfTrab><matricula>${registration}</matricula></ideVinculo>
    <infoDeslig><mtvDeslig>02</mtvDeslig><dtDeslig>${terminationDate}</dtDeslig></infoDeslig>
  </evtDeslig>
  ${SIGNATURE}
</eSocial>`;
}

/** @param {{ id: string, cpf: string, period: string, items: { registration: string, rubric: string, amount: string }[] }} input */
export function s1200({ id, cpf, period, items }) {
  const remunerations = items
    .map(
      ({ registration, rubric, amount }) =>
        `<remunPerApur><matricula>${registration}</matricula><itensRemun><codRubr>${rubric}</codRubr><ideTabRubr>T1</ideTabRubr><vrRubr>${amount}</vrRubr></itensRemun></remunPerApur>`,
    )
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<eSocial xmlns="${NS}/evtRemun/v_S_01_03_00">
  <evtRemun Id="${id}">
    <ideEvento><indRetif>1</indRetif><indApuracao>1</indApuracao><perApur>${period}</perApur><tpAmb>2</tpAmb></ideEvento>
    ${EMPLOYER}
    <ideTrabalhador><cpfTrab>${cpf}</cpfTrab></ideTrabalhador>
    <dmDev>
      <ideDmDev>D1</ideDmDev><codCateg>101</codCateg>
      <infoPerApur><ideEstabLot><tpInsc>1</tpInsc><nrInsc>00000000000000</nrInsc><codLotacao>L1</codLotacao>${remunerations}</ideEstabLot></infoPerApur>
    </dmDev>
  </evtRemun>
  ${SIGNATURE}
</eSocial>`;
}
