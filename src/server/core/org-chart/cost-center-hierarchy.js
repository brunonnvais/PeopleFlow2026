// P-78 DECIDIDA (Tadeu, documento de decisões de 19/10, linha "Organograma"; registrada em 21/10): "A pessoa fica abaixo do
// gestor do centro de custo dela". Fonte REAL da hierarquia do organograma (01), no lugar da fictícia fora de
// desenvolvimento e teste:
// - o gestor de um centro de custo é um usuário (Gestores de centro de custo, 42; E9); a caixa dele é o colaborador ligado a
//   esse usuário (L8). Usuário inativo ou sem colaborador ligado não vira caixa;
// - cada colaborador ativo fica abaixo do gestor do centro de custo dele; o próprio gestor fica abaixo do gestor do centro
//   de custo DELE (o "nível acima" da P-78), e no topo quando é o gestor do próprio centro de custo ou ninguém está acima;
// - [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] quem está em centro de custo sem gestor (ou sem centro de custo) e não é gestor fica
//   fora do quadro, contado à parte ("fora do quadro"), até o RH carregar o gestor. A P-78 manda o escalonamento sem gestor
//   à Diretoria, mas não diz como desenhar essas pessoas;
// - um ciclo (A gere o centro de custo de B e B o de A) é cortado: quem fecha o ciclo vai para o topo.
// Nome, função e regime continuam vindo do cadastro (org-chart-service.js). Nada é gravado aqui.
import { caseInsensitiveKey } from '../shared/values.js';

export const COST_CENTER_ORG_SOURCE = 'centro-de-custo';

const blank = (value) => String(value ?? '').trim() === '';
const ccKey = (value) => caseInsensitiveKey(String(value).trim());

/**
 * @param {Array<{ id: string, name?: string, costCenter?: string|null, status?: string }>} people  o cadastro
 * @param {Array<{ costCenter: string, userId: string }>} managers  os gestores de centro de custo
 * @param {Map<string, string>} collaboratorOfUser  usuário ATIVO → colaborador ligado (L8)
 * @returns {{ positions: Array<{ key: string, parentKey: string|null, collaboratorId: string, registration: null,
 *            vacantRole: null }>, outside: number }}
 */
export function costCenterPositions(people, managers, collaboratorOfUser) {
  const active = people.filter((person) => person.status !== 'terminated');
  const byId = new Map(active.map((person) => [person.id, person]));
  const managerByCostCenter = new Map();
  for (const entry of managers) {
    const collaboratorId = collaboratorOfUser.get(entry.userId) ?? null;
    if (collaboratorId && byId.has(collaboratorId)) managerByCostCenter.set(ccKey(entry.costCenter), collaboratorId);
  }

  const managerIds = new Set(managerByCostCenter.values());
  const parent = new Map();
  for (const person of active) {
    const manager = blank(person.costCenter) ? null : (managerByCostCenter.get(ccKey(person.costCenter)) ?? null);
    const above = manager && manager !== person.id ? manager : null;
    if (above || managerIds.has(person.id)) parent.set(person.id, above);
  }

  // Ciclo: segue os superiores; ao voltar a alguém do mesmo caminho, quem fechou o ciclo vai para o topo.
  const ordered = [...parent.keys()].sort();
  for (const start of ordered) {
    const path = new Set();
    let current = start;
    while (current !== null && parent.has(current)) {
      path.add(current);
      const next = parent.get(current);
      if (next !== null && path.has(next)) {
        parent.set(current, null);
        break;
      }

      current = next;
    }
  }

  const byName = (a, b) => String(byId.get(a)?.name ?? '').localeCompare(String(byId.get(b)?.name ?? ''), 'pt-BR');
  const positions = [...parent.keys()]
    .sort(byName)
    .map((id) => ({ key: id, parentKey: parent.get(id), collaboratorId: id, registration: null, vacantRole: null }));
  return { positions, outside: active.length - positions.length };
}

/**
 * @param {{ collaborators: { list(): Promise<object[]> }, managers: { list(): Promise<Array<{ costCenter: string, userId: string }>> },
 *           userOf: (userId: string) => Promise<{ active: boolean, collaboratorId?: string }|null> }} deps
 */
export function createCostCenterOrgChartSource({ collaborators, managers, userOf }) {
  return Object.freeze({
    kind: COST_CENTER_ORG_SOURCE,
    async positions() {
      const entries = await managers.list();
      const collaboratorOfUser = new Map();
      for (const userId of new Set(entries.map((entry) => entry.userId))) {
        const user = await userOf(userId);
        if (user?.active && user.collaboratorId) collaboratorOfUser.set(userId, user.collaboratorId);
      }

      return costCenterPositions(await collaborators.list(), entries, collaboratorOfUser);
    },
  });
}
