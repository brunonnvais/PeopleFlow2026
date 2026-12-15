// Bruno, 10/12 e 11/12 — Quem ainda bate ponto fora do RHiD: compara o AEJ (todas as unidades) com o cadastro e devolve SÓ
// totais por empresa. Função pura (sem arquivo, rede nem banco), usada por scripts/comparar-aej-cadastro.js e pelos testes.
//
// - "Sem marcação no AEJ": CPF ativo do cadastro sem nenhuma marcação (registro 05) em nenhum dos arquivos. Divididos em
//   (11/12): está no AEJ (vínculo do 03) mas sem marcação no período — e destes, quantos têm registro 07 e de qual código —
//   ou não está no AEJ de jeito nenhum (provável ponto fora do RHiD), por departamento.
// - "Sem cadastro": CPF do AEJ (com marcação ou ausência) que não está no cadastro de nenhuma empresa.
// - "No cadastro de outra empresa": CPF do AEJ que está no cadastro, mas não na empresa do arquivo; contado por par
//   (estabelecimento do arquivo → empresa do cadastro).
// - A empresa de cada arquivo: pelo estabelecimento do cabeçalho na planilha de empresas, quando ela é dada; senão, a que mais
//   aparece entre os CPFs do arquivo que estão no cadastro. Sem nenhum dos dois: "empresa não identificada".
// - Vínculos do 03 sem marcação no período: só contados (nunca falta automática; Bruno, 10/12).
// - Dispensados de registro de ponto (Bruno, 11/12): contados à parte. Sem marcação, não entram em "no AEJ sem marcação"
//   nem em "fora do AEJ" (não são "fora do RHiD"): ficam em "dispensados sem marcação", por departamento.
// [DECISÃO TÉCNICA DE SEGURANÇA] nada do resultado identifica uma pessoa: são contagens, códigos e nomes de empresa e de
// departamento.
import { cpfDigits } from '../../src/server/core/shared/values.js';

export const UNKNOWN_COMPANY = 'empresa não identificada';
export const NO_DEPARTMENT = '(sem departamento)';

/** CPF com 11 dígitos (a planilha pode ter perdido os zeros à esquerda); outro texto: null. */
export function cpfOf(value) {
  const digits = cpfDigits(value);
  if (digits.length === 0 || digits.length > 11) return null;
  return digits.padStart(11, '0');
}

/** Estabelecimento sem a raiz: "0001-40" (filial e dígito), suficiente para dizer qual arquivo é. */
export const establishmentLabel = (id) => (/^\d{14}$/.test(id ?? '') ? `${id.slice(8, 12)}-${id.slice(12)}` : '(sem CNPJ)');

const add = (map, key, by = 1) => map.set(key, (map.get(key) ?? 0) + by);
const sortedCounts = (map, label) =>
  [...map.entries()]
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'pt-BR'))
    .map(([key, count]) => ({ [label]: key, count }));

/**
 * @param {{ files: { parsed: object }[],
 *           people: { cpf: string|null, company: string, active: boolean, department?: string|null, exempt?: boolean }[],
 *           companies?: { code: string, name: string, establishment: string|null }[] }} input
 */
export function compareAejWithRegistry({ files, people, companies = [] }) {
  const active = people.filter((person) => person.active && person.cpf);
  const companiesOf = new Map(); // cpf → empresas do cadastro (ativos)
  for (const person of active) companiesOf.set(person.cpf, new Set([...(companiesOf.get(person.cpf) ?? []), person.company]));
  const byEstablishment = new Map(companies.filter((c) => c.establishment).map((c) => [c.establishment, c.code]));
  const nameOf = new Map(companies.map((c) => [c.code, c.name]));

  const withPunch = new Set();
  const inAej = new Set(); // CPFs do 03, com ou sem marcação
  const absenceCodes = new Map(); // cpf → Set de códigos do 07
  const crossPairs = new Map(); // `estabelecimento → empresa` → quantidade
  const byFile = files.map(({ parsed }) => {
    const cpfs = new Set([...parsed.punches.map((p) => p.cpf), ...parsed.absences.map((a) => a.cpf)].filter(Boolean));
    for (const punch of parsed.punches) withPunch.add(punch.cpf);
    for (const cpf of parsed.bondCpfs ?? []) inAej.add(cpf);
    for (const absence of parsed.absences) {
      if (absence.cpf) absenceCodes.set(absence.cpf, new Set([...(absenceCodes.get(absence.cpf) ?? []), absence.code]));
    }

    const establishment = parsed.header?.employer?.id ?? null;
    let company = byEstablishment.get(establishment);
    if (!company) {
      const votes = new Map();
      for (const cpf of cpfs) for (const item of companiesOf.get(cpf) ?? []) add(votes, item);
      company = [...votes.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? UNKNOWN_COMPANY;
    }

    let noRegistry = 0;
    let otherCompany = 0;
    for (const cpf of cpfs) {
      const found = companiesOf.get(cpf);
      if (!found) noRegistry += 1;
      else if (!found.has(company)) {
        otherCompany += 1;
        add(crossPairs, `${establishmentLabel(establishment)} (${company}) → ${[...found].sort().join(' e ')}`);
      }
    }

    const bonds = parsed.bonds ?? { total: 0, withoutPunches: 0 };
    return { company, cpfs: cpfs.size, noRegistry, otherCompany, bonds: bonds.total, bondsWithoutPunches: bonds.withoutPunches };
  });

  const registry = new Map();
  for (const person of active) {
    const entry = registry.get(person.company) ?? {
      company: person.company,
      active: 0,
      withPunch: 0,
      withoutPunch: 0,
      // (a) divisão dos sem marcação
      inAejNoPunch: 0,
      inAejNoPunchWithAbsence: 0,
      absenceCodes: {}, // código do 07 → pessoas (uma pessoa pode ter mais de um código)
      notInAej: 0,
      notInAejByDepartment: new Map(),
      // dispensados de registro de ponto (Bruno, 11/12): à parte, nunca "fora do RHiD"
      exempt: 0,
      exemptNoPunch: 0,
      exemptNoPunchByDepartment: new Map(),
      byDepartment: new Map(), // todos os ativos, por departamento (para a empresa sem marcação)
    };
    entry.active += 1;
    const department = String(person.department ?? '').trim() || NO_DEPARTMENT;
    add(entry.byDepartment, department);
    if (person.exempt === true) entry.exempt += 1;
    if (withPunch.has(person.cpf)) entry.withPunch += 1;
    else {
      entry.withoutPunch += 1;
      if (person.exempt === true) {
        entry.exemptNoPunch += 1;
        add(entry.exemptNoPunchByDepartment, department);
      } else if (inAej.has(person.cpf)) {
        entry.inAejNoPunch += 1;
        const codes = absenceCodes.get(person.cpf);
        if (codes) {
          entry.inAejNoPunchWithAbsence += 1;
          for (const code of codes) entry.absenceCodes[code] = (entry.absenceCodes[code] ?? 0) + 1;
        }
      } else {
        entry.notInAej += 1;
        add(entry.notInAejByDepartment, department);
      }
    }

    registry.set(person.company, entry);
  }

  const aejByCompany = new Map();
  for (const item of byFile) {
    const entry = aejByCompany.get(item.company) ?? {
      company: item.company,
      files: 0,
      cpfs: 0,
      noRegistry: 0,
      otherCompany: 0,
      bonds: 0,
      bondsWithoutPunches: 0,
    };
    entry.files += 1;
    for (const field of ['cpfs', 'noRegistry', 'otherCompany', 'bonds', 'bondsWithoutPunches']) entry[field] += item[field];
    aejByCompany.set(item.company, entry);
  }

  const byName = (a, b) => a.company.localeCompare(b.company, 'pt-BR');
  const registryList = [...registry.values()]
    .sort(byName)
    .map(({ notInAejByDepartment, exemptNoPunchByDepartment, byDepartment, ...rest }) => ({
      ...rest,
      name: nameOf.get(rest.company) ?? null,
      notInAejByDepartment: sortedCounts(notInAejByDepartment, 'department'),
      exemptNoPunchByDepartment: sortedCounts(exemptNoPunchByDepartment, 'department'),
      byDepartment: sortedCounts(byDepartment, 'department'),
    }));
  return {
    registry: registryList,
    aej: [...aejByCompany.values()].sort(byName),
    // (c) empresas do cadastro (com ativos) sem nenhuma marcação no AEJ
    companiesWithoutPunches: registryList.filter((item) => item.withPunch === 0).map((item) => item.company),
    crossCompany: sortedCounts(crossPairs, 'pair'),
    ignored: {
      inactive: people.filter((person) => !person.active).length,
      invalidCpf: people.filter((person) => person.active && !person.cpf).length,
    },
  };
}
