// 1.1-A — SIMULADOR da origem dos centros de custo (contrato v1, docs/contratos/centros-de-custo-v1.md). Dados 100% FICTÍCIOS
// (nomes e CNPJs inventados). Não é a integração com o Vértice: é o plano B dos testes enquanto o endpoint não existe (D26)
// e o alvo do teste de contrato. Estado em memória (volta ao inicial quando o servidor reinicia). Ações para o QA nas
// "Ferramentas de teste" (só desenvolvimento/teste): incluir, renomear, inativar, item recusado e origem fora do ar.
import { SourceUnavailableError } from '../../core/cost-centers/cost-center-contract.js';

const COMPANIES = [
  { codigo: '01', nome: 'Empresa Fictícia Alfa' },
  { codigo: '02', nome: 'Empresa Fictícia Beta' },
];
const BRANCHES = {
  '01': [
    { codigo: '001', nome: 'Filial Fictícia Centro', cnpj: '00000001000100' },
    { codigo: '002', nome: 'Filial Fictícia Norte', cnpj: '00000001000290' },
  ],
  '02': [{ codigo: '001', nome: 'Filial Fictícia Sul', cnpj: '00000002000100' }],
};
const LOCATIONS = [
  { codigo: '001', nome: 'Sede Fictícia' },
  { codigo: '002', nome: 'Galpão Fictício' },
];
const ACTIVITIES = [
  { codigo: '001', nome: 'Administração (fictícia)' },
  { codigo: '002', nome: 'Recursos Humanos (fictícia)' },
  { codigo: '003', nome: 'Departamento Pessoal (fictícia)' },
  { codigo: '004', nome: 'Operação Logística (fictícia)' },
  { codigo: '005', nome: 'Tecnologia (fictícia)' },
];
/** Combinações (empresa, filial, local, atividade) do cadastro inicial; as duas últimas nascem inativas. */
const INITIAL = [
  ['01', '001', '001', '001'],
  ['01', '001', '001', '002'],
  ['01', '001', '001', '003'],
  ['01', '001', '001', '005'],
  ['01', '001', '002', '004'],
  ['01', '002', '002', '004'],
  ['01', '002', '001', '001'],
  ['02', '001', '001', '001'],
  ['02', '001', '002', '004'],
  ['02', '001', '001', '003'],
  ['01', '002', '002', '001'],
  ['02', '001', '002', '005'],
];
const INACTIVE_AT_START = 2;
const BASE_TIME = Date.parse('2026-10-01T12:00:00.000Z');

const pick = (list, code) => list.find((item) => item.codigo === code);

function item([company, branch, location, activity], status, updatedAt) {
  return {
    codigo: `${company}.${branch}.${location}.${activity}`,
    empresa: { ...pick(COMPANIES, company) },
    filial: { ...pick(BRANCHES[company], branch) },
    local: { ...pick(LOCATIONS, location) },
    atividade: { ...pick(ACTIVITIES, activity) },
    situacao: status,
    alteradoEm: new Date(updatedAt).toISOString(),
  };
}

/** @param {{ clock?: () => Date }} [options] */
export function createSimulatedCostCenterSource({ clock = () => new Date() } = {}) {
  const items = new Map();
  let unavailable = false;
  let created = 0;
  let renamed = 0;

  INITIAL.forEach((parts, index) => {
    const status = index >= INITIAL.length - INACTIVE_AT_START ? 'INATIVO' : 'ATIVO';
    const record = item(parts, status, BASE_TIME + index * 60_000);
    items.set(record.codigo, record);
  });

  /** Data da alteração simulada: agora, e sempre depois da última (a sincronização pelos alterados precisa vê-la). */
  function nextUpdate() {
    const latest = Math.max(...[...items.values()].map((value) => Date.parse(value.alteradoEm)));
    return new Date(Math.max(clock().getTime(), latest + 1000)).toISOString();
  }

  const firstActive = () => [...items.values()].find((value) => value.situacao === 'ATIVO' && value.empresa) ?? null;

  return Object.freeze({
    kind: 'simulador',

    async list({ since = null, page = 1, pageSize = 500 }) {
      if (unavailable) throw new SourceUnavailableError('Origem fora do ar (simulação do simulador). Nada foi alterado.');
      const selected = [...items.values()]
        .filter((value) => since === null || value.alteradoEm >= since)
        .sort((a, b) =>
          a.alteradoEm === b.alteradoEm ? String(a.codigo).localeCompare(String(b.codigo)) : a.alteradoEm < b.alteradoEm ? -1 : 1,
        );
      const start = (page - 1) * pageSize;
      return { items: structuredClone(selected.slice(start, start + pageSize)), total: selected.length };
    },

    /** Situação do simulador, para as Ferramentas de teste. */
    describe() {
      const values = [...items.values()];
      return {
        total: values.length,
        ativos: values.filter((value) => value.empresa && value.situacao === 'ATIVO').length,
        inativos: values.filter((value) => value.empresa && value.situacao === 'INATIVO').length,
        recusados: values.filter((value) => !value.empresa).length,
        foraDoAr: unavailable,
      };
    },

    /** Ações do QA. Devolvem o código afetado (ou null). */
    simulate(action) {
      if (action === 'incluir') {
        created++;
        const activity = String(5 + created).padStart(3, '0');
        const record = {
          ...item(['01', '001', '001', '001'], 'ATIVO', Date.parse(nextUpdate())),
          codigo: `01.001.001.${activity}`,
          atividade: { codigo: activity, nome: `Atividade Fictícia Nova ${created}` },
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
          changed.local = {
            ...changed.local,
            nome: `${LOCATIONS.find((value) => value.codigo === changed.local.codigo).nome} (renomeado ${renamed})`,
          };
        } else {
          changed.situacao = 'INATIVO';
        }

        changed.alteradoEm = nextUpdate();
        items.set(changed.codigo, changed);
        return changed.codigo;
      }

      if (action === 'recusado') {
        // Item fora do contrato (sem empresa): a sincronização o recusa e registra a falha com o código e o motivo.
        const code = `99.999.999.${String(items.size).padStart(3, '0')}`;
        items.set(code, { codigo: code, situacao: 'ATIVO', alteradoEm: nextUpdate() });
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
