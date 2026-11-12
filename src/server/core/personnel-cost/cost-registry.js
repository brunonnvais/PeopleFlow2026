// 1.2-esocial-custo — Ligação da linha do eSocial com o cadastro do PeopleFlow (Bruno, 12/11; D55): CPF + código da empresa.
// A empresa sai do ESTABELECIMENTO do S-1200 (ideEstabLot: CNPJ completo ou CAEPF), porque matriz e filial têm a mesma raiz
// (00001 e 00002); sem estabelecimento cadastrado, vale a raiz do empregador quando ela tem uma empresa só.
// Desempate (mais de um vínculo do mesmo CPF na mesma empresa): pela DATA DE ADMISSÃO. Medido no pacote real de agosto/2026
// (só contagem): a matrícula de 6 dígitos do cadastro aparece no fim da matrícula do eSocial em 90 casos e em nenhuma posição
// em 344 — não é consistente, então não desempata. [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] a regra da data, abaixo.

const digits = (value) => String(value ?? '').replace(/\D/g, '');

/**
 * @param {{ code: string, cnpjRoot?: string|null, employerCpf?: string|null, establishmentType?: string|null,
 *           establishment?: string|null }[]} companies cadastro "Empresas do grupo"
 * @returns {(establishment: { type: string|null, number: string|null }|null, employer: string|null) => string|null}
 */
export function companyResolver(companies) {
  const byEstablishment = new Map();
  const byRoot = new Map();
  for (const company of companies) {
    if (company.establishment) byEstablishment.set(digits(company.establishment), company.code);
    const root = company.cnpjRoot ? digits(company.cnpjRoot) : company.employerCpf ? digits(company.employerCpf) : null;
    if (root) byRoot.set(root, byRoot.has(root) ? null : company.code); // raiz com mais de uma empresa: só pelo estabelecimento
  }

  return (establishment, employer) => byEstablishment.get(digits(establishment?.number)) ?? byRoot.get(digits(employer)) ?? null;
}

/**
 * @param {{ id: string, cpf: string|null, companyCode: string|null, admissionDate: Date|string|null }[]} collaborators
 * @param {{ competence: string, admissions?: { cpf: string, registration: string|null, date: string|null }[],
 *           lookupCpf?: (cpf: string) => string }} options
 *   admissions: S-2200 do pacote (a data do eSocial, quando houver); lookupCpf: o CPF como está no cadastro (P-112: embaralhado)
 * @returns {{ match: (cpf: string, companyCode: string|null, esocialRegistration: string|null) => object|null,
 *             stats: { ambiguous: number, tieBroken: number } }}
 */
export function registryMatcher(collaborators, { competence, admissions = [], lookupCpf = (cpf) => cpf }) {
  const index = new Map();
  for (const person of collaborators) {
    if (!person.cpf || !person.companyCode) continue;
    const key = `${person.cpf}|${person.companyCode}`;
    index.set(key, [...(index.get(key) ?? []), person]);
  }

  const dayOf = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : value ? String(value).slice(0, 10) : null);
  const admissionOf = new Map(
    admissions.filter((item) => item.date).map((item) => [`${item.cpf}|${item.registration ?? ''}`, dayOf(item.date)]),
  );
  const [year, month] = competence.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const stats = { ambiguous: 0, tieBroken: 0 };

  function match(cpf, companyCode, esocialRegistration) {
    const candidates = index.get(`${lookupCpf(cpf)}|${companyCode}`) ?? [];
    if (candidates.length <= 1) return candidates[0] ?? null;
    // 1º: a data de admissão do S-2200 deste vínculo, se veio no pacote
    const fromEsocial = admissionOf.get(`${cpf}|${esocialRegistration ?? ''}`);
    const same = fromEsocial ? candidates.filter((person) => dayOf(person.admissionDate) === fromEsocial) : [];
    if (same.length === 1) {
      stats.tieBroken += 1;
      return same[0];
    }

    // 2º: o vínculo admitido por último até o fim da competência (o vigente no mês)
    const eligible = candidates
      .filter((person) => dayOf(person.admissionDate) && dayOf(person.admissionDate) <= lastDay)
      .sort((a, b) => (dayOf(a.admissionDate) < dayOf(b.admissionDate) ? 1 : -1));
    if (eligible.length > 0 && (eligible.length === 1 || dayOf(eligible[0].admissionDate) !== dayOf(eligible[1].admissionDate))) {
      stats.tieBroken += 1;
      return eligible[0];
    }

    stats.ambiguous += 1;
    return null; // vínculo ambíguo: fica "fora do cadastro" e aparece na conferência
  }

  return { match, stats };
}
