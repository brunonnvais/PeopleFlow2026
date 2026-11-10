// Dados FICTÍCIOS de colaborador para os testes (b2: campos da folha da v2.4). CPF com dígitos verificadores válidos
// sobre a base 000000xxx (scripts/lib/fictitious-collaborators.js); empresas FIC-01/FIC-02. Nenhum dado real.
import { fictitiousCpf } from '../../scripts/lib/fictitious-collaborators.js';

export { fictitiousCpf };

/** Campos novos (núcleo) de um colaborador fictício "n". */
export const payrollFields = (n = 1, overrides = {}) => ({
  cpf: fictitiousCpf(n),
  companyCode: 'FIC-01',
  name: `Pessoa Fictícia ${String(n).padStart(3, '0')}`,
  costCenter: '01.02.02.04', // QA da C: padrão dos testes — nenhum teste o altera no simulador (o "Inativar um" pega o primeiro ativo)
  department: 'Armazenagem',
  shift: '1º turno',
  ...overrides,
});

/** Mesmo colaborador no contrato da API (pt-BR). */
export const payrollApiFields = (n = 1, overrides = {}) => ({
  cpf: fictitiousCpf(n),
  empresa: 'FIC-01',
  nome: `Pessoa Fictícia ${String(n).padStart(3, '0')}`,
  centroCusto: '01.02.02.04',
  departamento: 'Armazenagem',
  turno: '1º turno',
  ...overrides,
});

/** Chave de ligação (CPF + código da empresa) do colaborador fictício "n". */
export const keyOfFictitious = (n = 1, companyCode = 'FIC-01') => `${fictitiousCpf(n)}|${companyCode}`;

/** Colunas da folha no CSV de importação, na ordem usada por `importColumns`. */
export const IMPORT_PAYROLL_HEADER = 'cpf;código da empresa;nome;centro de custo;departamento;turno';

/** Valores das colunas da folha para a linha do colaborador fictício "n" (mesma ordem de IMPORT_PAYROLL_HEADER). */
export const importPayroll = (n = 1, { companyCode = 'FIC-01', cpf = fictitiousCpf(n) } = {}) =>
  [cpf, companyCode, `Pessoa Fictícia ${String(n).padStart(3, '0')}`, '01.02.02.04', 'Armazenagem', '1º turno'].join(';');

/**
 * 1.1-ajustes-rh: na edição, função e turno só aceitam o que já está no cadastro. Estes colaboradores FICTÍCIOS (desligados,
 * CPFs da faixa 900+) só existem para pôr no cadastro os valores que um teste usa na alteração.
 * @param {{ insert(record: object, key: string): Promise<unknown> }} store
 * @param {(record: object) => string} keyOf
 */
export async function insertChoiceReferences(store, keyOf, { jobFunctions = [], shifts = [] } = {}) {
  const count = Math.max(jobFunctions.length, shifts.length);
  for (let index = 0; index < count; index += 1) {
    const n = 900 + index;
    const record = {
      id: `ref-${n}`,
      ...payrollFields(n, { shift: shifts[index] ?? '1º turno' }),
      registration: `REF-${n}`,
      admissionDate: '2020-01-01',
      jobFunction: jobFunctions[index] ?? 'Conferente',
      employmentType: 'CLT',
      unit: 'Unidade A',
      status: 'terminated',
      version: 1,
    };
    await store.insert(record, keyOf(record));
  }
}
