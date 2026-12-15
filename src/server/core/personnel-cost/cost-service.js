// 1.2-esocial-custo (AA-18, Bruno 12/11) — Custo de pessoal pelo eSocial: importação do pacote do portal (DP), classificação das
// verbas, tabela por funcionário, conferência com os retornos, aprovação ("Aprovar e liberar", D10/D51: quem importa não aprova)
// e exportação. Substitui o módulo separado (Next.js); dele vêm só o fluxo de aprovação e as regras de LGPD (agregação mínima
// na fase 2, auditoria de toda abertura e exportação da visão individual).
// Permissões: "Custo × criar" (importar), "× editar" (de/para), "× aprovar", "× ver" (conferência, sem dado individual);
// "Custo — visão individual × ver/exportar" (sensível).
import { randomUUID } from 'node:crypto';
import { applyChange } from '../shared/apply-change.js';
import { caseInsensitiveKey } from '../shared/values.js';
import { NotFoundError, PendingApprovalError, PendingDecisionError, ValidationError } from '../shared/errors.js';
import { assembleCompetence, competenceOf, ROW_AMOUNTS } from './cost-package.js';
import { COST_CLASSES, TOLERANCE_CENTS } from './cost-rules.js';
import { maskAmounts } from './cost-values.js';
import { companyResolver, registryMatcher } from './cost-registry.js';
import { RESTRICTED_ACCESS_ENTITY } from '../lgpd/restricted-access.js';

const MODULE = 'personnel-cost';
const INDIVIDUAL = 'personnel-cost-individual';
/** [DECISÃO TÉCNICA] tarefas de importação ficam na memória por 30 min (o resultado lido espera a confirmação da competência). */
const JOB_TTL_MS = 30 * 60 * 1000;
/** Revisão do Thiago (18/11, N3): a tarefa que espera a escolha da competência expira em 30 min e libera o "um envio por vez". */
export const CONFIRM_TTL_MS = 30 * 60 * 1000;
export const EXPIRED_MESSAGE = 'A escolha da competência expirou (30 min). Nada foi gravado. Envie o pacote de novo.';
export const CANCELLED_MESSAGE = 'Importação cancelada. Nada foi gravado.';
/** N1: o de/para aprovado depois da importação não muda as linhas já gravadas. */
export const REIMPORT_MESSAGE = (count) =>
  `O de/para de ${count} rubrica${count > 1 ? 's' : ''} desta importação mudou depois dela: os valores gravados não o incluem. Importe de novo para aplicar.`;
const BUSY_MESSAGE = 'Outro pacote está sendo processado. Tente de novo em instantes.';
const RUNNING = new Set(['lendo', 'gravando']);
export const competenceLabel = (month) => `${month.slice(5, 7)}/${month.slice(0, 4)}`;
const COMPETENCE = /^\d{4}-(0[1-9]|1[0-2])$/;
/** O gov.br não publica mais o XSD do leiaute S-1.2: o evento entra, lido pela estrutura, e a tela diz isso. */
export const S12_NOTICE = (count) =>
  `${count} evento(s) no leiaute S-1.2: lidos e conferidos pela estrutura, SEM validação pelo XSD oficial (o gov.br não publica mais o XSD do S-1.2).`;
/** Como a nova importação trata a competência que já existe. */
export const IMPORT_MODES = Object.freeze({ replace: 'Substituir', complement: 'Complementar' });

/**
 * @param {{ store: ReturnType<typeof import('../../adapters/prisma/prisma-cost-store.js').createPrismaCostStore>,
 *           authorizer: object, gate: object, audit: object, approvals: object, transaction?: Function,
 *           readPackage: (uploads: object[], options: object) => Promise<object>, maxUploadBytes: number,
 *           collaborators: () => Promise<object[]>, companies: () => Promise<object[]>,
 *           valuePolicy: { mode: 'masked'|'sealed', scrambler?: object, sealer?: object, scrambleCpf?: boolean },
 *           realDataGate?: () => Promise<{ ready: boolean, missing: string[] }>, restrictedAccess: object,
 *           clock?: () => Date, newId?: () => string, logger?: object }} deps
 */
export function createCostService(deps) {
  const { store, authorizer, gate, audit, approvals, transaction = (work) => work(), readPackage, maxUploadBytes } = deps;
  const {
    collaborators,
    companies,
    valuePolicy,
    realDataGate = null,
    restrictedAccess,
    clock = () => new Date(),
    newId = randomUUID,
  } = deps;
  const logger = deps.logger ?? { info() {}, warn() {} };
  const jobs = new Map();
  let busy = false;

  /** Encerra a tarefa que esperava a competência (expirou ou foi cancelada): solta o resultado lido e libera a trava. */
  const release = (job, state, message) => {
    job.state = state;
    job.error = message;
    job.read = null;
    job.endedAt = clock().getTime();
    busy = false;
  };

  /** N3: antes de testar a trava — a espera vencida expira (liberando a trava); tarefa encerrada há 30 min sai da memória. */
  const sweep = () => {
    const now = clock().getTime();
    for (const [id, job] of jobs) {
      if (job.state === 'confirmar' && now - job.waitingSince > CONFIRM_TTL_MS) release(job, 'expirada', EXPIRED_MESSAGE);
      if (!RUNNING.has(job.state) && job.state !== 'confirmar' && now - (job.endedAt ?? job.createdAt) > JOB_TTL_MS) jobs.delete(id);
    }
  };

  /**
   * N2: a trava "um envio por vez" é pega ANTES de ler o corpo (como a rota da checagem do eSocial). A rota devolve a reserva
   * se a leitura falhar; startImport a consome.
   */
  async function reserveUpload(identity) {
    await ensureCanImport(identity);
    sweep();
    if (busy) throw new ValidationError('busy', BUSY_MESSAGE, { field: 'arquivo' });
    busy = true;
    let held = true;
    return {
      get held() {
        return held;
      },
      take() {
        if (!held) throw new ValidationError('busy', BUSY_MESSAGE, { field: 'arquivo' });
        held = false;
      },
      release() {
        if (!held) return;
        held = false;
        busy = false;
      },
    };
  }

  /** Antes de ler o corpo: permissão e registro LGPD (o XML do portal é dado real — D56/b7). */
  async function ensureCanImport(identity) {
    await authorizer.ensure(identity, MODULE, 'create');
    const readiness = realDataGate ? await realDataGate() : { ready: false, missing: ['registro LGPD'] };
    if (!readiness.ready) {
      throw new PendingDecisionError(
        'real-data-lgpd-pending',
        `Dados reais só com o registro LGPD completo. Falta: ${readiness.missing.join('; ')}.`,
        'D56',
      );
    }

    if (valuePolicy.mode === 'masked' && !valuePolicy.scrambler) {
      throw new PendingDecisionError(
        'scramble-key-missing',
        'Falta a chave do embaralhamento no servidor para mascarar os valores.',
        'P-112',
      );
    }

    if (valuePolicy.mode === 'sealed' && !valuePolicy.sealer) {
      throw new PendingDecisionError('cost-key-missing', 'Falta a chave do custo de pessoal no servidor (PF_COST_KEY).', 'AA-18');
    }
  }

  /** Cadastro do PeopleFlow por CPF + matrícula (a matrícula sem zeros à esquerda). */
  /** Cadastro por CPF + empresa (D55); desempate pela data de admissão (cost-registry.js). */
  async function registryOf(competence, admissions) {
    // dado real embaralhado (P-112): o cadastro guarda o CPF embaralhado — casa pelo mesmo cálculo
    const lookupCpf = valuePolicy.scrambleCpf ? (cpf) => valuePolicy.scrambler.cpf(cpf) : (cpf) => cpf;
    return registryMatcher(await collaborators(), { competence, admissions, lookupCpf });
  }

  const rubricSummary = (assembled, overrides) =>
    assembled.rubrics.map((item) => ({
      key: item.key,
      employer: item.employer,
      code: item.code,
      table: item.table,
      description: item.rubric?.description ?? null,
      nature: item.rubric?.nature ?? null,
      type: item.rubric?.type ?? null,
      cpIncidence: item.rubric?.cpIncidence ?? null,
      fgtsIncidence: item.rubric?.fgtsIncidence ?? null,
      automatic: item.class,
      override: overrides.get(item.key)?.costClass ?? null,
      items: item.items,
    }));

  /** Totais reais por empresa (conferência), com as diferenças. */
  const totalsOf = (assembled) =>
    assembled.companies.map((company) => ({
      employer: company.employer,
      // a conferência é por empregador (raiz do CNPJ: o S-5011 é por raiz); as empresas do grupo que caíram nela
      companyCodes: [
        ...new Set(assembled.rows.filter((row) => row.employer === company.employer).map((row) => row.companyCode ?? 'sem empresa')),
      ].sort(),
      workers: company.workers,
      earnings: company.earnings,
      deductions: company.deductions,
      inssBase: company.inssBase,
      inss: company.inss,
      inssCalculated: company.inssCalculated,
      fgtsBase: company.fgtsBase,
      fgts: company.fgts,
    }));

  /** Linhas para gravar: valores mascarados (AA-17) ou cifrados; o real nunca vai em claro para o banco. */
  function storedRows(assembled, competence) {
    return assembled.rows.map((row) => {
      const found = row.registry;
      const values =
        valuePolicy.mode === 'masked'
          ? { amounts: maskAmounts(row.amounts, row.cpf, valuePolicy.scrambler), sealed: null }
          : { amounts: null, sealed: valuePolicy.sealer.seal(Object.fromEntries(ROW_AMOUNTS.map((name) => [name, row.amounts[name]]))) };
      return {
        id: newId(),
        competence,
        employer: row.employer,
        companyCode: row.companyCode ?? found?.companyCode ?? null,
        cpf: valuePolicy.scrambleCpf ? valuePolicy.scrambler.cpf(row.cpf) : row.cpf,
        // matrícula do cadastro quando casa; a do eSocial fica como atributo da linha
        registration: found?.registration ?? (row.registration ? String(row.registration).slice(0, 30) : null),
        esocialRegistration: row.registration ? String(row.registration).slice(0, 40) : null,
        inRegistry: row.inRegistry,
        collaboratorId: found?.id ?? null,
        name: found?.name ?? null,
        department: found?.department ?? null,
        costCenter: found?.costCenter ?? null,
        jobFunction: found?.jobFunction ?? null,
        ...values,
        extra: null,
      };
    });
  }

  async function finalize(job, competence) {
    job.state = 'gravando';
    const [registry, companyList, rubricTable, overrides] = await Promise.all([
      registryOf(competence, job.read.admissions ?? []),
      companies(),
      store.rubricTable(),
      store.overrides(),
    ]);
    const assembled = assembleCompetence(job.read.events, {
      competence,
      rubricTable,
      overrides: new Map([...overrides].map(([key, value]) => [key, value.costClass])),
      registry: registry.match,
      companyOf: companyResolver(companyList),
      includeRescission: job.includeRescission, // opção por competência (Bruno, 12/11; padrão: ligada)
    });
    const terminated = new Set((job.read.terminations ?? []).map((item) => item.cpf));
    if (assembled.rows.length === 0) {
      throw new ValidationError('no-workers', `Nenhum S-1200 vigente da competência ${competenceLabel(competence)} no pacote.`, {
        field: 'arquivo',
      });
    }

    const rubrics = rubricSummary(assembled, overrides);
    const unclassified = rubrics.filter((item) => !item.override && !item.automatic).length;
    const summary = {
      files: job.read.files,
      counts: job.read.counts,
      ignored: job.read.ignored,
      rejected: job.read.rejected.slice(0, 2000),
      rejectedCount: job.read.rejected.length,
      withoutSchema: job.read.withoutSchema,
      periods: job.periods,
      stats: assembled.stats,
      workers: assembled.rows.length,
      outsideRegistry: assembled.outsideRegistry,
      // dos que ficaram fora: desligados no pacote (S-2299); vínculos ambíguos (mais de um, sem desempate) e desempatados
      outsideTerminated: assembled.rows.filter((row) => !row.inRegistry && terminated.has(row.cpf)).length,
      ambiguousLinks: registry.stats.ambiguous,
      tieBroken: registry.stats.tieBroken,
      layoutS12: job.read.withoutSchema > 0 ? S12_NOTICE(job.read.withoutSchema) : null,
      mode: job.mode,
      includeRescission: job.includeRescission,
      unclassified,
      rubrics,
    };
    const totals = totalsOf(assembled);
    const record = {
      id: newId(),
      source: 'esocial',
      competence,
      status: 'pending',
      packages: job.read.packages,
      summary,
      totals,
      masked: valuePolicy.mode === 'masked',
      importedBy: job.identity.userId,
      importedByLogin: job.identity.login ?? null,
      importedAt: clock().toISOString(),
      approvalRequestId: null,
      approvedByLogin: null,
      approvedAt: null,
      version: 1,
    };
    const correlationId = job.correlationId;

    // Substituir: a nova importação toma o lugar da anterior. Complementar: a nova é a UNIÃO dos pacotes já importados com os
    // novos (deduplicada pela versão vigente). Nos dois, a aprovação anterior (pendente ou dada) é CANCELADA, com trilha.
    for (const previous of job.previous ?? (await store.currentImports(competence))) {
      if (previous.status === 'pending' && previous.approvalRequestId) {
        await approvals.cancelPending(previous.approvalRequestId, {
          actorUserId: job.identity.userId,
          actorLogin: job.identity.login ?? null,
          reason: `Cancelado: a competência ${competenceLabel(competence)} foi ${job.mode === 'complement' ? 'complementada' : 'importada de novo'}.`,
          correlationId,
        });
      }

      await transaction(async () => {
        await store.updateImport(previous.id, { status: 'replaced' }, previous.version);
        await audit.record({
          actorUserId: job.identity.userId,
          operation: 'update',
          entityType: 'cost-import',
          entityId: previous.id,
          before: { competence, status: previous.status, approvedBy: previous.approvedByLogin },
          after: {
            competence,
            status: 'replaced',
            mode: job.mode, // 'replace' (Substituir) ou 'complement' (Complementar: a nova contém os pacotes desta)
            approvalCancelled: previous.status === 'approved' || Boolean(previous.approvalRequestId),
            replacedBy: record.id,
          },
          correlationId,
          context: job.identity.login ? { actorLogin: job.identity.login } : {},
        });
      });
    }

    await transaction(async () => {
      await store.createImport(record, storedRows(assembled, competence));
      await store.upsertRubrics(
        assembled.learnedRubrics.map((item) => ({ ...item, employer: item.key.split('|')[0] })),
        clock(),
      );
      await audit.record({
        actorUserId: job.identity.userId,
        operation: 'create',
        entityType: 'cost-import',
        entityId: record.id,
        before: null,
        after: {
          competence,
          packages: record.packages,
          counts: summary.counts,
          workers: summary.workers,
          masked: record.masked,
          mode: job.mode,
          includeRescission: job.includeRescission,
        },
        correlationId,
        context: job.identity.login ? { actorLogin: job.identity.login } : {},
      });
    });

    // o pedido "Aprovar e liberar" (etapa do custo: quem tem "Custo × aprovar", nunca quem importou — D51)
    try {
      await applyChange(
        { gate, audit, transaction },
        {
          actorUserId: job.identity.userId,
          actorLogin: job.identity.login ?? null,
          module: MODULE,
          operation: 'update',
          entityType: 'cost-import',
          entityId: record.id,
          correlationId,
          proposal: {
            label: `Custo de pessoal ${competenceLabel(competence)}: aprovar e liberar (${summary.workers} trabalhadores)`,
            lockKey: `cost-competence:${competence}`,
            before: null,
            after: {
              competence,
              packages: record.packages.map(({ name, sha256 }) => ({ name, sha256 })),
              workers: summary.workers,
              outsideRegistry: summary.outsideRegistry,
              rejected: summary.rejectedCount,
              unclassified,
              totals,
            },
            routing: { steps: [{ kind: 'cost' }] },
            replay: { action: 'approve-import', args: { importId: record.id } },
          },
        },
        async () => {
          throw new TypeError('A fila de aprovação não aprova no envio.');
        },
      );
    } catch (error) {
      if (!(error instanceof PendingApprovalError)) throw error;
      await store.updateImport(record.id, { approvalRequestId: error.details.requestId }, 1);
    }

    logger.info('Custo de pessoal: competência importada.', { importId: record.id, competence, workers: summary.workers, correlationId });
    return record.id;
  }

  async function run(job) {
    try {
      job.read = await readPackage(job.uploads, {
        maxUploadBytes,
        onProgress: (done, total, phase) => {
          job.progress = { done, total, phase };
        },
      });
      job.uploads = null; // os bytes do envio saem da memória
      const { predominant, periods, mixed } = competenceOf(job.read.events.filter((event) => event.type === 'S-1200'));
      job.periods = periods;
      if (job.mode === 'complement') await requirePreviousPackages(job, job.competence ?? predominant);
      if (!predominant)
        throw new ValidationError('no-remuneration', 'O pacote não tem S-1200 mensal aceito: não há competência.', { field: 'arquivo' });
      if (mixed && !job.competence) {
        job.state = 'confirmar';
        job.suggested = predominant;
        job.waitingSince = clock().getTime();
        return;
      }

      job.importId = await finalize(job, job.competence ?? predominant);
      job.state = 'concluida';
    } catch (error) {
      job.state = 'falhou';
      job.error = error instanceof ValidationError || error instanceof PendingDecisionError ? error.message : 'Erro ao processar o pacote.';
      if (!(error instanceof ValidationError))
        logger.warn('Custo de pessoal: importação falhou.', { error: error?.name, correlationId: job.correlationId });
    } finally {
      if (job.state !== 'confirmar') {
        job.read = null; // concluída ou falhou: nada a confirmar depois
        job.endedAt = clock().getTime();
        busy = false;
      }
    }
  }

  /**
   * Complementar: a competência precisa existir, e o envio tem de trazer de novo TODOS os pacotes dela (conferidos pelo SHA-256)
   * mais algum pacote novo. Motivo: o XML não é guardado e, com os valores embaralhados (P-112), os valores reais da importação anterior não
   * existem no banco — só a união dos pacotes permite somar sem duplicar e sem gravar o real.
   */
  async function requirePreviousPackages(job, competence) {
    const current = await store.currentImports(competence);
    if (current.length === 0) {
      throw new ValidationError(
        'nothing-to-complement',
        `A competência ${competenceLabel(competence)} ainda não foi importada: use Substituir (primeira importação).`,
        { field: 'modo' },
      );
    }

    const sent = new Set(job.read.packages.map((item) => item.sha256));
    const missing = current.flatMap((record) => record.packages).filter((item) => !sent.has(item.sha256));
    if (missing.length > 0) {
      throw new ValidationError(
        'previous-packages-missing',
        `Para complementar, envie junto os pacotes já importados de ${competenceLabel(competence)} (o XML não é guardado): ${[...new Set(missing.map((item) => item.name))].join(', ')}.`,
        { field: 'arquivo' },
      );
    }

    const known = new Set(current.flatMap((record) => record.packages.map((item) => item.sha256)));
    if (job.read.packages.every((item) => known.has(item.sha256))) {
      throw new ValidationError('nothing-new', 'Nenhum pacote novo: todos os enviados já estão nesta competência.', { field: 'arquivo' });
    }

    job.previous = current;
  }

  const jobView = (job) => ({
    id: job.id,
    state: job.state,
    progress: job.progress,
    periods: job.periods ?? null,
    suggested: job.suggested ?? null,
    importId: job.importId ?? null,
    error: job.error ?? null,
  });

  function requireJob(identity, id) {
    sweep();
    const job = jobs.get(String(id));
    if (!job || job.identity.userId !== identity.userId) throw new NotFoundError();
    return job;
  }

  /** Visão da linha (valores abertos só aqui, para quem tem a visão individual). */
  function openRow(row) {
    const amounts = row.amounts ?? (row.sealed ? valuePolicy.sealer?.open(row.sealed) : null) ?? {};
    return {
      competence: row.competence,
      companyCode: row.companyCode,
      employer: row.employer,
      registration: row.registration,
      esocialRegistration: row.esocialRegistration ?? null,
      name: row.name,
      cpf: row.cpf,
      department: row.department,
      costCenter: row.costCenter,
      jobFunction: row.jobFunction,
      inRegistry: row.inRegistry,
      approved: row.costImport.status === 'approved',
      approvedByLogin: row.costImport.approvedByLogin,
      approvedAt: row.costImport.approvedAt ? row.costImport.approvedAt.toISOString() : null,
      masked: row.costImport.masked,
      amounts: Object.fromEntries(ROW_AMOUNTS.map((name) => [name, amounts[name] ?? 0])),
      extra: row.extra ?? null,
    };
  }

  /** Quem importa ou aprova vê a competência ainda não aprovada; os demais, só as aprovadas. */
  async function seesPending(identity) {
    return (await authorizer.can(identity, MODULE, 'create')) || (await authorizer.can(identity, MODULE, 'approve'));
  }

  async function filteredRows(identity, filter) {
    const from = COMPETENCE.test(filter.from ?? '') ? filter.from : undefined;
    const to = COMPETENCE.test(filter.to ?? '') ? filter.to : undefined;
    const text = (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim().slice(0, 200) : undefined);
    const rows = await store.listRows({
      from,
      to,
      companyCode: text(filter.companyCode),
      department: text(filter.department),
      costCenter: text(filter.costCenter),
      jobFunction: text(filter.jobFunction),
      approvedOnly: !(await seesPending(identity)),
    });
    const search = text(filter.search)?.toLocaleLowerCase('pt-BR');
    const outsideOnly = filter.outsideOnly === true;
    const matches = (row) =>
      (!outsideOnly || !row.inRegistry) &&
      (!search ||
        String(row.name ?? '')
          .toLocaleLowerCase('pt-BR')
          .includes(search) ||
        String(row.registration ?? '')
          .toLocaleLowerCase('pt-BR')
          .includes(search) ||
        String(row.esocialRegistration ?? '')
          .toLocaleLowerCase('pt-BR')
          .includes(search));
    return {
      rows: rows.map(openRow).filter(matches),
      filters: {
        from,
        to,
        companyCode: text(filter.companyCode),
        department: text(filter.department),
        costCenter: text(filter.costCenter),
        jobFunction: text(filter.jobFunction),
        ...(search ? { search } : {}),
        ...(outsideOnly ? { outsideOnly: true } : {}),
      },
    };
  }

  const footerOf = (rows) => {
    const totals = Object.fromEntries(ROW_AMOUNTS.map((name) => [name, rows.reduce((sum, row) => sum + row.amounts[name], 0)]));
    const average = Object.fromEntries(ROW_AMOUNTS.map((name) => [name, rows.length ? Math.round(totals[name] / rows.length) : 0]));
    return { count: rows.length, totals, average };
  };

  /** Conferência: totais das rubricas × retornos, por empresa, com as diferenças acima de R$ 0,01. */
  function conferenceOf(record) {
    const diff = (a, b) => (a === null || a === undefined || b === null || b === undefined ? null : a - b);
    const line = (label, rubrics, returns) => {
      const values = { rubricas: rubrics, ...returns };
      const numbers = Object.values(values).filter((value) => value !== null && value !== undefined);
      const spread = numbers.length > 1 ? Math.max(...numbers) - Math.min(...numbers) : null;
      return { label, values, difference: spread, highlight: spread !== null && spread > TOLERANCE_CENTS };
    };
    return record.totals.map((company) => ({
      employer: company.employer,
      companyCodes: company.companyCodes ?? [],
      workers: company.workers,
      earnings: company.earnings,
      lines: [
        line('Base INSS', company.inssBase.rubrics, { s5001: company.inssBase.s5001, s5011: company.inssBase.s5011 }),
        line('INSS do segurado (descontado)', company.inss.rubrics, { s5001: company.inss.s5001, s5011: company.inss.s5011 }),
        line('Base FGTS', company.fgtsBase.rubrics, { s5003: company.fgtsBase.s5003 }),
        line('FGTS (8%; aprendiz 2%)', company.fgts.calculated, { s5003: company.fgts.s5003 }),
      ],
      inssCalculatedDifference: diff(company.inssCalculated.s5001, company.inssCalculated.s5011),
    }));
  }

  /**
   * Textos curtos da conferência para o DP: o que é característica do eSocial (não erro do sistema), conferido no pacote real
   * de agosto/2026 (só agregados).
   */
  function conferenceNotes(record) {
    const stats = record.summary.stats ?? {};
    const notes = [
      'Base INSS do S-5011 = bases (vrBcCp) + salário-maternidade (vrSalMat), a mesma composição do S-5001 (tpValor 11 a 14 e 32).',
    ];
    const stray = stats.strayReturns?.s5001 ?? 0;
    if (stray > 0) {
      notes.push(
        `${stray} trabalhador(es) com retorno do eSocial (S-5001/S-5003) e sem rubrica do mês no S-1200 (por exemplo, só diferenças de períodos anteriores): entram nos totais dos retornos e aparecem como diferença em "Rubricas".`,
      );
    }

    if ((stats.priorPeriodItems ?? 0) > 0) {
      notes.push(
        `${stats.priorPeriodItems} rubrica(s) de diferenças de períodos anteriores (acordo/dissídio, infoPerAnt) não entram no custo da competência; o eSocial as soma nos retornos. Por isso "Rubricas" pode ficar abaixo do S-5001/S-5003.`,
      );
    }

    if (stats.terminations && !stats.terminations.included && stats.terminations.vigentes > 0) {
      notes.push(
        `Verbas rescisórias fora desta importação (${stats.terminations.vigentes} S-2299/S-2399): os retornos as incluem, então a diferença é esperada.`,
      );
    }

    return notes;
  }

  /**
   * Pode aprovar agora? Senão, por quê: 'approved' | 'not-pending' | 'not-allowed' | 'self-imported' | 'unclassified' |
   * 'reimport' (de/para mudou depois da importação, N1).
   */
  async function approvalStateOf(identity, record, unclassifiedCount, staleCount = 0) {
    const canApprove = await authorizer.can(identity, MODULE, 'approve');
    const blockedBy =
      record.status === 'approved'
        ? 'approved'
        : record.status !== 'pending'
          ? 'not-pending'
          : !canApprove
            ? 'not-allowed'
            : record.importedBy === identity.userId
              ? 'self-imported'
              : unclassifiedCount > 0
                ? 'unclassified'
                : staleCount > 0
                  ? 'reimport'
                  : null;
    return { blockedBy, unclassified: unclassifiedCount, stale: staleCount, requestId: record.approvalRequestId };
  }

  async function requireImport(id) {
    const record = await store.getImport(id);
    if (!record) throw new NotFoundError();
    return record;
  }

  /** Rubricas sem classificação AGORA (nem na importação, nem por de/para aprovado depois). */
  async function unclassifiedOf(record) {
    const overrides = await store.overrides();
    return record.summary.rubrics.filter((item) => !item.automatic && !overrides.has(item.key));
  }

  /**
   * Revisão do Thiago (18/11, N1): rubricas da importação cujo de/para aprovado DEPOIS dela mudou a classe. As linhas guardadas
   * foram montadas com a classe da importação (a rubrica sem classe ficou fora dos totais): só uma nova importação aplica.
   * No resumo, `automatic` é a classe aplicada na importação (já com o de/para da época) e `override`, o de/para da época.
   */
  async function staleRubricsOf(record) {
    const overrides = await store.overrides();
    return record.summary.rubrics.filter((item) => {
      const now = overrides.get(item.key)?.costClass ?? null;
      return now !== null && now !== (item.override ?? item.automatic ?? null);
    });
  }

  const service = Object.freeze({
    ensureCanImport,
    reserveUpload,
    /** N2: limite do envio (bytes), conferido pela rota antes de ler o corpo. */
    maxUploadBytes,

    /**
     * Começa a importação (tarefa em segundo plano, com progresso). Um envio por vez no servidor.
     * @param {{ name: string, bytes: Buffer }[]} uploads
     * @param {{ competence?: string|null, correlationId: string }} options
     */
    async startImport(
      identity,
      uploads,
      { competence = null, mode = 'replace', includeRescission = true, correlationId, reservation = null },
    ) {
      try {
        await ensureCanImport(identity);
        if (competence !== null && !COMPETENCE.test(competence)) {
          throw new ValidationError('invalid-competence', 'Competência inválida (AAAA-MM).', { field: 'competencia' });
        }

        if (!Object.hasOwn(IMPORT_MODES, mode))
          throw new ValidationError('invalid-mode', 'Escolha Substituir ou Complementar.', { field: 'modo' });
      } catch (error) {
        reservation?.release();
        throw error;
      }

      if (reservation)
        reservation.take(); // a trava já foi pega antes de ler o corpo (N2)
      else {
        sweep();
        if (busy) throw new ValidationError('busy', BUSY_MESSAGE, { field: 'arquivo' });
        busy = true;
      }

      const job = {
        id: newId(),
        identity: { userId: identity.userId, login: identity.login ?? null },
        uploads,
        competence,
        mode,
        includeRescission: includeRescission !== false,
        correlationId,
        state: 'lendo',
        progress: { done: 0, total: 0, phase: 'leitura' },
        createdAt: clock().getTime(),
      };
      jobs.set(job.id, job);
      job.done = run(job);
      return jobView(job);
    },

    /** Para os testes e para a rota: espera a tarefa terminar a fase atual. */
    async settle(identity, id) {
      const job = requireJob(identity, id);
      await job.done;
      return jobView(job);
    },

    jobStatus(identity, id) {
      return jobView(requireJob(identity, id));
    },

    /** Pacote com competências misturadas: o DP confirma qual importar. */
    async confirmCompetence(identity, id, competence) {
      await authorizer.ensure(identity, MODULE, 'create');
      const job = requireJob(identity, id);
      if (job.state !== 'confirmar')
        throw new ValidationError('not-waiting', 'Esta importação não espera confirmação.', { field: 'competencia' });
      if (!job.periods.some((item) => item.period === competence)) {
        throw new ValidationError('invalid-competence', 'Escolha uma das competências do pacote.', { field: 'competencia' });
      }

      job.state = 'gravando';
      job.done = (async () => {
        try {
          if (job.mode === 'complement') {
            job.previous = null;
            await requirePreviousPackages(job, competence); // a competência escolhida agora
          }

          job.importId = await finalize(job, competence);
          job.state = 'concluida';
        } catch (error) {
          job.state = 'falhou';
          job.error = error instanceof ValidationError ? error.message : 'Erro ao gravar a competência.';
        } finally {
          job.read = null;
          job.endedAt = clock().getTime();
          busy = false;
        }
      })();
      return jobView(job);
    },

    /** N3: quem enviou desiste da escolha da competência — nada é gravado e a trava é liberada. */
    async cancelJob(identity, id) {
      await authorizer.ensure(identity, MODULE, 'create');
      const job = requireJob(identity, id);
      if (job.state !== 'confirmar')
        throw new ValidationError('not-waiting', 'Só a importação que espera a escolha da competência pode ser cancelada.', {
          field: 'tarefa',
        });
      release(job, 'cancelada', CANCELLED_MESSAGE);
      return jobView(job);
    },

    async listImports(identity) {
      await authorizer.ensure(identity, MODULE, 'view');
      const pending = await seesPending(identity);
      return (await store.listImports())
        .filter((record) => pending || record.status === 'approved')
        .map((record) => ({
          id: record.id,
          competence: record.competence,
          status: record.status,
          importedByLogin: record.importedByLogin,
          importedAt: record.importedAt,
          approvedByLogin: record.approvedByLogin,
          approvedAt: record.approvedAt,
          masked: record.masked,
          workers: record.summary.workers,
          outsideRegistry: record.summary.outsideRegistry,
          rejected: record.summary.rejectedCount,
          unclassified: record.summary.unclassified,
          packages: record.packages,
          approvalRequestId: record.approvalRequestId,
        }));
    },

    /** Conferência de uma importação (sem dado individual; a lista "fora do cadastro" só com a visão individual). */
    async conference(identity, id, { correlationId } = {}) {
      await authorizer.ensure(identity, MODULE, 'view');
      const record = await requireImport(id);
      if (record.status !== 'approved' && !(await seesPending(identity))) throw new NotFoundError();
      const individual = await authorizer.can(identity, INDIVIDUAL, 'view');
      const unclassified = await unclassifiedOf(record);
      let outside = null;
      if (individual) {
        outside = (await store.rowsOfImport(record.id))
          .filter((row) => !row.inRegistry)
          .map((row) => ({ registration: row.registration, cpf: `***.${row.cpf.slice(3, 6)}.***-**` }));
        if (outside.length > 0 && restrictedAccess) {
          await restrictedAccess.record(identity, {
            data: 'cpf',
            where: 'Custo de pessoal — fora do cadastro',
            label: `Competência ${competenceLabel(record.competence)}`,
            count: outside.length,
            correlationId,
          });
        }
      }

      return {
        id: record.id,
        competence: record.competence,
        status: record.status,
        masked: record.masked,
        importedByLogin: record.importedByLogin,
        importedAt: record.importedAt,
        approvedByLogin: record.approvedByLogin,
        approvedAt: record.approvedAt,
        approvalRequestId: record.approvalRequestId,
        packages: record.packages,
        summary: { ...record.summary, rubrics: undefined },
        companies: conferenceOf(record),
        notes: conferenceNotes(record),
        unclassified: unclassified.map(({ key, code, table, description, nature, type }) => ({
          key,
          code,
          table,
          description,
          nature,
          type,
        })),
        outsideRegistry: outside,
        canApprove: await authorizer.can(identity, MODULE, 'approve'),
        approval: await approvalStateOf(identity, record, unclassified.length, (await staleRubricsOf(record)).length),
      };
    },

    /**
     * Histórico da competência a partir da trilha (37), só leitura: importações (e o modo), cancelamentos, aprovação, de/para
     * das rubricas usadas e as consultas/exportações da tabela individual. Mais recente primeiro.
     */
    async history(identity, importId) {
      await authorizer.ensure(identity, MODULE, 'view');
      const record = await requireImport(importId);
      if (record.status !== 'approved' && !(await seesPending(identity))) throw new NotFoundError();
      const imports = (await store.listImports()).filter((item) => item.competence === record.competence);
      const entries = [];
      for (const item of imports) {
        for (const entry of await audit.list({ entityType: 'cost-import', entityId: item.id })) entries.push(entry);
        if (item.approvalRequestId) {
          for (const entry of await audit.list({ entityType: 'approval-request', entityId: item.approvalRequestId })) {
            if (entry.context?.cancelled || entry.after?.status === 'rejected') entries.push(entry);
          }
        }
      }

      const keys = new Set(imports.flatMap((item) => (item.summary.rubrics ?? []).map((rubric) => rubric.key)));
      for (const entry of await audit.list({ entityType: 'cost-rubric-override' })) if (keys.has(entry.entityId)) entries.push(entry);
      for (const entry of await audit.list({ entityType: RESTRICTED_ACCESS_ENTITY })) {
        if (
          String(entry.after?.where ?? '').startsWith('Custo de pessoal') &&
          coversCompetence(entry.after?.recordLabel, record.competence)
        ) {
          entries.push(entry);
        }
      }

      return entries
        .map((entry) => describeEntry(entry))
        .filter(Boolean)
        .sort((a, b) => (a.at < b.at ? 1 : -1));
    },

    /** Tabela por funcionário (visão individual): filtros, totais e média do rodapé. Cada abertura entra na trilha LGPD. */
    async rows(identity, filter, { correlationId }) {
      await authorizer.ensure(identity, INDIVIDUAL, 'view');
      const { rows, filters } = await filteredRows(identity, filter);
      if (restrictedAccess) {
        await restrictedAccess.record(identity, {
          data: 'salary',
          where: 'Custo de pessoal — tabela por funcionário',
          label: JSON.stringify(filters),
          count: rows.length,
          correlationId,
        });
      }

      return { rows, footer: footerOf(rows), filters };
    },

    /** Linhas para a exportação (.xlsx): só com "visão individual × exportar"; trilha LGPD com filtros e nº de linhas. */
    async exportRows(identity, filter, { correlationId }) {
      await authorizer.ensure(identity, INDIVIDUAL, 'export');
      const { rows, filters } = await filteredRows(identity, filter);
      if (restrictedAccess) {
        await restrictedAccess.record(identity, {
          data: 'salary',
          where: 'Custo de pessoal — exportação (.xlsx)',
          label: JSON.stringify(filters),
          count: Math.max(rows.length, 1),
          correlationId,
        });
      }

      return { rows, footer: footerOf(rows), filters };
    },

    /** De/para de rubricas da competência (ou de todas as importações vigentes). */
    async rubrics(identity, importId) {
      await authorizer.ensure(identity, MODULE, 'view');
      const record = await requireImport(importId);
      const overrides = await store.overrides();
      const pending = new Map();
      // a fila guarda a chave normalizada (caseInsensitiveKey: maiúsculas) — compara do mesmo jeito
      const prefix = caseInsensitiveKey('cost-rubric:');
      for (const request of (await approvals.pendingOfModule(MODULE)).filter((item) =>
        caseInsensitiveKey(item.lockKey).startsWith(prefix),
      )) {
        pending.set(caseInsensitiveKey(request.lockKey).slice(prefix.length), request.id);
      }

      return {
        classes: COST_CLASSES,
        rubrics: record.summary.rubrics.map((item) => ({
          ...item,
          override: overrides.get(item.key)?.costClass ?? null,
          version: overrides.get(item.key)?.version ?? 0,
          pendingRequestId: pending.get(caseInsensitiveKey(item.key)) ?? null,
        })),
        canEdit: await authorizer.can(identity, MODULE, 'edit'),
      };
    },

    /** Pedido de de/para (D10/D51): vale depois de aprovado por quem tem "Custo × aprovar". */
    async updateRubric(identity, key, { costClass }, expectedVersion, correlationId, { approval } = {}) {
      await authorizer.ensure(identity, MODULE, 'edit');
      if (!Object.hasOwn(COST_CLASSES, costClass))
        throw new ValidationError('invalid-class', 'Classificação inválida.', { field: 'classe' });
      const text = String(key ?? '');
      if (!/^[^|]{0,20}\|[^|]{0,8}\|[^|]{1,30}$/.test(text)) throw new NotFoundError();
      const current = (await store.overrides()).get(text) ?? null;
      if ((current?.version ?? 0) !== expectedVersion)
        throw new ValidationError('stale', 'O de/para mudou. Recarregue.', { field: 'versao' });
      return applyChange(
        { gate, audit, transaction },
        {
          actorUserId: identity.userId,
          actorLogin: identity.login ?? null,
          module: MODULE,
          operation: current ? 'update' : 'create',
          entityType: 'cost-rubric-override',
          entityId: text,
          correlationId,
          approval,
          proposal: {
            label: `De/para da rubrica ${text.split('|')[2]}: ${COST_CLASSES[costClass]}`,
            lockKey: `cost-rubric:${text}`,
            before: current ? { classe: COST_CLASSES[current.costClass] } : null,
            after: { rubrica: text.split('|')[2], classe: COST_CLASSES[costClass] },
            routing: { steps: [{ kind: 'cost' }] },
            replay: { action: 'rubric', args: { key: text, costClass, expectedVersion } },
          },
        },
        async () => {
          await store.saveOverride(text, costClass, expectedVersion);
          return { before: current, after: { key: text, costClass } };
        },
      );
    },

    /** Reexecução do "Aprovar e liberar" pela fila (aprovado): a competência fica liberada. */
    async applyApproval(identity, importId, correlationId, { approval }) {
      const record = await requireImport(importId);
      if (record.status !== 'pending') {
        throw new ValidationError('import-replaced', 'Esta importação foi substituída ou já decidida; o pedido não vale mais.', {
          field: 'importacao',
        });
      }

      return applyChange(
        { gate, audit, transaction },
        {
          actorUserId: identity.userId,
          actorLogin: identity.login ?? null,
          module: MODULE,
          operation: 'update',
          entityType: 'cost-import',
          entityId: record.id,
          correlationId,
          approval,
        },
        async () => {
          const approvedAt = clock().toISOString();
          await store.updateImport(
            record.id,
            { status: 'approved', approvedByLogin: approval.approvedBy ?? null, approvedAt },
            record.version,
          );
          return {
            before: { competence: record.competence, status: 'pending' },
            after: {
              competence: record.competence,
              status: 'approved',
              approvedAt,
              packages: record.packages.map(({ name, sha256 }) => ({ name, sha256 })),
              totals: record.totals,
            },
            result: { id: record.id },
          };
        },
      );
    },

    /** Antes de aprovar a competência: rubrica sem classificação bloqueia. */
    async beforeApprove(request) {
      if (request.replay?.action !== 'approve-import') return;
      const record = await requireImport(request.replay.args.importId);
      const missing = await unclassifiedOf(record);
      if (missing.length > 0) {
        throw new ValidationError(
          'unclassified-rubrics',
          `Há ${missing.length} rubrica(s) sem classificação. Classifique no de/para de rubricas antes de aprovar.`,
          { field: 'rubricas' },
        );
      }

      const stale = await staleRubricsOf(record);
      if (stale.length > 0) {
        throw new ValidationError('reimport-required', REIMPORT_MESSAGE(stale.length), { field: 'rubricas' });
      }
    },

    async onReject(request) {
      if (request.replay?.action !== 'approve-import') return;
      const record = await store.getImport(request.replay.args.importId);
      if (record?.status === 'pending') await store.updateImport(record.id, { status: 'rejected' }, record.version);
    },
  });
  return service;
}

/** A consulta/exportação (filtros gravados em JSON) cobre a competência? Sem período = todas. */
export function coversCompetence(label, competence) {
  let filters;
  try {
    filters = JSON.parse(label ?? '{}');
  } catch {
    return false;
  }

  return (!filters.from || filters.from <= competence) && (!filters.to || filters.to >= competence);
}

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/** Entrada da trilha → linha do Histórico (hora, quem, ação). Desconhecida = fora. */
export function describeEntry(entry) {
  const who = entry.context?.actorLogin ?? null;
  const at = entry.occurredAt;
  const after = entry.after ?? {};
  if (entry.entityType === 'cost-import' && entry.operation === 'create') {
    const how = after.mode === 'complement' ? 'complemento' : 'substituição';
    const rescission = after.includeRescission === false ? ', sem rescisões' : after.includeRescission ? ', com rescisões' : '';
    return {
      at,
      who,
      action: `Importou ${plural(after.packages?.length ?? 0, 'pacote', 'pacotes')} (${how}${rescission}): ${plural(after.workers ?? 0, 'trabalhador', 'trabalhadores')}`,
    };
  }

  if (entry.entityType === 'cost-import' && after.status === 'approved') {
    return { at, who: entry.context?.approvedBy ?? who, action: 'Aprovou e liberou a competência' };
  }

  if (entry.entityType === 'cost-import' && after.status === 'replaced') {
    const verb = after.mode === 'complement' ? 'Complementou a importação' : 'Importou de novo (substituição)';
    return { at, who, action: after.approvalCancelled ? `${verb}: a aprovação anterior foi cancelada` : verb };
  }

  if (entry.entityType === 'approval-request' && entry.context?.cancelled)
    return { at, who, action: 'Pedido "Aprovar e liberar" cancelado pela nova importação' };
  if (entry.entityType === 'approval-request') return { at, who, action: 'Reprovou o pedido "Aprovar e liberar"' };
  if (entry.entityType === 'cost-rubric-override') {
    const by = entry.context?.approvedBy ? ` (aprovado por ${entry.context.approvedBy})` : '';
    // a trilha grava { key, costClass } (o que foi aplicado); o pedido usava { rubrica, classe }
    const code = after.rubrica ?? String(after.key ?? entry.entityId ?? '').split('|')[2] ?? '';
    const label = after.classe ?? COST_CLASSES[after.costClass] ?? after.costClass ?? '';
    return { at, who, action: `Classificou a rubrica ${code} como "${label}"${by}` };
  }

  if (entry.entityType === RESTRICTED_ACCESS_ENTITY) {
    const lines = plural(after.count ?? 0, 'linha', 'linhas');
    if (String(after.where).includes('exportação')) return { at, who, action: `Exportou o Excel (${lines})` };
    if (String(after.where).includes('fora do cadastro')) return { at, who, action: 'Viu a lista "fora do cadastro"' };
    return { at, who, action: `Consultou a tabela por funcionário (${lines})` };
  }

  return null;
}

/** Executor da fila para o módulo do custo de pessoal (registrado na composição). */
export const costExecutor = (service) => (request, approval) => {
  const identity = { userId: request.requestedBy, login: request.requestedByLogin };
  const { action, args } = request.replay;
  if (action === 'approve-import') return service.applyApproval(identity, args.importId, request.correlationId, { approval });
  if (action === 'rubric') return service.updateRubric(identity, args.key, args, args.expectedVersion, request.correlationId, { approval });
  throw new TypeError(`Ação desconhecida na fila: ${action}`);
};
