// 1.2.8 (AA-17 na leitura; pedido do Bruno, 24/11): com PF_MASCARAR_SALARIO=sim (só na homologação), TODO salário do cadastro
// sai do servidor mascarado — inclusive o gravado antes de a máscara ser ligada (23/11), que continua no banco como veio.
// - salário do colaborador: o mesmo cálculo da carga (HMAC do CPF; 1.1-A5), então quem entrou mascarado mostra o mesmo valor;
// - "Salário praticado" do cargo: HMAC do id do cargo;
// - vale para a ficha, o histórico, os pedidos de aprovação, a prévia e a conferência das cargas e Cargos e salários;
// - o custo de pessoal do eSocial NÃO passa por aqui: continua real e cifrado (P-161).
// Falha fechada: máscara ligada sem a chave, ou colaborador sem CPF, o valor não sai (null).
import { MASK } from '../audit/audit-trail.js';
import { cpfDigits } from '../shared/values.js';

const known = (value) => value !== null && value !== undefined && value !== '' && value !== MASK;

/**
 * @param {{ salaryOnly?: boolean, scrambler?: { salary(cpf: string): number, jobTitleSalary(id: string): number }|null }|null} scrambling
 */
export function createSalaryReadMask(scrambling = null) {
  const active = scrambling?.salaryOnly === true;
  const scrambler = active ? (scrambling.scrambler ?? null) : null;
  return Object.freeze({
    active,
    /** O salário do colaborador como sai do servidor. */
    collaborator(salary, cpf) {
      if (!active || !known(salary)) return salary;
      const digits = cpfDigits(cpf);
      return scrambler && digits.length === 11 ? scrambler.salary(digits) : null;
    },
    /** O "Salário praticado" do cargo como sai do servidor. */
    jobTitle(salary, jobTitleId) {
      if (!active || !known(salary)) return salary;
      return scrambler && jobTitleId ? scrambler.jobTitleSalary(String(jobTitleId)) : null;
    },
  });
}

/** Sem máscara (produção, desenvolvimento e teste, e homologação com a máscara desligada). */
export const NO_SALARY_MASK = createSalaryReadMask(null);
