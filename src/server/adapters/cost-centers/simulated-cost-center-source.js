// 1.1-A — SIMULADOR da origem dos centros de custo. Dados 100% FICTÍCIOS (nomes e CNPJs inventados). Não é a integração com o
// Vértice: é o plano B dos testes e do desenvolvimento. Estado em memória (volta ao inicial quando o servidor reinicia). Ações
// para o QA nas "Ferramentas de teste" (só desenvolvimento/teste): incluir, renomear, inativar, item recusado e origem fora do ar.
// 1.1-B2 (D26 respondida, 22/10): gera EXATAMENTE o formato real do Vértice (item plano, situação em minúsculas, data local sem
// fuso, código 01.02.03.04) e passa pela mesma conversão do adaptador real (vertice-format.js).
import { SourceUnavailableError } from '../../core/cost-centers/cost-center-contract.js';
import { instantToLocal, localToInstant, toContractItem } from './vertice-format.js';

const COMPANIES = [
  { codigo: '01', nome: 'Empresa Fictícia Alfa' },
  { codigo: '02', nome: 'Empresa Fictícia Beta' },
];
const BRANCHES = {
  '01': [
    { codigo: '01', nome: 'Filial Fictícia Centro', cnpj: '00000001000100' },
    { codigo: '02', nome: 'Filial Fictícia Norte', cnpj: '00000001000290' },
  ],
  '02': [{ codigo: '01', nome: 'Filial Fictícia Sul', cnpj: '00000002000100' }],
};
const LOCATIONS = [
  { codigo: '01', nome: 'Sede Fictícia' },
  { codigo: '02', nome: 'Galpão Fictício' },
];
const ACTIVITIES = [
  { codigo: '01', nome: 'Administração (fictícia)' },
  { codigo: '02', nome: 'Recursos Humanos (fictícia)' },
  { codigo: '03', nome: 'Departamento Pessoal (fictícia)' },
  { codigo: '04', nome: 'Operação Logística (fictícia)' },
  { codigo: '05', nome: 'Tecnologia (fictícia)' },
];
/** Combinações (empresa, filial, local, atividade) do cadastro inicial; as duas últimas nascem inativas. */
const INITIAL = [
  ['01', '01', '01', '01'],
  ['01', '01', '01', '02'],
  ['01', '01', '01', '03'],
  ['01', '01', '01', '05'],
  ['01', '01', '02', '04'],
  ['01', '02', '02', '04'],
  ['01', '02', '01', '01'],
  ['02', '01', '01', '01'],
  ['02', '01', '02', '04'],
  ['02', '01', '01', '03'],
  ['01', '02', '02', '01'],
  ['02', '01', '02', '05'],
];
const INACTIVE_AT_START = 2;
const BASE_TIME = Date.parse('2026-10-01T12:00:00.000Z');

const pick = (list, code) => list.find((item) => item.codigo === code);

/** Item no formato real do Vértice. */
function item([company, branch, location, activity], situation, updatedAt) {
  const filial = pick(BRANCHES[company], branch);
  return {
    codigo: `${company}.${branch}.${location}.${activity}`,
    empresaCodigo: company,
    empresaNome: pick(COMPANIES, company).nome,
    filialCodigo: branch,
    filialNome: filial.nome,
    filialCnpj: filial.cnpj,
    localCodigo: location,
    localNome: pick(LOCATIONS, location).nome,
    atividadeCodigo: activity,
    atividadeNome: pick(ACTIVITIES, activity).nome,
    situacao: situation,
    ultimaAlteracao: instantToLocal(updatedAt),
  };
}

const instantOf = (value) => localToInstant(value.ultimaAlteracao)?.getTime() ?? 0;

/** @param {{ clock?: () => Date }} [options] */
export function createSimulatedCostCenterSource({ clock = () => new Date() } = {}) {
  const items = new Map();
  let unavailable = false;
  let created = 0;
  let renamed = 0;

  INITIAL.forEach((parts, index) => {
    const situation = index >= INITIAL.length - INACTIVE_AT_START ? 'inativo' : 'ativo';
    const record = item(parts, situation, BASE_TIME + index * 60_000);
    items.set(record.codigo, record);
  });

  /** Data da alteração simulada: agora, e sempre depois da última (a sincronização pelos alterados precisa vê-la). */
  function nextUpdate() {
    const latest = Math.max(...[...items.values()].map(instantOf));
    return Math.max(clock().getTime(), latest + 1000);
  }

  const firstActive = () => [...items.values()].find((value) => value.situacao === 'ativo' && value.empresaCodigo) ?? null;

  return Object.freeze({
    kind: 'simulador',

    /** Mesmo jeito da API real: sem paginação (tudo na primeira página); "since" = alterados desde (inclusive). */
    async list({ since = null, page = 1 }) {
      if (unavailable) throw new SourceUnavailableError('Origem fora do ar (simulação do simulador). Nada foi alterado.');
      if (page > 1) return { items: [], total: items.size };
      // o "alteradoDesde" da API é local e vai até o segundo: compara pelo segundo
      const sinceMs = since === null ? null : localToInstant(instantToLocal(since)).getTime();
      const selected = [...items.values()]
        .filter((value) => sinceMs === null || instantOf(value) >= sinceMs)
        .sort((a, b) => instantOf(a) - instantOf(b) || String(a.codigo).localeCompare(String(b.codigo)));
      return { items: selected.map((value) => toContractItem(structuredClone(value))), total: selected.length };
    },

    /** Situação do simulador, para as Ferramentas de teste. */
    describe() {
      const values = [...items.values()];
      return {
        total: values.length,
        ativos: values.filter((value) => value.empresaCodigo && value.situacao === 'ativo').length,
        inativos: values.filter((value) => value.empresaCodigo && value.situacao === 'inativo').length,
        recusados: values.filter((value) => !value.empresaCodigo).length,
        foraDoAr: unavailable,
      };
    },

    /** Ações do QA. Devolvem o código afetado (ou null). */
    simulate(action) {
      if (action === 'incluir') {
        created++;
        const activity = String(5 + created).padStart(2, '0');
        const record = {
          ...item(['01', '01', '01', '01'], 'ativo', nextUpdate()),
          codigo: `01.01.01.${activity}`,
          atividadeCodigo: activity,
          atividadeNome: `Atividade Fictícia Nova ${created}`,
        };
        items.set(record.codigo, record);
        return record.codigo;
      }

      if (action === 'renomear' || action === 'inativar') {
        const target = firstActive();
        if (!target) return null;
        const changed = structuredClone(target);
        if (action === 'renomear') {
          renamed++;
          changed.localNome = `${LOCATIONS.find((value) => value.codigo === changed.localCodigo).nome} (renomeado ${renamed})`;
        } else {
          changed.situacao = 'inativo';
        }

        changed.ultimaAlteracao = instantToLocal(nextUpdate());
        items.set(changed.codigo, changed);
        return changed.codigo;
      }

      if (action === 'recusado') {
        // Item fora do contrato (sem empresa): a sincronização o recusa e registra a falha com o código e o motivo.
        const code = `99.99.99.${String(items.size).padStart(2, '0')}`;
        items.set(code, { codigo: code, situacao: 'ativo', ultimaAlteracao: instantToLocal(nextUpdate()) });
        return code;
      }

      if (action === 'fora-do-ar' || action === 'no-ar') {
        unavailable = action === 'fora-do-ar';
        return null;
      }

      throw new TypeError(`Ação desconhecida do simulador: ${action}`);
    },
  });
}
