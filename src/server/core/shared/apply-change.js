// Caminho único de escrita: portão D10 → gravação → auditoria (F37), dentro da mesma transação.
// A transação real depende do mecanismo de dados (T-04); sem ele, `transaction` apenas executa o trabalho.

/**
 * @param {{ gate: object, audit: ReturnType<typeof import('../audit/audit-trail.js').createAuditTrail>,
 *           transaction?: (work: () => Promise<any>) => Promise<any> }} deps
 * @param {{ actorUserId: string, actorLogin?: string|null, module: string, operation: string, entityType: string, entityId: string,
 *           correlationId: string, batchId?: string, sensitiveFields?: string[] }} change
 * @param {() => Promise<{ before: object|null, after: object|null, result?: any }>} persist
 */
export async function applyChange({ gate, audit, transaction = (work) => work() }, change, persist) {
  const { actorUserId, actorLogin, module, operation, entityType, entityId, correlationId, batchId, sensitiveFields = [] } = change;
  const { approvalRef } = await gate.ensureCanApplyNow({ actorUserId, module, entityType, entityId, operation, correlationId, batchId });

  return transaction(async () => {
    const { before, after, result } = await persist();
    // actorLogin: o login de quem alterou NO MOMENTO da alteração (o histórico mostra o login, nunca o id; F37).
    const context = {
      gate: gate.kind,
      ...(actorLogin ? { actorLogin } : {}),
      ...(approvalRef ? { approvalRef } : {}),
      ...(batchId ? { batchId } : {}),
    };
    await audit.record({ actorUserId, operation, entityType, entityId, before, after, correlationId, sensitiveFields, context });
    return result;
  });
}
