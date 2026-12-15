// 1.1-D (01; 6.1 G1–G7, G10) — Árvore do organograma: monta as caixas a partir de uma FONTE da hierarquia (trocável: a
// fictícia em desenvolvimento e teste; nos demais ambientes, a do gestor do centro de custo, P-78 decidida —
// cost-center-hierarchy.js) e do cadastro de colaboradores (nome, função e regime). Regras no servidor:
// - G3: até o nível de corte, a caixa mostra nome, função e a numeração (1, 1.1, 1.1.1…); posição vaga sem nome.
// - G4: abaixo do corte, só função; quem não tem subordinados é agrupado por função (e regime) sob o mesmo superior, com a
//   quantidade; quem tem subordinados aparece sozinho, só com a função.
// - G5/G10 (P-129): todos veem a árvore; só quem tem "Cadastro de colaboradores × ver" recebe os ids para abrir o cadastro e
//   a lista de pessoas de um grupo. Salário nunca entra aqui.
// - G6: o corte é o parâmetro "organograma.nivel-corte" (36), alterado pelo RH pela fila.
// - G7: o regime diferente de CLT vai como etiqueta (46). D-e (P-129): desligado sai da caixa; a posição fica vaga.
import { CLT } from '../collaborators/collaborator.js';
import { ORG_CHART_CUT_LEVEL } from '../parameters/parameter-definitions.js';
import { levelFromSuffix } from '../job-titles/job-title-definitions.js';

/** 1.1-C1 (T-14, Q-T6): "Posição ocupada" (padrão, W-3) ou "Quadro aprovado" (ocupadas + vagas; fictício até a 2.1). */
export const ORG_CHART_VIEWS = Object.freeze({ occupied: 'ocupadas', approved: 'aprovado' });

/**
 * 1.1-C2 (T-14, Q-T5): abaixo do corte, "função – nível". Com nível, a função perde o sufixo de nível que vem da folha
 * ("AUXILIAR ADMINISTRATIVO JUNIOR" + Júnior → "AUXILIAR ADMINISTRATIVO – Júnior"); sem nível, só a função.
 */
export function roleWithLevel(jobFunction, level) {
  if (!level) return jobFunction;
  const parsed = levelFromSuffix(jobFunction);
  return `${parsed.level ? parsed.name : jobFunction} – ${level}`;
}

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
  /** Monta a árvore para esta identidade e o filtro (C1). */
  function build(positions, people, cut, canOpen, view = ORG_CHART_VIEWS.occupied) {
    const showVacant = view === ORG_CHART_VIEWS.approved;
    const byRegistration = new Map(people.filter((person) => person.registration).map((person) => [person.registration, person]));
    // P-78 (fonte pelo gestor do centro de custo): a posição já diz o colaborador; a matrícula se repete entre empresas (D55).
    const byId = new Map(people.map((person) => [person.id, person]));
    const personOf = (position) =>
      position.collaboratorId
        ? (byId.get(position.collaboratorId) ?? null)
        : position.registration
          ? (byRegistration.get(position.registration) ?? null)
          : null;
    const children = new Map();
    for (const position of positions) {
      const list = children.get(position.parentKey) ?? [];
      list.push(position);
      children.set(position.parentKey, list);
    }

    const kidsOf = (position) => children.get(position.key) ?? [];
    /** Ocupante em vigor (desligado não ocupa: a posição fica vaga). */
    function occupantOf(position) {
      const person = personOf(position);
      return person && person.status !== 'terminated' ? person : null;
    }

    function facts(position) {
      const person = occupantOf(position);
      const former = personOf(position);
      return {
        person,
        vacant: person === null,
        role: person ? person.jobFunction : (position.vacantRole ?? former?.jobFunction ?? 'Posição vaga'),
        // 1.1-C2: abaixo do corte, "função – nível"
        roleBelow: person ? roleWithLevel(person.jobFunction, person.level ?? null) : vacantRoleBelow(position, former),
        regime: person && person.employmentType && person.employmentType !== CLT ? person.employmentType : null,
      };
    }

    /** Revisão: a vaga também vira "função – nível" (sufixo da função da vaga, ou o nível de quem a ocupava), para somar no grupo certo. */
    function vacantRoleBelow(position, former) {
      const text = position.vacantRole ?? former?.jobFunction ?? null;
      if (!text) return 'Posição vaga';
      return roleWithLevel(text, (position.vacantRole ? null : (former?.level ?? null)) ?? levelFromSuffix(text).level);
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

    /**
     * C1: na "Posição ocupada", a vaga só aparece se houver alguém ocupado abaixo dela (o ramo inteiro, não só o filho direto;
     * revisão) — para a árvore não se partir. No "Quadro aprovado", tudo.
     */
    const visibleMemo = new Map();
    function hasVisible(position) {
      if (showVacant || occupantOf(position) !== null) return true;
      if (!visibleMemo.has(position.key)) visibleMemo.set(position.key, kidsOf(position).some(hasVisible));
      return visibleMemo.get(position.key);
    }

    const visibleKids = (position) => kidsOf(position).filter(hasVisible);

    function childrenOf(position, number, level) {
      const kids = visibleKids(position);
      const childLevel = level + 1;
      if (childLevel <= cut) return kids.map((kid, index) => leader(kid, `${number}.${index + 1}`, childLevel));

      // Abaixo do corte (G4): sem nome; quem não tem subordinados é agrupado por função e regime.
      const result = [];
      const groups = new Map();
      for (const kid of kids) {
        const { person, vacant, roleBelow: role, regime } = facts(kid);
        if (visibleKids(kid).length > 0) {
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

        const groupKey = `${role}\u0001${vacant ? '' : (regime ?? '')}`;
        let group = groups.get(groupKey);
        if (!group) {
          group = {
            tipo: 'grupo',
            nivel: childLevel,
            funcao: role,
            regime: vacant ? null : regime,
            quantidade: 0,
            vagas: 0,
            pessoas: [],
            filhos: [],
          };
          groups.set(groupKey, group);
          result.push(group);
        }

        // C1 (quadro aprovado): a vaga soma na quantidade do grupo da mesma função, com a contagem de vagas.
        group.quantidade += 1;
        if (vacant) group.vagas += 1;
        else group.pessoas.push({ id: person.id, nome: person.name, funcao: person.jobFunction });
      }

      // Quem não pode abrir o cadastro não recebe a lista de pessoas (só a quantidade).
      for (const group of groups.values()) {
        const onlyPerson = group.quantidade === 1 && group.vagas === 0 ? group.pessoas[0].id : null;
        if (group.vagas === group.quantidade) group.tipo = 'vaga-grupo'; // só vagas (quadro aprovado)
        if (!canOpen) group.pessoas = null;
        group.colaborador = canOpen ? onlyPerson : null;
      }

      return result;
    }

    const roots = (children.get(null) ?? []).filter(hasVisible);
    return roots.map((root, index) => leader(root, String(index + 1), 1));
  }

  const depthOf = (nodes) => nodes.reduce((max, node) => Math.max(max, node.nivel, depthOf(node.filhos)), 0);

  return Object.freeze({
    /** A árvore, o corte em vigor e o que esta identidade pode fazer. */
    async tree(identity, { view = ORG_CHART_VIEWS.occupied } = {}) {
      await authorizer.ensure(identity, MODULE, 'view');
      const filter = Object.values(ORG_CHART_VIEWS).includes(view) ? view : ORG_CHART_VIEWS.occupied;
      const canOpen = await authorizer.can(identity, 'collaborators', 'view');
      const canChangeCut = await authorizer.can(identity, 'parameters', 'edit');
      const cut = await cutLevel.read();
      // A fonte devolve a lista de posições (fictícia) ou { positions, outside } (gestor do centro de custo, P-78).
      const loaded = source ? await source.positions() : [];
      const positions = Array.isArray(loaded) ? loaded : loaded.positions;
      const outside = Array.isArray(loaded) ? 0 : loaded.outside;
      const roots = source ? build(positions, await collaborators.list(), cut.value, canOpen, filter) : [];
      const pending = canChangeCut ? await pendingFor(CUT_LOCK_KEY) : null;
      const depth = depthOf(roots);
      return {
        configured: source !== null,
        outside, // P-78: ativos fora do quadro (centro de custo sem gestor, ou gestor sem colaborador ligado)
        source: source?.kind ?? null,
        view: filter, // C1
        fictitiousQuadro: filter === ORG_CHART_VIEWS.approved && source?.kind === 'ficticia', // Q-T6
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
