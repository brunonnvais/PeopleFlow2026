// 1.2-esocial-custo (AA-18) — Rotas do custo de pessoal pelo eSocial (a regra fica no núcleo, core/personnel-cost):
// - POST /api/custo-pessoal/importacoes       corpo = os .zip/XML concatenados (application/octet-stream), X-Tamanhos e
//                                               X-Nomes-Arquivos (JSON); Content-Length obrigatório; devolve a tarefa (202)
// - GET  /api/custo-pessoal/tarefas/:id        andamento da tarefa (progresso, competência a confirmar, resultado)
// - POST /api/custo-pessoal/tarefas/:id/competencia   { competencia } — pacote com competências misturadas
// - POST /api/custo-pessoal/tarefas/:id/cancelar      desiste da escolha da competência (nada gravado; libera a trava — N3)
// - GET  /api/custo-pessoal/importacoes        importações (competência, situação, quem importou e aprovou)
// - GET  /api/custo-pessoal/importacoes/:id    conferência (totais por empresa × retornos, rejeitados, sem classificação…)
// - GET  /api/custo-pessoal/importacoes/:id/rubricas    de/para de rubricas da importação
// - PUT  /api/custo-pessoal/rubricas           { chave, classe, versao } — vira pedido (D10/D51)
// - GET  /api/custo-pessoal/linhas?de&ate&empresa&departamento&centroCusto&cargo   tabela por funcionário (visão individual)
// - GET  /api/custo-pessoal/linhas.xlsx?…       exportação (Excel), com linha de totais e o rodapé da aprovação
import express from 'express';
import * as XLSX from 'xlsx';
import { ROW_AMOUNTS } from '../core/personnel-cost/cost-package.js';
import { COST_CLASSES } from '../core/personnel-cost/cost-rules.js';
import { competenceLabel } from '../core/personnel-cost/cost-service.js';
import { safeFileName } from '../core/import/input-contract.js';
import { COST_PACKAGE_LIMITS } from '../adapters/esocial-xml/esocial-cost-package.js';
import { formatCount, formatMegabytes } from '../adapters/zip/zip-reader.js';
import {
  AccessDeniedError,
  ConcurrencyError,
  NotFoundError,
  PendingApprovalError,
  PendingDecisionError,
  ValidationError,
} from '../core/shared/errors.js';
import { connectionLost, readRequestBody } from './request-body.js';
import { sendApprovalOutcome } from './approval-responses.js';

const JSON_TYPE = 'application/json; charset=utf-8';
const sendJson = (response, status, body) => response.status(status).type(JSON_TYPE).end(JSON.stringify(body));
const parseJsonBody = express.json({ inflate: false, limit: '16kb', strict: true, type: 'application/json' });
const SIZES = /^\d{1,12}(,\d{1,12}){0,19}$/;

/** Rótulos das colunas de valor (tela e Excel), na ordem da tabela. */
export const AMOUNT_LABELS = Object.freeze({
  base: COST_CLASSES.base,
  overtime: COST_CLASSES.overtime,
  night: COST_CLASSES.night,
  unhealthy: COST_CLASSES.unhealthy,
  hazard: COST_CLASSES.hazard,
  dsr: COST_CLASSES.dsr,
  otherEarnings: COST_CLASSES.otherEarnings,
  rescission: 'Verbas rescisórias',
  earnings: 'Total de proventos',
  deductions: COST_CLASSES.deductions,
  inssBase: 'Base INSS',
  inss: 'INSS (segurado)',
  fgtsBase: 'Base FGTS',
  fgts: 'FGTS',
  totalEsocial: 'Total eSocial',
});
const reais = (cents) => Math.round(cents) / 100;
const maskCpf = (cpf) => (cpf && cpf.length === 11 ? `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**` : '');
const STATUS = Object.freeze({ pending: 'Aguardando aprovação', approved: 'Aprovada', replaced: 'Substituída', rejected: 'Reprovada' });

const apiRow = (row) => ({
  competencia: row.competence,
  empresa: row.companyCode ?? row.employer,
  matricula: row.registration,
  matriculaEsocial: row.esocialRegistration,
  nome: row.name,
  cpf: maskCpf(row.cpf), // na tela, sempre mascarado
  departamento: row.department,
  centroCusto: row.costCenter,
  cargo: row.jobFunction,
  foraDoCadastro: !row.inRegistry,
  aprovada: row.approved,
  valores: Object.fromEntries(ROW_AMOUNTS.map((name) => [name, reais(row.amounts[name])])),
  extra: row.extra,
});
const filterOf = (query) => ({
  search: query.busca,
  outsideOnly: query.foraDoCadastro === 'sim',
  from: query.de,
  to: query.ate,
  companyCode: query.empresa,
  department: query.departamento,
  costCenter: query.centroCusto,
  jobFunction: query.cargo,
});

/** Rodapé da exportação: "Competência X · Aprovado por <nome> em <data>" ou "NÃO APROVADO", por competência. */
function approvalFooter(rows) {
  const byCompetence = new Map();
  for (const row of rows) if (!byCompetence.has(row.competence)) byCompetence.set(row.competence, row);
  return [...byCompetence.values()]
    .sort((a, b) => (a.competence < b.competence ? -1 : 1))
    .map((row) =>
      row.approved
        ? `Competência ${competenceLabel(row.competence)} · Aprovado por ${row.approvedByLogin ?? '—'} em ${new Date(row.approvedAt).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`
        : `Competência ${competenceLabel(row.competence)} · NÃO APROVADO`,
    );
}

/** Planilha da tabela filtrada: cabeçalho, linhas, totais e o rodapé da aprovação (e o aviso da máscara, se houver). */
export function costWorkbook({ rows, footer }) {
  const header = [
    'Competência',
    'Empresa',
    'Matrícula',
    'Matrícula no eSocial',
    'Nome',
    'CPF',
    'Departamento',
    'Centro de custo',
    'Cargo/função',
    ...ROW_AMOUNTS.map((name) => AMOUNT_LABELS[name]),
    'Situação no cadastro',
  ];
  const body = rows.map((row) => [
    competenceLabel(row.competence),
    row.companyCode ?? row.employer,
    row.registration ?? '',
    row.esocialRegistration ?? '',
    row.name ?? '',
    maskCpf(row.cpf),
    row.department ?? '',
    row.costCenter ?? '',
    row.jobFunction ?? '',
    ...ROW_AMOUNTS.map((name) => reais(row.amounts[name])),
    row.inRegistry ? '' : 'Fora do cadastro',
  ]);
  const totals = [
    'Total',
    '',
    '',
    '',
    `${footer.count} linha(s)`,
    '',
    '',
    '',
    '',
    ...ROW_AMOUNTS.map((name) => reais(footer.totals[name])),
    '',
  ];
  const notes = approvalFooter(rows);
  if (rows.some((row) => row.masked)) notes.push('Valores individuais SINTÉTICOS (dado real embaralhado, P-112): não são os do eSocial.');
  if (rows.length === 0) notes.push('Nenhuma linha com os filtros escolhidos.');
  const sheet = XLSX.utils.aoa_to_sheet([header, ...body, totals, [], ...notes.map((note) => [note])]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Custo eSocial');
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx', compression: true });
}

export function createCostRoutes({ costService, logger }) {
  async function upload(request, response, identity) {
    await costService.ensureCanImport(identity); // permissão e registro LGPD ANTES de receber o corpo
    const declared = request.headers['content-length'];
    if (declared === undefined || !/^\d{1,12}$/.test(declared)) {
      sendJson(response, 411, { error: 'Envie o tamanho do corpo (Content-Length).' });
      return;
    }

    const header = String(request.headers['x-tamanhos'] ?? declared);
    if (!SIZES.test(header)) throw new ValidationError('invalid-body', 'Requisição inválida.', { field: 'arquivo' });
    const sizes = header.split(',').map(Number);
    const length = Number(declared);
    if (length === 0 || sizes.some((size) => size === 0) || sizes.reduce((sum, size) => sum + size, 0) !== length) {
      throw new ValidationError('invalid-body', 'Requisição inválida.', { field: 'arquivo' });
    }

    // Revisão do Thiago (18/11, N2): quantidade e tamanho ANTES de receber o corpo (como a rota da checagem do eSocial)
    if (sizes.length > COST_PACKAGE_LIMITS.files) {
      throw new ValidationError(
        'package-limit',
        `O envio tem ${formatCount(sizes.length)} arquivos; limite ${formatCount(COST_PACKAGE_LIMITS.files)} (.zip ou XML).`,
        { field: 'arquivo' },
      );
    }

    if (length > costService.maxUploadBytes) {
      throw new ValidationError(
        'package-limit',
        `O envio tem ${formatMegabytes(length)}; limite ${formatMegabytes(costService.maxUploadBytes)}.`,
        { field: 'arquivo' },
      );
    }

    let names = [];
    try {
      names = JSON.parse(decodeURIComponent(String(request.headers['x-nomes-arquivos'] ?? '[]')));
    } catch {
      names = [];
    }

    const competence = typeof request.headers['x-competencia'] === 'string' ? request.headers['x-competencia'] : null;
    const mode = request.headers['x-modo'] === 'complementar' ? 'complement' : 'replace'; // Substituir (padrão) ou Complementar
    const includeRescission = request.headers['x-verbas-rescisorias'] !== 'nao'; // opção por competência; padrão: incluir
    if (connectionLost(request)) throw new ValidationError('upload-aborted', 'A conexão caiu durante o envio.', { field: 'arquivo' });
    // N2: a trava "um envio por vez" ANTES de ler o corpo; ocupado = descarta o corpo (dentro do limite) e responde 429
    let reservation;
    try {
      reservation = await costService.reserveUpload(identity);
    } catch (error) {
      if (error instanceof ValidationError && error.code === 'busy') request.resume();
      throw error;
    }

    let job;
    let uploads;
    try {
      const body = await readRequestBody(request, length);
      let offset = 0;
      uploads = sizes.map((size, index) => {
        const bytes = body.subarray(offset, offset + size);
        offset += size;
        return { name: safeFileName(String((Array.isArray(names) ? names[index] : null) ?? `arquivo-${index + 1}`)), bytes };
      });
      job = await costService.startImport(identity, uploads, {
        competence,
        mode,
        includeRescission,
        correlationId: response.locals.correlationId,
        reservation,
      });
    } finally {
      reservation.release(); // sem efeito se a tarefa já ficou com a trava
    }

    logger.info('Custo de pessoal: pacote recebido.', {
      userId: identity.userId,
      arquivos: uploads.length,
      correlationId: response.locals.correlationId,
    });
    sendJson(response, 202, jobOf(job));
  }

  const jobOf = (job) => ({
    id: job.id,
    situacao: job.state,
    progresso: job.progress,
    competencias: job.periods,
    sugerida: job.suggested,
    importacao: job.importId,
    erro: job.error,
  });

  const money = (cents) => (cents === null || cents === undefined ? null : reais(cents));
  const conferenceOf = (data) => ({
    id: data.id,
    competencia: data.competence,
    situacao: STATUS[data.status] ?? data.status,
    codigoSituacao: data.status,
    mascarado: data.masked,
    importadoPor: data.importedByLogin,
    importadoEm: data.importedAt,
    aprovadoPor: data.approvedByLogin,
    aprovadoEm: data.approvedAt,
    pedido: data.approvalRequestId,
    pacotes: data.packages,
    resumo: {
      arquivos: data.summary.files,
      usadosPorEvento: data.summary.counts,
      ignoradosPorTipo: data.summary.ignored,
      rejeitados: data.summary.rejected,
      totalRejeitados: data.summary.rejectedCount,
      semEsquemaXsd: data.summary.withoutSchema,
      competenciasNoPacote: data.summary.periods,
      s1200: data.summary.stats,
      trabalhadores: data.summary.workers,
      foraDoCadastro: data.summary.outsideRegistry,
      foraDesligadosNoPacote: data.summary.outsideTerminated ?? 0,
      vinculosAmbiguos: data.summary.ambiguousLinks ?? 0,
      leiauteS12: data.summary.layoutS12 ?? null,
      modo: data.summary.mode ?? 'replace',
      verbasRescisorias: data.summary.includeRescission !== false,
    },
    empresas: data.companies.map((company) => ({
      empresa: company.companyCodes.length ? company.companyCodes.join(' + ') : company.employer,
      trabalhadores: company.workers,
      proventos: money(company.earnings),
      linhas: company.lines.map((line) => ({
        rotulo: line.label,
        valores: Object.fromEntries(Object.entries(line.values).map(([key, value]) => [key, money(value)])),
        diferenca: money(line.difference),
        destaque: line.highlight,
      })),
    })),
    notas: data.notes ?? [],
    semClassificacao: data.unclassified,
    listaForaDoCadastro: data.outsideRegistry,
    podeAprovar: data.canApprove,
    aprovacao: {
      bloqueio: data.approval?.blockedBy ?? null,
      semClassificacao: data.approval?.unclassified ?? 0,
      desatualizadas: data.approval?.stale ?? 0,
      pedido: data.approval?.requestId ?? null,
    },
  });

  async function exportXlsx(request, response, identity) {
    const result = await costService.exportRows(identity, filterOf(request.query), { correlationId: response.locals.correlationId });
    const buffer = costWorkbook(result);
    const stamp = new Date().toISOString().slice(0, 10);
    response
      .status(200)
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .set('Content-Disposition', `attachment; filename="custo-esocial-${stamp}.xlsx"`)
      .set('Cache-Control', 'no-store')
      .end(buffer);
  }

  const routes = [
    ['POST', /^\/api\/custo-pessoal\/importacoes$/, (req, res, id) => upload(req, res, id)],
    [
      'GET',
      /^\/api\/custo-pessoal\/importacoes$/,
      async (_req, res, id) =>
        sendJson(res, 200, {
          itens: (await costService.listImports(id)).map((item) => ({ ...item, situacao: STATUS[item.status] ?? item.status })),
        }),
    ],
    [
      'GET',
      /^\/api\/custo-pessoal\/importacoes\/([\w-]{1,64})$/,
      async (_req, res, id, [importId]) =>
        sendJson(res, 200, conferenceOf(await costService.conference(id, importId, { correlationId: res.locals.correlationId }))),
    ],
    [
      'GET',
      /^\/api\/custo-pessoal\/importacoes\/([\w-]{1,64})\/rubricas$/,
      async (_req, res, id, [importId]) => sendJson(res, 200, await costService.rubrics(id, importId)),
    ],
    [
      'GET',
      /^\/api\/custo-pessoal\/tarefas\/([\w-]{1,64})$/,
      async (_req, res, id, [jobId]) => sendJson(res, 200, jobOf(costService.jobStatus(id, jobId))),
    ],
    [
      'POST',
      /^\/api\/custo-pessoal\/tarefas\/([\w-]{1,64})\/competencia$/,
      async (req, res, id, [jobId]) => {
        await new Promise((resolve, reject) =>
          parseJsonBody(req, res, (error) => (error ? reject(new ValidationError('invalid-body', 'Requisição inválida.')) : resolve())),
        );
        sendJson(res, 202, jobOf(await costService.confirmCompetence(id, jobId, String(req.body?.competencia ?? ''))));
      },
    ],
    [
      'POST',
      /^\/api\/custo-pessoal\/tarefas\/([\w-]{1,64})\/cancelar$/,
      async (_req, res, id, [jobId]) => sendJson(res, 200, jobOf(await costService.cancelJob(id, jobId))),
    ],
    [
      'PUT',
      /^\/api\/custo-pessoal\/rubricas$/,
      async (req, res, id) => {
        await new Promise((resolve, reject) =>
          parseJsonBody(req, res, (error) => (error ? reject(new ValidationError('invalid-body', 'Requisição inválida.')) : resolve())),
        );
        const { chave, classe, versao } = req.body ?? {};
        try {
          await costService.updateRubric(id, chave, { costClass: classe }, Number(versao), res.locals.correlationId);
          sendJson(res, 200, { ok: true });
        } catch (error) {
          if (!(error instanceof PendingApprovalError)) throw error;
          sendJson(res, 202, { aprovacao: error.details.requestId, mensagem: 'De/para enviado para aprovação.' });
        }
      },
    ],
    [
      'GET',
      /^\/api\/custo-pessoal\/linhas$/,
      async (req, res, id) => {
        const { rows, footer, filters } = await costService.rows(id, filterOf(req.query), { correlationId: res.locals.correlationId });
        res.set('Cache-Control', 'no-store');
        sendJson(res, 200, {
          itens: rows.map(apiRow),
          rodape: {
            linhas: footer.count,
            totais: Object.fromEntries(ROW_AMOUNTS.map((name) => [name, reais(footer.totals[name])])),
            media: Object.fromEntries(ROW_AMOUNTS.map((name) => [name, reais(footer.average[name])])),
          },
          aprovacao: approvalFooter(rows),
          mascarado: rows.some((row) => row.masked),
          filtros: filters,
          colunas: AMOUNT_LABELS,
        });
      },
    ],
    ['GET', /^\/api\/custo-pessoal\/linhas\.xlsx$/, (req, res, id) => exportXlsx(req, res, id)],
    [
      'GET',
      /^\/api\/custo-pessoal\/importacoes\/([\w-]{1,64})\/historico$/,
      async (_req, res, id, [importId]) =>
        sendJson(res, 200, {
          itens: (await costService.history(id, importId)).map((item) => ({ quando: item.at, quem: item.who, acao: item.action })),
        }),
    ],
  ];

  return async function costRoutes(request, response, next) {
    const path = response.locals.path ?? request.path;
    if (!path.startsWith('/api/custo-pessoal/')) {
      next();
      return;
    }

    const found = routes.map(([method, pattern, handler]) => [method, pattern.exec(path), handler]).filter(([, match]) => match);
    if (found.length === 0) {
      sendJson(response, 404, { error: 'Não encontrado.' });
      return;
    }

    const route = found.find(([method]) => method === request.method || (method === 'GET' && request.method === 'HEAD'));
    if (!route) {
      sendJson(response, 405, { error: 'Método não permitido.' });
      return;
    }

    const identity = response.locals.identity;
    if (!identity) {
      sendJson(response, 401, { error: 'Sessão expirada ou inexistente. Faça login.' });
      return;
    }

    try {
      await route[2](request, response, identity, route[1].slice(1));
    } catch (error) {
      if (sendApprovalOutcome(error, response)) return;
      if (error instanceof NotFoundError) sendJson(response, 404, { error: 'Não encontrado.' });
      else if (error instanceof AccessDeniedError) sendJson(response, 403, { error: error.message });
      else if (error instanceof PendingDecisionError) sendJson(response, 422, { error: error.message, codigo: error.code });
      else if (error instanceof ConcurrencyError)
        sendJson(response, 409, { error: 'O registro mudou desde que você abriu. Recarregue a página.', codigo: 'conflito' });
      else if (error instanceof ValidationError) {
        const status = error.code === 'package-limit' ? 413 : error.code === 'busy' ? 429 : 400;
        sendJson(response, status, { error: error.message, codigo: error.code, campo: error.details?.field ?? null });
      } else throw error;
    }
  };
}
