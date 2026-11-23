// 1.1-D (01) — FONTE FICTÍCIA da hierarquia da árvore: quem fica abaixo de quem, pelas matrículas dos 30 colaboradores
// fictícios do seed (F-0001 a F-0030, scripts/lib/fictitious-collaborators.js). Não é a estrutura do Grupo Serbom: a fonte
// real (P-78 decidida: gestor do centro de custo) é a de core/org-chart/cost-center-hierarchy.js. Nome, função e regime vêm do
// cadastro; aqui só a posição, o superior e, na posição vaga, a função. Nunca em produção (config.js, PF_ORG_SOURCE).
//
// Montada para mostrar no QA: corte até coordenador (nível 4), funções repetidas sob o mesmo superior (× 2, inclusive PJ e
// Terceiro), quantidade 1, quem tem subordinados abaixo do corte, posições vagas acima e abaixo do corte, afastado e
// desligado (a posição do desligado fica vaga).

/** [chave da posição, chave do superior (null = topo), matrícula (null = vaga), função da vaga] */
const POSITIONS = Object.freeze([
  ['p01', null, 'F-0001'], // 1 presidência
  ['p02', 'p01', 'F-0002'], // 1.1 diretoria
  ['p03', 'p01', 'F-0003'], // 1.2 diretoria
  ['p04', 'p02', 'F-0004'], // 1.1.1 gerência
  ['p05', 'p02', 'F-0005'], // 1.1.2 gerência
  ['p06', 'p03', 'F-0006'], // 1.2.1 gerência
  ['p07', 'p03', null, 'Gerente (fictício)'], // 1.2.2 gerência vaga
  ['p08', 'p04', 'F-0008'], // 1.1.1.1 coordenação
  ['p10', 'p04', 'F-0010'], // 1.1.1.2 coordenação
  ['p11', 'p05', 'F-0011'], // 1.1.2.1 coordenação
  // Abaixo do corte: pares com a mesma função e o mesmo regime (n e n + 10) viram "função × 2".
  ['p12', 'p08', 'F-0012'],
  ['p22', 'p08', 'F-0022'],
  ['p13', 'p08', 'F-0013'],
  ['p23', 'p08', 'F-0023'],
  ['p14', 'p08', 'F-0014'],
  ['p24', 'p08', 'F-0024'],
  ['p15', 'p10', 'F-0015'],
  ['p25', 'p10', 'F-0025'],
  ['p16', 'p10', 'F-0016'],
  ['p26', 'p10', 'F-0026'],
  ['p17', 'p10', 'F-0017'], // quantidade 1: abre direto
  ['p19', 'p10', 'F-0019'], // abaixo do corte, com subordinados
  ['p29', 'p19', 'F-0029'],
  ['p30', 'p19', 'F-0030'],
  ['p20', 'p11', 'F-0020'],
  ['p21', 'p11', 'F-0021'],
  ['p27', 'p11', 'F-0027'], // desligado no seed: a posição fica vaga
  ['p28', 'p11', 'F-0028'],
  ['pv1', 'p11', null, 'Conferente (fictício)'], // vaga abaixo do corte
  ['p07b', 'p06', 'F-0007'], // afastado no seed
  ['p09', 'p06', 'F-0009'], // desligado no seed
  ['p18', 'p06', 'F-0018'], // desligado no seed
]);

export function createFictitiousOrgChartSource() {
  return Object.freeze({
    kind: 'ficticia',
    /** @returns {Promise<Array<{ key: string, parentKey: string|null, registration: string|null, vacantRole: string|null }>>} */
    async positions() {
      return POSITIONS.map(([key, parentKey, registration, vacantRole = null]) => ({ key, parentKey, registration, vacantRole }));
    },
  });
}
