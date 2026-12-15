// Onda 2 / B2 (05; D28; D55) — Importação das marcações do ponto (AFD ou AEJ da Portaria 671): prévia, vínculo pela chave
// CPF + empresa (D55), tudo ou nada e reimportação sem duplicar. Plano: docs/planos/onda2-trilho-b.md.
//
// - Prévia: lê o arquivo, acha a empresa do grupo pelo empregador do cabeçalho (CNPJ ou CPF; Empresas do grupo), liga cada CPF
//   ao colaborador daquela empresa e separa o que é novo do que já foi importado. Não grava nada.
// - Tudo ou nada: qualquer erro de estrutura no arquivo, ou empregador fora de Empresas do grupo, bloqueia o arquivo inteiro.
// - Sem duplicar: cada marcação tem uma chave (AFD: REP + NSR; AEJ: REP + CPF + data e hora). Reimportar o mesmo arquivo, ou
//   outro que se sobrepõe, grava só o que falta; o que já existe nunca é alterado.
// - CPF sem colaborador na empresa: a marcação entra com a ligação "not-found" e aparece no resumo (ON2-6, assunção); a
//   ligação é refeita quando o cadastro for completado (B5).
// - Gravar é alteração (D10): vira pedido na fila; etapa do DP, e quem gerou não aprova (D51) — ON2-7, assunção.
// - Dado real só com o registro LGPD do ponto (P-151): até lá, só arquivo fictício entra.
// Ainda NÃO ligado: sem rota, tela nem executor na composição (vem com o B5, depois da P-151).
import { createHash, randomUUID } from 'node:crypto';
import { readAfd } from './afd-reader.js';
import { AEJ_ABSENCE, AEJ_UNKNOWN_REP_PREFIX, readAej } from './aej-reader.js';
import { flitCutoffErrors, isFlitBridgeCsv, readFlitBridge } from './flit-bridge-reader.js';
import { applyChange } from '../shared/apply-change.js';
import { NotFoundError, PendingDecisionError, ValidationError } from '../shared/errors.js';
import { cnpjChars } from '../companies/inscriptions.js';
import { maskCpf } from '../shared/values.js';

export const PUNCH_MODULE = 'time-punches';
export const PUNCH_ENTITY = 'time-punch-file';
export const PUNCH_LINK = Object.freeze({ linked: 'linked', notFound: 'not-found' });
export const PUNCH_FILE_STATUS = Object.freeze({ pending: 'pending', imported: 'imported' });
/** Origens do arquivo. `realData`: só com o registro LGPD do ponto (P-151). */
export const PUNCH_ORIGINS = Object.freeze({
  synthetic: { label: 'Arquivo fictício de teste', realData: false },
  'rhid-file': { label: 'Arquivo do RHiD (ControlID)', realData: true },
  'rhid-api': { label: 'API do RHiD (ControlID)', realData: true },
  'flit-file': { label: 'Arquivo do FLIT', realData: true },
});
/** [DECISÃO TÉCNICA DE SEGURANÇA] tamanho máximo do arquivo (o REP-P de 06/11 tinha ~2.300 marcações em 16 dias). */
export const MAX_PUNCH_FILE_BYTES = 20 * 1024 * 1024;

const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const punchInstantKey = (cpf, instant) => `${cpf}|${new Date(instant).toISOString()}`;

/** Origens que aceitam o CSV da ponte do FLIT (B6). */
const FLIT_BRIDGE_ORIGINS = new Set(['synthetic', 'flit-file']);
/** Número do "REP" das marcações da ponte do FLIT (o CSV não tem REP nem NSR). */
export const FLIT_REP = 'FLIT';

/** AFD começa com o cabeçalho "0000000001"; AEJ com "01|"; o CSV da ponte do FLIT com "cpf;data;hora". Outro: null. */
export function detectKind(text) {
  if (text.startsWith('0000000001')) return 'afd';
  if (text.startsWith('01|')) return 'aej';
  if (isFlitBridgeCsv(text)) return 'flit';
  return null;
}

const readerOf = { afd: readAfd, aej: readAej, flit: readFlitBridge };

/** Chave da marcação (sem dado pessoal à vista: hash). */
export function punchKey(kind, punch, repNumber, companyCode = null) {
  if (kind === 'afd') return sha256(`afd|${repNumber}|${punch.nsr}`);
  if (kind === 'flit') return sha256(`flit|${companyCode}|${punch.cpf}|${punch.occurredAt.toISOString()}`);
  return sha256(`aej|${punch.repNumber}|${punch.cpf}|${punch.occurredAt.toISOString()}`);
}

/**
 * Empresa do grupo pelo empregador do cabeçalho, no formato de "Empresas do grupo" (1.1-A14): CNPJ completo = o
 * estabelecimento CNPJ da empresa; CPF = o empregador pessoa física. Nunca pela raiz (pode haver filiais).
 */
export function companyOfEmployer(employer, companies) {
  if (!employer) return null;
  const found = companies.filter((company) =>
    employer.idType === 'cnpj'
      ? company.establishmentType === 'cnpj' && cnpjChars(company.establishment ?? '') === employer.id
      : Boolean(company.employerCpf) && String(company.employerCpf).replace(/\D/g, '') === employer.id,
  );
  return found.length === 1 ? found[0] : null;
}

/**
 * Prévia (sem gravar). `parsed` = resultado de readAfd/readAej/readFlitBridge. No CSV da ponte do FLIT a empresa vem da
 * tela (`companyCode`) e `flitLastDay` (aaaa-mm-dd ou null, P-152) corta as marcações depois do último dia aceito.
 * @param {{ parsed: object, companies: object[], collaborators: { id: string, cpf: string|null, companyCode: string|null }[],
 *           existingKeys: Set<string>, companyCode?: string|null, flitLastDay?: string|null,
 *           storedOther?: Map<string, { key: string, repNumber: string }> }} input
 *   storedOther: `cpf|instante ISO` → marcação já gravada pela OUTRA fonte (no AEJ, as do AFD; no AFD, as do AEJ)
 */
export function planPunchImport({
  parsed,
  companies,
  collaborators,
  existingKeys,
  companyCode = null,
  flitLastDay = null,
  storedOther = new Map(),
}) {
  const errors = parsed.errors.map((error) => ({ ...error }));
  const flit = parsed.kind === 'flit';
  const chosen = flit ? companies.filter((item) => item.code === companyCode) : [];
  const company = flit ? (chosen.length === 1 ? chosen[0] : null) : companyOfEmployer(parsed.header?.employer, companies);
  if (flit && !company && parsed.header) {
    errors.push({ line: null, code: 'company-required', message: 'Escolha a empresa do grupo deste arquivo.' });
  }

  if (flit) errors.push(...flitCutoffErrors(parsed.punches, flitLastDay));
  if (!flit && parsed.header?.employer && !company) {
    errors.push({
      line: 1,
      code: 'unknown-employer',
      message: 'O empregador do arquivo não está em Empresas do grupo (ou está repetido).',
    });
  }

  if (parsed.punches.length === 0 && errors.length === 0) {
    errors.push({ line: null, code: 'no-punches', message: 'O arquivo não tem marcações.' });
  }

  if (errors.length > 0)
    return Object.freeze({
      ok: false,
      errors,
      notices: parsed.notices,
      company: null,
      records: [],
      journalDays: [],
      aejAbsences: [],
      totals: null,
      notFound: [],
    });

  const byCpf = new Map();
  for (const person of collaborators) {
    if (person.companyCode === company.code && person.cpf) byCpf.set(person.cpf, person.id);
  }

  const repNumber = parsed.kind === 'afd' ? parsed.header.repNumber : flit ? FLIT_REP : null;
  const records = [];
  const seen = new Set();
  const notFound = new Map();
  let alreadyImported = 0;
  let repeatedInFile = 0;
  let repFromAfd = 0;
  let fromAej = 0;
  const repCompletions = [];
  for (const punch of parsed.punches) {
    const key = punchKey(parsed.kind, punch, repNumber, company.code);
    if (seen.has(key)) {
      repeatedInFile += 1;
      continue;
    }

    seen.add(key);
    // AEJ × AFD, nos dois sentidos (Bruno, 10 e 11/12): a mesma marcação (CPF e instante) fica uma vez só.
    // - AEJ depois do AFD: a do AFD já está gravada (com o REP); a do AEJ não entra.
    // - AFD depois do AEJ: a do AEJ já está gravada; a do AFD não entra e só completa o REP (e o NSR) que o AEJ não trouxe.
    const other = punch.cpf ? storedOther.get(punchInstantKey(punch.cpf, punch.occurredAt)) : undefined;
    if (other && parsed.kind === 'aej') {
      repFromAfd += 1;
      continue;
    }

    if (other && parsed.kind === 'afd') {
      fromAej += 1;
      if (other.repNumber.startsWith(AEJ_UNKNOWN_REP_PREFIX)) repCompletions.push({ key: other.key, repNumber, nsr: punch.nsr ?? null });
      continue;
    }

    if (existingKeys.has(key)) {
      alreadyImported += 1;
      continue;
    }

    const collaboratorId = byCpf.get(punch.cpf) ?? null;
    if (!collaboratorId) notFound.set(punch.cpf, (notFound.get(punch.cpf) ?? 0) + 1);
    records.push(
      Object.freeze({
        key,
        sourceKind: parsed.kind,
        repNumber: repNumber ?? punch.repNumber,
        nsr: punch.nsr ?? null,
        occurredAt: punch.occurredAt,
        cpf: punch.cpf,
        companyCode: company.code,
        collaboratorId,
        linkStatus: collaboratorId ? PUNCH_LINK.linked : PUNCH_LINK.notFound,
        markKind: punch.kind ?? null,
        markSource: punch.source ?? null,
        collector: punch.collector ?? null,
        online: punch.online ?? null,
      }),
    );
  }

  // P-150 (Bruno, 10/12): do AEJ também o horário de cada dia (04) e as ausências (07), ligados pelo mesmo CPF da empresa.
  const aej = parsed.kind === 'aej';
  const journalDays = aej
    ? parsed.days.map((day) =>
        Object.freeze({
          key: sha256(`aej-dia|${company.code}|${day.cpf}|${day.date}`),
          companyCode: company.code,
          cpf: day.cpf,
          collaboratorId: byCpf.get(day.cpf) ?? null,
          date: day.date,
          scheduleCode: day.scheduleCode,
          durationMinutes: day.durationMinutes,
          pairs: day.pairs.map((pair) => ({ entry: pair.entry, exit: pair.exit })),
        }),
      )
    : [];
  const aejAbsences = aej
    ? parsed.absences
        .filter((absence) => absence.cpf)
        .map((absence) =>
          Object.freeze({
            key: sha256(
              `aej-ausencia|${company.code}|${absence.cpf}|${absence.date}|${absence.code}|${absence.minutes ?? ''}|${absence.bankType ?? ''}`,
            ),
            companyCode: company.code,
            cpf: absence.cpf,
            collaboratorId: byCpf.get(absence.cpf) ?? null,
            date: absence.date,
            code: absence.code,
            minutes: absence.minutes,
            bankMove: absence.bankType,
          }),
        )
    : [];
  const people = new Set(parsed.punches.map((punch) => punch.cpf));
  return Object.freeze({
    ok: true,
    errors: [],
    notices: parsed.notices,
    company: { code: company.code },
    records,
    repCompletions,
    journalDays,
    aejAbsences,
    totals: Object.freeze({
      punches: parsed.punches.length,
      new: records.length,
      alreadyImported,
      repeatedInFile,
      linked: records.filter((record) => record.collaboratorId).length,
      notFound: records.filter((record) => !record.collaboratorId).length,
      people: people.size,
      peopleNotFound: notFound.size,
      ...(parsed.kind === 'afd' ? { fromAej, repCompleted: repCompletions.length } : {}),
      ...(aej
        ? {
            repFromAfd,
            bonds: parsed.bonds.total,
            bondsWithoutPunches: parsed.bonds.withoutPunches,
            absences: parsed.absences.length,
            missedDays: parsed.absences.filter((absence) => absence.code === AEJ_ABSENCE.absent).length,
            scheduleDays: journalDays.length,
          }
        : {}),
    }),
    // quem não casou: CPF mascarado (***.456.789-**) e quantas marcações — nunca o CPF inteiro na prévia
    notFound: [...notFound.entries()].map(([cpf, punches]) => ({ cpf: maskCpf(cpf), punches })),
  });
}

/**
 * @param {{ store: object, companies: () => Promise<object[]>, collaborators: () => Promise<object[]>, authorizer: object,
 *           gate: object, audit: object, transaction?: Function, clock?: () => Date, newId?: () => string,
 *           allowRealData?: () => Promise<boolean>, flitLastDay?: () => Promise<string|null> }} deps
 */
export function createPunchImportService({
  store,
  companies,
  collaborators,
  authorizer,
  gate,
  audit,
  transaction = (work) => work(),
  clock = () => new Date(),
  newId = randomUUID,
  allowRealData = async () => false,
  flitLastDay = async () => null,
}) {
  async function accept({ content, origin }) {
    if (!Object.hasOwn(PUNCH_ORIGINS, origin ?? ''))
      throw new ValidationError('unknown-origin', 'Informe a origem do arquivo.', { field: 'origem' });
    if (PUNCH_ORIGINS[origin].realData && !(await allowRealData())) {
      throw new PendingDecisionError('real-data-lgpd-pending', 'Arquivo real de ponto só depois do registro LGPD do ponto.', 'P-151');
    }

    if (typeof content !== 'string' || content.length === 0)
      throw new ValidationError('empty-file', 'O arquivo está vazio.', { field: 'arquivo' });
    if (content.length > MAX_PUNCH_FILE_BYTES) {
      throw new ValidationError('file-too-large', 'O arquivo excede o tamanho máximo.', { field: 'arquivo' });
    }

    const kind = detectKind(content);
    if (!kind) {
      throw new ValidationError('unknown-punch-layout', 'O arquivo não é um AFD, um AEJ da Portaria 671 nem o CSV da ponte do FLIT.', {
        field: 'arquivo',
      });
    }

    if (kind === 'flit' && !FLIT_BRIDGE_ORIGINS.has(origin)) {
      throw new ValidationError('layout-origin-mismatch', 'O CSV da ponte do FLIT só entra com a origem FLIT.', { field: 'origem' });
    }

    return kind;
  }

  async function plan(kind, content, companyCode = null) {
    const parsed = readerOf[kind](content);
    const repNumber = kind === 'flit' ? FLIT_REP : (parsed.header?.repNumber ?? null);
    const keys = parsed.punches.map((punch) => punchKey(kind, punch, repNumber, companyCode));
    return planPunchImport({
      storedOther: kind === 'aej' || kind === 'afd' ? await storedFrom(parsed.punches, kind === 'aej' ? 'afd' : 'aej') : new Map(),
      parsed,
      companies: await companies(),
      collaborators: await collaborators(),
      existingKeys: await store.existingKeys(keys),
      companyCode,
      flitLastDay: kind === 'flit' ? await flitLastDay() : null,
    });
  }

  /** Marcações já gravadas por outra fonte (`sourceKind`) no período do arquivo, por CPF e instante. */
  async function storedFrom(punches, sourceKind) {
    let from = Infinity;
    let to = -Infinity;
    for (const punch of punches) {
      const time = new Date(punch.occurredAt).getTime();
      if (time < from) from = time;
      if (time > to) to = time;
    }

    if (from === Infinity) return new Map();
    const stored = await store.listPunches({ fromInstant: new Date(from).toISOString(), toInstant: new Date(to).toISOString() });
    return new Map(
      stored
        .filter((punch) => punch.sourceKind === sourceKind && punch.cpf)
        .map((punch) => [punchInstantKey(punch.cpf, punch.occurredAt), { key: punch.key, repNumber: punch.repNumber }]),
    );
  }

  const summaryOf = (result) => ({
    ok: result.ok,
    errors: result.errors,
    notices: result.notices,
    company: result.company,
    totals: result.totals,
    notFound: result.notFound,
  });

  return Object.freeze({
    /** Empresas do grupo (código e nome) para escolher a do CSV da ponte do FLIT (B6), que não traz o empregador. */
    async companies(identity) {
      await authorizer.ensure(identity, PUNCH_MODULE, 'create');
      return (await companies())
        .map((company) => ({ code: company.code, name: company.name ?? company.code }))
        .sort((a, b) => a.code.localeCompare(b.code, 'pt-BR'));
    },

    /** Prévia: nada é gravado. `fingerprint` diz se este mesmo arquivo já foi importado. */
    async preview(identity, source) {
      await authorizer.ensure(identity, PUNCH_MODULE, 'create');
      const kind = await accept(source);
      const fingerprint = sha256(source.content);
      const imported = await store.findImportedByFingerprint(fingerprint);
      return {
        kind,
        fingerprint,
        alreadyImportedAt: imported?.importedAt ?? null,
        ...summaryOf(await plan(kind, source.content, source.companyCode ?? null)),
      };
    },

    /**
     * Envia o arquivo para aprovação (D10). Com qualquer erro, nada segue (tudo ou nada). O arquivo fica guardado em espera;
     * a gravação das marcações acontece quando o pedido é aprovado (executor), com a prévia refeita naquele momento.
     */
    async submit(identity, source, correlationId) {
      await authorizer.ensure(identity, PUNCH_MODULE, 'create');
      const kind = await accept(source);
      const result = await plan(kind, source.content, source.companyCode ?? null);
      if (!result.ok) {
        const [first] = result.errors;
        throw new ValidationError('punch-file-invalid', first.message, {
          line: first.line,
          errors: result.errors.map(({ line, code }) => ({ line, code })),
        });
      }

      if (result.totals.new === 0 && !(result.totals.repCompleted > 0)) {
        throw new ValidationError('nothing-to-import', 'Nada novo para gravar: todas as marcações do arquivo já foram importadas.');
      }

      const file = {
        id: newId(),
        fingerprint: sha256(source.content),
        kind,
        origin: source.origin,
        companyCode: result.company.code,
        content: source.content,
        stagedBy: identity.userId,
        stagedAt: clock(),
        status: PUNCH_FILE_STATUS.pending,
      };
      await store.stageFile(file);
      return importFile(identity, file.id, correlationId, null, result.totals);
    },

    /** Executor da fila (pedido aprovado): grava as marcações novas, numa transação só. */
    async commit(identity, fileId, correlationId, approval) {
      return importFile(identity, fileId, correlationId, approval, null);
    },
  });

  async function importFile(identity, fileId, correlationId, approval, totalsAtSubmit) {
    const file = await store.getFile(fileId);
    if (!file) throw new NotFoundError();
    if (file.status !== PUNCH_FILE_STATUS.pending) throw new ValidationError('punch-file-done', 'Este arquivo já foi importado.');
    return applyChange(
      { gate, audit, transaction },
      {
        actorUserId: identity.userId,
        actorLogin: identity.login ?? null,
        module: PUNCH_MODULE,
        operation: 'import',
        entityType: PUNCH_ENTITY,
        entityId: file.id,
        correlationId,
        origin: { kind: 'punch-import', dataOrigin: PUNCH_ORIGINS[file.origin]?.label ?? file.origin },
        proposal: {
          label: `Ponto: arquivo ${file.kind.toUpperCase()} (${totalsAtSubmit?.new ?? 0} marcações novas)`,
          lockKey: `punch-file:${file.fingerprint}`, // o mesmo arquivo não tem dois pedidos pendentes
          before: null,
          after: { kind: file.kind.toUpperCase(), company: file.companyCode, ...(totalsAtSubmit ?? {}) },
          routing: { steps: [{ kind: 'dp' }] },
          replay: { action: 'commit', args: { fileId: file.id } },
        },
        approval: approval ?? undefined,
      },
      async () => {
        // refaz a prévia agora: outro arquivo pode ter gravado parte destas marcações enquanto o pedido esperava
        const result = await plan(file.kind, file.content, file.companyCode);
        if (!result.ok) throw new ValidationError('punch-file-invalid', result.errors[0].message, { line: result.errors[0].line });
        const importedAt = clock();
        const inserted = await store.insertPunches(result.records, { fileId: file.id, importedAt });
        // AFD depois do AEJ: só completa o REP das marcações do AEJ (nunca troca um REP já conhecido)
        const repTotals = file.kind === 'afd' ? { repCompletedApplied: await store.completeRep(result.repCompletions) } : {};
        // P-150: o horário do dia e as ausências do AEJ entram na mesma transação (só os de chave nova)
        const aejTotals =
          file.kind === 'aej'
            ? {
                scheduleDaysInserted: await store.insertJournalDays(result.journalDays, { fileId: file.id, importedAt }),
                absencesInserted: await store.insertAejAbsences(result.aejAbsences, { fileId: file.id, importedAt }),
              }
            : {};
        const totals = { ...result.totals, inserted, ...repTotals, ...aejTotals };
        await store.finishFile(file.id, { totals, importedAt });
        // na trilha só totais (nunca CPF nem horários)
        return { before: null, after: { status: PUNCH_FILE_STATUS.imported, ...totals }, result: { fileId: file.id, totals } };
      },
    );
  }
}

/** Executor da fila (como os dos outros cadastros): o pedido aprovado grava o arquivo em espera. */
export const punchImportExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  if (request.replay.action !== 'commit') throw new Error(`Ponto: ação desconhecida na fila (${request.replay.action}).`);
  return service.commit(identity, request.replay.args.fileId, request.correlationId, approval);
};
