// 1.2-esocial-custo — Montagem de uma competência a partir dos eventos lidos do pacote (núcleo puro: sem banco, sem log de
// conteúdo). Considera só a versão VIGENTE de cada S-1200 (recibo aceito, não excluído por S-3000, não retificado) e só os
// retornos S-5001/S-5003 gerados por um S-1200 vigente (nrRecArqBase); o S-5011 vigente é o último processado da competência.
// Valores sempre em centavos inteiros.
import {
  CP_BASE_INCIDENCES,
  CP_DISCOUNT_INCIDENCES,
  EARNING_CLASSES,
  FGTS_BASE_INCIDENCES,
  S5001_BASE_TYPES,
  classify,
  fgtsRateOf,
  signOf,
} from './cost-rules.js';

/** Colunas de valor de uma linha (centavos), na ordem da tabela. */
export const ROW_AMOUNTS = Object.freeze([
  'base',
  'overtime',
  'night',
  'unhealthy',
  'hazard',
  'dsr',
  'otherEarnings',
  'rescission', // verbas rescisórias (S-2299/S-2399), só com a opção "Incluir verbas rescisórias"
  'earnings',
  'deductions',
  'inssBase',
  'inss',
  'fgtsBase',
  'fgts',
  'totalEsocial',
]);

/** Chave da rubrica: empregador (raiz) | tabela | código. */
export const rubricKey = (employer, table, code) => `${employer ?? ''}|${table ?? ''}|${code}`;
/** Raiz do CNPJ (8 dígitos) do empregador; CPF (empregador pessoa física) fica inteiro. */
export const employerRoot = (employer) =>
  employer?.type === '1' && employer.number ? employer.number.replace(/\D/g, '').slice(0, 8) : (employer?.number ?? null);

const emptyAmounts = () => Object.fromEntries([...ROW_AMOUNTS, 'informative', 'unclassified'].map((name) => [name, 0]));

/** Mês predominante dos S-1200 mensais aceitos; empate → o mais recente. */
export function competenceOf(remunerations) {
  const counts = new Map();
  for (const event of remunerations) {
    if (event.annual || event.receipt?.accepted === false) continue;
    counts.set(event.period, (counts.get(event.period) ?? 0) + 1);
  }

  const periods = [...counts]
    .map(([period, count]) => ({ period, count }))
    .sort((a, b) => b.count - a.count || (a.period < b.period ? 1 : -1));
  return { predominant: periods[0]?.period ?? null, periods, mixed: periods.length > 1 };
}

/**
 * @param {object[]} events eventos lidos (parseCostEvent), só os do custo
 * @param {{ competence: string, rubricTable?: Map<string, object>, overrides?: Map<string, string>,
 *           registry?: (cpf: string, companyCode: string|null, esocialRegistration: string|null) => object|null,
 *           companyOf?: (establishment: { type: string|null, number: string|null }|null, employer: string|null) => string|null }} options
 *   registry: o cadastro por CPF + empresa (D55; a matrícula só desempata — quem chama decide); companyOf: a empresa do grupo
 *   pelo CNPJ do ESTABELECIMENTO (matriz e filial têm a mesma raiz), senão pela raiz quando ela tem uma empresa só
 *   rubricTable: a tabela de rubricas já conhecida (S-1010 de pacotes anteriores); overrides: o de/para aprovado
 */
export function assembleCompetence(
  events,
  { competence, rubricTable = new Map(), overrides = new Map(), registry = () => null, companyOf = () => null, includeRescission = true },
) {
  const byType = (type) => events.filter((event) => event.type === type);
  const remunerations = byType('S-1200');

  // 1. o que deixou de valer: excluídos (S-3000) e retificados (S-1200 com indRetif=2 aponta o recibo anterior)
  const excluded = new Set(byType('S-3000').map((event) => event.excludedReceipt));
  const terminationEvents = [...byType('S-2299'), ...byType('S-2399')];
  const rectified = new Set(
    [...remunerations, ...terminationEvents]
      .filter((event) => event.retification && event.rectifiedReceipt)
      .map((event) => event.rectifiedReceipt),
  );
  const stats = {
    s1200: remunerations.length,
    vigentes: 0,
    excluded: 0,
    rectified: 0,
    notAccepted: 0,
    otherPeriod: 0,
    annual: 0,
    priorPeriodItems: 0,
  };
  const vigentes = [];
  for (const event of remunerations) {
    const receipt = event.receipt?.number ?? null;
    if (event.receipt && !event.receipt.accepted) stats.notAccepted += 1;
    else if (event.annual) stats.annual += 1;
    else if (event.period !== competence) stats.otherPeriod += 1;
    else if (receipt && excluded.has(receipt)) stats.excluded += 1;
    else if (receipt && rectified.has(receipt)) stats.rectified += 1;
    else vigentes.push(event);
  }

  // dois S-1200 vigentes do mesmo trabalhador e empregador (não deveria acontecer): fica o último processado
  const latest = new Map();
  for (const event of vigentes) {
    const key = `${employerRoot(event.employer)}|${event.cpf}`;
    const current = latest.get(key);
    if (!current || String(event.receipt?.processedAt ?? '') > String(current.receipt?.processedAt ?? '')) latest.set(key, event);
  }

  const current = [...latest.values()];
  stats.vigentes = current.length;
  stats.duplicates = vigentes.length - current.length;
  // verbas rescisórias (S-2299/S-2399) da competência (mês do desligamento/término), com a mesma regra de vigência
  const terminationStats = { total: terminationEvents.length, vigentes: 0, excluded: 0, rectified: 0, notAccepted: 0, otherPeriod: 0 };
  const latestTermination = new Map();
  for (const event of terminationEvents) {
    const receipt = event.receipt?.number ?? null;
    if (event.receipt && !event.receipt.accepted) terminationStats.notAccepted += 1;
    else if (event.period !== competence) terminationStats.otherPeriod += 1;
    else if (receipt && excluded.has(receipt)) terminationStats.excluded += 1;
    else if (receipt && rectified.has(receipt)) terminationStats.rectified += 1;
    else {
      const key = `${employerRoot(event.employer)}|${event.cpf}|${event.registration ?? ''}`;
      const previous = latestTermination.get(key);
      if (!previous || String(event.receipt?.processedAt ?? '') > String(previous.receipt?.processedAt ?? ''))
        latestTermination.set(key, event);
    }
  }

  const terminations = [...latestTermination.values()];
  terminationStats.vigentes = terminations.length;
  stats.terminations = { ...terminationStats, included: includeRescission };
  const vigentReceipts = new Set([...current, ...terminations].map((event) => event.receipt?.number).filter(Boolean));
  // retornos com valor da competência cujo S-1200 não veio no pacote (nem foi excluído): sinal de pacote INCOMPLETO
  const knownReceipts = new Set([...remunerations, ...terminationEvents].map((event) => event.receipt?.number).filter(Boolean));
  const orphan = (event) => event.period === competence && !knownReceipts.has(event.baseReceipt) && !excluded.has(event.baseReceipt);
  stats.orphanReturns = {
    s5001: byType('S-5001').filter((event) => orphan(event) && event.bases.length > 0).length,
    s5003: byType('S-5003').filter((event) => orphan(event) && event.workers.some((worker) => worker.bases.length > 0)).length,
  };

  // 2. tabela de rubricas: a conhecida ← S-1010 do pacote (a última validade) ← o recibo de cada S-1200 (o que o eSocial usou)
  const rubrics = new Map(rubricTable);
  const learned = new Map();
  for (const event of byType('S-1010').filter((item) => item.receipt?.accepted !== false)) {
    const key = rubricKey(employerRoot(event.employer), event.rubric.table, event.rubric.code);
    if (event.operation === 'exclusao') continue; // a rubrica pode ter sido usada antes: fica a última definição conhecida
    const previous = learned.get(key);
    if (!previous || String(event.rubric.validFrom ?? '') >= String(previous.validFrom ?? '')) {
      learned.set(key, { ...event.rubric, source: 'S-1010' });
    }
  }

  for (const event of [...current, ...terminations]) {
    const root = employerRoot(event.employer);
    for (const rubric of event.receipt?.rubrics ?? []) {
      const key = rubricKey(root, rubric.table, rubric.code);
      if (!learned.has(key) && !rubrics.has(key)) learned.set(key, { ...rubric, description: null, source: `recibo do ${event.type}` });
    }
  }

  for (const [key, rubric] of learned) rubrics.set(key, rubric);

  // 3. linhas (empregador × CPF × matrícula) a partir das rubricas
  const rows = new Map();
  const byCpf = new Map(); // empregador|CPF → linhas (índice para os retornos)
  const used = new Map();
  const rowOf = (root, cpf, registration) => {
    const key = `${root}|${cpf}|${registration ?? ''}`;
    if (!rows.has(key)) {
      const row = {
        employer: root,
        cpf,
        registration,
        category: null,
        establishment: null,
        amounts: emptyAmounts(),
        rubricCodes: new Set(),
      };
      rows.set(key, row);
      const list = byCpf.get(`${root}|${cpf}`) ?? [];
      list.push(row);
      byCpf.set(`${root}|${cpf}`, list);
    }

    return rows.get(key);
  };
  const companies = new Map();
  const totalsOf = (root) => {
    if (!companies.has(root)) {
      companies.set(root, {
        employer: root,
        workers: 0,
        earnings: 0,
        deductions: 0,
        inssBase: { rubrics: 0, s5001: 0, s5011: null },
        inss: { rubrics: 0, s5001: 0, s5011: null },
        inssCalculated: { s5001: 0, s5011: null },
        fgtsBase: { rubrics: 0, s5003: 0 },
        fgts: { calculated: 0, s5003: 0 },
      });
    }

    return companies.get(root);
  };

  // a remuneração (S-1200) e, com a opção ligada, as verbas rescisórias (S-2299/S-2399): mesma classificação e incidências;
  // o provento rescisório vai para a coluna "Verbas rescisórias" (o desconto, para Descontos)
  for (const event of [...current, ...(includeRescission ? terminations : [])]) {
    const rescission = event.type === 'S-2299' || event.type === 'S-2399';
    const root = employerRoot(event.employer);
    const company = totalsOf(root);
    stats.priorPeriodItems += event.priorPeriodItems;
    // o que o eSocial aplicou NESTE evento (recibo) vale sobre a tabela: tipo e incidências da época do envio
    const applied = new Map((event.receipt?.rubrics ?? []).map((rubric) => [rubricKey(root, rubric.table, rubric.code), rubric]));
    for (const item of event.items) {
      const key = rubricKey(root, item.table, item.code);
      const known = rubrics.get(key) ?? null;
      const fromReceipt = applied.get(key);
      const rubric = fromReceipt ? { ...known, ...fromReceipt, description: known?.description ?? null } : known;
      const klass = classify(rubric, overrides.get(key) ?? null);
      const row = rowOf(root, event.cpf, item.registration);
      row.category ??= item.category;
      row.establishment ??= item.establishment ?? null;
      row.rubricCodes.add(key);
      const usage = used.get(key) ?? { key, employer: root, code: item.code, table: item.table, rubric, class: klass, items: 0 };
      usage.items += 1;
      used.set(key, usage);
      if (klass === null) {
        row.amounts.unclassified += item.cents;
        continue;
      }

      row.amounts[rescission && EARNING_CLASSES.includes(klass) ? 'rescission' : klass] += item.cents;
      if (EARNING_CLASSES.includes(klass)) company.earnings += item.cents;
      if (klass === 'deductions') company.deductions += item.cents;
      const sign = signOf(rubric);
      if (CP_BASE_INCIDENCES.has(rubric?.cpIncidence)) company.inssBase.rubrics += sign * item.cents;
      // INSS do segurado: o desconto soma; vencimento com a mesma incidência é DEVOLUÇÃO e subtrai (agosto/2026: 3 casos)
      if (CP_DISCOUNT_INCIDENCES.has(rubric?.cpIncidence)) company.inss.rubrics += (rubric.type === '1' ? -1 : 1) * item.cents;
      if (FGTS_BASE_INCIDENCES.has(rubric?.fgtsIncidence)) {
        company.fgtsBase.rubrics += sign * item.cents;
        company.fgts.calculated += Math.round(sign * item.cents * fgtsRateOf(item.category));
      }
    }
  }

  // 4. retornos dos S-1200 vigentes: INSS (S-5001) e FGTS (S-5003), por matrícula
  const rowsOfCpf = (root, cpf) => byCpf.get(`${root}|${cpf}`) ?? [];
  const stray = { s5001: 0, s5003: 0 };
  for (const event of byType('S-5001')) {
    if (!vigentReceipts.has(event.baseReceipt)) continue;
    const root = employerRoot(event.employer);
    const company = totalsOf(root);
    const targets = rowsOfCpf(root, event.cpf);
    const baseByRegistration = new Map();
    for (const base of event.bases) {
      if (!S5001_BASE_TYPES.has(base.valueType)) continue;
      baseByRegistration.set(base.registration, (baseByRegistration.get(base.registration) ?? 0) + base.cents);
      company.inssBase.s5001 += base.cents;
    }

    company.inss.s5001 += event.discountedCents;
    // retorno de um evento vigente SEM rubrica no período (ex.: só diferenças de períodos anteriores): entra nos totais dos
    // retornos (a comparação S-5001 × S-5011 fica completa) e aparece como diferença entre as rubricas e o S-5001
    if (targets.length === 0) {
      stray.s5001 += 1;
      company.inssCalculated.s5001 += event.contributionCents;
      continue;
    }

    company.inssCalculated.s5001 += event.contributionCents;

    for (const [registration, cents] of baseByRegistration) {
      (targets.find((row) => row.registration === registration) ?? targets[0]).amounts.inssBase += cents;
    }

    // a contribuição vem por CPF: vai para a matrícula com base (a maior), ou para a primeira
    const main = [...targets].sort((a, b) => b.amounts.inssBase - a.amounts.inssBase)[0];
    main.amounts.inss += event.discountedCents;
  }

  for (const event of byType('S-5003')) {
    if (!vigentReceipts.has(event.baseReceipt)) continue;
    const root = employerRoot(event.employer);
    const company = totalsOf(root);
    const targets = rowsOfCpf(root, event.cpf);
    for (const worker of event.workers) {
      const base = worker.bases.reduce((sum, item) => sum + item.baseCents, 0);
      const deposit = worker.bases.reduce((sum, item) => sum + item.depositCents, 0);
      const row = targets.find((item) => item.registration === worker.registration) ?? targets[0];
      company.fgtsBase.s5003 += base;
      company.fgts.s5003 += deposit;
      if (!row) {
        stray.s5003 += 1; // sem rubrica no período: só nos totais dos retornos (como no S-5001)
        continue;
      }

      row.amounts.fgtsBase += base;
      row.amounts.fgts += deposit;
    }
  }

  // S-5011: o último processado da competência, por empregador
  const s5011 = new Map();
  for (const event of byType('S-5011')) {
    if (event.period !== competence || event.annual || event.receipt?.accepted === false) continue;
    const root = employerRoot(event.employer);
    const previous = s5011.get(root);
    if (!previous || String(event.receipt?.processedAt ?? '') > String(previous.receipt?.processedAt ?? '')) s5011.set(root, event);
  }

  for (const [root, event] of s5011) {
    const company = totalsOf(root);
    // a mesma composição do lado do S-5001 (tpValor 11–14 + 32): bases (vrBcCp) + salário-maternidade (vrSalMat)
    company.inssBase.s5011 = event.basesCents + (event.maternityCents ?? 0);
    company.inss.s5011 = event.discountedCents;
    company.inssCalculated.s5011 = event.contributionCents;
  }

  // 5. totais da linha e cadastro
  const list = [...rows.values()].map((row) => {
    const amounts = { ...row.amounts };
    amounts.earnings = EARNING_CLASSES.reduce((sum, name) => sum + amounts[name], 0) + amounts.rescission;
    amounts.totalEsocial = amounts.earnings + amounts.fgts; // INSS patronal: fase 2
    const companyCode = companyOf(row.establishment, row.employer);
    const found = registry(row.cpf, companyCode, row.registration);
    return {
      employer: row.employer,
      cpf: row.cpf,
      registration: row.registration, // a matrícula do eSocial (atributo da linha)
      companyCode,
      category: row.category,
      amounts,
      unclassifiedRubrics: [...row.rubricCodes].filter((key) => used.get(key)?.class === null).length,
      inRegistry: Boolean(found),
      registry: found ?? null,
    };
  });
  for (const row of list) totalsOf(row.employer).workers += 1;

  const usedList = [...used.values()].sort((a, b) => a.key.localeCompare(b.key));
  return {
    competence,
    stats: { ...stats, strayReturns: stray },
    rows: list,
    rubrics: usedList,
    learnedRubrics: [...learned].map(([key, rubric]) => ({ key, ...rubric })),
    unclassified: usedList.filter((item) => item.class === null),
    outsideRegistry: list.filter((row) => !row.inRegistry).length,
    companies: [...companies.values()].sort((a, b) => String(a.employer).localeCompare(String(b.employer))),
  };
}
