// Organograma provisório (pedido do Tadeu, 26/11): o organograma de ÁREAS montado pela Diretoria, mostrado em Estrutura ›
// Organograma até os gestores de centro de custo e os PJ estarem completos. Não substitui a P-78 (a árvore automática pelo
// gestor do centro de custo): é provisório. A estrutura é DADO, carregada pela tela (JSON) com pedido e aprovação; nada dela
// fica no código. O responsável é só TEXTO: não liga à ficha do colaborador nem dá permissão de aprovar.
// Aqui: conferir e normalizar o documento carregado (núcleo puro, sem I/O).
import { ValidationError } from '../shared/errors.js';

/** Cores permitidas por empresa/ramo; a tela traduz para as cores do padrão visual do PeopleFlow (não as do HTML de origem). */
export const PROVISIONAL_COLORS = Object.freeze(['vermelho', 'azul', 'verde', 'laranja', 'cinza']);
export const PROVISIONAL_LIMITS = Object.freeze({ areas: 500, branches: 50, people: 10, depth: 12 });

const CODE = /^[A-Za-z0-9._-]{1,40}$/;
const BRANCH_CODE = /^[a-z0-9-]{1,30}$/;
const DOCUMENT_FIELDS = ['ramos', 'areas'];
const BRANCH_FIELDS = ['codigo', 'nome', 'cor'];
const AREA_FIELDS = ['codigo', 'superior', 'area', 'responsaveis', 'ramo', 'observacao', 'cor', 'apoio'];
const PERSON_FIELDS = ['nome', 'nomeCompleto', 'papel'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const clean = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

/**
 * Confere o documento inteiro e devolve a versão normalizada, ou lança ValidationError com a lista de problemas (até 20),
 * cada um com o lugar (ex.: "areas[3].area"). As mensagens nunca repetem o texto recebido.
 * @returns {{ ramos: object[], areas: object[] }}
 */
export function parseProvisionalOrgChart(input) {
  const problems = [];
  const fail = (where, message) => {
    if (problems.length < 20) problems.push({ campo: where, mensagem: message });
  };
  const unknown = (object, allowed, where) => {
    for (const key of Object.keys(object))
      if (!allowed.includes(key)) fail(`${where}.${key}`, 'Campo não previsto no organograma provisório.');
  };
  const text = (value, where, label, max, { required = true } = {}) => {
    if (value === null || value === undefined || value === '') {
      if (required) fail(where, `${label} é obrigatório.`);
      return null;
    }

    const result = clean(value);
    if (typeof value !== 'string' || result === '' || result.length > max) {
      fail(where, `${label} deve ser um texto de 1 a ${max} caracteres.`);
      return null;
    }

    return result;
  };

  if (!isObject(input)) throw invalid([{ campo: 'documento', mensagem: 'O arquivo deve ser um objeto JSON com "ramos" e "areas".' }]);
  unknown(input, DOCUMENT_FIELDS, 'documento');

  const branches = [];
  if (!Array.isArray(input.ramos) || input.ramos.length === 0 || input.ramos.length > PROVISIONAL_LIMITS.branches) {
    fail('ramos', `Informe de 1 a ${PROVISIONAL_LIMITS.branches} empresas/ramos.`);
  } else {
    input.ramos.forEach((item, index) => {
      const where = `ramos[${index}]`;
      if (!isObject(item)) return fail(where, 'Cada empresa/ramo deve ser um objeto.');
      unknown(item, BRANCH_FIELDS, where);
      const code = typeof item.codigo === 'string' && BRANCH_CODE.test(item.codigo) ? item.codigo : null;
      if (!code) fail(`${where}.codigo`, 'Código do ramo: letras minúsculas, números ou hífen (até 30).');
      else if (branches.some((branch) => branch.codigo === code)) fail(`${where}.codigo`, 'Código do ramo repetido.');
      const name = text(item.nome, `${where}.nome`, 'Nome do ramo', 100);
      if (!PROVISIONAL_COLORS.includes(item.cor)) fail(`${where}.cor`, `Cor do ramo: ${PROVISIONAL_COLORS.join(', ')}.`);
      if (code && name && PROVISIONAL_COLORS.includes(item.cor)) branches.push({ codigo: code, nome: name, cor: item.cor });
    });
  }

  const areas = [];
  if (!Array.isArray(input.areas) || input.areas.length === 0 || input.areas.length > PROVISIONAL_LIMITS.areas) {
    fail('areas', `Informe de 1 a ${PROVISIONAL_LIMITS.areas} áreas.`);
  } else {
    const codes = new Set();
    input.areas.forEach((item, index) => {
      const where = `areas[${index}]`;
      if (!isObject(item)) return fail(where, 'Cada área deve ser um objeto.');
      unknown(item, AREA_FIELDS, where);
      const code = typeof item.codigo === 'string' && CODE.test(item.codigo) ? item.codigo : null;
      if (!code) fail(`${where}.codigo`, 'Código da área: letras, números, ponto, hífen ou sublinhado (até 40).');
      else if (codes.has(code)) fail(`${where}.codigo`, 'Código da área repetido.');
      else codes.add(code);
      const parent = item.superior === null || item.superior === undefined ? null : item.superior;
      if (parent !== null && (typeof parent !== 'string' || !CODE.test(parent)))
        fail(`${where}.superior`, 'Superior: o código de outra área ou nulo (topo).');
      const title = text(item.area, `${where}.area`, 'Nome da área', 120);
      const people = [];
      if (item.responsaveis !== undefined && item.responsaveis !== null) {
        if (!Array.isArray(item.responsaveis) || item.responsaveis.length > PROVISIONAL_LIMITS.people) {
          fail(`${where}.responsaveis`, `Responsáveis: uma lista de até ${PROVISIONAL_LIMITS.people}.`);
        } else {
          item.responsaveis.forEach((person, position) => {
            const at = `${where}.responsaveis[${position}]`;
            if (!isObject(person)) return fail(at, 'Cada responsável deve ser um objeto com "nome".');
            unknown(person, PERSON_FIELDS, at);
            const name = text(person.nome, `${at}.nome`, 'Nome do responsável', 80);
            const fullName = text(person.nomeCompleto, `${at}.nomeCompleto`, 'Nome completo', 150, { required: false });
            const role = text(person.papel, `${at}.papel`, 'Papel', 80, { required: false });
            if (name) people.push({ nome: name, nomeCompleto: fullName, papel: role });
          });
        }
      }

      const branch = item.ramo === undefined || item.ramo === null ? null : item.ramo;
      if (branch !== null && !branches.some((entry) => entry.codigo === branch)) fail(`${where}.ramo`, 'Ramo não está na lista "ramos".');
      const note = text(item.observacao, `${where}.observacao`, 'Observação', 200, { required: false });
      const color = item.cor === undefined || item.cor === null ? null : item.cor;
      if (color !== null && !PROVISIONAL_COLORS.includes(color)) fail(`${where}.cor`, `Cor da área: ${PROVISIONAL_COLORS.join(', ')}.`);
      if (item.apoio !== undefined && item.apoio !== null && typeof item.apoio !== 'boolean')
        fail(`${where}.apoio`, 'Apoio: verdadeiro ou falso.');
      areas.push({
        codigo: code,
        superior: parent,
        area: title,
        responsaveis: people,
        ramo: branch,
        observacao: note,
        cor: color,
        apoio: item.apoio === true,
      });
    });
  }

  if (problems.length === 0) checkTree(areas, fail);
  if (problems.length > 0) throw invalid(problems);
  return { ramos: branches, areas };
}

/** Um só topo, todo superior existe, sem ciclo, profundidade limitada, topo com ramo. */
function checkTree(areas, fail) {
  const byCode = new Map(areas.map((area) => [area.codigo, area]));
  const roots = areas.filter((area) => area.superior === null);
  if (roots.length !== 1) return fail('areas', `O organograma precisa de exatamente uma área no topo (sem superior); há ${roots.length}.`);
  if (!roots[0].ramo) fail(`areas[${areas.indexOf(roots[0])}].ramo`, 'A área do topo precisa de um ramo (as de baixo herdam).');
  areas.forEach((area, index) => {
    if (area.superior !== null && !byCode.has(area.superior)) fail(`areas[${index}].superior`, 'Superior não encontrado entre as áreas.');
    if (area.superior === area.codigo) fail(`areas[${index}].superior`, 'Uma área não pode ser superior de si mesma.');
  });
  areas.forEach((area, index) => {
    let depth = 1;
    const seen = new Set([area.codigo]);
    for (let parent = area.superior; parent !== null; parent = byCode.get(parent)?.superior ?? null) {
      if (seen.has(parent)) return fail(`areas[${index}].superior`, 'A cadeia de superiores forma um ciclo.');
      seen.add(parent);
      depth += 1;
      if (!byCode.has(parent)) return undefined;
    }
    if (depth > PROVISIONAL_LIMITS.depth) fail(`areas[${index}].superior`, `Mais de ${PROVISIONAL_LIMITS.depth} níveis.`);
    return undefined;
  });
}

const invalid = (problems) =>
  new ValidationError('invalid-provisional-org-chart', 'O arquivo do organograma provisório tem problemas. Corrija e carregue de novo.', {
    field: 'documento',
    problems,
  });

/** Resumo sem pessoas, para o pedido de aprovação e a trilha: quantidades, topo e as áreas do 2º nível. */
export function summarizeProvisionalOrgChart(document) {
  const byCode = new Map(document.areas.map((area) => [area.codigo, area]));
  const depthOf = (area) => (area.superior === null ? 1 : 1 + depthOf(byCode.get(area.superior)));
  const root = document.areas.find((area) => area.superior === null);
  return {
    areas: document.areas.length,
    levels: Math.max(...document.areas.map(depthOf)),
    support: document.areas.filter((area) => area.apoio).length,
    top: root.area,
    secondLevel: document.areas.filter((area) => area.superior === root.codigo && !area.apoio).map((area) => area.area),
    branches: document.ramos.map((branch) => branch.nome),
  };
}
