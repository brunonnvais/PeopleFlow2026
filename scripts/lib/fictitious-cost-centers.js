// QA da C: o centro de custo do cadastro é um código ATIVO da cópia dos centros de custo. Os colaboradores fictícios (seed),
// as amostras da carga e a cópia dos testes em memória usam 9 dos 10 centros de custo ativos do cadastro inicial do SIMULADOR
// (fictício, entrega A), na mesma ordem a cada execução — menos o 01.001.001.001, o primeiro ativo, que o "Inativar um" das
// Ferramentas de teste inativa (o QA da entrega A não deixa colaborador fictício nem amostra da carga fora da cópia).
export const FICTITIOUS_COST_CENTERS = Object.freeze([
  '01.001.001.002',
  '01.001.001.003',
  '01.001.001.005',
  '01.001.002.004',
  '01.002.002.004',
  '01.002.001.001',
  '02.001.001.001',
  '02.001.002.004',
  '02.001.001.003',
]);
