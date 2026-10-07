// F37 / D10 — Portão de alteração. D10 [DEF]: "Qualquer alteração exige dupla checagem e aprovação."
// Todo caso de uso que grava chama o portão ANTES de gravar. O fluxo operacional de D10 (quem faz a segunda
// checagem, como aprova, linha × lote) está EM ABERTO (P-23, P-35): nenhuma implementação daqui cumpre D10.
import { ChangeNotApprovedError } from '../shared/errors.js';

/**
 * Contrato:
 *   gate.d10Compliant: boolean — se a implementação cumpre D10 (nenhuma cumpre ainda)
 *   gate.ensureCanApplyNow(request): Promise<{ approvalRef: string|null }>
 *     request = { actorUserId, module, entityType, entityId, operation, correlationId, batchId? }
 *     Lança ChangeNotApprovedError se a alteração não pode ser aplicada agora.
 */

/**
 * Aplica direto. SOMENTE desenvolvimento e testes: NÃO é dupla checagem e NÃO cumpre D10.
 * [ASSUNÇÃO TÉCNICA TEMPORÁRIA] até a definição de P-23/P-35.
 */
export function createProvisionalDirectGate({ onRequest = () => {} } = {}) {
  return Object.freeze({
    kind: 'provisional-direct',
    d10Compliant: false,
    async ensureCanApplyNow(request) {
      onRequest(request);
      return { approvalRef: null };
    },
  });
}

/** Recusa toda alteração direta: nada é aplicado sem um fluxo de aprovação (ainda inexistente). */
export function createApprovalRequiredGate({ onRequest = () => {} } = {}) {
  return Object.freeze({
    kind: 'approval-required',
    d10Compliant: false,
    async ensureCanApplyNow(request) {
      onRequest(request);
      throw new ChangeNotApprovedError();
    },
  });
}
