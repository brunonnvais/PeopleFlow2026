// F37 — Consulta da trilha de auditoria. Única forma de expor a trilha: exige a permissão "auditoria × ver" (F35).
// Quem recebe essa permissão no seed está em aberto (P-40): nenhum perfil inicial a tem.

/** @param {{ audit: { list(filter?: object): Promise<object[]> }, authorizer: object }} deps */
export function createAuditQueryService({ audit, authorizer }) {
  return Object.freeze({
    async list(identity, filter = {}) {
      await authorizer.ensure(identity, 'audit', 'view');
      return audit.list(filter);
    },
  });
}
