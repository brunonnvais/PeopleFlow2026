// F41 / b8+b9 — Montagem da CHECAGEM eSocial (motor + leitor de XML real + políticas), fora do núcleo porque liga o leitor
// (adaptador). Usada pela composição real e pelos testes, e SÓ em development/test até a homologação (b10). Correspondência
// XML × cadastro por CPF + código da empresa (D55; o código vem da raiz do CNPJ do XML, em "Empresas do grupo").
import { createEsocialPreviewService } from './core/esocial/esocial-preview-service.js';
import { esocialXmlEventReader } from './adapters/esocial-xml/esocial-xml-reader.js';
import { caseInsensitiveKey } from './core/shared/values.js';

const digits = (value) => String(value ?? '').replace(/\D/g, '');

/** D55 (P-45 respondida): CPF (só os dígitos) + código da empresa, sem diferenciar maiúsculas. */
export const MATCH_BY_CPF_AND_COMPANY = Object.freeze({
  ofCollaborator: (collaborator) => `${digits(collaborator.cpf)}|${caseInsensitiveKey(collaborator.companyCode ?? '')}`,
  ofReference: (reference) => `${digits(reference.cpf)}|${caseInsensitiveKey(reference.companyCode ?? '')}`,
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
    for (const registration of registrations) {
      cited.add(matchKey.ofReference({ registration, cpf: event.cpf, employer: event.employer, companyCode: event.companyCode ?? null }));
    }
  }

  return registry.filter((collaborator) => cited.has(matchKey.ofCollaborator(collaborator)));
}

/**
 * @param {{ collaborators: object, executions: object, authorizer: object, logger?: object, clock?: () => Date, newId?: () => string,
 *           employerCodes: () => Promise<Map<string, string>>, realDataGate?: () => Promise<object> }} deps
 */
export function createEsocialCheckPreview(deps) {
  return createEsocialPreviewService({
    ...deps,
    eventReader: esocialXmlEventReader,
    matchKey: MATCH_BY_CPF_AND_COMPANY,
    scope: testScopeCitedInUpload,
  });
}
