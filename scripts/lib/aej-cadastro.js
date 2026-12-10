// Bruno, 10/12 — Quem ainda bate ponto fora do RHiD: compara o AEJ (todas as unidades) com o cadastro e devolve SÓ totais
// por empresa. Função pura (sem arquivo, rede nem banco), usada por scripts/comparar-aej-cadastro.js e pelos testes.
//
// - "Sem marcação no AEJ": CPF ativo do cadastro que não tem nenhuma marcação (registro 05) em nenhum dos arquivos.
// - "Sem cadastro": CPF do AEJ (registro 03 com marcação ou ausência) que não está no cadastro de nenhuma empresa.
// - "No cadastro de outra empresa": CPF do AEJ que está no cadastro, mas não na empresa do arquivo.
// - Vínculos do 03 sem marcação no período: só contados (nunca falta automática; Bruno, 10/12).
// - Empresas do cadastro com zero marcações: empresas com ativos e nenhum deles com marcação no AEJ.
// - A empresa de cada arquivo é a que mais aparece entre os CPFs do arquivo que estão no cadastro (o AEJ traz o CNPJ do
//   empregador, não o código da empresa do cadastro). Sem nenhum CPF no cadastro: "empresa não identificada".
// [DECISÃO TÉCNICA DE SEGURANÇA] nada do resultado identifica uma pessoa: são só contagens.
import { cpfDigits } from '../../src/server/core/shared/values.js';

export const UNKNOWN_COMPANY = 'empresa não identificada';

/** CPF com 11 dígitos (a planilha pode ter perdido os zeros à esquerda); outro texto: null. */
export function cpfOf(value) {
  const digits = cpfDigits(value);
  if (digits.length === 0 || digits.length > 11) return null;
  return digits.padStart(11, '0');
}

/**
 * @param {{ files: { parsed: { punches: { cpf: string }[], absences: { cpf: string|null }[], days?: object[] } }[],
 *           people: { cpf: string|null, company: string, active: boolean }[] }} input
 */
export function compareAejWithRegistry({ files, people }) {
  const companiesOf = new Map(); // cpf → empresas do cadastro (ativos)
  for (const person of people) {
    if (!person.active || !person.cpf) continue;
    companiesOf.set(person.cpf, new Set([...(companiesOf.get(person.cpf) ?? []), person.company]));
  }

  const withPunch = new Set();
  const byFile = files.map(({ parsed }, index) => {
    const cpfs = new Set([...parsed.punches.map((punch) => punch.cpf), ...parsed.absences.map((absence) => absence.cpf)].filter(Boolean));
    for (const punch of parsed.punches) withPunch.add(punch.cpf);
    const votes = new Map();
    for (const cpf of cpfs) for (const company of companiesOf.get(cpf) ?? []) votes.set(company, (votes.get(company) ?? 0) + 1);
    const company = [...votes.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? UNKNOWN_COMPANY;
    let noRegistry = 0;
    let otherCompany = 0;
    for (const cpf of cpfs) {
      const found = companiesOf.get(cpf);
      if (!found) noRegistry += 1;
      else if (!found.has(company)) otherCompany += 1;
    }

    const bonds = parsed.bonds ?? { total: 0, withoutPunches: 0 };
    return {
      file: index + 1,
      company,
      cpfs: cpfs.size,
      noRegistry,
      otherCompany,
      bonds: bonds.total,
      bondsWithoutPunches: bonds.withoutPunches,
    };
  });

  const registry = new Map(); // empresa → { active, withPunch, withoutPunch }
  for (const person of people) {
    if (!person.active || !person.cpf) continue;
    const entry = registry.get(person.company) ?? { company: person.company, active: 0, withPunch: 0, withoutPunch: 0 };
    entry.active += 1;
    if (withPunch.has(person.cpf)) entry.withPunch += 1;
    else entry.withoutPunch += 1;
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
    entry.cpfs += item.cpfs;
    entry.noRegistry += item.noRegistry;
    entry.otherCompany += item.otherCompany;
    entry.bonds += item.bonds;
    entry.bondsWithoutPunches += item.bondsWithoutPunches;
    aejByCompany.set(item.company, entry);
  }

  const byName = (a, b) => a.company.localeCompare(b.company, 'pt-BR');
  const sortedRegistry = [...registry.values()].sort(byName);
  return {
    registry: sortedRegistry,
    // (c) empresas do cadastro (com ativos) sem nenhuma marcação no AEJ: só os códigos das empresas
    companiesWithoutPunches: sortedRegistry.filter((item) => item.withPunch === 0).map((item) => item.company),
    aej: [...aejByCompany.values()].sort(byName),
    ignored: {
      inactive: people.filter((person) => !person.active).length,
      invalidCpf: people.filter((person) => person.active && !person.cpf).length,
    },
  };
}
