// 1.1-B — SOMENTE DEVELOPMENT/TESTE: itens FICTÍCIOS dos cadastros do RH, gravados direto (dado de teste, não alteração —
// como as empresas fictícias). Nunca na homologação nem em produção: lá o RH cadastra pela tela, com aprovação.
// - Etiquetas de regime "PJ" e "Terceiro" (46): usadas pelos colaboradores fictícios e pelas planilhas de exemplo.
// - Feriado simulado para os testes da Onda 2 (reunião de 16/10, R-08): "Feriado simulado (teste)" em 08/12/2026, terça
//   ([PROPOSTA TÉCNICA] B-g), na Empresa 01 do simulador dos centros de custo. O RH muda a data pela tela.
import { randomUUID } from 'node:crypto';
import { HR_REGISTERS } from '../../src/server/core/hr-registers/hr-register-definitions.js';

export const FICTITIOUS_REGIME_TAGS = Object.freeze(['PJ', 'Terceiro']);
export const SIMULATED_HOLIDAY = Object.freeze({
  name: 'Feriado simulado (teste)',
  date: '2026-12-08',
  typeName: 'Feriado simulado (teste)',
  scopeLevel: 'empresa',
  scopeCode: '01',
});

function assertTestEnvironment(environment) {
  if (!['development', 'test'].includes(environment)) {
    throw new Error(
      'Itens fictícios dos cadastros do RH só em development ou test (na homologação e em produção, o RH cadastra pela tela).',
    );
  }
}

/** Grava o item se ainda não houver um igual (mesma chave do cadastro). Devolve o item existente ou o novo. */
async function ensure(prisma, register, name, data = {}) {
  const record = { register, name, data };
  const uniqueKey = HR_REGISTERS[register].uniqueKey(record);
  const existing = await prisma.hrRecord.findUnique({ where: { register_uniqueKey: { register, uniqueKey } } });
  if (existing) return { record: existing, created: false };
  const created = await prisma.hrRecord.create({ data: { id: randomUUID(), register, name, uniqueKey, active: true, data, version: 1 } });
  return { record: created, created: true };
}

/** Etiquetas de regime fictícias. @returns {Promise<number>} quantas foram criadas */
export async function seedFictitiousRegimeTags({ prisma, environment }) {
  assertTestEnvironment(environment);
  let created = 0;
  for (const name of FICTITIOUS_REGIME_TAGS) if ((await ensure(prisma, 'regime-tags', name)).created) created += 1;
  return created;
}

/**
 * Tipos de feriado fictícios e o feriado simulado (R-08). Sem a Empresa 01 na cópia dos centros de custo (sincronização
 * ainda não rodou), cria só os tipos e avisa.
 * @returns {Promise<{ types: number, holiday: boolean, skipped: string|null }>}
 */
export async function seedFictitiousHolidays({ prisma, environment }) {
  assertTestEnvironment(environment);
  let types = 0;
  const simulatedType = await ensure(prisma, 'holiday-types', SIMULATED_HOLIDAY.typeName);
  if (simulatedType.created) types += 1;
  if ((await ensure(prisma, 'holiday-types', 'Nacional (teste)')).created) types += 1;
  const company = await prisma.costCenter.findFirst({ where: { companyCode: SIMULATED_HOLIDAY.scopeCode, status: 'ATIVO' } });
  if (!company)
    return { types, holiday: false, skipped: 'A Empresa 01 ainda não está na cópia dos centros de custo (rode a sincronização).' };
  const holiday = await ensure(prisma, 'holidays', SIMULATED_HOLIDAY.name, {
    date: SIMULATED_HOLIDAY.date,
    typeId: simulatedType.record.id,
    scopeLevel: SIMULATED_HOLIDAY.scopeLevel,
    scopeCode: SIMULATED_HOLIDAY.scopeCode,
  });
  return { types, holiday: holiday.created, skipped: null };
}

/** Etiquetas ativas (para o serviço do cadastro usado pelos seeds). */
export const regimeTagsFrom = (prisma) => ({
  activeTags: async () =>
    (await prisma.hrRecord.findMany({ where: { register: 'regime-tags', active: true } })).map(({ id, name }) => ({ id, name })),
});
