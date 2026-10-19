// 1.1-D (01; 6.1 G1–G7, G10) — Árvore do organograma: monta as caixas a partir de uma FONTE da hierarquia (trocável; por
// enquanto fictícia, P-78) e do cadastro de colaboradores (nome, função e regime). Regras no servidor:
// - G3: até o nível de corte, a caixa mostra nome, função e a numeração (1, 1.1, 1.1.1…); posição vaga sem nome.
// - G4: abaixo do corte, só função; quem não tem subordinados é agrupado por função (e regime) sob o mesmo superior, com a
//   quantidade; quem tem subordinados aparece sozinho, só com a função.
// - G5/G10 (P-129): todos veem a árvore; só quem tem "Cadastro de colaboradores × ver" recebe os ids para abrir o cadastro e
//   a lista de pessoas de um grupo. Salário nunca entra aqui.
// - G6: o corte é o parâmetro "organograma.nivel-corte" (36), alterado pelo RH pela fila.
// - G7: o regime diferente de CLT vai como etiqueta (46). D-e (P-129): desligado sai da caixa; a posição fica vaga.
import { CLT } from '../collaborators/collaborator.js';
import { ORG_CHART_CUT_LEVEL } from '../parameters/parameter-definitions.js';

const MODULE = 'org-chart';
export const CUT_LOCK_KEY = `parameter:${ORG_CHART_CUT_LEVEL}`;

/** Rótulos da legenda de cor por nível (G7), pelo padrão do plano de contas da G6. */
export const LEVEL_LABELS = Object.freeze(['Presidência', 'Diretoria', 'Gerência', 'Coordenação']);
/** QA da D: do nível 5 em diante, uma entrada só na legenda (a cor é a mesma). */
const legendOf = (depth) => [
  ...LEVEL_LABELS.slice(0, Math.min(depth, LEVEL_LABELS.length)).map((label, index) => ({ level: index + 1, label })),
  ...(depth > LEVEL_LABELS.length ? [{ level: LEVEL_LABELS.length + 1, label: `Nível ${LEVEL_LABELS.length + 1} ou mais` }] : []),
];

/**
 * @param {{ source: { positions(): Promise<Array<{ key: string, parentKey: string|null, registration: string|null,
 *           vacantRole: string|null }>> }|null, collaborators: { list(): Promise<object[]> }, authorizer: object,
 *           cutLevel: { read(): Promise<{ value: number, version: number }>,
 *                       update(identity: object, value: unknown, version: number, correlationId: string): Promise<unknown> },
 *           pendingFor?: (lockKey: string) => Promise<object|null> }} deps
 */
export function createOrgChartService({ source, collaborators, authorizer, cutLevel, pendingFor = async () => null }) {
  /** Monta a árvore para esta identidade. */
  function build(positions, people, cut, canOpen) {
    const byRegistration = new Map(people.filter((person) => person.registration).map((person) => [person.registration, person]));
    const children = new Map();
    for (const position of positions) {
      const list = children.get(position.parentKey) ?? [];
      list.push(position);
      children.set(position.parentKey, list);
    }

    const kidsOf = (position) => children.get(position.key) ?? [];
    /** Ocupante em vigor (desligado não ocupa: a posição fica vaga). */
    function occupantOf(position) {
      const person = position.registration ? byRegistration.get(position.registration) : null;
      return person && person.status !== 'terminated' ? person : null;
    }

    function facts(position) {
      const person = occupantOf(position);
      const former = position.registration ? byRegistration.get(position.registration) : null;
      return {
        person,
        vacant: person === null,
        role: person ? person.jobFunction : (position.vacantRole ?? former?.jobFunction ?? 'Posição vaga'),
        regime: person && person.employmentType && person.employmentType !== CLT ? person.employmentType : null,
      };
    }

    /** Caixa até o corte (com nome e numeração). */
    function leader(position, number, level) {
      const { person, vacant, role, regime } = facts(position);
      return {
        tipo: vacant ? 'vaga' : 'pessoa',
        numero: number,
        nivel: level,
        nome: vacant ? null : person.name,
        funcao: role,
        regime,
        colaborador: canOpen && person ? person.id : null,
        filhos: childrenOf(position, number, level),
      };
    }

    function childrenOf(position, number, level) {
      const kids = kidsOf(position);
      const childLevel = level + 1;
      if (childLevel <= cut) return kids.map((kid, index) => leader(kid, `${number}.${index + 1}`, childLevel));

      // Abaixo do corte (G4): sem nome; quem não tem subordinados é agrupado por função e regime.
      const result = [];
      const groups = new Map();
      for (const kid of kids) {
        const { person, vacant, role, regime } = facts(kid);
        if (kidsOf(kid).length > 0) {
          result.push({
            tipo: vacant ? 'vaga' : 'posicao',
            nivel: childLevel,
            funcao: role,
            regime,
            colaborador: canOpen && person ? person.id : null,
            filhos: childrenOf(kid, null, childLevel),
          });
          continue;
        }

        if (vacant) {
          result.push({ tipo: 'vaga', nivel: childLevel, funcao: role, regime: null, colaborador: null, filhos: [] });
          continue;
        }

        const groupKey = `${role}\u0001${regime ?? ''}`;
        let group = groups.get(groupKey);
        if (!group) {
          group = { tipo: 'grupo', nivel: childLevel, funcao: role, regime, quantidade: 0, pessoas: [], filhos: [] };
          groups.set(groupKey, group);
          result.push(group);
        }

        group.quantidade += 1;
        group.pessoas.push({ id: person.id, nome: person.name, funcao: person.jobFunction });
      }

      // Quem não pode abrir o cadastro não recebe a lista de pessoas (só a quantidade).
      for (const group of groups.values()) {
        if (!canOpen) group.pessoas = null;
        group.colaborador = canOpen && group.quantidade === 1 ? group.pessoas[0].id : null;
      }

      return result;
    }

    const roots = children.get(null) ?? [];
    return roots.map((root, index) => leader(root, String(index + 1), 1));
  }

  const depthOf = (nodes) => nodes.reduce((max, node) => Math.max(max, node.nivel, depthOf(node.filhos)), 0);

  return Object.freeze({
    /** A árvore, o corte em vigor e o que esta identidade pode fazer. */
    async tree(identity) {
      await authorizer.ensure(identity, MODULE, 'view');
      const canOpen = await authorizer.can(identity, 'collaborators', 'view');
      const canChangeCut = await authorizer.can(identity, 'parameters', 'edit');
      const cut = await cutLevel.read();
      const roots = source ? build(await source.positions(), await collaborators.list(), cut.value, canOpen) : [];
      const pending = canChangeCut ? await pendingFor(CUT_LOCK_KEY) : null;
      const depth = depthOf(roots);
      return {
        configured: source !== null,
        source: source?.kind ?? null,
        cut: cut.value,
        cutVersion: cut.version,
        canChangeCut,
        canOpen,
        // QA da D: o pedido pendente diz qual nível foi pedido.
        pending: pending
          ? {
              requestId: pending.id,
              requestedAt: pending.requestedAt,
              requestedByLogin: pending.requestedByLogin,
              requestedValue: pending.after?.value ?? null,
            }
          : null,
        levels: legendOf(depth),
        roots,
      };
    },

    /** O RH pede outro nível de corte (G6): vai para a fila (parametrização, 36; outra pessoa do RH aprova, P-94). */
    async changeCut(identity, value, version, correlationId) {
      const current = await cutLevel.read();
      // O mesmo valor não vira pedido (o parâmetro valida o resto: inteiro de 1 a 10).
      if (version === current.version && Number(value) === current.value) return { unchanged: true };
      return cutLevel.update(identity, value, version, correlationId);
    },
  });
}
