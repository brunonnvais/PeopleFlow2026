// Colaboradores FICTÍCIOS para Desenvolvimento (QA) e para o E2E (banco pf_test_e2e). Nenhum dado real: matrículas,
// funções e unidades são inventadas. Gravados pelo caso de uso real do cadastro (F39) — permissão do DP, portão D10
// provisório e trilha de auditoria —, como um cadastro de verdade. Idempotente: matrícula já existente não é recriada;
// se a versão anterior do seed a gravou com outra admissão ou outro vínculo, é corrigida pelo caso de uso "editar".
// Sem admissão futura (P-59 sem regra: não confundir os pilotos) e vínculos só os citados na v2.1 (P-60: o campo é
// texto livre; não há lista fixa no sistema).
//
// POLÍTICAS DE TESTE (não são decisão; P-24/P-32 e P-34 continuam em aberto): chave funcional = matrícula; unidade
// opcional. Valem só para estes dados fictícios.
import { randomUUID } from 'node:crypto';
import { createPrismaContext } from '../../src/server/adapters/prisma/prisma-context.js';
import { createPrismaAccessStore } from '../../src/server/adapters/prisma/prisma-access-store.js';
import { createPrismaAuditStore } from '../../src/server/adapters/prisma/prisma-audit-store.js';
import { createPrismaCollaboratorStore } from '../../src/server/adapters/prisma/prisma-collaborator-store.js';
import { createAuthorizer, unionOfActiveProfiles } from '../../src/server/core/access/authorizer.js';
import { createAuditTrail } from '../../src/server/core/audit/audit-trail.js';
import { selectChangeGate } from '../../src/server/core/audit/change-gate.js';
import { createCollaboratorService } from '../../src/server/core/collaborators/collaborator-service.js';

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

/** Lista determinística de colaboradores fictícios (a mesma a cada execução). */
export function fictitiousCollaborators(count) {
  return Array.from({ length: count }, (_, index) => {
    const n = index + 1;
    const year = 2015 + (n % 11); // 2015 a 2025: nenhuma admissão no futuro
    const month = String(1 + (n % 12)).padStart(2, '0');
    const day = String(1 + ((n * 7) % 28)).padStart(2, '0');
    return {
      input: {
        registration: `F-${String(n).padStart(4, '0')}`,
        admissionDate: `${year}-${month}-${day}`,
        jobFunction: FUNCTIONS[n % FUNCTIONS.length],
        employmentType: EMPLOYMENT[n % EMPLOYMENT.length],
        unit: UNITS[n % UNITS.length],
        status: n % 7 === 0 ? 'on-leave' : 'active',
      },
      terminate: n % 9 === 0, // alguns desligados (pelo caso de uso "desligar")
    };
  });
}

/**
 * @param {{ prisma: object, environment: string, dpUserId: string, count: number, log?: (line: string) => void }} deps
 *   dpUserId: usuário FICTÍCIO com o perfil DP (quem cadastra, F39).
 */
export async function seedFictitiousCollaborators({ prisma, environment, dpUserId, count, log = () => {} }) {
  const context = createPrismaContext(prisma);
  const store = createPrismaCollaboratorStore(context);
  const service = createCollaboratorService({
    store,
    authorizer: createAuthorizer({ store: createPrismaAccessStore(context), combineProfiles: unionOfActiveProfiles }),
    gate: selectChangeGate({ environment }),
    audit: createAuditTrail({ store: createPrismaAuditStore(context) }),
    transaction: context.transaction,
    keyOf: (data) => data.registration, // POLÍTICA DE TESTE (P-24)
    unitRequired: false, // POLÍTICA DE TESTE (P-34)
  });
  const dp = { userId: dpUserId };
  let created = 0;
  let corrected = 0;
  for (const { input, terminate } of fictitiousCollaborators(count)) {
    const existing = await store.findByKey(input.registration);
    if (existing) {
      if (existing.admissionDate !== input.admissionDate || existing.employmentType !== input.employmentType) {
        const changes = { admissionDate: input.admissionDate, employmentType: input.employmentType };
        await service.update(dp, existing.id, changes, existing.version, randomUUID());
        corrected += 1;
      }

      continue;
    }

    const record = await service.register(dp, input, randomUUID());
    if (terminate) {
      await service.terminate(dp, record.id, record.version, randomUUID());
    }

    created += 1;
  }

  log(`Colaboradores fictícios: ${created} criados, ${corrected} corrigidos, ${count - created - corrected} sem mudança.`);
  return created;
}
