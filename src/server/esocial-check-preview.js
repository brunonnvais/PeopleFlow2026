// F41 fase A — Montagem da CHECAGEM eSocial só na leitura (motor + leitor sintético + POLÍTICAS DE TESTE), fora do núcleo
// porque liga o leitor de XML (adaptador). Usada pela composição real e pelos testes, e SÓ em development/test: o leitor é
// sintético, não aprovado para XML real (F41-RN-001), e as políticas abaixo não são decisão.
import { createEsocialPreviewService } from './core/esocial/esocial-preview-service.js';
import { syntheticEsocialEventReader } from './adapters/esocial-xml/synthetic-esocial-reader.js';
import { caseInsensitiveKey } from './core/shared/values.js';

/**
 * POLÍTICA DE TESTE (P-45 em aberto, depende da P-24): XML × cadastro pela matrícula, sem diferenciar maiúsculas (a regra
 * da chave do cadastro, P-62). [ASSUNÇÃO TÉCNICA TEMPORÁRIA]
 */
export const TEST_MATCH_BY_REGISTRATION = Object.freeze({
  ofCollaborator: (collaborator) => caseInsensitiveKey(collaborator.registration),
  ofReference: (reference) => caseInsensitiveKey(reference.registration),
});

/**
 * POLÍTICA DE TESTE (P-44 em aberto): compara só os colaboradores CITADOS nos arquivos do envio. [ASSUNÇÃO TÉCNICA TEMPORÁRIA]
 * @param {object[]} registry
 * @param {object[]} events
 * @param {{ ofCollaborator: Function, ofReference: Function }} matchKey
 */
export function testScopeCitedInUpload(registry, events, matchKey) {
  const cited = new Set();
  for (const event of events) {
    const registrations = event.type === 'S-1200' ? event.items.map((item) => item.registration) : [event.registration];
    for (const registration of registrations) cited.add(matchKey.ofReference({ registration, cpf: event.cpf, employer: event.employer }));
  }

  return registry.filter((collaborator) => cited.has(matchKey.ofCollaborator(collaborator)));
}

/** @param {{ collaborators: object, executions: object, authorizer: object, logger?: object, clock?: () => Date, newId?: () => string }} deps */
export function createEsocialCheckPreview(deps) {
  return createEsocialPreviewService({
    ...deps,
    eventReader: syntheticEsocialEventReader,
    matchKey: TEST_MATCH_BY_REGISTRATION,
    scope: testScopeCitedInUpload,
  });
}
