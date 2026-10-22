// Colaboradores FICTÍCIOS para Desenvolvimento (QA) e para o E2E (banco pf_test_e2e). Nenhum dado real: CPFs (faixa
// fictícia 000.000.xxx), nomes, matrículas, empresas, funções e unidades são inventados. Gravados pelo caso de uso real do
// cadastro (F39) — permissão do DP, portão D10 provisório e trilha de auditoria —, como um cadastro de verdade.
// Idempotente: colaborador já existente (pela chave CPF + empresa, ou pela matrícula de um seed anterior ao b2) não é
// recriado; campos diferentes do seed atual são corrigidos pelo caso de uso "editar".
// Sem admissão futura (P-59 sem regra: não confundir os pilotos) e vínculos só os citados na v2.1 (P-60: o campo é
// texto livre; não há lista fixa no sistema).
//
// Chave CPF + código da empresa (v2.4, D55). POLÍTICA DE TESTE (P-34 continua em aberto): unidade opcional.
import { randomUUID } from 'node:crypto';
import { cnpjCheckDigits } from '../../src/server/core/companies/inscriptions.js';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaAuditStore } from '../../src/server/adapters/prisma/prisma-audit-store.js';
import { createPrismaCollaboratorStore } from '../../src/server/adapters/prisma/prisma-collaborator-store.js';
import { createAuthorizer, unionOfActiveProfiles } from '../../src/server/core/access/authorizer.js';
import { createAuditTrail } from '../../src/server/core/audit/audit-trail.js';
import { selectChangeGate } from '../../src/server/core/audit/change-gate.js';
import { createCollaboratorService } from '../../src/server/core/collaborators/collaborator-service.js';
import { collaboratorKey } from '../../src/server/core/collaborators/collaborator.js';
import { regimeTagsFrom, seedFictitiousRegimeTags } from './fictitious-hr-registers.js';
import { FICTITIOUS_COST_CENTERS } from './fictitious-cost-centers.js';
import { createPrismaCostCenterStore } from '../../src/server/adapters/prisma/prisma-cost-center-store.js';
import { createSimulatedCostCenterSource } from '../../src/server/adapters/cost-centers/simulated-cost-center-source.js';
import { createCostCenterSync } from '../../src/server/core/cost-centers/cost-center-sync.js';

export { FICTITIOUS_COST_CENTERS } from './fictitious-cost-centers.js';

const FUNCTIONS = [
  'Analista de RH',
  'Auxiliar Administrativo',
  'Operador de Empilhadeira',
  'Conferente',
  'Técnico de Segurança',
  'Assistente de DP',
  'Motorista',
  'Coordenadora de Logística',
  'Porteiro',
  'Recepcionista',
];
const EMPLOYMENT = ['CLT', 'CLT', 'CLT', 'PJ', 'Terceiro'];
const UNITS = ['Unidade Norte', 'Unidade Sul', 'Unidade Centro', 'Unidade São João', null];
const DEPARTMENTS = ['Armazenagem', 'Administrativo', 'Portaria', 'Manutenção', 'Expedição'];
const SHIFTS = ['1º turno', '2º turno', '3º turno', 'Comercial'];
/** Códigos de empresa FICTÍCIOS (o formato real do Alterdata não foi informado). */
export const FICTITIOUS_COMPANIES = Object.freeze(['FIC-01', 'FIC-02']);

/**
 * CPF FICTÍCIO com dígitos verificadores válidos (a validação do cadastro exige), sobre a base 000000xxx — não se parece
 * com o CPF de uma pessoa. [DECISÃO TÉCNICA] (plano b2).
 */
export function fictitiousCpf(n) {
  const digits = String(n).padStart(9, '0').split('').map(Number);
  for (const length of [9, 10]) {
    let sum = 0;
    for (let index = 0; index < length; index += 1) sum += digits[index] * (length + 1 - index);
    const rest = (sum * 10) % 11;
    digits.push(rest === 10 ? 0 : rest);
  }

  return digits.join('');
}

/** Lista determinística de colaboradores fictícios (a mesma a cada execução). */
export function fictitiousCollaborators(count) {
  return Array.from({ length: count }, (_, index) => {
    const n = index + 1;
    const year = 2015 + (n % 11); // 2015 a 2025: nenhuma admissão no futuro
    const month = String(1 + (n % 12)).padStart(2, '0');
    const day = String(1 + ((n * 7) % 28)).padStart(2, '0');
    return {
      input: {
        cpf: fictitiousCpf(n),
        companyCode: FICTITIOUS_COMPANIES[n % 3 === 0 ? 1 : 0],
        name: `Pessoa Fictícia ${String(n).padStart(3, '0')}`,
        registration: `F-${String(n).padStart(4, '0')}`,
        admissionDate: `${year}-${month}-${day}`,
        jobFunction: FUNCTIONS[n % FUNCTIONS.length],
        employmentType: EMPLOYMENT[n % EMPLOYMENT.length],
        costCenter: FICTITIOUS_COST_CENTERS[n % FICTITIOUS_COST_CENTERS.length],
        department: DEPARTMENTS[n % DEPARTMENTS.length],
        shift: SHIFTS[n % SHIFTS.length],
        unit: UNITS[n % UNITS.length],
        status: n % 7 === 0 ? 'on-leave' : 'active',
      },
      terminate: n % 9 === 0, // alguns desligados (pelo caso de uso "desligar")
    };
  });
}

/**
 * @param {{ prisma: object, environment: string, rhUserId: string, dpUserId: string, count: number, log?: (line: string) => void }} deps
 *   rhUserId: usuário FICTÍCIO do RH (quem cadastra e altera, T-11); dpUserId: do DP (quem desliga, Q-T1).
 */
/**
 * QA da C: a cópia dos centros de custo existe antes dos colaboradores (o cadastro escolhe dela). Sem cópia ativa, uma
 * sincronização completa com o SIMULADOR fictício (nunca fora de development/test).
 */
export async function seedFictitiousCostCenterCopy({ prisma, environment }) {
  if (!['development', 'test'].includes(environment)) throw new Error('A cópia fictícia dos centros de custo só em development ou test.');
  const context = createPrismaContext(prisma);
  const store = createPrismaCostCenterStore(context);
  if ((await store.list()).some((record) => record.status === 'ATIVO')) return;
  const sync = createCostCenterSync({
    source: createSimulatedCostCenterSource(),
    store,
    audit: createAuditTrail({ store: createPrismaAuditStore(context) }),
    transaction: context.transaction,
  });
  await sync.runScheduled();
}

export async function seedFictitiousCollaborators({ prisma, environment, rhUserId, dpUserId, count, log = () => {} }) {
  // 1.1-B (46): o regime vem das etiquetas do RH — as fictícias (PJ, Terceiro) existem antes dos colaboradores.
  await seedFictitiousRegimeTags({ prisma, environment });
  await seedFictitiousCostCenterCopy({ prisma, environment }); // QA da C
  const context = createPrismaContext(prisma);
  const store = createPrismaCollaboratorStore(context);
  const service = createCollaboratorService({
    store,
    authorizer: createAuthorizer({ store: createPrismaAccessStore(context), combineProfiles: unionOfActiveProfiles }),
    gate: selectChangeGate({ environment }),
    audit: createAuditTrail({ store: createPrismaAuditStore(context) }),
    transaction: context.transaction,
    keyOf: collaboratorKey, // v2.4, D55: CPF + código da empresa
    unitRequired: false, // POLÍTICA DE TESTE (P-34)
    regimeTags: regimeTagsFrom(prisma),
    costCenters: () => createPrismaCostCenterStore(context).list(), // QA da C
  });
  const rh = { userId: rhUserId }; // 1.1-A1 (T-11): o RH cadastra e altera
  const dp = { userId: dpUserId }; // o DP desliga (Q-T1)
  let created = 0;
  let corrected = 0;
  for (const { input, terminate } of fictitiousCollaborators(count)) {
    // Pela chave atual (CPF + empresa) ou, para registros da versão anterior do seed, pela chave antiga (a matrícula).
    const existing = (await store.findByKey(collaboratorKey(input))) ?? (await store.findByKey(input.registration));
    if (existing) {
      // 1.1-B2: desligado não pode ser alterado (e o seed desliga alguns) — fica como está (ex.: código antigo do centro de custo)
      if (existing.status === 'terminated') continue;
      const fields = ['cpf', 'companyCode', 'name', 'admissionDate', 'employmentType', 'costCenter', 'department', 'shift'];
      const changes = Object.fromEntries(fields.filter((field) => existing[field] !== input[field]).map((field) => [field, input[field]]));
      if (Object.keys(changes).length > 0) {
        await service.update(rh, existing.id, changes, existing.version, randomUUID());
        corrected += 1;
      }

      continue;
    }

    const record = await service.register(rh, input, randomUUID());
    if (terminate) {
      await service.terminate(dp, record.id, record.version, randomUUID());
    }

    created += 1;
  }

  log(`Colaboradores fictícios: ${created} criados, ${corrected} corrigidos, ${count - created - corrected} sem mudança.`);
  return created;
}

/** CNPJ completo FICTÍCIO (raiz + ordem do estabelecimento + dígitos verificadores corretos). */
const fictitiousCnpj = (rootDigits, order) => {
  const base = `${rootDigits}${String(order).padStart(4, '0')}`;
  return `${base}${cnpjCheckDigits(base)}`;
};

/** 1.1-A14: CPF FICTÍCIO do empregador pessoa física de desenvolvimento e teste (fora da faixa dos colaboradores). */
export const FICTITIOUS_EMPLOYER_CPF = fictitiousCpf(999000);

/**
 * b8 + 1.1-A14: "Empresas do grupo" FICTÍCIA (desenvolvimento e teste; P-107), com a forma das reais (M-05): FIC-01 e FIC-02
 * com raízes próprias (os colaboradores do seed); FIC-03/FIC-04 e FIC-05/FIC-06, matriz e filial com a mesma raiz;
 * FIC-07, empregador pessoa física (CPF fictício), sem estabelecimento.
 */
export const FICTITIOUS_COMPANY_REGISTRY = Object.freeze(
  [
    ['FIC-01', '99999991', 1, 'Empresa Fictícia 01'],
    ['FIC-02', '99999992', 1, 'Empresa Fictícia 02'],
    ['FIC-03', '99999993', 1, 'Empresa Fictícia 03 (matriz)'],
    ['FIC-04', '99999993', 2, 'Empresa Fictícia 03 (filial)'],
    ['FIC-05', '99999995', 1, 'Empresa Fictícia 05 (matriz)'],
    ['FIC-06', '99999995', 2, 'Empresa Fictícia 05 (filial)'],
  ]
    .map(([code, rootDigits, order, name]) =>
      Object.freeze({
        code,
        name,
        cnpjRoot: rootDigits,
        employerCpf: null,
        establishmentType: 'cnpj',
        establishment: fictitiousCnpj(rootDigits, order),
      }),
    )
    .concat(
      Object.freeze({
        code: 'FIC-07',
        name: 'Empregador Fictício Pessoa Física',
        cnpjRoot: null,
        employerCpf: FICTITIOUS_EMPLOYER_CPF,
        establishmentType: null,
        establishment: null,
      }),
    ),
);
/** As empresas fictícias de antes da A14 (só código + raiz), trocadas pelas novas no banco de desenvolvimento. */
const LEGACY_FICTITIOUS_CODES = ['FIC-01', 'FIC-02'];

/**
 * SOMENTE DEVELOPMENT/TESTE: cadastra as empresas fictícias em "Empresas do grupo" se ainda não houver nenhuma (não mexe
 * no que alguém já cadastrou pela tela). Grava direto, como o seed dos colaboradores: é dado de teste, não alteração.
 * @returns {Promise<boolean>} true se cadastrou
 */
export async function seedFictitiousCompanies({ prisma, environment }) {
  if (!['development', 'test'].includes(environment)) {
    throw new Error('Empresas fictícias só em development ou test (na homologação, as empresas reais vêm do DP, P-107).');
  }

  const existing = await prisma.parameterValue.findUnique({ where: { key: 'companies.registry' } });
  // 1.1-A14: o banco de desenvolvimento com só as fictícias antigas (código + raiz) passa para as novas; o resto não é mexido.
  const old = existing?.value?.companies ?? [];
  const onlyLegacy =
    old.length === LEGACY_FICTITIOUS_CODES.length &&
    old.every((company) => LEGACY_FICTITIOUS_CODES.includes(company.code) && company.establishment === undefined);
  if (existing && onlyLegacy) {
    await prisma.parameterValue.update({
      where: { key: 'companies.registry' },
      data: { value: { companies: FICTITIOUS_COMPANY_REGISTRY }, version: existing.version + 1 },
    });
    return true;
  }

  if (existing) return false;
  await prisma.parameterValue.create({
    data: { key: 'companies.registry', value: { companies: FICTITIOUS_COMPANY_REGISTRY }, active: true, version: 1 },
  });
  return true;
}
