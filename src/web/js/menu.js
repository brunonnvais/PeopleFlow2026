// Menu lateral agrupado (pedido do Tadeu, 04/11; agrupamento do Bruno): árvore e funções puras, sem DOM (testável no Node).
// A permissão de cada tela vem da tabela de rotas (uma fonte só); item sem permissão não é desenhado e grupo vazio some.
// A proteção real continua na API (403); aqui só a interface (F35, P-51).
import { resolveRoute } from './routes.js';

/** Até 3 níveis: grupo › subgrupo › tela. */
export const MAX_DEPTH = 3;

const item = (href, extra = {}) => ({ href, label: resolveRoute(href).title, ...extra });
const group = (id, label, children) => ({ id, label, children });

export const MENU = Object.freeze([
  item('/'),
  item('/aprovacoes', { badge: 'aprovacoes' }), // contador de "Para eu decidir"
  item('/painel-gestor'), // Onda 3 / O3-2
  group('pessoas', 'Pessoas', [
    item('/colaboradores'),
    item('/importacoes/colaboradores'),
    item('/cadastros-rh'),
    item('/emenda'),
    item('/ferias-ausencias'),
    item('/ponto'),
  ]),
  group('presenca', 'Presença', [
    item('/presenca/agora'),
    item('/presenca/ponto'),
    item('/presenca/leitura'),
    item('/presenca/pendencias'),
  ]), // Onda 3 / O3-3
  group('estrutura', 'Estrutura', [
    item('/empresas'),
    item('/centros-de-custo'),
    item('/organograma'),
    item('/gestores-centro-custo'),
    item('/cargos'),
  ]),
  group('departamento-pessoal', 'Departamento Pessoal', [item('/esocial'), item('/custo-pessoal'), item('/beneficios/presenca')]),
  group('configuracoes', 'Configurações', [item('/matriz-aprovadores'), item('/procuracoes'), item('/parametros')]),
  group('seguranca', 'Segurança', [item('/usuarios'), item('/grupos'), item('/lgpd')]),
  group('sistema', 'Sistema', [item('/sobre'), item('/emails'), item('/ferramentas-de-teste')]),
  // "Trocar a senha" é o título da tela; no menu, o nome curto de sempre.
  item('/trocar-senha', { label: 'Trocar senha' }),
]);

const isGroup = (node) => Array.isArray(node.children);

/** Profundidade da árvore (uma tela solta = 1). */
export function menuDepth(tree) {
  return tree.reduce((max, node) => Math.max(max, isGroup(node) ? 1 + menuDepth(node.children) : 1), 0);
}

/** A tela aparece? Sem "permission" na rota, para todo usuário com sessão; com várias ("a|b"), basta uma. */
export function allowed(href, permissions) {
  const permission = resolveRoute(href).permission;
  return !permission || permission.split('|').some((name) => permissions.has(name));
}

/**
 * Só o que esta pessoa vê. locked (troca de senha obrigatória): nada aparece (o servidor recusa o resto).
 * @param {readonly object[]} tree
 * @param {Set<string>} permissions
 */
export function visibleMenu(tree, permissions, { locked = false } = {}) {
  if (locked) return [];
  const walk = (nodes) =>
    nodes.flatMap((node) => {
      if (!isGroup(node)) return allowed(node.href, permissions) ? [node] : [];
      const children = walk(node.children);
      return children.length ? [{ ...node, children }] : []; // grupo vazio some
    });
  return walk(tree);
}

/** Texto para comparar: sem maiúsculas, sem acentos e sem espaços nas pontas. */
export const normalize = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

/**
 * Pesquisa pelo nome da tela. Devolve a árvore só com as telas que casam (e os grupos delas), os grupos a abrir e o
 * primeiro resultado (Enter). Pesquisa vazia: a árvore inteira, sem abrir nada.
 */
export function searchMenu(tree, query) {
  const wanted = normalize(query);
  if (!wanted) return { tree, open: new Set(), first: null, count: null };
  const open = new Set();
  const found = [];
  const walk = (nodes) =>
    nodes.flatMap((node) => {
      if (!isGroup(node)) {
        if (!normalize(node.label).includes(wanted)) return [];
        found.push(node);
        return [node];
      }

      const children = walk(node.children);
      if (!children.length) return [];
      open.add(node.id);
      return [{ ...node, children }];
    });
  const filtered = walk(tree);
  return { tree: filtered, open, first: found[0] ?? null, count: found.length };
}

/** A tela atual é este item? Telas internas de uma seção (ex.: detalhe do colaborador) marcam o item da seção. */
export const isCurrent = (node, route) => node.href === route?.path || node.href === route?.section;

/** Ids dos grupos (de fora para dentro) que levam à tela atual: abrem sozinhos. */
export function currentGroups(tree, route) {
  const walk = (nodes, trail) => {
    for (const node of nodes) {
      if (!isGroup(node)) {
        if (isCurrent(node, route)) return trail;
      } else {
        const hit = walk(node.children, [...trail, node.id]);
        if (hit) return hit;
      }
    }

    return null;
  };
  return walk(tree, []) ?? [];
}
