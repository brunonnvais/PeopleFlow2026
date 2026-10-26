// 1.1-S1 (T-16, Tadeu 19/10; fecha a P-132) — quem vê o salário de um colaborador. "Salário × ver" = alcance TOTAL (RH,
// DP, Diretoria e Administrador, Q-T4); "Salário da minha equipe × ver" = alcance EQUIPE: só o salário dos colaboradores
// dos centros de custo de que a pessoa é gestora (o mesmo escopo da A1). O alcance de equipe não vale para Cargos e
// salários (F8 continua com o alcance total). Pela permissão e pelo registro de gestores, nunca pelo nome do grupo.
import { SALARY_PERMISSION, SALARY_WAITING } from '../job-titles/job-title-definitions.js';
import { caseInsensitiveKey } from '../shared/values.js';

export const SALARY_TEAM_PERMISSION = Object.freeze({ module: 'salary-team', action: 'view' });

/**
 * @param {{ authorizer: { can(identity: object, module: string, action: string): Promise<boolean> },
 *           teamCostCenters?: (userId: string) => Promise<string[]> }} deps
 *   teamCostCenters: os centros de custo de que o usuário é gestor (registro da entrega C).
 */
export function createSalaryAccess({ authorizer, teamCostCenters = async () => [] }) {
  const total = (identity) => authorizer.can(identity, SALARY_PERMISSION.module, SALARY_PERMISSION.action);

  /** Vê o salário de quem está neste centro de custo? Total: sempre; equipe: só se for gestor do centro de custo. */
  async function ofCostCenter(identity, costCenter) {
    if (await total(identity)) return true;
    if (typeof costCenter !== 'string' || costCenter.trim() === '') return false;
    if (!(await authorizer.can(identity, SALARY_TEAM_PERMISSION.module, SALARY_TEAM_PERMISSION.action))) return false;
    const wanted = caseInsensitiveKey(costCenter);
    return (await teamCostCenters(identity.userId)).some((code) => caseInsensitiveKey(code) === wanted);
  }

  return Object.freeze({
    total,
    ofCostCenter,
    /** @param {{ costCenter?: string|null }|null} record */
    ofCollaborator: (identity, record) => ofCostCenter(identity, record?.costCenter ?? null),
  });
}

/**
 * 1.1-C4 parte 3 (P3-Q5): pedido de colaborador que mostra salário (cadastro com salário ou salário alterado — o pedido só
 * mostra o que muda) — a etapa do gestor "envolve salário" e o procurador só a decide com "Salário × ver".
 */
export const collaboratorRequestHasSalary = (request) => {
  if (request.module !== 'collaborators') return false;
  const salaryOf = (snapshot) => snapshot?.salary ?? null;
  return request.operation === 'create' ? salaryOf(request.after) !== null : salaryOf(request.before) !== salaryOf(request.after);
};

/**
 * T-16: etapa de salário decidida pelo gestor do centro de custo do colaborador (alcance equipe, ou total). Sem gestor
 * utilizável, a etapa de reserva exige o alcance total. Base dos 3 fluxos de mudança de salário (D1, depois do aceite):
 * nenhuma tela usa ainda.
 * @param {string|null} costCenter
 * @param {string} [fallback] tipo da etapa de reserva (padrão "hr")
 */
export const salaryManagerStep = (costCenter, fallback = 'hr') =>
  Object.freeze({
    kind: 'manager',
    costCenter,
    fallback,
    requires: Object.freeze({ ...SALARY_TEAM_PERMISSION, alternatives: Object.freeze([SALARY_PERMISSION]), waiting: SALARY_WAITING }),
    fallbackRequires: Object.freeze({ ...SALARY_PERMISSION, waiting: SALARY_WAITING }),
  });
